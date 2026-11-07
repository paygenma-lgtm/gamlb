import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZES, pageCount, pageWindow, overviewGroups, matchesPath, relationGender, treeSentenceKey, pageRange } from '../src/features/dna/dnaMatchModel.js';

test('число страниц и диапазон показанных записей', () => {
  assert.deepEqual(PAGE_SIZES, [10, 25, 50, 100]);
  assert.equal(pageCount(0, 10), 1);
  assert.equal(pageCount(1, 10), 1);
  assert.equal(pageCount(10, 10), 1);
  assert.equal(pageCount(11, 10), 2);
  assert.equal(pageCount(8939, 10), 894);
  assert.deepEqual(pageRange(0, 10, 30), { from: 1, to: 10 });
  assert.deepEqual(pageRange(20, 10, 25), { from: 21, to: 25 });
  assert.deepEqual(pageRange(0, 10, 0), { from: 0, to: 0 });
});

test('номера страниц: всегда первая и последняя, вокруг текущей окно, пропуски многоточием', () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageWindow(1, 894), [1, 2, 3, '…', 894]);
  assert.deepEqual(pageWindow(5, 894), [1, '…', 4, 5, 6, '…', 894]);
  assert.deepEqual(pageWindow(894, 894), [1, '…', 892, 893, 894]);
  assert.deepEqual(pageWindow(3, 7), [1, 2, 3, 4, '…', 7]);
});

test('три группы обзора из семи групп сервера', () => {
  const groups = { 'parents-children': 2, siblings: 1, close: 4, cousin1: 10, cousin2: 5, distant: 100, other: 3 };
  assert.deepEqual(overviewGroups(groups), { close: 7, extended: 15, distant: 103 });
  assert.deepEqual(overviewGroups({}), { close: 0, extended: 0, distant: 0 });
  assert.deepEqual(overviewGroups(undefined), { close: 0, extended: 0, distant: 0 });
});

test('адрес запроса совпадений: только заданные параметры, всё закодировано', () => {
  const p = '/trees/T/dna/profiles/P/matches';
  assert.equal(matchesPath('T', 'P', {}), p);
  assert.equal(matchesPath('T', 'P', { limit: 10, offset: 0 }), p + '?limit=10&offset=0');
  assert.equal(matchesPath('T', 'P', { limit: 25, offset: 50, q: 'Иван & Ко', sort: 'name', group: 'siblings' }),
    p + '?limit=25&offset=50&q=' + encodeURIComponent('Иван & Ко') + '&sort=name&group=siblings');
  assert.equal(matchesPath('T', 'P', { limit: 10, offset: 0, q: '', sort: 'cm', group: 'all' }), p + '?limit=10&offset=0&sort=cm');
});

test('пол слова родства по ключу: мужской, женский или не определён', () => {
  for (const k of ['rel-son', 'rel-father', 'rel-brother', 'rel-grandfather', 'rel-nephew', 'rel-uncle', 'rel-great-uncle', 'rel-cousin-uncle', 'rel-cousin-nephew', 'rel-great-grandfather', 'rel-great-grandson', 'rel-husband']) {
    assert.equal(relationGender(k), 'm', k);
  }
  for (const k of ['rel-daughter', 'rel-mother', 'rel-sister', 'rel-grandmother', 'rel-niece', 'rel-aunt', 'rel-great-aunt', 'rel-cousin-aunt', 'rel-cousin-niece', 'rel-great-granddaughter', 'rel-wife']) {
    assert.equal(relationGender(k), 'f', k);
  }
  for (const k of ['rel-parent', 'rel-child', 'rel-sibling', 'rel-cousin', 'rel-cousin-3', 'rel-ancestor-4', 'rel-uncle-aunt', 'rel-cousin-1-older-2', 'rel-relative', null, undefined, 'dna-rel-distant']) {
    assert.equal(relationGender(k), null, String(k));
  }
});

test('пол слова родства у единокровных и единоутробных: брат — мужской, сестра — женский, «брат или сестра» не определён', () => {
  for (const side of ['paternal', 'maternal']) {
    assert.equal(relationGender(`rel-half-brother-${side}`), 'm', side);
    assert.equal(relationGender(`rel-half-sister-${side}`), 'f', side);
    assert.equal(relationGender(`rel-half-sibling-${side}`), null, side);
    assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: `rel-half-brother-${side}` }), 'dna-tree-sentence-m');
    assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: `rel-half-sister-${side}` }), 'dna-tree-sentence-f');
    assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: `rel-half-sibling-${side}` }), 'dna-tree-sentence-n');
  }
  for (const k of ['rel-half-brother', 'rel-half-uncle-paternal']) assert.equal(relationGender(k), null, k);
});

test('строка «есть в Вашем дереве»: по полу слова родства, иначе нейтральная; чужие и без ключа — без строки', () => {
  assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: 'rel-son' }), 'dna-tree-sentence-m');
  assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: 'rel-daughter' }), 'dna-tree-sentence-f');
  assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: 'rel-cousin' }), 'dna-tree-sentence-n');
  assert.equal(treeSentenceKey({ in_my_tree: true, relation_word_key: null }), 'dna-tree-sentence-plain');
  assert.equal(treeSentenceKey({ in_my_tree: false, relation_word_key: 'rel-son' }), null);
});
