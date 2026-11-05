// Просвет между братьями рядом с блоком браков (решение владельца 05.11.2026, вариант A).
//
// Дефект. У человека с двумя и больше браками (Johann Martens с тремя жёнами) на последнем проходе
// уточнения раскладки хозяин блока притягивался к середине колец своих браков и уезжал вправо:
// левый брат (Peter) оставался на 366 единиц левее при стандартном просвете 40 справа до Gennadi.
// Требование: Peter стоит слева от Johann на таком же просвете, как Gennadi справа от последней жены.
//
// Запуск: node --test apps/web-tree/tests/sibling-gap.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-sibling-gap-'));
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
const { calculateLayout } = await import(`file://${join(outDir, 'sugiyamaLayout.js')}`);
const { CARD_METRICS } = await import(`file://${join(outDir, 'person/displaySettings.js')}`);

/** Общий просвет между людьми в ряду (docs/TREE_SPEC.md, D91). */
const GAP = 40;

function person(id, sex, birthDate) {
  return {
    id, treeId: 'tree', givenName: id, surname: '', fullName: id, sex,
    livingStatus: 'unknown', privacyStatus: 'private', ...(birthDate ? { birthDate } : {}),
    avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-09-17'
  };
}

/**
 * Пара родителей и три брата в одном ряду: Peter, средний брат (хозяин блока браков) и Gennadi.
 * Хозяин — Johann (жёны справа) или Anna (мужья слева); потомки скрыты, как у владельца на экране
 * (раскладка считает только видимых людей).
 */
