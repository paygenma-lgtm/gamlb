// Пул БД (db.js): таймауты, обработчик ошибок пула, откат транзакции при оборванном соединении.
// Дефекты: пул без pool.on('error') ронял процесс на ошибке простаивающего клиента; без таймаутов
// подключения и запроса вызовы висели неограниченно; сбой rollback затирал исходную ошибку,
// а мёртвый клиент возвращался в пул.
//
// Запуск: node --test apps/api/tests/db-resilience.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const { createPool, runInTransaction, DB_CONNECTION_TIMEOUT_MS, DB_STATEMENT_TIMEOUT_MS } = await import('../src/db.js');

class FakePool extends EventEmitter {
  constructor(config) { super(); this.config = config; }
}

async function captureErrors(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => { lines.push(args.join(' ')); };
  try { await fn(); } finally { console.error = original; }
  return lines;
}

test('константы: подключение 10 с, запрос 120 с', () => {
  assert.equal(DB_CONNECTION_TIMEOUT_MS, 10000);
  assert.equal(DB_STATEMENT_TIMEOUT_MS, 120000);
});

test('createPool: таймауты и строка подключения попадают в конфигурацию пула', () => {
  const pool = createPool({ DATABASE_URL: 'postgres://u:p@h/db' }, FakePool);
  assert.equal(pool.config.connectionString, 'postgres://u:p@h/db');
  assert.equal(pool.config.connectionTimeoutMillis, 10000);
  assert.equal(pool.config.statement_timeout, 120000);
  assert.equal(pool.config.ssl, undefined);
});

test('createPool: DATABASE_SSL=true включает ssl, другое значение — нет', () => {
  assert.deepEqual(createPool({ DATABASE_URL: 'x', DATABASE_SSL: 'true' }, FakePool).config.ssl, { rejectUnauthorized: false });
  assert.equal(createPool({ DATABASE_URL: 'x', DATABASE_SSL: 'false' }, FakePool).config.ssl, undefined);
});

test('createPool: ошибка простаивающего клиента не бросается, в журнал только код, без строки подключения', async () => {
  const pool = createPool({ DATABASE_URL: 'postgres://user:secret@host/db' }, FakePool);
  const lines = await captureErrors(async () => {
    pool.emit('error', Object.assign(new Error('terminating connection postgres://user:secret@host/db'), { code: '57P01' }));
    pool.emit('error', new Error('no code postgres://user:secret@host/db'));
  });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /57P01/);
  for (const line of lines) assert.doesNotMatch(line, /secret|postgres:\/\//);
});

function makePool({ failOn, rollbackFails = false, connectFails = false } = {}) {
  const log = [];
  const client = Object.assign(new EventEmitter(), {
    async query(sql) {
      log.push(sql);
      if (sql === 'rollback' && rollbackFails) throw new Error('connection lost');
      if (failOn && failOn(sql)) throw Object.assign(new Error('statement failed'), { code: '57014' });
      return { rows: [] };
    },
    release(arg) { log.push('release:' + String(arg)); }
  });
  const pool = {
    async connect() { if (connectFails) throw new Error('timeout exceeded when trying to connect'); return client; }
  };
  return { pool, log, client };
}

test('транзакция: ошибка клиента между запросами не бросается наружу, пишется только код; слушатель снимается', async () => {
  const { pool, client } = makePool();
  const lines = await captureErrors(async () => {
    await runInTransaction(pool, async () => {
      assert.equal(client.listenerCount('error'), 1);
      client.emit('error', Object.assign(new Error('terminating postgres://user:secret@host/db'), { code: '57P01' }));
    });
  });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /57P01/);
  assert.doesNotMatch(lines[0], /secret|postgres:\/\//);
  assert.equal(client.listenerCount('error'), 0, 'слушатель снят до возврата клиента в пул');
});

test('транзакция: успех — begin, commit, release без аргумента', async () => {
  const { pool, log } = makePool();
  const result = await runInTransaction(pool, async (c) => { await c.query('select 1'); return 42; });
  assert.equal(result, 42);
  assert.deepEqual(log, ['begin', 'select 1', 'commit', 'release:undefined']);
});

test('транзакция: ошибка в теле — rollback, release, исходная ошибка', async () => {
  const { pool, log } = makePool();
  await assert.rejects(() => runInTransaction(pool, async () => { throw new Error('boom'); }), /boom/);
  assert.deepEqual(log, ['begin', 'rollback', 'release:undefined']);
});

test('транзакция: отмена запроса по таймауту (57014) — тот же порядок, ошибка прежняя', async () => {
  const { pool, log } = makePool({ failOn: (sql) => sql === 'select slow' });
  const error = await runInTransaction(pool, async (c) => { await c.query('select slow'); }).then(() => null, (e) => e);
  assert.equal(error.code, '57014');
  assert.deepEqual(log, ['begin', 'select slow', 'rollback', 'release:undefined']);
});

test('транзакция: сбой самого rollback не затирает исходную ошибку, мёртвый клиент уничтожается release(true)', async () => {
  const { pool, log } = makePool({ rollbackFails: true });
  const error = await runInTransaction(pool, async () => { throw new Error('original failure'); }).then(() => null, (e) => e);
  assert.equal(error.message, 'original failure');
  assert.deepEqual(log, ['begin', 'rollback', 'release:true']);
});

test('транзакция: begin упал — release вызван ровно один раз', async () => {
  const { pool, log } = makePool({ failOn: (sql) => sql === 'begin' });
  await assert.rejects(() => runInTransaction(pool, async () => 1), /statement failed/);
  assert.equal(log.filter((entry) => entry.startsWith('release')).length, 1);
});

test('транзакция: connect отклонён таймаутом пула — ошибка наружу, release не вызывается', async () => {
  const { pool, log } = makePool({ connectFails: true });
  await assert.rejects(() => runInTransaction(pool, async () => 1), /timeout exceeded when trying to connect/);
  assert.deepEqual(log, []);
});

test('транзакция: commit упал — rollback и исходная ошибка commit', async () => {
  const { pool, log } = makePool({ failOn: (sql) => sql === 'commit' });
  const error = await runInTransaction(pool, async () => 1).then(() => null, (e) => e);
  assert.equal(error.code, '57014');
  assert.deepEqual(log, ['begin', 'commit', 'rollback', 'release:undefined']);
});
