// Ползунок 2–5: предки по обеим линиям, как у MyHeritage (решение владельца
// 10.10.2026, вариант «1б»; отменяет «подъём только по отцам» от 03.10).
//
// Образец — снимки владельца с его дерева на MyHeritage 04.10
// (`docs/GAMLB-myheritage-drevo_10.10.2026.md`, раздел 12а):
//   - снимок 4, Gennadi, положение 2: родители отца (Peter + Helene) и
//     родители матери (Harampij + Natalia Manachos); братья родителей с обеих
//     сторон (Johann 1935, Jacob, Heinrich; Anastas) без супругов; братья
//     выбранного — с супругами и детьми; дети выбранного — с супругами,
//     внуки;
//   - снимок 14, положение 3: прадеды по всем линиям; братья и сёстры деда не
//     показаны, братья родителей — да;
//   - снимок 16, положение 5+: предки супруга выбранного не показаны.
// Галочки двоюродной родни нет (решение «4б»). Положение 1 не меняется.
//
// Люди — те же, что в дереве владельца.
//
// Запуск: node --test apps/web-tree/tests/generations-both-lines.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-both-lines-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/visibility.ts', import.meta.url), 'utf8');
writeFileSync(
  join(outDir, 'visibility.js'),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);
const { visiblePersonIds } = await import(`file://${join(outDir, 'visibility.js')}`);

const SEX = {
  // прадеды
  heinrich1880: 'male', susanna1880: 'female', siemens: 'male', voth: 'female', serafim: 'male', anastasia: 'female',
  // брат деда Peter — на положениях 2–5 не показывается
  jacob1915: 'male',
  // деды
  peter1911: 'male', helene: 'female', harampij: 'male', natalia: 'female',
  // братья родителей и их семьи
  johann1935: 'male', jacob1937: 'male', heinrich1941: 'male', heinrichWife: 'female', heinrichSon: 'male',
  anastas: 'male',
  // родители
  johann1939: 'male', alexandra: 'female',
  // братья выбранного и их семьи
  peter1961: 'male', peterWife: 'female', peterSon: 'male', peterGrandson: 'male', peterGreat: 'male',
  johann1964: 'male', swetlana: 'female',
  // выбранный, его жена и её родители
  gennadi: 'male', elena: 'female', juri: 'male',
  // дети, внуки, правнуки
  ilja: 'male', taisia: 'female', dennis: 'male', viktoria: 'female', evelyn: 'female',
  iljaSon: 'male', iljaSonWife: 'female', iljaGrandson: 'male'
};
const PEOPLE = Object.entries(SEX).map(([id, sex]) => ({ id, sex }));

const parent = (from, ...children) => children.map((to) => ['parent', from, to]);
const REL = [
  ...parent('heinrich1880', 'peter1911', 'jacob1915'), ...parent('susanna1880', 'peter1911', 'jacob1915'), ['spouse', 'heinrich1880', 'susanna1880'],
  ...parent('siemens', 'helene'), ...parent('voth', 'helene'), ['spouse', 'siemens', 'voth'],
  ...parent('serafim', 'harampij'), ...parent('anastasia', 'natalia'),
  ...parent('peter1911', 'johann1935', 'jacob1937', 'johann1939', 'heinrich1941'),
  ...parent('helene', 'johann1935', 'jacob1937', 'johann1939', 'heinrich1941'), ['spouse', 'peter1911', 'helene'],
  ...parent('harampij', 'alexandra', 'anastas'), ...parent('natalia', 'alexandra', 'anastas'), ['spouse', 'harampij', 'natalia'],
  ['spouse', 'heinrich1941', 'heinrichWife'], ...parent('heinrich1941', 'heinrichSon'),
  ...parent('johann1939', 'peter1961', 'gennadi', 'johann1964'), ...parent('alexandra', 'peter1961', 'gennadi', 'johann1964'),
  ['spouse', 'johann1939', 'alexandra'],
  ['spouse', 'peter1961', 'peterWife'], ...parent('peter1961', 'peterSon'), ...parent('peterSon', 'peterGrandson'), ...parent('peterGrandson', 'peterGreat'),
  ['spouse', 'johann1964', 'swetlana'],
  ['spouse', 'gennadi', 'elena'], ...parent('juri', 'elena'),
  ...parent('gennadi', 'ilja', 'dennis', 'viktoria', 'evelyn'), ...parent('elena', 'ilja', 'dennis', 'viktoria', 'evelyn'),
  ['spouse', 'ilja', 'taisia'], ...parent('ilja', 'iljaSon'), ['spouse', 'iljaSon', 'iljaSonWife'], ...parent('iljaSon', 'iljaGrandson')
].map(([type, from, to], index) => ({ id: `r${index}`, fromPersonId: from, toPersonId: to, type }));

