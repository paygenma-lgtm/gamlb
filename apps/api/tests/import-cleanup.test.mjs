// Уборка импорта 17.09: кого оставить и с кем слить ручные записи.
// Решения владельца 10.10.2026; люди — из его дерева.
//
// Запуск: node --test apps/api/tests/import-cleanup.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepSet, matchPairs, yearOf } from '../src/importCleanup.js';

let n = 0;
const link = (type, from, to) => ({ id: `r${(n += 1)}`, from, to, type });
const parent = (from, ...children) => children.map((to) => link('parent', from, to));

// Импорт: Cornelius → Jacob → … → Johann 1939 (+ Alexandra с родителями и
// братом) → Gennadi; Johann → Heinrich Johann; посторонняя ветвь Stobbendorf.
const LINKS = [
  ...parent('cornelius', 'jacob1785'), ...parent('jacob1785', 'johann1939i'),
  link('spouse', 'johann1939i', 'alexandraI'), ...parent('harlampij', 'alexandraI', 'anastas'), ...parent('serafim', 'harlampij'),
  link('spouse', 'anastas', 'anastasWife'), ...parent('anastas', 'anastasSon'),
  ...parent('johann1939i', 'gennadiI'), ...parent('alexandraI', 'gennadiI'),
  ...parent('johannC', 'heinrichJ1787'),
  ...parent('stobbendorf', 'stranger'),
  // Ручная часть владельца
  link('spouse', 'johann3', 'alexandra5'), ...parent('johann3', 'gennadi1'), ...parent('alexandra5', 'gennadi1')
];

test('остаются потомки Cornelius и Johann, их супруги, предки и братья супругов', () => {
  const keep = keepSet(['cornelius', 'johannC'], LINKS);
  for (const id of ['cornelius', 'jacob1785', 'johann1939i', 'alexandraI', 'gennadiI', 'johannC', 'heinrichJ1787']) assert.ok(keep.has(id), id);
  for (const id of ['harlampij', 'serafim', 'anastas']) assert.ok(keep.has(id), `${id} — предок или брат супруги`);
  assert.ok(!keep.has('anastasWife') && !keep.has('anastasSon'), 'семья брата супруги не остаётся');
  assert.ok(!keep.has('stobbendorf') && !keep.has('stranger'), 'посторонняя ветвь убирается');
});

const P = (id, inImport, given, surname, born = null) => ({ id, number: 0, inImport, given, surname, born });
const PEOPLE = [
  P('gennadi1', false, 'Gennadi', 'Martens', '27.08.1966'), P('johann3', false, 'Johann', 'Martens', '12.05.1939'),
  P('alexandra5', false, 'Alexandra', 'Manachos', '25.08.1939'),
  P('gennadiI', true, 'Gennadi', 'Martens', '27 AUG 1966'), P('johann1939i', true, 'Johann Peter', 'Martens', '12 MAY 1939'),
  P('alexandraI', true, 'Alexandra', 'Manachos'), P('cornelius', true, 'Cornelius', 'Martens', '1764'),
  P('jacob1785', true, 'Jacob Cornelius', 'Martens', 'ABT 1785'), P('harlampij', true, 'Harlampij', 'Manachos'),
  P('serafim', true, 'Serafim', 'Manachos'), P('anastas', true, 'Anastas', 'Manachos'), P('johannC', true, 'Johann', 'Martens'),
  P('heinrichJ1787', true, 'Heinrich Johann', 'Martens', 'ABT 1787')
];

test('ручные записи сопоставляются с копиями: по имени и году, затем по связям', () => {
  const keep = keepSet(['cornelius', 'johannC'], LINKS);
  const { pairs, unresolved } = matchPairs(PEOPLE, LINKS, keep);
  assert.equal(pairs.get('gennadi1'), 'gennadiI');
  assert.equal(pairs.get('johann3'), 'johann1939i', 'Johann 1939 — по году, хотя в импорте «Johann Peter»');
  assert.equal(pairs.get('alexandra5'), 'alexandraI', 'Alexandra — по связи с мужем: в импорте у неё нет года');
  assert.deepEqual(unresolved, []);
});

test('Johann без года и без связи с сопоставленными не сливается наугад', () => {
  const people = [...PEOPLE, P('johann23', false, 'Johann', 'Martens')];
  const { pairs, unresolved } = matchPairs(people, LINKS, keepSet(['cornelius', 'johannC'], LINKS));
  assert.ok(!pairs.has('johann23'));
  assert.ok(unresolved.includes('johann23'));
});

test('год из любой записи даты', () => {
  assert.equal(yearOf('12.05.1939'), '1939');
  assert.equal(yearOf('ABT 1785'), '1785');
  assert.equal(yearOf(null), null);
});
