// Очередь по ключу (keyedQueue.js): задачи одного ключа идут по очереди, разных ключей — параллельно.
// Нужна геокодеру в POST человека: без неё одновременные добавления одного пользователя с новым местом
// все промахиваются мимо places, все идут во внешний сервис и все вставляют строку.
//
// Запуск: node --test apps/api/tests/keyed-queue.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createKeyedQueue } = await import('../src/keyedQueue.js');
const { geocodeAndUpsertPlace } = await import('../src/geocode.js');

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

// Все уже поставленные микрозадачи выполняются до следующего оборота цикла событий.
const settle = () => new Promise(resolve => setImmediate(resolve));

test('один ключ: задачи выполняются по одной и в порядке вызова, run возвращает результат своей задачи', async () => {
  const queue = createKeyedQueue();
  const gates = [deferred(), deferred(), deferred()];
  const log = [];
  const runs = gates.map((gate, i) => queue.run('user', async () => {
    log.push('start ' + i);
    const value = await gate.promise;
    log.push('end ' + i);
    return value;
  }));

  await settle();
  assert.deepEqual(log, ['start 0']);
  // Поздние задачи готовы раньше первой, но обогнать её не могут.
  gates[2].resolve('c');
  gates[1].resolve('b');
  await settle();
  assert.deepEqual(log, ['start 0']);
  gates[0].resolve('a');

  assert.deepEqual(await Promise.all(runs), ['a', 'b', 'c']);
  assert.deepEqual(log, ['start 0', 'end 0', 'start 1', 'end 1', 'start 2', 'end 2']);
});

test('разные ключи: задача не ждёт чужую', async () => {
  const queue = createKeyedQueue();
  const slow = deferred();
  const first = queue.run('a', () => slow.promise);
  assert.equal(await queue.run('b', async () => 'b done'), 'b done');
  slow.resolve('a done');
  assert.equal(await first, 'a done');
});

test('ошибка задачи достаётся её вызывающему и не блокирует следующую', async () => {
  const queue = createKeyedQueue();
  const failure = new Error('сбой');
  const failed = queue.run('user', async () => { throw failure; });
  const thrown = queue.run('user', () => { throw failure; });
  const next = queue.run('user', async () => 'следующая');
  await assert.rejects(failed, error => error === failure);
  await assert.rejects(thrown, error => error === failure);
  assert.equal(await next, 'следующая');
  assert.equal(queue.size(), 0);
});

test('size(): считает ключи с незавершённой работой и возвращается к 0', async () => {
  const queue = createKeyedQueue();
  assert.equal(queue.size(), 0);
  const gates = [deferred(), deferred(), deferred()];
  const first = queue.run('a', () => gates[0].promise);
  const second = queue.run('a', () => gates[1].promise);
  const other = queue.run('b', () => gates[2].promise);
  assert.equal(queue.size(), 2);

  gates[0].resolve();
  await first;
  assert.equal(queue.size(), 2, 'у ключа a ещё есть задача');
  gates[1].resolve();
  await second;
  assert.equal(queue.size(), 1);
  gates[2].reject(new Error('сбой'));
  await assert.rejects(other);
  assert.equal(queue.size(), 0);
});

test('два одновременных добавления одного пользователя с новым местом: один поиск и одна вставка', async () => {
  const places = [];
  let searches = 0, inserts = 0;
  const db = {
    async query(sql, params) {
      if (sql.startsWith('select')) return { rows: places.filter(p => p.normalized_name === params[0]) };
      assert.match(sql, /^insert into places/);
      inserts++;
      const row = { id: inserts, name: params[0], normalized_name: params[1], latitude: params[2], longitude: params[3] };
      places.push(row);
      return { rows: [row] };
    }
  };
  const search = async () => {
    searches++;
    await settle();
    return { lat: '51.7', lon: '55.1' };
  };

  const queue = createKeyedQueue();
  const add = () => queue.run('user', () => geocodeAndUpsertPlace('Orenburg', { db, search }));
  const [first, second] = await Promise.all([add(), add()]);

  assert.equal(searches, 1);
  assert.equal(inserts, 1);
  assert.equal(second.id, first.id);
});
