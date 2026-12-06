// Отклонённая триггером связь (цикл предков) — ошибка ввода, а не сбой сервера
// (дефект D11), а пути записи в семьи начинаются с блокировки дерева.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { isRelationshipCycleError } from '../src/relationshipGuard.js';

const source = (file) => fs.readFile(new URL(file, import.meta.url), 'utf8');

function routeBody(text, signature) {
  const start = text.indexOf(signature);
  assert.notEqual(start, -1, signature);
  return text.slice(start, text.indexOf('\nrouter.', start + signature.length));
}

test('isRelationshipCycleError узнаёт оба отказа триггера замыкания', () => {
  assert.equal(isRelationshipCycleError({ code: 'P0001', message: 'cycle: person a is already an ancestor of a partner in family f' }), true);
  assert.equal(isRelationshipCycleError({ code: 'P0001', message: 'person a cannot be both partner and child in family f' }), true);
});

test('isRelationshipCycleError не принимает чужие ошибки', () => {
  assert.equal(isRelationshipCycleError({ code: 'P0001', message: 'другое исключение' }), false);
  assert.equal(isRelationshipCycleError({ code: '23505', message: 'cycle: похоже' }), false);
  assert.equal(isRelationshipCycleError(new Error('cycle: без кода')), false);
  assert.equal(isRelationshipCycleError(null), false);
});

test('POST связи и импорт GEDCOM отвечают 409 RELATIONSHIP_CYCLE', async () => {
  const text = await source('../src/genealogy.js');
  for (const signature of ["router.post('/trees/:treeId/relationships',", "router.post('/trees/:treeId/import/gedcom',"]) {
    assert.match(routeBody(text, signature),
      /if \(isRelationshipCycleError\(e\)\) return res\.status\(409\)\.json\(\{ error: 'RELATIONSHIP_CYCLE' \}\);/, signature);
  }
});

test('транзакции, меняющие семьи, берут блокировку дерева', async () => {
  const text = await source('../src/genealogy.js');
  for (const signature of [
    "router.delete('/trees/:treeId/people/:personId',",
    "router.post('/trees/:treeId/relationships',",
    "router.delete('/trees/:treeId/relationships/:relationshipId',"
  ]) {
    assert.match(routeBody(text, signature),
      /withTransaction\(async \(c\) => \{\s+await lockTreeGraph\(c, treeId\(req\)\);/, signature);
  }
  // В импорте — после проверки тарифа: порядок «пользователь → дерево» везде один.
  assert.match(routeBody(text, "router.post('/trees/:treeId/import/gedcom',"),
    /await assertPlanLimit\(c, req\.user\.id, 'persons', parsed\.people\.length\);\s+await lockTreeGraph\(c, treeId\(req\)\);/);

  assert.match(await source('../scripts/import-grandma.mjs'), /query\('begin'\);\s+await lockTreeGraph\(client, /);
  assert.match(await source('../scripts/import-cleanup.mjs'),
    /const stampOfCleanup = await withTransaction\(async \(c\) => \{\s+await lockTreeGraph\(c, treeId\);/);
});

test('локальный прогон test:copy и CI включают тест замыкания', async () => {
  assert.match(JSON.parse(await source('../../../package.json')).scripts['test:copy'],
    / tests\/db\/family-closure-consistency\.test\.mjs /);
  assert.match(await source('../../../.github/workflows/ci.yml'), /apps\/api\/tests\/db\/family-closure-consistency\.test\.mjs/);
});
