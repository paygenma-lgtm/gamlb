// POST /trees/:treeId/relationships: связь человека с самим собой — 400,
// дубль активной связи — 409 вместо 500. Без базы: чистые функции с поддельными
// ошибками pg и разбор порядка действий в исходнике маршрута.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { relationshipInputError, isDuplicateRelationshipError } from '../src/relationshipGuard.js';

const A = '3f1c9a52-7e1d-4c8b-9a53-0d6f0f6c1a11';
const B = '8b2e4d10-2a6f-4f0e-8c71-5e9d3b7a2c22';

test('самоссылка отклоняется для каждого типа связи', () => {
  for (const relationType of ['parent', 'spouse', 'child', 'sibling']) {
    assert.equal(relationshipInputError({ fromPersonId: A, toPersonId: A, relationType }), 'SELF_RELATION', relationType);
  }
});

test('самоссылка не обходится регистром букв uuid', () => {
  assert.equal(relationshipInputError({ fromPersonId: A, toPersonId: A.toUpperCase(), relationType: 'spouse' }), 'SELF_RELATION');
});

test('связь двух разных людей допускается', () => {
  assert.equal(relationshipInputError({ fromPersonId: A, toPersonId: B, relationType: 'parent' }), null);
});

test('дубль: 23505 по индексу активных связей', () => {
  const e = Object.assign(new Error('dup'), { code: '23505', constraint: 'relationships_active_uniq' });
  assert.equal(isDuplicateRelationshipError(e), true);
});

test('другие нарушения уникальности и прочие ошибки дублем не считаются', () => {
  assert.equal(isDuplicateRelationshipError(Object.assign(new Error('x'), { code: '23505', constraint: 'person_closure_pkey' })), false);
  assert.equal(isDuplicateRelationshipError(Object.assign(new Error('x'), { code: '23503', constraint: 'relationships_active_uniq' })), false);
  assert.equal(isDuplicateRelationshipError(new Error('x')), false);
  assert.equal(isDuplicateRelationshipError(null), false);
});

test('маршрут: самоссылка проверяется до обращения к БД, дубль даёт 409, остальное идёт дальше', async () => {
  const source = await fs.readFile(fileURLToPath(new URL('../src/genealogy.js', import.meta.url)), 'utf8');
  const start = source.indexOf("router.post('/trees/:treeId/relationships'");
  const route = source.slice(start, source.indexOf("router.delete('/trees/:treeId/relationships/:relationshipId'"));
  const parse = route.indexOf('relationSchema.parse(');
  const selfCheck = route.indexOf('relationshipInputError(');
  const personsCheck = route.indexOf('assertPersonsInTree(');
  assert.ok(parse > 0 && selfCheck > parse && personsCheck > selfCheck, 'самоссылка должна проверяться после разбора и до assertPersonsInTree');
  assert.match(route, /status\(400\)\.json\(\{ error: inputError \}\)/);
  assert.match(route, /isDuplicateRelationshipError\(e\)[\s\S]{0,80}status\(409\)\.json\(\{ error: 'RELATIONSHIP_EXISTS' \}\)/);
  assert.ok(route.lastIndexOf('next(e)') > route.indexOf('isDuplicateRelationshipError(e)'), 'прочие ошибки должны уходить в next(e)');
});
