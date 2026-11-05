import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationKeyFromPath } from '../src/treeTools.js';

// Родство до десятого колена. Путь: `u` шагов вверх до общего предка, затем `d` шагов вниз.
// sexes — пол каждого узла пути ('m' | 'f' | 'n'), длина на единицу больше пути.
const SEX = { m: 'male', f: 'female', n: null };
const path = (u, d) => [...Array(u).fill('up'), ...Array(d).fill('down')];
const key = (u, d, last) => relationKeyFromPath(path(u, d), [...('m'.repeat(u + d) + last)].map(c => SEX[c]));

test('прадеды и правнуки называются по полу, дальние предки и потомки — по числу колен', () => {
  assert.equal(key(3, 0, 'm'), 'rel-great-grandfather');
  assert.equal(key(3, 0, 'f'), 'rel-great-grandmother');
  assert.equal(key(3, 0, 'n'), 'rel-great-grandparent');
  assert.equal(key(0, 3, 'm'), 'rel-great-grandson');
  assert.equal(key(0, 3, 'f'), 'rel-great-granddaughter');
  assert.equal(key(0, 3, 'n'), 'rel-great-grandchild');
  assert.equal(key(4, 0, 'm'), 'rel-ancestor-4');
  assert.equal(key(10, 0, 'f'), 'rel-ancestor-10');
  assert.equal(key(0, 4, 'm'), 'rel-descendant-4');
  assert.equal(key(0, 10, 'f'), 'rel-descendant-10');
});

test('линия братьев и сестёр: двоюродный дед, внучатый племянник и дальше по числу поколений', () => {
  assert.equal(key(3, 1, 'm'), 'rel-great-uncle');
  assert.equal(key(3, 1, 'f'), 'rel-great-aunt');
  assert.equal(key(3, 1, 'n'), 'rel-great-uncle-aunt');
  assert.equal(key(1, 3, 'm'), 'rel-great-nephew');
  assert.equal(key(1, 3, 'f'), 'rel-great-niece');
  assert.equal(key(1, 3, 'n'), 'rel-great-nephew-niece');
  assert.equal(key(4, 1, 'm'), 'rel-uncle-gen-3');
  assert.equal(key(1, 4, 'f'), 'rel-nephew-gen-3');
  assert.equal(key(10, 1, 'm'), 'rel-uncle-gen-9');
});

test('двоюродные, троюродные и дальше: n-юродный, на k поколений старше или младше', () => {
  assert.equal(key(2, 2, 'm'), 'rel-cousin');
  assert.equal(key(3, 3, 'm'), 'rel-second-cousin');
  assert.equal(key(4, 4, 'm'), 'rel-cousin-3');
  assert.equal(key(10, 10, 'f'), 'rel-cousin-9');
  assert.equal(key(3, 2, 'm'), 'rel-cousin-uncle');
  assert.equal(key(3, 2, 'f'), 'rel-cousin-aunt');
  assert.equal(key(3, 2, 'n'), 'rel-cousin-uncle-aunt');
  assert.equal(key(2, 3, 'm'), 'rel-cousin-nephew');
  assert.equal(key(2, 3, 'f'), 'rel-cousin-niece');
  assert.equal(key(2, 3, 'n'), 'rel-cousin-nephew-niece');
  // остальные: n = min(u, d) - 1, k = |u - d|
  assert.equal(key(4, 2, 'm'), 'rel-cousin-1-older-2');
  assert.equal(key(2, 4, 'm'), 'rel-cousin-1-younger-2');
  assert.equal(key(4, 3, 'm'), 'rel-cousin-2-older-1');
  assert.equal(key(3, 4, 'm'), 'rel-cousin-2-younger-1');
  assert.equal(key(10, 2, 'm'), 'rel-cousin-1-older-8');
});

test('глубже десяти колен — просто «родственник»', () => {
  assert.equal(key(11, 0, 'm'), 'rel-relative');
  assert.equal(key(0, 11, 'm'), 'rel-relative');
  assert.equal(key(11, 11, 'm'), 'rel-relative');
  assert.equal(key(2, 11, 'm'), 'rel-relative');
});

test('шаги не по порядку «вверх, затем вниз» — не родство по общему предку', () => {
  // общий ребёнок двух людей — не брат и не сестра
  assert.equal(relationKeyFromPath(['down', 'up'], ['male', 'male', 'female']), 'rel-relative');
  assert.equal(relationKeyFromPath(['up', 'down', 'up', 'down'], ['male', 'male', 'male', 'male', 'male']), 'rel-relative');
});

test('любой путь до десяти колен даёт ключ, а не пустоту', () => {
  for (let u = 0; u <= 10; u++) for (let d = 0; d <= 10; d++) {
    if (u + d === 0) continue;
    for (const last of ['m', 'f', 'n']) {
      const k = key(u, d, last);
      assert.match(k, /^rel-[a-z0-9-]+$/, `(${u},${d},${last})`);
    }
  }
});
