import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationKeyFromPath } from '../src/treeTools.js';
import { relationWordEntries } from '../../web/src/relationWords.js';

// Каждый ключ rel-*, который выдаёт relationKeyFromPath для кровного пути до десяти колен,
// должен иметь подпись на немецком, английском и русском. Ключи, которые были и раньше,
// лежат прямо в i18n.jsx (их проверяет relation-words-i18n.test.mjs), остальные собирает relationWords.js.
const LEGACY = new Set([
  'rel-father', 'rel-mother', 'rel-parent', 'rel-son', 'rel-daughter', 'rel-child', 'rel-brother', 'rel-sister', 'rel-sibling',
  'rel-grandfather', 'rel-grandmother', 'rel-grandparent', 'rel-grandson', 'rel-granddaughter', 'rel-grandchild',
  'rel-nephew', 'rel-niece', 'rel-nephew-niece', 'rel-uncle', 'rel-aunt', 'rel-uncle-aunt',
  'rel-cousin', 'rel-second-cousin', 'rel-relative'
]);
const SEX = { m: 'male', f: 'female', n: null };

test('все ключи кровного родства до десяти колен имеют подпись на трёх языках', () => {
  const entries = { de: relationWordEntries('de'), en: relationWordEntries('en'), ru: relationWordEntries('ru') };
  const seen = new Set();
  for (let u = 0; u <= 10; u++) for (let d = 0; d <= 10; d++) {
    if (u + d === 0) continue;
    const kinds = [...Array(u).fill('up'), ...Array(d).fill('down')];
    for (const last of ['m', 'f', 'n']) {
      seen.add(relationKeyFromPath(kinds, [...('m'.repeat(u + d) + last)].map(c => SEX[c])));
    }
  }
  assert.ok(seen.size > 100, 'ожидалось больше ста разных ключей, получено ' + seen.size);
  for (const k of seen) {
    if (LEGACY.has(k)) continue;
    for (const lang of ['de', 'en', 'ru']) {
      assert.ok(typeof entries[lang][k] === 'string' && entries[lang][k].length > 2, `нет подписи ${lang}: ${k}`);
    }
  }
});

test('шесть ключей единокровных и единоутробных имеют подпись на трёх языках', () => {
  const entries = { de: relationWordEntries('de'), en: relationWordEntries('en'), ru: relationWordEntries('ru') };
  const seen = new Set();
  for (const half of ['paternal', 'maternal']) for (const last of ['m', 'f', 'n']) seen.add(relationKeyFromPath(['up', 'down'], ['male', 'male', SEX[last]], half));
  assert.equal(seen.size, 6);
  for (const k of seen) {
    assert.match(k, /^rel-half-(brother|sister|sibling)-(paternal|maternal)$/);
    for (const lang of ['de', 'en', 'ru']) assert.ok(typeof entries[lang][k] === 'string' && entries[lang][k].length > 2, `нет подписи ${lang}: ${k}`);
  }
});

test('подписи не повторяют сам ключ и не пустые; русские n-юродные названы правильно', () => {
  const ru = relationWordEntries('ru');
  const en = relationWordEntries('en');
  const de = relationWordEntries('de');
  assert.equal(ru['rel-cousin-3'], 'Четвероюродный родственник');
  assert.equal(ru['rel-cousin-9'], 'Десятиюродный родственник');
  assert.equal(en['rel-cousin-3'], '3rd cousin');
  assert.equal(en['rel-cousin-4'], '4th cousin');
  assert.equal(de['rel-cousin-3'], 'Cousin 3. Grades');
  assert.equal(ru['rel-cousin-1-older-2'], 'Двоюродный родственник, старше на 2 поколения');
  assert.equal(ru['rel-cousin-2-younger-1'], 'Троюродный родственник, младше на 1 поколение');
  assert.equal(ru['rel-ancestor-5'], 'Предок в 5-м колене');
  assert.equal(ru['rel-great-grandfather'], 'Прадед');
  assert.equal(ru['rel-great-uncle'], 'Двоюродный дед');
  for (const lang of ['de', 'en', 'ru']) {
    for (const [k, v] of Object.entries(relationWordEntries(lang))) {
      assert.notEqual(v, k);
      assert.ok(!/undefined|NaN|\[object/.test(v), `${lang} ${k}: ${v}`);
    }
  }
});
