// Линия к позднему браку не проходит сквозь карточку прежней жены
// (замечание владельца 10.10.2026 со снимками: Heinrich Martens, Susanna
// Janzen и Susanna Boese — у нас линия к кольцу второго брака шла через
// карточку Susanna Janzen; у MyHeritage она начинается у её дальнего края).
//
// Запуск: node --test apps/web-tree/tests/marriage-lines.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-marriage-lines-'));
mkdirSync(join(outDir, 'graph'), { recursive: true });
mkdirSync(join(outDir, 'person'), { recursive: true });
function compile(path, target, rewrites = []) {
  let js = ts.transpileModule(readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText;
  for (const [from, to] of rewrites) js = js.split(from).join(to);
  writeFileSync(join(outDir, target), js);
}
compile('entities/family-graph/model/types.ts', 'graph/types.js');
compile('entities/family-graph/model/buildTreeGraph.ts', 'graph/buildTreeGraph.js', [["from './types'", "from './types.js'"]]);
compile('entities/person/model/displaySettings.ts', 'person/displaySettings.js');
compile('widgets/tree-canvas/model/sugiyamaLayout.ts', 'sugiyamaLayout.js', [
  ["from '@/entities/person/model/displaySettings'", "from './person/displaySettings.js'"]
]);
const { buildTreeGraph } = await import(`file://${join(outDir, 'graph/buildTreeGraph.js')}`);
const { calculateLayout, NODE_WIDTH, partnerLineSource } = await import(`file://${join(outDir, 'sugiyamaLayout.js')}`);

const person = (id, sex, year) => ({
  id, treeId: 't', givenName: id, surname: '', fullName: id, sex, livingStatus: 'unknown', privacyStatus: 'private',
  birthDate: String(year), avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026'
});
let n = 0;
const rel = (type, from, to, extra = {}) => ({ id: `r${(n += 1)}`, treeId: 't', fromPersonId: from, toPersonId: to, type, createdAt: 'x', ...extra });

const PEOPLE = [person('heinrich', 'male', 1869), person('janzen', 'female', 1868), person('boese', 'female', 1868), person('peter', 'male', 1911), person('kid2', 'male', 1920)];
const LINKS = [
  rel('spouse', 'heinrich', 'janzen', { marriageDate: '1895' }), rel('spouse', 'heinrich', 'boese', { marriageDate: '1915' }),
  rel('parent', 'heinrich', 'peter'), rel('parent', 'janzen', 'peter'), rel('parent', 'heinrich', 'kid2'), rel('parent', 'boese', 'kid2')
];

test('линия Heinrich к браку с Boese начинается у дальнего края Susanna Janzen, не сквозь неё', () => {
  const graph = buildTreeGraph(PEOPLE, LINKS);
  const result = calculateLayout([...graph.persons.values(), ...graph.unions.values()], graph.edges, undefined, undefined, 'peter');
  const x = new Map(result.nodes.map((entry) => [entry.id, entry.position.x]));
  const late = [...graph.unions.values()].find((u) => [...u.partners].sort().join() === 'boese,heinrich');
  assert.equal(partnerLineSource('heinrich', late.id, result.lateUnionRoutes), 'janzen', 'линия мужа к позднему кольцу — от предыдущей жены');
  assert.equal(partnerLineSource('boese', late.id, result.lateUnionRoutes), 'boese', 'у самой поздней жены линия своя');
  const first = [...graph.unions.values()].find((u) => [...u.partners].sort().join() === 'heinrich,janzen');
  assert.equal(partnerLineSource('heinrich', first.id, result.lateUnionRoutes), 'heinrich', 'первый брак — как прежде');
  // Линия от правого края Janzen до кольца не задевает ни одной карточки.
  const from = x.get('janzen') + NODE_WIDTH / 2;
  const ring = x.get(late.id);
  for (const id of ['heinrich', 'janzen', 'boese']) {
    const left = x.get(id) - NODE_WIDTH / 2;
    const right = x.get(id) + NODE_WIDTH / 2;
    assert.ok(right <= Math.min(from, ring) + 0.5 || left >= Math.max(from, ring) - 0.5, `линия не проходит сквозь ${id}`);
  }
});

test('линия кончается ровно на краю карточки и кольца: точки соединения 2 × 2, прижаты изнутри к краю', () => {
  // Замечание владельца 10.10 со снимками: «линии от колец залазиют на
  // карточки». React Flow ведёт линию к дальнему краю точки соединения и
  // ставит точку на 4 px за край узла: с точкой 8 × 8 линия выходила на 4 px
  // за кольцо — на карточку соседа, видимую сквозь полупрозрачный фон.
  // Нулевой размер нельзя: нулевую ширину React Flow подменяет шириной узла
  // (`getHandlePosition`: `handle?.width || nodeRect.width`).
  const personNode = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  const unionNode = readFileSync(new URL('../src/entities/family-graph/ui/UnionNode.tsx', import.meta.url), 'utf8');
  for (const source of [personNode, unionNode]) {
    assert.match(source, /const HANDLE_CLASS = '!h-0\.5 !w-0\.5 !min-h-0 !min-w-0 /);
    assert.doesNotMatch(source, /!h-2 !w-2/);
  }
  assert.match(personNode, /id="marriage-left"\s+className=\{`\$\{HANDLE_CLASS\} !left-0`\}/);
  assert.match(personNode, /id="marriage-right"\s+className=\{`\$\{HANDLE_CLASS\} !right-0`\}/);
  // У `parent-in` пометка «!top-0» только без подъёма к «+» («Альбом»):
  // с пометкой «важно» она перебивала поднятую точку входа, и линия шла
  // сквозь «+» (замечание владельца 10.10 «линия проходит сквозь плюс»).
  assert.match(personNode, /id="parent-in"\s+className=\{`\$\{HANDLE_CLASS\} \$\{lifted \? '' : '!top-0'\}`\}/);
  assert.match(unionNode, /id="partner-left" className=\{`\$\{HANDLE_CLASS\} !left-0`\}/);
  assert.match(unionNode, /id="partner-right" className=\{`\$\{HANDLE_CLASS\} !right-0`\}/);
  assert.match(unionNode, /id="children-out" className=\{`\$\{HANDLE_CLASS\} !bottom-0`\}/);
  // Линия к детям теперь начинается на самом низу кольца — 12 px от центра.
  const canvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /const OUT = 12;/);
});

test('холст не рисует линий от супругов к кольцу (команда владельца 10.10)', () => {
  // «Кольцо между мужем и женой — убери линии влево и вправо совсем».
  // `partnerLineSource` выше остаётся в раскладке на случай, если владелец
  // решит снова показывать прежние браки, но холст его больше не зовёт.
  const canvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /if \(edge\.kind === 'partner'\) return \[\];/);
  assert.ok(!canvas.includes('partnerLineSource('), 'холст всё ещё строит линию супруга');
});
