// Очистка журналов админки (D59): записи старше 7 дней удаляются физически, последние
// 7 дней — никогда; очистка сама пишется в журнал в той же транзакции. Без настоящей базы.
// Запуск: node --test apps/api/tests/journal-purge.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { JOURNAL_KEEP_HOURS, previewPurge, purgeJournal } from '../src/journalPurge.js';

const CUTOFF = '2026-10-16T12:00:00.000Z';

const fakeDb = ({ failDelete = false } = {}) => {
  const calls = [];
  const client = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.startsWith('select count')) return { rows: [{ n: 5, before: new Date(CUTOFF) }] };
      if (sql.startsWith('select least')) return { rows: [{ cutoff: new Date(CUTOFF) }] };
      if (sql.startsWith('delete')) { if (failDelete) throw new Error('boom'); return { rowCount: 5 }; }
      if (sql.startsWith('insert into audit_log')) return { rows: [{ id: 'a1' }] };
      return { rows: [] };
    },
    release: () => calls.push({ sql: 'release' })
  };
  return { calls, query: client.query, connect: async () => client };
};

test('граница — ровно 168 часов (7 суток независимо от перехода на зимнее время)', () => {
  assert.equal(JOURNAL_KEEP_HOURS, 168);
});

test('предпросмотр: число записей старше границы и сама граница из базы', async () => {
  const db = fakeDb();
  assert.deepEqual(await previewPurge(db, 'audit'), { kind: 'audit', count: 5, before: CUTOFF });
  assert.match(db.calls[0].sql, /from audit_log where created_at < now\(\) - interval '168 hours'/);
  await previewPurge(db, 'changes');
  assert.match(db.calls[1].sql, /from change_log /);
});

test('неизвестный журнал не доходит до SQL', async () => {
  const db = fakeDb();
  await assert.rejects(() => previewPurge(db, 'users'), /UNKNOWN_JOURNAL/);
  await assert.rejects(() => purgeJournal(db, 'users; drop table x', CUTOFF, 'u1'), /UNKNOWN_JOURNAL/);
  assert.equal(db.calls.length, 0);
});

test('удаление: граница не моложе 7 дней, удаление и запись об очистке — в одной транзакции', async () => {
  const db = fakeDb();
  assert.deepEqual(await purgeJournal(db, 'changes', CUTOFF, 'u1'), { kind: 'changes', removed: 5, before: CUTOFF });
  const sqls = db.calls.map(call => call.sql);
  assert.equal(sqls[0], 'begin');
  assert.match(sqls[1], /least\(\$1::timestamptz, now\(\) - interval '168 hours'\)/);
  assert.deepEqual(db.calls[1].params, [CUTOFF]);
  assert.match(sqls[2], /^delete from change_log where created_at < \$1/);
  assert.deepEqual(db.calls[2].params, [CUTOFF]);
  assert.match(sqls[3], /^insert into audit_log/);
  assert.equal(db.calls[3].params[1], 'JOURNAL_PURGED');
  assert.deepEqual(JSON.parse(db.calls[3].params[5]), { journal: 'changes', olderThan: CUTOFF, removed: 5 });
  assert.equal(db.calls[3].params[0], 'u1');
  assert.deepEqual(sqls.slice(4), ['commit', 'release']);
});

test('сбой удаления — откат, запись об очистке не остаётся', async () => {
  const db = fakeDb({ failDelete: true });
  await assert.rejects(() => purgeJournal(db, 'audit', CUTOFF, 'u1'), /boom/);
  const sqls = db.calls.map(call => call.sql);
  assert.ok(sqls.includes('rollback'));
  assert.ok(!sqls.some(sql => sql.startsWith('insert')));
  assert.equal(sqls.at(-1), 'release');
});
