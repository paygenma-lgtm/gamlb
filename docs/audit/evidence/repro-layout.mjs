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
import ts from '../main/node_modules/typescript/lib/typescript.js';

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
const src = (path) => new URL(`../main/apps/web-tree/src/${path}`, import.meta.url);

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


const chainPeople=[person('m1','male'),person('f1','female'),person('m2','male'),person('f2','female'),person('c1','male','2000'),person('c2','female','2002')];
const chainLinks=[link('m1','f1','spouse'),link('m1','f2','spouse'),link('m2','f1','spouse'),link('m1','c1','parent'),link('f1','c1','parent'),link('m2','c2','parent'),link('f1','c2','parent')];
for (const [name,metrics] of Object.entries(CARD_METRICS)){
 const {graph,result}=layoutOf(chainPeople,chainLinks,metrics);
 const byId=new Map(result.nodes.map(n=>[n.id,n]));
 const hits=[];
 for(const u of graph.unions.values()){if(u.partners.length!==2)continue;const ring=byId.get(u.id);
 for(const p of graph.persons.values()){const card=byId.get(p.id);const dx=Math.abs(ring.position.x-card.position.x);const dy=Math.abs(ring.position.y-card.position.y);if(dx<metrics.width/2+12 && dy<metrics.height/2+12)hits.push({union:u.id,person:p.id,dx,dy});}}
 console.log(JSON.stringify({template:name,overlapCount:hits.length,hits}));
}
