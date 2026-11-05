import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationKeyFromPath } from '../src/treeTools.js';

// kinds — шаги пути от `from` к `to`; sexes — пол каждого узла пути, включая `from` и `to`
// (длина на единицу больше). 'm' = male, 'f' = female, null = не указан.
const SEX = { m: 'male', f: 'female', n: null };
const key = (kinds, sexCodes) => relationKeyFromPath(kinds, [...sexCodes].map(c => SEX[c]));

test('пустой путь и один шаг через супруга', () => {
  assert.equal(key([], 'm'), null);
  assert.equal(key(['spouse'], 'mf'), 'rel-wife');
  assert.equal(key(['spouse'], 'fm'), 'rel-husband');
  assert.equal(key(['spouse'], 'mn'), 'rel-spouse');
});

test('кровное родство без шагов через супруга остаётся как раньше', () => {
  assert.equal(key(['up'], 'mm'), 'rel-father');
  assert.equal(key(['up'], 'mf'), 'rel-mother');
  assert.equal(key(['up'], 'mn'), 'rel-parent');
  assert.equal(key(['down'], 'mm'), 'rel-son');
  assert.equal(key(['down'], 'mf'), 'rel-daughter');
  assert.equal(key(['up', 'down'], 'mmm'), 'rel-brother');
  assert.equal(key(['up', 'down'], 'mmf'), 'rel-sister');
  assert.equal(key(['up', 'up'], 'mmm'), 'rel-grandfather');
  assert.equal(key(['down', 'down'], 'mmf'), 'rel-granddaughter');
  assert.equal(key(['up', 'down', 'down'], 'mmmm'), 'rel-nephew');
  assert.equal(key(['up', 'up', 'down'], 'mmmf'), 'rel-aunt');
  assert.equal(key(['up', 'up', 'down', 'down'], 'mmmmm'), 'rel-cousin');
  assert.equal(key(['up', 'up', 'up', 'down', 'down', 'down'], 'mmmmmmm'), 'rel-second-cousin');
  assert.equal(key(['up', 'up', 'up'], 'mmmm'), 'rel-great-grandfather');
  assert.equal(key(['down', 'down', 'down'], 'mmmm'), 'rel-great-grandson');
});

test('родитель через супруга и ребёнок через супруга остаются кровными словами (дерево бывает неполным)', () => {
  assert.equal(key(['up', 'spouse'], 'mmf'), 'rel-mother');
  assert.equal(key(['up', 'spouse'], 'mfm'), 'rel-father');
  assert.equal(key(['spouse', 'down'], 'fmm'), 'rel-son');
  assert.equal(key(['spouse', 'down'], 'mff'), 'rel-daughter');
});

test('муж дочери — зять, жена сына — сноха (по полу `to`)', () => {
  assert.equal(key(['down', 'spouse'], 'mfm'), 'rel-son-in-law');
  assert.equal(key(['down', 'spouse'], 'mmf'), 'rel-daughter-in-law');
  assert.equal(key(['down', 'spouse'], 'mmn'), 'rel-relative');
});

test('родители супруга: тесть, тёща, свёкор, свекровь (по полу супруга и `to`)', () => {
  assert.equal(key(['spouse', 'up'], 'mfm'), 'rel-wifes-father');
  assert.equal(key(['spouse', 'up'], 'mff'), 'rel-wifes-mother');
  assert.equal(key(['spouse', 'up'], 'fmm'), 'rel-husbands-father');
  assert.equal(key(['spouse', 'up'], 'fmf'), 'rel-husbands-mother');
  assert.equal(key(['spouse', 'up'], 'mnm'), 'rel-relative');
  assert.equal(key(['spouse', 'up'], 'mfn'), 'rel-relative');
});

test('брат и сестра супруга: шурин, свояченица, деверь, золовка', () => {
  assert.equal(key(['spouse', 'up', 'down'], 'mfmm'), 'rel-wifes-brother');
  assert.equal(key(['spouse', 'up', 'down'], 'mfmf'), 'rel-wifes-sister');
  assert.equal(key(['spouse', 'up', 'down'], 'fmmm'), 'rel-husbands-brother');
  assert.equal(key(['spouse', 'up', 'down'], 'fmmf'), 'rel-husbands-sister');
  assert.equal(key(['spouse', 'up', 'down'], 'mnmm'), 'rel-relative');
  assert.equal(key(['spouse', 'up', 'down'], 'mfmn'), 'rel-relative');
});

test('жена брата — невестка, муж сестры — зять сестры (по полу `to`)', () => {
  assert.equal(key(['up', 'down', 'spouse'], 'mmmf'), 'rel-brothers-wife');
  assert.equal(key(['up', 'down', 'spouse'], 'fmfm'), 'rel-sisters-husband');
  assert.equal(key(['up', 'down', 'spouse'], 'mmmn'), 'rel-relative');
});

