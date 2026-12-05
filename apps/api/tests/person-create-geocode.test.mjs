// Расположение вызовов в коде (проверка по тексту, как в соседних тестах): геокодер в POST человека
// вызывается до транзакции. Внутри неё он брал второе соединение пула и ждал внешний сервис,
// поэтому 10 параллельных добавлений исчерпывали пул. Вне транзакции вызовы одного пользователя
// идут через очередь (keyed-queue.test.mjs), а запрос без мест в неё не встаёт.
//
// Запуск: node --test apps/api/tests/person-create-geocode.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = async () =>
  (await fs.readFile(new URL('../src/genealogy.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

function postPersonHandler(source) {
  const start = source.indexOf("router.post('/trees/:treeId/people',");
  assert.ok(start >= 0, 'маршрут POST человека не найден');
  const next = source.indexOf('\nrouter.', start + 10);
  const handler = source.slice(start, next > 0 ? next : undefined);
  const tx = handler.indexOf('withTransaction(');
  assert.ok(tx > 0, 'в маршруте нет withTransaction');
  return { before: handler.slice(0, tx), after: handler.slice(tx) };
}

test('POST /people: геокодер вызывается до транзакции', async () => {
  const { before, after } = postPersonHandler(await read());
  // После названия допускается второй аргумент (срок запроса).
  assert.ok(/geocodeAndUpsertPlace\(d\.birthPlace[,)]/.test(before), 'место рождения геокодируется до withTransaction');
  assert.ok(/geocodeAndUpsertPlace\(d\.deathPlace[,)]/.test(before), 'место смерти геокодируется до withTransaction');
  assert.ok(!after.includes('geocodeAndUpsertPlace('), 'внутри транзакции геокодер вызываться не должен');
});

test('POST /people: геокодер идёт через общую очередь пользователя, запрос без мест в неё не встаёт', async () => {
  const source = await read();
  // assert.ok, а не assert.match: при провале match печатает весь genealogy.js.
  assert.ok(/^const personGeocodeQueue = createKeyedQueue\(\);$/m.test(source), 'очередь одна на модуль, а не на запрос');
  const { before } = postPersonHandler(source);
  const guard = before.search(/d\.birthPlace \|\| d\.deathPlace/);
  const queued = before.indexOf('personGeocodeQueue.run(req.user.id,');
  assert.ok(queued >= 0, 'маршрут не использует очередь с ключом пользователя');
  assert.ok(guard >= 0 && guard < queued, 'без обоих мест в очередь не вставать');
  assert.ok(queued < before.indexOf('geocodeAndUpsertPlace('), 'вызовы геокодера стоят внутри задачи очереди');
});
