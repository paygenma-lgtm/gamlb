// Расположение вызовов в коде (проверка по тексту, как в соседних тестах):
//  1) геокодер в PATCH человека вызывается до транзакции, а не внутри неё (соединение пула не держится
//     на 1,1 с троттлинга и сетевой вызов);
//  2) миграции снимают лимит запроса внутри своей транзакции (set local), иначе тяжёлый DDL откатится
//     по statement_timeout 120 с.
//
// Запуск: node --test apps/api/tests/api-resilience-source.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (file) => fs.readFile(new URL('../src/' + file, import.meta.url), 'utf8');

test('PATCH человека: геокодер места захоронения вызывается до withTransaction и только один раз', async () => {
  const source = (await read('genealogy.js')).replace(/\r\n/g, '\n');
  const start = source.indexOf("router.patch('/trees/:treeId/people/:personId'");
  assert.ok(start >= 0, 'маршрут PATCH человека не найден');
  const next = source.indexOf('\nrouter.', start + 10);
  const handler = source.slice(start, next > 0 ? next : undefined);
  const tx = handler.indexOf('withTransaction(');
  assert.ok(tx > 0, 'в маршруте нет withTransaction');
  const calls = handler.match(/geocodeAndUpsertPlace\(/g) || [];
  assert.equal(calls.length, 3, 'ожидаются birth, death, burial');
  // После названия допускается второй аргумент (срок запроса).
  const burial = handler.search(/geocodeAndUpsertPlace\(d\.burialPlace[,)]/);
  assert.ok(burial > 0 && burial < tx, 'геокодирование места захоронения должно стоять до withTransaction');
  assert.ok(!handler.slice(tx).includes('geocodeAndUpsertPlace('), 'внутри транзакции геокодер вызываться не должен');
});

test('PATCH человека: пустое место захоронения очищает место, а геокодер без значения не вызывается', async () => {
  const source = (await read('genealogy.js')).replace(/\r\n/g, '\n');
  assert.match(source, /const burialPlace = d\.burialPlace \? await geocodeAndUpsertPlace\(d\.burialPlace(?:, \{ deadlineAt \})?\) : null;/);
  assert.match(source, /if \(d\.burialPlace !== undefined\) \{/);
});

test('миграция: set local statement_timeout = 0 после begin и до выполнения файла миграции', async () => {
  const source = await read('migrator.js');
  const begin = source.indexOf("await runner.query('begin');");
  const limit = source.indexOf("set local statement_timeout = 0");
  const run = source.indexOf('await runner.query(file.sql);');
  assert.ok(begin > 0 && limit > begin && run > limit, 'порядок: begin, set local, выполнение файла');
  assert.doesNotMatch(source, /set statement_timeout/i, 'сессионный set оставил бы значение у клиента в пуле');
});
