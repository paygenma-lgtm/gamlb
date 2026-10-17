// Запись входов для панели администратора — без базы.
// Запуск: node --test apps/api/tests/admin-activity.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { failureRow, loginRow, touchLastLogin, recordLoginFailure, recordLogin, purgeOldLogins, readCountryStats, LOGIN_RETENTION_DAYS } from '../src/adminActivity.js';

test('неудачная попытка: почта в нижнем регистре и обрезана, адрес и причина ограничены по длине', () => {
  assert.deepEqual(failureRow({ email: '  Ivan@Example.TEST ', userId: 'u1', ip: '203.0.113.5', reason: 'INVALID_CREDENTIALS' }),
    { email: 'ivan@example.test', userId: 'u1', ip: '203.0.113.5', country: null, reason: 'INVALID_CREDENTIALS' });
  const long = failureRow({ email: 'a'.repeat(400), ip: 'x'.repeat(200), reason: 'R'.repeat(100) });
  assert.equal(long.email.length, 254);
  assert.equal(long.ip.length, 64);
  assert.equal(long.reason.length, 40);
  assert.deepEqual(failureRow({}), { email: null, userId: null, ip: null, country: null, reason: 'UNKNOWN' });
  // Адрес в единой записи (D50): IPv4 внутри IPv6 — как IPv4.
  assert.equal(failureRow({ ip: '::ffff:203.0.113.5' }).ip, '203.0.113.5');
});

test('запись входа и неудачи не роняет вход: сбой базы только в журнал сервера', async () => {
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    const failing = { query: async () => { throw new Error('column "last_login_at" does not exist'); } };
    await touchLastLogin('u1', failing);
    await recordLoginFailure({ email: 'a@b.c', reason: 'INVALID_CREDENTIALS' }, failing);
    assert.equal(logged.length, 2);
  } finally {
    console.error = originalError;
  }
});

test('запись входа отправляет параметризованный запрос', async () => {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } };
  await touchLastLogin('u1', db);
  await recordLoginFailure({ email: 'A@B.C', userId: null, ip: '::1', reason: 'EMAIL_NOT_VERIFIED' }, db);
  assert.match(calls[0].sql, /update users set last_login_at = now\(\) where id = \$1/);
  assert.deepEqual(calls[0].params, ['u1']);
  assert.match(calls[1].sql, /insert into login_failures/);
  assert.deepEqual(calls[1].params, ['a@b.c', null, '::1', 'EMAIL_NOT_VERIFIED', null]);
});

test('успешный вход (D50): способ из списка, адрес в единой записи, параметризованный запрос', async () => {
  assert.deepEqual(loginRow({ userId: 'u1', method: 'google', ip: '::FFFF:198.51.100.7' }), { userId: 'u1', method: 'google', ip: '198.51.100.7', country: null });
  assert.equal(loginRow({ method: 'другое' }).method, 'unknown');
  const calls = [];
  await recordLogin({ userId: 'u1', method: 'password', ip: '2001:DB8:0:0::1' }, { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } });
  assert.match(calls[0].sql, /^insert into login_events\(user_id, method, ip, country\) values \(\$1, \$2, \$3, \$4\)$/);
  assert.deepEqual(calls[0].params, ['u1', 'password', '2001:db8::1', null]);
});

test('до миграции 029 неудача записывается без страны; успешный вход без таблицы не роняет вход', async () => {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push({ sql, params }); if (/country/.test(sql)) throw Object.assign(new Error('column "country" does not exist'), { code: '42703' }); return { rows: [] }; } };
  await recordLoginFailure({ email: 'a@b.c', ip: '203.0.113.5', reason: 'INVALID_2FA_CODE' }, db);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].params, ['a@b.c', null, '203.0.113.5', 'INVALID_2FA_CODE']);
  const originalError = console.error;
  console.error = () => {};
  try { await recordLogin({ userId: 'u1', method: 'password' }, { query: async () => { throw new Error('relation "login_events" does not exist'); } }); }
  finally { console.error = originalError; }
});

test('записи входов старше 30 дней удаляются в обеих таблицах, итог — в журнал администратора (D50)', async () => {
  assert.equal(LOGIN_RETENTION_DAYS, 30);
  const calls = [];
  const db = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (/to_regclass/.test(sql)) return { rows: [{ ok: true }] };
    if (/^delete from login_events/.test(sql)) return { rowCount: 3 };
    if (/^delete from login_failures/.test(sql)) return { rowCount: 1 };
    return { rows: [{}] };
  } };
  assert.deepEqual(await purgeOldLogins(db), { loginEvents: 3, loginFailures: 1 });
  const deletes = calls.filter((c) => /^delete/.test(c.sql));
  assert.deepEqual(deletes.map((c) => c.sql), [
    'delete from login_events where created_at < now() - make_interval(days => $1)',
    'delete from login_failures where created_at < now() - make_interval(days => $1)'
  ]);
  for (const c of deletes) assert.deepEqual(c.params, [30]);
  const audit = calls.find((c) => /insert into audit_log/.test(c.sql));
  assert.equal(audit.params[1], 'LOGIN_RECORDS_PURGED');
  assert.deepEqual(JSON.parse(audit.params[5]), { olderThanDays: 30, loginEvents: 3, loginFailures: 1 });
  // Нечего удалять — журнал не засоряется; таблицы нет — пропускается.
  const quiet = [];
  await purgeOldLogins({ query: async (sql) => { quiet.push(sql); return /to_regclass/.test(sql) ? { rows: [{ ok: false }] } : { rows: [] }; } });
  assert.equal(quiet.some((sql) => /delete|audit_log/.test(sql)), false);
});

test('статистика стран без миграции 029 — null, а не ошибка', async () => {
  assert.equal(await readCountryStats({ query: async () => ({ rows: [{ ok: false }] }) }, 30), null);
});

test('статистика стран: обе таблицы одним набором и одна группировка, без full join (замечание Контролёра)', async () => {
  const calls = [];
  const db = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (/to_regclass|information_schema/.test(sql)) return { rows: [{ ok: true }] };
    return { rows: [{ country: 'DE', logins: 2, failures: 1, users: 1 }] };
  } };
  assert.deepEqual(await readCountryStats(db, 7), [{ country: 'DE', logins: 2, failures: 1, users: 1 }]);
  const sql = calls.at(-1).sql;
  assert.doesNotMatch(sql, /full join|is not distinct from/i);
  assert.match(sql, /union all/);
  assert.match(sql, /group by country/);
  assert.deepEqual(calls.at(-1).params, [7]);
});
