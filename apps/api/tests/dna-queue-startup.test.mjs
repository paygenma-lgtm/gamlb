// Шаг 4 плана (D7, DECISIONS.md): при старте API в очередь ставятся только
// новые и прерванные наборы, а не все совместимые разом.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDnaQueue } from '../src/dnaQueue.js';

test('enqueueAllShared фильтрует по match_status (null или RUNNING), не ставит все совместимые разом', async () => {
  const calls = [];
  const rows = [{ id: 'new' }, { id: 'stuck-running' }];
  // db.query здесь обслуживает select enqueueAllShared (первый вызов) и, не блокируя
  // возврат из enqueueAllShared, фоновую обработку найденных id (drain -> processProfile,
  // второй и следующие вызовы) — для этого теста важен именно первый вызов (сам фильтр).
  const db = { async query(sql) { calls.push(sql); return { rows }; } };
  const queue = createDnaQueue({ database: () => db, transaction: fn => fn(db) });

  const count = await queue.enqueueAllShared();

  assert.equal(count, rows.length);
  assert.match(calls[0], /match_status is null or d\.match_status = 'RUNNING'/,
    'запрос должен исключать наборы с уже выставленным терминальным статусом (D7)');
});
