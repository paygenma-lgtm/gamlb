// Группы родства и вердикт сравнения «дерево / ДНК» (раздел ДНК). Чистая логика из dnaModel.js.
// Запуск: node --test apps/web/tests/dna-relation-groups.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELATION_GROUPS, relationGroupOfKey, matchGroup, groupMatches, compareVerdict } from '../src/features/dna/dnaModel.js';

test('ключи дерева: родители и дети, братья и сёстры, близкие, двоюродные, троюродные, дальние', () => {
  for (const k of ['rel-father', 'rel-mother', 'rel-parent', 'rel-son', 'rel-daughter', 'rel-child']) assert.equal(relationGroupOfKey(k), 'parents-children');
  for (const k of ['rel-brother', 'rel-sister', 'rel-sibling']) assert.equal(relationGroupOfKey(k), 'siblings');
  for (const k of ['rel-grandfather', 'rel-grandmother', 'rel-grandson', 'rel-granddaughter', 'rel-nephew', 'rel-niece', 'rel-uncle', 'rel-aunt', 'rel-nephew-niece', 'rel-uncle-aunt', 'rel-grandparent', 'rel-grandchild']) assert.equal(relationGroupOfKey(k), 'close');
  assert.equal(relationGroupOfKey('rel-cousin'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-second-cousin'), 'cousin2');
  for (const k of ['rel-ancestor', 'rel-descendant', 'rel-relative']) assert.equal(relationGroupOfKey(k), 'distant');
  for (const k of ['rel-husband', 'rel-wife', 'rel-spouse']) assert.equal(relationGroupOfKey(k), 'other');
});

test('ключи ДНК: все восемь групп по сантиморганам', () => {
  assert.equal(relationGroupOfKey('dna-rel-parent-child'), 'parents-children');
  assert.equal(relationGroupOfKey('dna-rel-sibling'), 'siblings');
  assert.equal(relationGroupOfKey('dna-rel-close'), 'close');
  assert.equal(relationGroupOfKey('dna-rel-first-cousin'), 'cousin1');
  assert.equal(relationGroupOfKey('dna-rel-second-cousin'), 'cousin2');
  for (const k of ['dna-rel-third-cousin', 'dna-rel-distant', 'dna-rel-remote']) assert.equal(relationGroupOfKey(k), 'distant');
});

test('неизвестный или пустой ключ — null', () => {
  for (const k of [null, undefined, '', 'something', 'dna-rel-unknown']) assert.equal(relationGroupOfKey(k), null);
});

test('совпадение с человеком из дерева берёт родство по дереву, остальные — по ДНК, без ключа — «other»', () => {
  assert.equal(matchGroup({ in_my_tree: true, relation_word_key: 'rel-cousin', relationship_key: 'dna-rel-distant' }), 'cousin1');
  assert.equal(matchGroup({ in_my_tree: false, relation_word_key: 'rel-cousin', relationship_key: 'dna-rel-distant' }), 'distant');
  assert.equal(matchGroup({ is_auto: false, estimated_relationship: 'мамин брат' }), 'other');
});

test('группировка: порядок групп фиксирован, пустые скрыты, порядок внутри группы — как в переданном списке', () => {
  const groups = groupMatches([
    { id: 1, relationship_key: 'dna-rel-distant', shared_cm: 40 },
    { id: 3, relationship_key: 'dna-rel-first-cousin', shared_cm: 900 },
    { id: 2, relationship_key: 'dna-rel-first-cousin', shared_cm: 700 },
    { id: 4 }
  ]);
  assert.deepEqual(groups.map(g => g.group), ['cousin1', 'distant', 'other']);
  assert.deepEqual(groups[0].items.map(m => m.id), [3, 2]);
  assert.deepEqual(RELATION_GROUPS, ['parents-children', 'siblings', 'close', 'cousin1', 'cousin2', 'distant', 'other']);
  assert.deepEqual(groupMatches([]), []);
});

test('единокровные и единоутробные: группа «братья и сёстры», вердикт согласуется с ДНК как у обычного брата', () => {
  for (const side of ['paternal', 'maternal']) {
    for (const word of ['brother', 'sister', 'sibling']) {
      const key = `rel-half-${word}-${side}`;
      assert.equal(relationGroupOfKey(key), 'siblings', key);
      assert.equal(matchGroup({ in_my_tree: true, relation_word_key: key, relationship_key: 'dna-rel-close' }), 'siblings', key);
      assert.equal(compareVerdict({ treeRelationKey: key, dnaRelationKey: 'dna-rel-sibling' }), 'agree', key);
      assert.equal(compareVerdict({ treeRelationKey: key, dnaRelationKey: 'dna-rel-close' }), 'agree', key);
      assert.equal(compareVerdict({ treeRelationKey: key, dnaRelationKey: 'dna-rel-distant' }), 'disagree', key);
      assert.equal(compareVerdict({ treeRelationKey: key, dnaRelationKey: null }), 'unknown', key);
    }
  }
});

test('вердикт: один человек в двух наборах', () => {
  assert.equal(compareVerdict({ samePerson: true, treeRelationKey: null, dnaRelationKey: 'dna-rel-parent-child' }), 'same-person');
});

test('вердикт: совпадает, когда группа дерева равна группе ДНК', () => {
  assert.equal(compareVerdict({ treeRelationKey: 'rel-brother', dnaRelationKey: 'dna-rel-sibling' }), 'agree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-father', dnaRelationKey: 'dna-rel-parent-child' }), 'agree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-cousin', dnaRelationKey: 'dna-rel-first-cousin' }), 'agree');
});

test('вердикт: соседние группы двоюродных, троюродных и дальних перекрываются по cM и считаются согласованными', () => {
  assert.equal(compareVerdict({ treeRelationKey: 'rel-second-cousin', dnaRelationKey: 'dna-rel-first-cousin' }), 'agree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-second-cousin', dnaRelationKey: 'dna-rel-distant' }), 'agree');
});

test('вердикт: брат или сестра по дереву (в том числе единокровные) согласуется с группой «близкие» по ДНК', () => {
  assert.equal(compareVerdict({ treeRelationKey: 'rel-brother', dnaRelationKey: 'dna-rel-close' }), 'agree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-sister', dnaRelationKey: 'dna-rel-close' }), 'agree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-uncle', dnaRelationKey: 'dna-rel-sibling' }), 'disagree');
});

test('вердикт: не совпадает при расхождении далёких групп и близких степеней', () => {
  assert.equal(compareVerdict({ treeRelationKey: 'rel-cousin', dnaRelationKey: 'dna-rel-sibling' }), 'disagree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-brother', dnaRelationKey: 'dna-rel-distant' }), 'disagree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-father', dnaRelationKey: 'dna-rel-sibling' }), 'disagree');
  assert.equal(compareVerdict({ treeRelationKey: 'rel-cousin', dnaRelationKey: 'dna-rel-distant' }), 'disagree');
});

test('вердикт: нельзя оценить без родства по дереву, для супругов и дальней родни без степени', () => {
  for (const tree of [null, undefined, 'rel-husband', 'rel-wife', 'rel-ancestor', 'rel-relative']) {
    assert.equal(compareVerdict({ treeRelationKey: tree, dnaRelationKey: 'dna-rel-sibling' }), 'unknown');
  }
  assert.equal(compareVerdict({ treeRelationKey: 'rel-brother', dnaRelationKey: null }), 'unknown');
});