test('остальные пути через супруга — общее «Родственник», без кровных слов', () => {
  assert.equal(key(['spouse', 'spouse'], 'mfm'), 'rel-relative');
  assert.equal(key(['down', 'down', 'spouse'], 'mmmf'), 'rel-relative');
  assert.equal(key(['spouse', 'down', 'down'], 'fmmm'), 'rel-relative');
  assert.equal(key(['up', 'spouse', 'down'], 'mmfm'), 'rel-relative');
  assert.equal(key(['down', 'spouse', 'up'], 'mmfm'), 'rel-relative');
  assert.equal(key(['spouse', 'up', 'up'], 'mfmm'), 'rel-relative');
  assert.equal(key(['up', 'up', 'down', 'spouse'], 'mmmmf'), 'rel-relative');
});

test('случай владельца: отец мужа, невестка, жена мужа', () => {
  // отец → сын → жена сына
  assert.equal(key(['down', 'spouse'], 'mmf'), 'rel-daughter-in-law');
  // жена → муж → отец мужа (по полу мужа)
  assert.equal(key(['spouse', 'up'], 'fmm'), 'rel-husbands-father');
});

// --- перебор всех путей длиной 1..5 ---
// Прежняя формула (до правки): счётчики up/down/spouse без учёта порядка.
function legacyKey(kinds, toSex) {
  const up = kinds.filter(k => k === 'up').length, down = kinds.filter(k => k === 'down').length, spouse = kinds.filter(k => k === 'spouse').length;
  const pick = (m, f, n) => (toSex === 'male' ? m : toSex === 'female' ? f : n);
  if (spouse === 1 && up === 0 && down === 0) return pick('rel-husband', 'rel-wife', 'rel-spouse');
  if (up === 1 && down === 0) return pick('rel-father', 'rel-mother', 'rel-parent');
  if (up === 0 && down === 1) return pick('rel-son', 'rel-daughter', 'rel-child');
  if (up === 1 && down === 1) return pick('rel-brother', 'rel-sister', 'rel-sibling');
  if (up === 2 && down === 0) return pick('rel-grandfather', 'rel-grandmother', 'rel-grandparent');
  if (up === 0 && down === 2) return pick('rel-grandson', 'rel-granddaughter', 'rel-grandchild');
  if (up === 1 && down === 2) return pick('rel-nephew', 'rel-niece', 'rel-nephew-niece');
  if (up === 2 && down === 1) return pick('rel-uncle', 'rel-aunt', 'rel-uncle-aunt');
  if (up === 2 && down === 2) return 'rel-cousin';
  if (up === 3 && down === 3) return 'rel-second-cousin';
  if (up >= 3 && down === 0) return 'rel-ancestor';
  if (up === 0 && down >= 3) return 'rel-descendant';
  return 'rel-relative';
}
function* sequences(maxLen) {
  const kinds = ['up', 'down', 'spouse'];
  let level = [[]];
  for (let n = 1; n <= maxLen; n++) {
    level = level.flatMap(prefix => kinds.map(k => [...prefix, k]));
    yield* level;
  }
}
const KEPT_WITH_SPOUSE = new Set(['spouse', 'up>spouse', 'spouse>down']);
const NEW_WORD_SHAPES = new Set(['down>spouse', 'spouse>up', 'spouse>up>down', 'up>down>spouse']);

test('перебор 363 путей: без супруга всё как раньше, со супругом слова дают только известные шаблоны', () => {
  let total = 0, plain = 0, withSpouse = 0;
  for (const kinds of sequences(5)) {
    total++;
    const shape = kinds.join('>');
    for (const toSex of ['male', 'female', null]) {
      // все узлы одного пола `toSex`: для шаблонов, где важен пол супруга, достаточно проверки ниже
      const sexes = Array(kinds.length + 1).fill(toSex);
      const result = relationKeyFromPath(kinds, sexes);
      assert.ok(typeof result === 'string' && result.startsWith('rel-'), shape);
      if (!kinds.includes('spouse')) {
        const ups = kinds.filter(k => k === 'up').length;
        const ordered = kinds.every((k, i) => (i < ups ? k === 'up' : k === 'down'));
        const old = legacyKey(kinds, toSex);
        if (!ordered) {
          // общий ребёнок и прочие пути не по предку: раньше счётчики давали ложное кровное слово
          assert.equal(result, 'rel-relative', 'не по общему предку: ' + shape);
        } else if (old !== 'rel-relative' && old !== 'rel-ancestor' && old !== 'rel-descendant') {
          assert.equal(result, old, 'без супруга, как раньше: ' + shape);
        }
      } else if (KEPT_WITH_SPOUSE.has(shape)) {
        assert.equal(result, legacyKey(kinds, toSex), 'оставлено как раньше: ' + shape);
      } else if (!NEW_WORD_SHAPES.has(shape)) {
        assert.equal(result, 'rel-relative', 'прочие пути со супругом: ' + shape);
      }
    }
    if (kinds.includes('spouse')) withSpouse++; else plain++;
  }
  assert.equal(total, 363);
  assert.equal(plain, 62);
  assert.equal(withSpouse, 301);
});

test('порядок шагов важен: отец и тесть не путаются', () => {
  assert.equal(key(['up', 'spouse'], 'mfm'), 'rel-father');
  assert.equal(key(['spouse', 'up'], 'mfm'), 'rel-wifes-father');
});
