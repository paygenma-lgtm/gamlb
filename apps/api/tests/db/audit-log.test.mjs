// Тесты журнала событий (таблица audit_log, миграция 012).
//
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/audit-log.test.mjs
//
// Тест пишет одну запись с действием TEST_AUDIT_ENTRY и удаляет только её.
// На базе без «test» в имени не запускается — та же защита, что у
// интеграционных скриптов.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

import { getDb } from '../../src/db.js';
import { readAuditEntries, writeAuditEntry } from '../../src/auditLog.js';

const url = process.env.DATABASE_URL || '';
const hasTestDatabase = url.length > 0 && /test/i.test(url.split('/').pop() || '');
const skipReason = !url ? 'DATABASE_URL не задан' : (!hasTestDatabase ? 'имя базы не содержит «test»' : false);

describe('журнал событий', { skip: skipReason }, () => {
  const db = getDb();
  let written = null;

  before(async () => {
    const { rows } = await db.query("select to_regclass('public.audit_log') as t");
    assert.ok(rows[0].t, 'таблица audit_log должна существовать — примените миграцию 012');
  });

  after(async () => {
    if (written) await db.query('delete from audit_log where id = $1', [written.id]);
    await db.end();
  });

  test('запись пишется и возвращается в формате ответа API', async () => {
    written = await writeAuditEntry({
      actorId: null,
      action: 'TEST_AUDIT_ENTRY',
      targetType: 'user',
      targetId: 'test-target',
      details: { note: 'тест' }
    });
    assert.ok(written.id);
    assert.equal(written.action, 'TEST_AUDIT_ENTRY');
    assert.equal(written.targetType, 'user');
    assert.equal(written.targetId, 'test-target');
    assert.equal(written.treeId, null);
    assert.deepEqual(written.details, { note: 'тест' });
    assert.ok(written.createdAt instanceof Date);
  });

  test('чтение отдаёт новые записи первыми и не больше лимита', async () => {
    const entries = await readAuditEntries(5);
    assert.ok(entries.length >= 1 && entries.length <= 5);
    assert.equal(entries[0].id, written.id, 'только что записанное — первым');
    for (let i = 1; i < entries.length; i += 1) {
      assert.ok(entries[i - 1].createdAt >= entries[i].createdAt);
    }
  });

  test('действие обязательно', async () => {
    await assert.rejects(() => writeAuditEntry({ actorId: null, action: '' }), /AUDIT_ACTION_REQUIRED/);
  });
});
