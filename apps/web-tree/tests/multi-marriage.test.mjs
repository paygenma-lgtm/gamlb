// Несколько браков по образцу MyHeritage (решение владельца 09.10.2026,
// пакет 3; снимки владельца с его дерева на MyHeritage).
//
//   - Johann Johann Martens: жёны подряд справа — Swetlana, Natalia, Irina.
//     Дат свадеб в базе нет; порядок — по году старшего ребёнка брака
//     (Eugenia 1985 → Valeria 2003 → у Irina детей нет — последней).
//   - Anna H. Martens: мужья подряд слева — первый, Abram Kroeker, вплотную,
//     второй, Gerhard Reimer, дальше.
//   - Пунктир — к прежним бракам, к последнему — сплошная.
//   - Кольцо позднего брака — в просвете перед карточкой супруга, ни на
//     одной карточке; дети такого брака — под матерью (Valeria под Natalia).
//
// Запуск: node --test apps/web-tree/tests/multi-marriage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-multi-marriage-'));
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
const { CARD_METRICS } = await import(`file://${join(outDir, 'person/displaySettings.js')}`);

function person(id, sex, birthDate) {
  return {
    id, treeId: 'tree', givenName: id, surname: '', fullName: id, sex,
    livingStatus: 'unknown', privacyStatus: 'private', ...(birthDate ? { birthDate } : {}),
    avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-09-17'
  };
}
let seq = 0;
const link = (from, to, type) => ({ id: `r${(seq += 1)}`, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-09-17' });

// Связи созданы в один день импортом, дат свадеб нет — как в базе владельца.
// Идентификаторы жён подобраны так, что прежний порядок «по ключу» дал бы
// Irina → Natalia → Swetlana: правило обязано смотреть на детей.
const JOHANN = [
  person('johann', 'male', '11 FEB 1964'),
  person('a-irina', 'female'),
  person('b-natalia', 'female', '10 MAY 1964'),
  person('c-swetlana', 'female', '15 OCT 1963'),
  person('eugenia', 'female', '21 AUG 1985'),
  person('igor', 'male', '22 SEP 1986'),
  person('valeria', 'female', '20 AUG 2003')
];
const JOHANN_LINKS = [
  link('johann', 'a-irina', 'spouse'), link('johann', 'b-natalia', 'spouse'), link('johann', 'c-swetlana', 'spouse'),
  link('johann', 'eugenia', 'parent'), link('c-swetlana', 'eugenia', 'parent'),
  link('johann', 'igor', 'parent'), link('c-swetlana', 'igor', 'parent'),
  link('johann', 'valeria', 'parent'), link('b-natalia', 'valeria', 'parent')
];

const ANNA = [
  person('anna', 'female', '25 OCT 1896'),
  person('a-gerhard', 'male', '1890'),
  person('b-abram', 'male'),
  person('kroeker-child', 'male', '1916'),
  person('reimer-child', 'female', '1925')
];
const ANNA_LINKS = [
  link('anna', 'a-gerhard', 'spouse'), link('anna', 'b-abram', 'spouse'),
  link('b-abram', 'kroeker-child', 'parent'), link('anna', 'kroeker-child', 'parent'),
  link('a-gerhard', 'reimer-child', 'parent'), link('anna', 'reimer-child', 'parent')
];

function layoutOf(people, links, metrics = CARD_METRICS.standard) {
  const graph = buildTreeGraph(people, links);
  const result = calculateLayout([...graph.persons.values(), ...graph.unions.values()], graph.edges, metrics);
  const x = new Map(result.nodes.map((entry) => [entry.id, entry.position.x]));
  const unionOf = (a, b) => [...graph.unions.values()].find((u) => u.partners.length === 2 && u.partners.includes(a) && u.partners.includes(b));
  return { graph, result, x, unionOf };
}

for (const [name, metrics] of Object.entries(CARD_METRICS)) {
  test(`Johann Johann (${name}): жёны подряд справа — Swetlana, Natalia, Irina, вплотную`, () => {
    const { x } = layoutOf(JOHANN, JOHANN_LINKS, metrics);
    const order = ['johann', 'c-swetlana', 'b-natalia', 'a-irina'].map((id) => x.get(id));
    for (let i = 1; i < order.length; i += 1) {
      assert.ok(order[i] > order[i - 1], `порядок слева направо нарушен: ${order}`);
      const gap = order[i] - order[i - 1] - metrics.width;
      // Вплотную — теснее, чем между чужими семьями (48). В круглом шаблоне
      // жёны расступаются, если ребёнку позднего брака тесно под матерью.
      assert.ok(gap > 0 && gap < 48, `просвет между соседями в блоке браков — как у супругов, а не ${gap}`);
    }
  });

  test(`Johann Johann (${name}): кольца — в просветах, ни одно не лежит на карточке`, () => {
    const { x, result, unionOf } = layoutOf(JOHANN, JOHANN_LINKS, metrics);
    const cards = ['johann', 'c-swetlana', 'b-natalia', 'a-irina'].map((id) => x.get(id));
    const rings = [['johann', 'c-swetlana'], ['johann', 'b-natalia'], ['johann', 'a-irina']].map(([a, b]) => x.get(unionOf(a, b).id));
    for (const ring of rings) {
      for (const card of cards) {
        assert.ok(Math.abs(ring - card) >= metrics.width / 2, `кольцо ${ring} лежит на карточке ${card}`);
      }
    }
    // Каждое кольцо — в просвете прямо перед своей женой.
    assert.ok(rings[0] > cards[0] && rings[0] < cards[1]);
    assert.ok(rings[1] > cards[1] && rings[1] < cards[2]);
    assert.ok(rings[2] > cards[2] && rings[2] < cards[3]);
    assert.ok(result.nodes.length > 0);
  });
}

test('Johann Johann: дети каждого брака — под своей парой; Valeria — под Natalia', () => {
  const { x, unionOf, result } = layoutOf(JOHANN, JOHANN_LINKS);
  assert.equal(x.get('valeria'), x.get('b-natalia'), 'Valeria прямо под матерью');
  const ring = x.get(unionOf('johann', 'c-swetlana').id);
  const middle = (x.get('eugenia') + x.get('igor')) / 2;
  assert.ok(Math.abs(middle - ring) < 1, `Eugenia и Игорь — под кольцом Johann + Swetlana (${middle} / ${ring})`);
  assert.equal(result.childAnchors.get(unionOf('johann', 'b-natalia').id), 'b-natalia', 'линия к Valeria — из-под карточки Natalia');
  assert.equal(result.childAnchors.has(unionOf('johann', 'c-swetlana').id), false, 'первый брак — от кольца, как всегда');
});

test('Johann Johann: пунктир к прежним (Swetlana, Natalia), сплошная к последней (Irina)', () => {
  const { unionOf } = layoutOf(JOHANN, JOHANN_LINKS);
  assert.equal(unionOf('johann', 'c-swetlana').isFormerMarriage, true);
  assert.equal(unionOf('johann', 'b-natalia').isFormerMarriage, true);
  assert.equal(unionOf('johann', 'a-irina').isFormerMarriage, false);
});

test('Anna H. Martens: мужья слева — первый Abram вплотную, второй Gerhard дальше', () => {
  const { x, unionOf } = layoutOf(ANNA, ANNA_LINKS);
  assert.ok(x.get('a-gerhard') < x.get('b-abram') && x.get('b-abram') < x.get('anna'), `порядок: ${x.get('a-gerhard')}, ${x.get('b-abram')}, ${x.get('anna')}`);
  assert.equal(unionOf('anna', 'b-abram').isFormerMarriage, true);
  assert.equal(unionOf('anna', 'a-gerhard').isFormerMarriage, false);
  assert.equal(x.get('reimer-child'), x.get('a-gerhard'), 'ребёнок второго брака — под Gerhard');
});

test('Anna H. Martens как в базе: брак с Abram без даты и без детей — первый, раз Abram умер в 1917 (вариант «а»)', () => {
  // В базе: у брака с Abram Kroeker нет ни даты, ни детей; Abram умер около
  // 1917. Первый ребёнок от Gerhard Reimer — 1919. Решение владельца 09.10:
  // бездетный брак без даты встаёт по году смерти первого умершего супруга.
  const people = [
    person('anna', 'female', '25 OCT 1896'),
    { ...person('a-gerhard', 'male', '1890'), deathDate: '1943' },
    { ...person('b-abram', 'male'), deathDate: 'ABT 1917' },
    person('reimer-child', 'female', '1919')
  ];
  const links = [
    link('anna', 'a-gerhard', 'spouse'), link('anna', 'b-abram', 'spouse'),
    link('a-gerhard', 'reimer-child', 'parent'), link('anna', 'reimer-child', 'parent')
  ];
  const { x, unionOf } = layoutOf(people, links);
  assert.ok(x.get('a-gerhard') < x.get('b-abram') && x.get('b-abram') < x.get('anna'), `Abram вплотную к Anna, Gerhard дальше: ${x.get('a-gerhard')}, ${x.get('b-abram')}, ${x.get('anna')}`);
  assert.equal(unionOf('anna', 'b-abram').isFormerMarriage, true, 'к Abram — пунктир');
  assert.equal(unionOf('anna', 'a-gerhard').isFormerMarriage, false, 'к Gerhard — сплошная');
});

test('бездетный брак без даты, оба супруга живы — по-прежнему последним (Irina)', () => {
  const { unionOf } = layoutOf(JOHANN, JOHANN_LINKS);
  assert.equal(unionOf('johann', 'a-irina').isFormerMarriage, false);
});

test('один брак — как прежде: кольцо посередине, ребёнок под кольцом', () => {
  const people = [person('f', 'male'), person('m', 'female'), person('c', 'male', '1990')];
  const { x, unionOf, result } = layoutOf(people, [link('f', 'm', 'spouse'), link('f', 'c', 'parent'), link('m', 'c', 'parent')]);
  const ring = x.get(unionOf('f', 'm').id);
  assert.ok(Math.abs(ring - (x.get('f') + x.get('m')) / 2) < 0.5);
  assert.ok(Math.abs(x.get('c') - ring) < 0.5);
  assert.equal(unionOf('f', 'm').isFormerMarriage, false);
  assert.equal(result.childAnchors.size, 0);
  assert.ok(NODE_WIDTH > 0);
});

test('холст: дети позднего брака — от карточки матери; линий к кольцу нет', () => {
  // Линии супругов к кольцу убраны командой владельца 10.10, вместе с ними
  // ушёл и пунктир прежнего брака (пока не выделяется — его решение 10.10).
  // Начало детской линии под карточкой матери (решение 09.10) остаётся.
  const canvas = readFileSync(src('widgets/tree-canvas/ui/TreeCanvas.tsx'), 'utf8');
  assert.ok(!canvas.includes('formerMarriageUnions'), 'пунктир прежнего брака ещё в холсте');
  assert.match(canvas, /childAnchors/);
  assert.doesNotMatch(canvas, /laterMarriage/);
});
