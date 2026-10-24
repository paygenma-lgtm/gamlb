// Журнал действий администраторов (GET /api/admin/audit): название цели вместо uuid —
// без настоящей базы. Владелец 23.10.2026, «Да, 1–6».
// Запуск: node --test apps/api/tests/audit-search.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { searchAuditEntries } from '../src/auditLog.js';

const fakeDb = ({ files = true } = {}) => {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('to_regclass')) return { rows: [{ ok: files }] };
      if (sql.includes('count(*)')) return { rows: [{ n: 1 }] };
      return { rows: [{ id: 'a1', action: 'USER_UPDATED', targetType: 'user', targetId: 'u1', targetName: 'Anna' }] };
    }
  };
};

const pageSql = (db) => db.calls.find((call) => call.sql.includes('order by a.created_at')).sql;

test('записи отдаются с названием цели: пользователь, дерево, файл архива', async () => {
  const db = fakeDb();
  const page = await searchAuditEntries({ limit: 50, offset: 0 }, db);
  assert.equal(page.total, 1);
  assert.equal(page.entries[0].targetName, 'Anna');
  const sql = pageSql(db);
  assert.match(sql, /as "targetName"/);
  assert.match(sql, /left join users tu/);
  assert.match(sql, /left join trees tt/);
  assert.match(sql, /left join admin_files af/);
});

test('uuid приводится только после проверки шаблоном: почта, ALL и номера не роняют запрос', async () => {
  const db = fakeDb();
  await searchAuditEntries({}, db);
  const sql = pageSql(db);
  assert.doesNotMatch(sql.replace(/case when [^]*?end/g, ''), /target_id::uuid/);
  assert.match(sql, /case when a\.target_id ~\* '\^\[0-9a-f\]\{8\}-/);
});

test('без таблицы admin_files (до миграции 027) журнал работает, имя файла не ищется', async () => {
  const db = fakeDb({ files: false });
  await searchAuditEntries({}, db);
  assert.doesNotMatch(pageSql(db), /admin_files/);
});

test('счётчик записей считается без соединений, фильтры — прежние параметры', async () => {
  const db = fakeDb();
  await searchAuditEntries({ action: 'USER_UPDATED', q: 'x' }, db);
  const count = db.calls.find((call) => call.sql.includes('count(*)'));
  assert.doesNotMatch(count.sql, /join/);
  assert.deepEqual(count.params, ['USER_UPDATED', '%x%']);
});
