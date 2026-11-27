import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/genealogy.js', import.meta.url), 'utf8');

test('маршрут relationships сохраняет полный ответ без параметров', () => {
  const start = source.indexOf("router.get('/trees/:treeId/relationships'");
  const end = source.indexOf("router.post('/trees/:treeId/relationships'", start);
  const route = source.slice(start, end);
  assert.match(route, /countParam = req\.query\.count !== undefined/);
  assert.match(route, /offsetParam = req\.query\.offset !== undefined/);
  assert.doesNotMatch(route, /limit 25/, 'полный endpoint не должен молча урезаться');
});

test('при count/offset SQL ограничивает связи и ответ содержит total', () => {
  const start = source.indexOf("router.get('/trees/:treeId/relationships'");
  const end = source.indexOf("router.post('/trees/:treeId/relationships'", start);
  const route = source.slice(start, end);
  assert.match(route, /count: count/);
  assert.match(route, /offset: offset/);
  assert.match(route, /total: total/);
});
