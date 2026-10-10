// Бенчмарк раскладки GAMLB (apps/web-tree sugiyamaLayout) на синтетических деревьях разного размера.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const repo = process.argv[2];
const require = createRequire(join(repo, 'apps/web-tree/package.json'));
const ts = require('typescript');
const outDir = mkdtempSync(join(tmpdir(), 'gamlb-bench-'));
mkdirSync(join(outDir, 'graph'), { recursive: true }); mkdirSync(join(outDir, 'person'), { recursive: true });
function compile(rel, target, rewrites) { const source = readFileSync(join(repo, 'apps/web-tree/src', rel), 'utf8'); let js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText; for (const [a,b] of rewrites) js = js.split(a).join(b); writeFileSync(join(outDir, target), js); }
compile('entities/family-graph/model/types.ts', 'graph/types.js', []);
compile('entities/family-graph/model/buildTreeGraph.ts', 'graph/buildTreeGraph.js', [["from './types'", "from './types.js'"]]);
compile('entities/person/model/displaySettings.ts', 'person/displaySettings.js', []);
compile('widgets/tree-canvas/model/sugiyamaLayout.ts', 'sugiyamaLayout.js', [["from '@/entities/person/model/displaySettings'", "from './person/displaySettings.js'"]]);
const { buildTreeGraph } = await import(`file://${join(outDir, 'graph/buildTreeGraph.js')}`);
const { calculateLayout } = await import(`file://${join(outDir, 'sugiyamaLayout.js')}`);
function person(id, year) { return { id, treeId:'t', givenName:id, surname:'', fullName:id, sex: Math.random()<0.5?'male':'female', livingStatus:'unknown', privacyStatus:'private', birthDate: year? String(year):undefined, avatar:{offsetX:0,offsetY:0,scale:1}, createdAt:'2026-01-01' }; }
// генератор: от одной пары вниз, у каждой пары 1–5 детей, 80% детей женятся, пока не наберём N персон
function makeTree(N, seed=1) { let s=seed; const rnd=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; }; const people=[]; const links=[]; let n=0, l=0; const queue=[];
  const add=(year)=>{ const p=person('p'+(n++), year); people.push(p); return p; };
  const root=add(1800), rootW=add(1802); links.push({id:'l'+(l++), treeId:'t', fromPersonId:root.id, toPersonId:rootW.id, type:'spouse', createdAt:'2026-01-01'}); queue.push([root,rootW,1800]);
  while (people.length < N && queue.length) { const [f,m,y]=queue.shift(); const kids=1+Math.floor(rnd()*5); for (let i=0;i<kids && people.length<N;i++){ const c=add(y+22+i*2); links.push({id:'l'+(l++), treeId:'t', fromPersonId:f.id, toPersonId:c.id, type:'parent', createdAt:'2026-01-01'}); links.push({id:'l'+(l++), treeId:'t', fromPersonId:m.id, toPersonId:c.id, type:'parent', createdAt:'2026-01-01'}); if (rnd()<0.8 && people.length<N){ const sp=add(y+23+i*2); links.push({id:'l'+(l++), treeId:'t', fromPersonId:c.id, toPersonId:sp.id, type:'spouse', createdAt:'2026-01-01'}); queue.push([c,sp,y+24+i*2]); } } }
  return {people, links}; }
for (const N of [100, 300, 1000, 2758, 5000]) { const {people, links}=makeTree(N); const graph=buildTreeGraph(people, links); const nodes=[...graph.persons.values(), ...graph.unions.values()]; const centre=people[Math.floor(people.length/2)].id; const t0=performance.now(); const res=calculateLayout(nodes, graph.edges, undefined, undefined, centre); const t1=performance.now(); console.log(`N=${N} persons, nodes=${nodes.length}, edges=${graph.edges.length}: layout ${Math.round(t1-t0)} ms, width ${Math.round(res.width)} height ${Math.round(res.height)}`); }
