// Где стоит пара родителей — как у MyHeritage (решение владельца 10.10.2026,
// вариант «2б»; отменяет «кольцо над средним ребёнком» от 03.10–04.10).
//
// Образец — замеры на снимках владельца с MyHeritage 04.10
// (`docs/GAMLB-myheritage-drevo_10.10.2026.md`, раздел 12а):
//   - снимки 1, 2, 3, 12: пара стоит ровно над серединой всего своего блока
//     снизу — от левого края самой левой до правого края самой правой
//     карточки среди всех видимых потомков пары с их супругами;
//   - снимок 13: у пары выше родителей выбранного родители мужа и родители
//     жены стоят вплотную рядом (родители мужа — со стороны мужа), и вся
//     четвёрка — над серединой их пары детей;
//   - снимок 15: родители есть только у одного из супругов — пара стоит
//     прямо над ним; одинокий родитель — прямо над своим ребёнком.
//
// Люди — те же, что в дереве владельца.
//
// Запуск: node --test apps/web-tree/tests/pair-over-block.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-pair-block-'));
mkdirSync(join(outDir, 'graph'), { recursive: true });
mkdirSync(join(outDir, 'person'), { recursive: true });

function compile(sourceUrl, targetPath, rewrites) {
  let js = ts.transpileModule(readFileSync(sourceUrl, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText;
  for (const [from, to] of rewrites) js = js.split(from).join(to);
  writeFileSync(join(outDir, targetPath), js);
}
const src = (path) => new URL(`../src/${path}`, import.meta.url);
compile(src('entities/family-graph/model/types.ts'), 'graph/types.js', []);
compile(src('entities/family-graph/model/buildTreeGraph.ts'), 'graph/buildTreeGraph.js', [["from './types'", "from './types.js'"]]);
compile(src('entities/person/model/displaySettings.ts'), 'person/displaySettings.js', []);
compile(src('widgets/tree-canvas/model/sugiyamaLayout.ts'), 'sugiyamaLayout.js', [
  ["from '@/entities/person/model/displaySettings'", "from './person/displaySettings.js'"]
]);
const { buildTreeGraph } = await import(`file://${join(outDir, 'graph/buildTreeGraph.js')}`);
const { calculateLayout, NODE_WIDTH } = await import(`file://${join(outDir, 'sugiyamaLayout.js')}`);

const FEMALE = new Set(['helene', 'alexandra', 'natalia', 'elena', 'victoria', 'evelyn', 'susannaJ', 'susannaQ', 'susannaB', 'anastasia', 'voth', 'nadezhda', 'natalia1984', 'anna1988', 'madina', 'valeria', 'darja', 'sofia']);
function person(id, year) {
  return {
    id, treeId: 'tree', givenName: id, surname: '', fullName: id,
    sex: FEMALE.has(id) ? 'female' : 'male', livingStatus: 'unknown', privacyStatus: 'private',
    birthDate: year === undefined ? undefined : String(year), avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-01-01'
  };
}
let counter = 0;
const parent = (from, ...children) => children.map((to) => ({ id: `r${(counter += 1)}`, treeId: 'tree', fromPersonId: from, toPersonId: to, type: 'parent', createdAt: '2026-01-01' }));
const spouse = (a, b) => ({ id: `r${(counter += 1)}`, treeId: 'tree', fromPersonId: a, toPersonId: b, type: 'spouse', createdAt: '2026-01-01' });

function layoutOf(people, relationships, centreId) {
  const graph = buildTreeGraph(people, relationships);
  const nodes = [...graph.persons.values(), ...graph.unions.values()];
  const result = calculateLayout(nodes, graph.edges, undefined, undefined, centreId);
  const x = new Map(result.nodes.map((entry) => [entry.id, entry.position.x]));
  const ring = (a, b) => {
    const union = [...graph.unions.values()].find((u) => [...u.partners].sort().join('+') === [a, b].sort().join('+'));
    return x.get(union.id);
  };
  return { x, ring };
}

const blockMiddle = (x, ids) => {
  const xs = ids.map((id) => x.get(id));
  return (Math.min(...xs) + Math.max(...xs)) / 2;
};

// Снимок 1: Gennadi, положение 1 с внуком — у Gennadi своя широкая семья.
const SNAPSHOT_1 = {
  people: [
    person('johann1939', 1939), person('alexandra', 1940),
    person('peter1961', 1961), person('gennadi', 1962), person('johann1964', 1964), person('elena', 1963),
    person('ilja', 1985), person('taisia', 1986), person('dennis', 1987), person('victoria', 1990), person('evelyn', 1995),
    person('iljaSon', 2010)
  ],
  rel: [
    spouse('johann1939', 'alexandra'), ...parent('johann1939', 'peter1961', 'gennadi', 'johann1964'), ...parent('alexandra', 'peter1961', 'gennadi', 'johann1964'),
    spouse('gennadi', 'elena'), ...parent('gennadi', 'ilja', 'dennis', 'victoria', 'evelyn'), ...parent('elena', 'ilja', 'dennis', 'victoria', 'evelyn'),
    spouse('ilja', 'taisia'), ...parent('ilja', 'iljaSon')
  ]
};

test('снимок 1: Johann + Alexandra — над серединой всего блока потомков с супругами', () => {
  const { x, ring } = layoutOf(SNAPSHOT_1.people, SNAPSHOT_1.rel, 'gennadi');
  const block = ['peter1961', 'gennadi', 'elena', 'johann1964', 'ilja', 'taisia', 'dennis', 'victoria', 'evelyn', 'iljaSon'];
  const middle = blockMiddle(x, block);
  assert.ok(Math.abs(ring('johann1939', 'alexandra') - middle) < 1, `кольцо ${ring('johann1939', 'alexandra')} над серединой блока ${middle}`);
});

test('снимок 1: Gennadi + Elena — над серединой своего блока (дети, Taisia, внук)', () => {
  const { x, ring } = layoutOf(SNAPSHOT_1.people, SNAPSHOT_1.rel, 'gennadi');
  const middle = blockMiddle(x, ['ilja', 'taisia', 'dennis', 'victoria', 'evelyn', 'iljaSon']);
  assert.ok(Math.abs(ring('gennadi', 'elena') - middle) < 1, `кольцо ${ring('gennadi', 'elena')} над серединой блока ${middle}`);
});

test('одинаковые дети без своих семей: пара над серединой между крайними', () => {
  const people = [person('johann1939'), person('alexandra'), person('a', 1960), person('b', 1961), person('c', 1962), person('d', 1963)];
  const rel = [spouse('johann1939', 'alexandra'), ...parent('johann1939', 'a', 'b', 'c', 'd'), ...parent('alexandra', 'a', 'b', 'c', 'd')];
  const { x, ring } = layoutOf(people, rel, 'a');
  assert.ok(Math.abs(ring('johann1939', 'alexandra') - blockMiddle(x, ['a', 'b', 'c', 'd'])) < 1);
});

// Снимок 13: Gennadi, положение 2 — родители обоих супругов.
const SNAPSHOT_13 = {
  people: [
    person('peter1911', 1911), person('helene', 1912), person('harampij', 1905), person('natalia', 1908),
    person('johann1935', 1935), person('jacob1937', 1937), person('johann1939', 1939), person('heinrich1941', 1941),
    person('alexandra', 1940), person('anastas', 1945), person('gennadi', 1962), person('peter1961', 1961)
  ],
  rel: [
    spouse('peter1911', 'helene'), ...parent('peter1911', 'johann1935', 'jacob1937', 'johann1939', 'heinrich1941'), ...parent('helene', 'johann1935', 'jacob1937', 'johann1939', 'heinrich1941'),
    spouse('harampij', 'natalia'), ...parent('harampij', 'alexandra', 'anastas'), ...parent('natalia', 'alexandra', 'anastas'),
    spouse('johann1939', 'alexandra'), ...parent('johann1939', 'peter1961', 'gennadi'), ...parent('alexandra', 'peter1961', 'gennadi')
  ]
};

test('снимок 13: родители мужа и родители жены — вплотную рядом, четвёрка над парой детей', () => {
  const { x, ring } = layoutOf(SNAPSHOT_13.people, SNAPSHOT_13.rel, 'gennadi');
  assert.ok(x.get('helene') < x.get('harampij'), 'родители мужа — со стороны мужа (слева)');
  assert.equal(x.get('harampij') - x.get('helene'), NODE_WIDTH + 48, 'пары стоят вплотную: просвет между семьями');
  const foursome = (x.get('peter1911') + x.get('natalia')) / 2;
  assert.ok(Math.abs(foursome - ring('johann1939', 'alexandra')) < 1, `четвёрка ${foursome} над парой Johann + Alexandra ${ring('johann1939', 'alexandra')}`);
});

test('снимок 13: братья мужа — слева от него, брат жены — справа от неё', () => {
  const { x } = layoutOf(SNAPSHOT_13.people, SNAPSHOT_13.rel, 'gennadi');
  for (const id of ['johann1935', 'jacob1937', 'heinrich1941']) assert.ok(x.get(id) < x.get('johann1939'), `${id} левее Johann`);
  assert.ok(x.get('anastas') > x.get('alexandra'), 'Anastas правее Alexandra');
});

test('снимок 13: братья мужа стоят вплотную к нему, даже когда семья внизу широкая', () => {
  // Проверка на домашней копии 10.10: под Johann + Alexandra широкий блок
  // внуков, и братья Johann оставались в 2000 px слева от него.
  const kids = Array.from({ length: 12 }, (_, i) => person(`kid${i}`, 1985 + i));
  const people = [...SNAPSHOT_13.people, person('elena', 1963), ...kids];
  const rel = [
    ...SNAPSHOT_13.rel, spouse('gennadi', 'elena'),
    ...parent('gennadi', ...kids.map((k) => k.id)), ...parent('elena', ...kids.map((k) => k.id))
  ];
  const { x } = layoutOf(people, rel, 'gennadi');
  const step = NODE_WIDTH + 24;
  assert.equal(x.get('johann1939') - x.get('heinrich1941'), step, 'Heinrich вплотную слева от Johann');
  assert.equal(x.get('heinrich1941') - x.get('jacob1937'), step, 'Jacob вплотную к Heinrich');
  assert.equal(x.get('anastas') - x.get('alexandra'), step, 'Anastas вплотную справа от Alexandra');
});

test('у деда два брака: края двух семей — по обе стороны от середины пары детей', () => {
  // Проверка на домашней копии 10.10: Heinrich Jacob с Susanna Janzen и
  // Susanna Boese — ряд из трёх, четвёрка вставала мимо Peter + Helene.
  const people = [
    person('heinrich1880', 1880), person('susannaJ', 1882), person('susannaB', 1890),
    person('siemens', 1885), person('voth', 1887),
    person('peter1911', 1911), person('helene', 1912), person('johann1939', 1939)
  ];
  const rel = [
    { ...spouse('heinrich1880', 'susannaJ'), marriageDate: '1905' }, { ...spouse('heinrich1880', 'susannaB'), marriageDate: '1920' },
    ...parent('heinrich1880', 'peter1911'), ...parent('susannaJ', 'peter1911'),
    spouse('siemens', 'voth'), ...parent('siemens', 'helene'), ...parent('voth', 'helene'),
    spouse('peter1911', 'helene'), ...parent('peter1911', 'johann1939'), ...parent('helene', 'johann1939')
  ];
  const { x, ring } = layoutOf(people, rel, 'johann1939');
  const coupleMiddle = ring('peter1911', 'helene');
  const leftEdge = Math.max(x.get('heinrich1880'), x.get('susannaJ'), x.get('susannaB'));
  const rightEdge = Math.min(x.get('siemens'), x.get('voth'));
  assert.equal(rightEdge - leftEdge, NODE_WIDTH + 48, 'семьи вплотную');
  assert.ok(Math.abs((leftEdge + rightEdge) / 2 - coupleMiddle) < 1, `просвет между семьями ${(leftEdge + rightEdge) / 2} над парой ${coupleMiddle}`);
});

test('супруг, вошедший в семью, стоит вплотную к мужу или жене (Peter 1961, положение 2)', () => {
  // Проверка на домашней копии 10.10 по снимку владельца: от Peter Евгений
  // Денисов стоял в 1000 px от жены Natalia, Мадина — от Anastas.
  const people = [
    person('johann1939', 1939), person('alexandra', 1940),
    person('johannJ', 1964), person('gennadi', 1966), person('elena', 1971), person('peter1961', 1961), person('nadezhda', 1960),
    person('natalia1984', 1984), person('evgeni', 1980), person('anna1988', 1988), person('dmitri', 1988),
    person('anastas1990', 1990), person('madina', 1992),
    person('valeria', 2003), person('ilja', 1992), person('dennis', 1996),
    person('denis', 2012), person('daniil', 2020), person('darja', 2012), person('viktor', 2015), person('sofia', 2025)
  ];
  const rel = [
    spouse('johann1939', 'alexandra'),
    ...parent('johann1939', 'johannJ', 'gennadi', 'peter1961'), ...parent('alexandra', 'johannJ', 'gennadi', 'peter1961'),
    ...parent('johannJ', 'valeria'), spouse('gennadi', 'elena'), ...parent('gennadi', 'ilja', 'dennis'), ...parent('elena', 'ilja', 'dennis'),
    spouse('peter1961', 'nadezhda'),
    ...parent('peter1961', 'natalia1984', 'anna1988', 'anastas1990'), ...parent('nadezhda', 'natalia1984', 'anna1988', 'anastas1990'),
    spouse('evgeni', 'natalia1984'), ...parent('evgeni', 'denis', 'daniil'), ...parent('natalia1984', 'denis', 'daniil'),
    spouse('dmitri', 'anna1988'), ...parent('dmitri', 'darja', 'viktor'), ...parent('anna1988', 'darja', 'viktor'),
    spouse('anastas1990', 'madina'), ...parent('anastas1990', 'sofia'), ...parent('madina', 'sofia')
  ];
  const { x } = layoutOf(people, rel, 'peter1961');
  const pair = NODE_WIDTH + 26;
  for (const [husband, wife] of [['evgeni', 'natalia1984'], ['dmitri', 'anna1988'], ['anastas1990', 'madina']]) {
    assert.ok(Math.abs(x.get(wife) - x.get(husband) - pair) < 0.5, `${husband} + ${wife} — вплотную, муж слева`);
  }
});

test('каждый предок — ровно на поколение выше своего ребёнка, даже если его линия короче (положение 5)', () => {
  // Снимок владельца 10.10, положение 5: род Manachos короче рода Martens, и
  // Serafim с Harlampij стояли в самом верхнем ряду — от них шли линии через
  // 5–6 рядов. Поколение считается от выбранного: родитель — на ряд выше.
  const people = [
    person('cornelius', 1764), person('jacobC', 1785), person('jacobJ', 1820), person('heinrich1880', 1880), person('susannaJ', 1882),
    person('peter1911', 1911), person('helene', 1912), person('serafim', 1880), person('harampij', 1905), person('natalia', 1908),
    person('johann1939', 1939), person('alexandra', 1940), person('gennadi', 1966)
  ];
  const rel = [
    ...parent('cornelius', 'jacobC'), ...parent('jacobC', 'jacobJ'), ...parent('jacobJ', 'heinrich1880'),
    spouse('heinrich1880', 'susannaJ'), ...parent('heinrich1880', 'peter1911'), ...parent('susannaJ', 'peter1911'),
    spouse('peter1911', 'helene'), ...parent('peter1911', 'johann1939'), ...parent('helene', 'johann1939'),
    ...parent('serafim', 'harampij'), spouse('harampij', 'natalia'), ...parent('harampij', 'alexandra'), ...parent('natalia', 'alexandra'),
    spouse('johann1939', 'alexandra'), ...parent('johann1939', 'gennadi'), ...parent('alexandra', 'gennadi')
  ];
  const graph = buildTreeGraph(people, rel);
  const result = calculateLayout([...graph.persons.values(), ...graph.unions.values()], graph.edges, undefined, undefined, 'gennadi');
  const layer = new Map(result.nodes.map((entry) => [entry.id, entry.layer]));
  for (const [parentId, childId] of [['serafim', 'harampij'], ['harampij', 'alexandra'], ['alexandra', 'gennadi'], ['cornelius', 'jacobC'], ['peter1911', 'johann1939']]) {
    assert.equal(layer.get(childId) - layer.get(parentId), 1, `${parentId} — на поколение выше ${childId}`);
  }
  assert.equal(layer.get('harampij'), layer.get('peter1911'), 'деды по обеим линиям — в одном ряду');
});

// Снимок 15: родители есть только у одного из супругов; одинокий родитель.
test('снимок 15: пара родителей — прямо над тем супругом, у кого они есть; одинокий родитель — над ребёнком', () => {
  const people = [
    person('jacobJ', 1850), person('susannaQ', 1852), person('heinrich1880', 1880), person('susannaJ', 1882),
    person('peter1911', 1911), person('helene', 1912), person('serafim', 1870), person('harampij', 1905), person('natalia', 1908),
    person('johann1939', 1939), person('alexandra', 1940), person('gennadi', 1962)
  ];
  const rel = [
    spouse('jacobJ', 'susannaQ'), ...parent('jacobJ', 'heinrich1880'), ...parent('susannaQ', 'heinrich1880'),
    spouse('heinrich1880', 'susannaJ'), ...parent('heinrich1880', 'peter1911'), ...parent('susannaJ', 'peter1911'),
    spouse('peter1911', 'helene'), ...parent('peter1911', 'johann1939'), ...parent('helene', 'johann1939'),
    ...parent('serafim', 'harampij'), spouse('harampij', 'natalia'), ...parent('harampij', 'alexandra'), ...parent('natalia', 'alexandra'),
    spouse('johann1939', 'alexandra'), ...parent('johann1939', 'gennadi'), ...parent('alexandra', 'gennadi')
  ];
  const { x, ring } = layoutOf(people, rel, 'gennadi');
  assert.ok(Math.abs(ring('jacobJ', 'susannaQ') - x.get('heinrich1880')) < 1, 'Jacob + Susanna Quiring — прямо над Heinrich');
  assert.ok(Math.abs(ring('heinrich1880', 'susannaJ') - x.get('peter1911')) < 1, 'у Helene родителей нет — Heinrich + Susanna прямо над Peter');
  assert.ok(Math.abs(x.get('serafim') - x.get('harampij')) < 1, 'одинокий Serafim — прямо над Harampij');
});
