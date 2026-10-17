// Запись входов для панели администратора — без базы.
// Запуск: node --test apps/api/tests/admin-activity.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { failureRow, touchLastLogin, recordLoginFailure } from '../src/adminActivity.js';

test('неудачная попытка: почта в нижнем регистре и обрезана, адрес и причина ограничены по длине', () => {
  assert.deepEqual(failureRow({ email: '  Ivan@Example.TEST ', userId: 'u1', ip: '203.0.113.5', reason: 'INVALID_CREDENTIALS' }),
    { email: 'ivan@example.test', userId: 'u1', ip: '203.0.113.5', reason: 'INVALID_CREDENTIALS' });
  const long = failureRow({ email: 'a'.repeat(400), ip: 'x'.repeat(200), reason: 'R'.repeat(100) });
  assert.equal(long.email.length, 254);
  assert.equal(long.ip.length, 64);
  assert.equal(long.reason.length, 40);
  assert.deepEqual(failureRow({}), { email: null, userId: null, ip: null, reason: 'UNKNOWN' });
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
  assert.deepEqual(calls[1].params, ['a@b.c', null, '::1', 'EMAIL_NOT_VERIFIED']);
});