function at(position, root = 'gennadi') {
  return visiblePersonIds(PEOPLE, REL, {
    lineFor: root, lineMode: 'clan', genLimit: position, genUp: position, genDown: position, anchorId: root
  });
}

test('положение 2 (снимок 4): деды по обеим линиям — Peter + Helene и Harampij + Natalia', () => {
  const shown = at(2);
  for (const id of ['peter1911', 'helene', 'harampij', 'natalia']) assert.ok(shown.has(id), `${id} на экране`);
  for (const id of ['heinrich1880', 'susanna1880', 'siemens', 'voth', 'serafim', 'anastasia']) {
    assert.ok(!shown.has(id), `прадед ${id} — только с положения 3`);
  }
});

test('положение 2: братья родителей с обеих сторон, без супругов и детей', () => {
  const shown = at(2);
  for (const id of ['johann1935', 'jacob1937', 'heinrich1941', 'anastas']) assert.ok(shown.has(id), `${id} на экране`);
  assert.ok(!shown.has('heinrichWife'), 'жена дяди Heinrich не показана');
  assert.ok(!shown.has('heinrichSon'), 'двоюродный брат не показан (галочки кузенов нет)');
});

test('положение 2: братья выбранного — с супругами и детьми; дети выбранного — с супругами, внуки', () => {
  const shown = at(2);
  for (const id of ['peter1961', 'peterWife', 'peterSon', 'johann1964', 'swetlana']) assert.ok(shown.has(id), `${id} на экране`);
  for (const id of ['ilja', 'taisia', 'dennis', 'viktoria', 'evelyn', 'iljaSon']) assert.ok(shown.has(id), `${id} на экране`);
  assert.ok(!shown.has('iljaSonWife'), 'у внука на последнем поколении супруга нет');
  assert.ok(shown.has('peterGrandson'), 'внук брата — второе поколение вниз, как внук выбранного');
  assert.ok(!shown.has('iljaGrandson') && !shown.has('peterGreat'), 'третьего поколения вниз нет — это положение 3');
});

test('положение 2: родители жены выбранного не показаны', () => {
  assert.ok(!at(2).has('juri'));
});

test('положение 3 (снимок 14): прадеды по всем линиям; брат деда — нет', () => {
  const shown = at(3);
  for (const id of ['heinrich1880', 'susanna1880', 'siemens', 'voth', 'serafim', 'anastasia']) assert.ok(shown.has(id), `${id} на экране`);
  assert.ok(!shown.has('jacob1915'), 'брат деда не показан');
  assert.ok(shown.has('iljaGrandson') && shown.has('peterGreat'), 'до третьего поколения вниз — и у выбранного, и у брата («до правнуков»)');
  assert.ok(shown.has('iljaSonWife'), 'внук теперь не последний — с супругом');
});

test('положение 5+ (снимок 16): все предки обеих линий, предков супруга нет', () => {
  const shown = at(5);
  for (const id of ['heinrich1880', 'siemens', 'serafim', 'anastasia', 'peterGreat']) assert.ok(shown.has(id), `${id} на экране`);
  assert.ok(!shown.has('juri'), 'отец жены выбранного не показан');
  assert.ok(!shown.has('jacob1915'), 'брат деда не показан');
});

test('положение 5+ для Johann 1939: предков Alexandra нет, братья его родителей — да', () => {
  const shown = at(5, 'johann1939');
  assert.ok(!shown.has('harampij') && !shown.has('natalia'), 'родители жены не показаны');
  assert.ok(shown.has('jacob1915'), 'брат отца Peter — брат родителя выбранного');
});

test('положение 1 не меняется: семья выбранного', () => {
  assert.deepEqual(
    [...at(1)].sort(),
    ['johann1939', 'alexandra', 'peter1961', 'johann1964', 'gennadi', 'elena', 'ilja', 'dennis', 'viktoria', 'evelyn'].sort()
  );
});