function family({ host, spouses, withChildren = false, metrics = CARD_METRICS.standard, centre = host }) {
  let seq = 0;
  const link = (from, to, type) => ({ id: `r${(seq += 1)}`, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-09-17' });
  const male = host === 'johann';
  const names = ['a-first', 'b-second', 'c-third', 'd-fourth'].slice(0, spouses);
  const people = [
    person('father', 'male', '1930'), person('mother', 'female', '1935'),
    person('peter', 'male', '12 OCT 1961'), person(host, male ? 'male' : 'female', '11 FEB 1964'), person('gennadi', 'male', '27 AUG 1966'),
    ...names.map((id, k) => person(id, male ? 'female' : 'male', `${10 + k} MAY 196${k}`))
  ];
  const links = [
    link('father', 'mother', 'spouse'),
    ...['peter', host, 'gennadi'].flatMap((child) => [link('father', child, 'parent'), link('mother', child, 'parent')]),
    ...names.map((id) => link(host, id, 'spouse'))
  ];
  if (withChildren && names.length > 0) {
    const last = names[names.length - 1];
    people.push(person('kid-one', 'female', '1985'), person('kid-two', 'male', '1986'));
    links.push(link(host, 'kid-one', 'parent'), link(last, 'kid-one', 'parent'), link(host, 'kid-two', 'parent'), link(last, 'kid-two', 'parent'));
  }
  const graph = buildTreeGraph(people, links);
  const result = calculateLayout([...graph.persons.values(), ...graph.unions.values()], graph.edges, metrics, undefined, centre);
  const x = new Map(result.nodes.map((entry) => [entry.id, entry.position.x]));
  const layer = new Map(result.nodes.map((entry) => [entry.id, entry.layer]));
  const union = [...graph.unions.values()].find((u) => u.partners.length === 2 && u.partners.includes('father') && u.partners.includes('mother'));
  return { x, layer, result, spouseIds: names, unionId: union.id, width: metrics.width, host };
}

const TEMPLATES = Object.entries(CARD_METRICS).map(([name, metrics]) => [name, metrics]);

for (const [name, metrics] of TEMPLATES) {
  for (const spouses of [0, 1, 2, 3, 4]) {
    test(`Johann с ${spouses} жёнами (${name}): Peter — на просвете ${GAP} слева, Gennadi — на просвете ${GAP} справа`, () => {
      const f = family({ host: 'johann', spouses, metrics });
      const lastSpouse = spouses === 0 ? f.x.get('johann') : Math.max(...f.spouseIds.map((id) => f.x.get(id)));
      const left = f.x.get('johann') - (f.x.get('peter') + f.width);
      const right = f.x.get('gennadi') - (lastSpouse + f.width);
      assert.ok(Math.abs(left - GAP) < 0.5, `слева ${left}, ожидалось ${GAP}`);
      assert.ok(Math.abs(right - GAP) < 0.5, `справа ${right}, ожидалось ${GAP}`);
    });
  }
}

test('Johann с тремя жёнами: просвет слева не зависит от того, кто выбран в центре', () => {
  for (const centre of ['peter', 'johann', 'gennadi']) {
    const f = family({ host: 'johann', spouses: 3, centre });
    const left = f.x.get('johann') - (f.x.get('peter') + f.width);
    assert.ok(Math.abs(left - GAP) < 0.5, `центр ${centre}: слева ${left}`);
  }
});

test('Johann с тремя жёнами: родители стоят над серединой блока братьев, ряд без наложений, жёны вплотную', () => {
  const f = family({ host: 'johann', spouses: 3 });
  const middle = (f.x.get('peter') + f.x.get('gennadi')) / 2;
  assert.ok(Math.abs(f.x.get(f.unionId) - middle) < 0.5, `кольцо родителей ${f.x.get(f.unionId)}, середина блока ${middle}`);
  const row = ['peter', 'johann', ...f.spouseIds, 'gennadi'].map((id) => f.x.get(id)).sort((a, b) => a - b);
  for (let i = 1; i < row.length; i += 1) assert.ok(row[i] - row[i - 1] - f.width > 0, 'карточки в ряду не должны налезать друг на друга');
  const wives = f.spouseIds.map((id) => f.x.get(id)).sort((a, b) => a - b);
  for (let i = 1; i < wives.length; i += 1) assert.ok(wives[i] - wives[i - 1] - f.width < GAP, 'жёны стоят вплотную, как раньше');
  const first = wives[0] - (f.x.get('johann') + f.width);
  assert.ok(first > 0 && first < GAP, 'первая жена вплотную к Johann, как раньше');
});

test('ваш случай: ширина холста с тремя жёнами уменьшается ровно на лишний просвет (326,33)', () => {
  const f = family({ host: 'johann', spouses: 3 });
  assert.ok(Math.abs(f.result.width - 999) < 0.5, `ширина ${f.result.width}`);
});

test('Anna с 0–4 мужьями слева: просвет к Peter и к Gennadi прежний, 40 (правка женщину не меняет)', () => {
  for (const husbands of [0, 1, 2, 3, 4]) {
    const f = family({ host: 'anna', spouses: husbands });
    const leftMost = husbands === 0 ? f.x.get('anna') : Math.min(...f.spouseIds.map((id) => f.x.get(id)));
    const left = leftMost - (f.x.get('peter') + f.width);
    const right = f.x.get('gennadi') - (f.x.get('anna') + f.width);
    assert.ok(Math.abs(left - GAP) < 0.5, `${husbands} мужей: слева ${left}`);
    assert.ok(Math.abs(right - GAP) < 0.5, `${husbands} мужей: справа ${right}`);
  }
});

test('Johann с тремя жёнами и видимыми детьми: просвет слева не больше 48 (левый край детей на 8 левее карточки)', () => {
  const f = family({ host: 'johann', spouses: 3, withChildren: true });
  const left = f.x.get('johann') - (f.x.get('peter') + f.width);
  assert.ok(left <= 48.5, `слева ${left}`);
});

test('два брата с блоками браков (Peter с 2 жёнами, Johann с 3): между блоками просвет 40, до Gennadi 40', () => {
  let seq = 0;
  const link = (from, to, type) => ({ id: `r${(seq += 1)}`, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-09-17' });
  const metrics = CARD_METRICS.standard;
  const people = [
    person('father', 'male', '1930'), person('mother', 'female', '1935'),
    person('peter', 'male', '12 OCT 1961'), person('johann', 'male', '11 FEB 1964'), person('gennadi', 'male', '27 AUG 1966'),
    person('p-one', 'female', '1962'), person('p-two', 'female', '1963'),
    person('j-one', 'female', '1965'), person('j-two', 'female', '1966'), person('j-three', 'female', '1967')
  ];
  const links = [
    link('father', 'mother', 'spouse'),
    ...['peter', 'johann', 'gennadi'].flatMap((child) => [link('father', child, 'parent'), link('mother', child, 'parent')]),
    link('peter', 'p-one', 'spouse'), link('peter', 'p-two', 'spouse'),
    link('johann', 'j-one', 'spouse'), link('johann', 'j-two', 'spouse'), link('johann', 'j-three', 'spouse')
  ];
  const graph = buildTreeGraph(people, links);
  const result = calculateLayout([...graph.persons.values(), ...graph.unions.values()], graph.edges, metrics, undefined, 'johann');
  const x = new Map(result.nodes.map((entry) => [entry.id, entry.position.x]));
  const w = metrics.width;
  const peterBlockRight = Math.max(x.get('peter'), x.get('p-one'), x.get('p-two')) + w;
  const johannBlockRight = Math.max(x.get('johann'), x.get('j-one'), x.get('j-two'), x.get('j-three')) + w;
  assert.ok(Math.abs(x.get('johann') - peterBlockRight - GAP) < 0.5, `между блоками ${x.get('johann') - peterBlockRight}`);
  assert.ok(Math.abs(x.get('gennadi') - johannBlockRight - GAP) < 0.5, `до Gennadi ${x.get('gennadi') - johannBlockRight}`);
});

test('раскладка детерминирована: повторный расчёт даёт те же координаты', () => {
  const a = family({ host: 'johann', spouses: 3 });
  const b = family({ host: 'johann', spouses: 3 });
  for (const [id, value] of a.x) assert.equal(b.x.get(id), value, id);
});
