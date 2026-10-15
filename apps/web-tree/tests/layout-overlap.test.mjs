// WORK_PLAN / План древа / 1.1. Synthetic fixtures only; no API or database.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const dir = mkdtempSync(join(tmpdir(), 'gamlb-layout-overlap-'));
after(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, 'graph'));
mkdirSync(join(dir, 'person'));
function compile(source, target, rewrites = []) {
  let code = ts.transpileModule(readFileSync(new URL(`../src/${source}`, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText;
  for (const [from, to] of rewrites) code = code.replaceAll(from, to);
  writeFileSync(join(dir, target), code);
}
compile('entities/family-graph/model/types.ts', 'graph/types.mjs');
compile('entities/family-graph/model/buildTreeGraph.ts', 'graph/buildTreeGraph.mjs', [["from './types'", "from './types.mjs'"]]);
compile('entities/person/model/displaySettings.ts', 'person/displaySettings.mjs');
compile('widgets/tree-canvas/model/sugiyamaLayout.ts', 'layout.mjs', [["from '@/entities/person/model/displaySettings'", "from './person/displaySettings.mjs'"]]);
const { buildTreeGraph } = await import(pathToFileURL(join(dir, 'graph/buildTreeGraph.mjs')));
const { calculateLayout, UNION_SIZE } = await import(pathToFileURL(join(dir, 'layout.mjs')));
const { CARD_METRICS, ROUND_AVATAR_SIZE } = await import(pathToFileURL(join(dir, 'person/displaySettings.mjs')));
const EPSILON = 1e-6;

// Independent shape oracle; layout's own gap/resolution functions are not used.
const rect = (x, y, width, height) => ({ kind: 'rect', left: x - width / 2, right: x + width / 2, top: y, bottom: y + height });
const circle = (x, y, radius) => ({ kind: 'circle', x, y, radius });
function intersects(a, b) {
  if (a.kind === 'rect' && b.kind === 'rect') {
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > EPSILON &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > EPSILON;
  }
  if (a.kind === 'circle' && b.kind === 'circle') {
    return a.radius + b.radius - Math.hypot(a.x - b.x, a.y - b.y) > EPSILON;
  }
  const c = a.kind === 'circle' ? a : b;
  const r = a.kind === 'rect' ? a : b;
  const nearestX = Math.max(r.left, Math.min(c.x, r.right));
  const nearestY = Math.max(r.top, Math.min(c.y, r.bottom));
  return c.radius - Math.hypot(c.x - nearestX, c.y - nearestY) > EPSILON;
}
test('shape oracle: touching is allowed; positive intersection is detected', () => {
  for (const [a, touch, overlap] of [
    [rect(0, 0, 10, 10), rect(10, 0, 10, 10), rect(9.9, 0, 10, 10)],
    [circle(0, 0, 5), circle(10, 0, 5), circle(9.9, 0, 5)],
    [rect(0, 0, 10, 10), circle(10, 5, 5), circle(9.9, 5, 5)]
  ]) {
    assert.equal(intersects(a, touch), false);
    assert.equal(intersects(a, overlap), true);
    assert.equal(intersects(overlap, a), true);
  }
  assert.equal(intersects(rect(0, 0, 10, 10), circle(8, -3, 4)), false, 'near corner, bounding boxes overlap but shapes do not');
  assert.equal(intersects(circle(0, 0, 5), circle(0, 0, 2)), true);
});

function fixture(seed, chain = false) {
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const people = [], links = [];
  const person = (id, sex) => {
    people.push({ id, treeId: 'synthetic', givenName: id, surname: '', fullName: id, sex,
      livingStatus: 'unknown', privacyStatus: 'private', avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-10-14' });
    return id;
  };
  const link = (a, b, type) => links.push({ id: `r${links.length}`, treeId: 'synthetic', fromPersonId: a, toPersonId: b, type, createdAt: '2026-10-14' });
  const owner = person('owner', seed % 2 ? 'female' : 'male');
  const marriages = 2 + seed % 3;
  for (let m = 0; m < marriages; m++) {
    const spouse = person(`spouse${m}`, seed % 2 ? 'male' : 'female');
    link(owner, spouse, 'spouse');
    const count = 1 + Math.floor(random() * 4);
    for (let c = 0; c < count; c++) {
      const child = person(`child${m}_${c}`, random() < 0.5 ? 'male' : 'female');
      link(owner, child, 'parent'); link(spouse, child, 'parent');
      if (random() < 0.6) {
        const partner = person(`partner${m}_${c}`, 'unknown'); link(child, partner, 'spouse');
        const grandchild = person(`grandchild${m}_${c}`, 'unknown');
        link(child, grandchild, 'parent'); link(partner, grandchild, 'parent');
      }
    }
    if (chain && m === 0) {
      const other = person('remarried', 'unknown'); link(spouse, other, 'spouse');
      const later = person('chainEnd', 'female'); link(other, later, 'spouse');
      const child = person('chainChild', 'unknown'); link(other, child, 'parent'); link(later, child, 'parent');
    }
  }
  return { people, links, centre: seed % 2 ? owner : null };
}
function check(input, template) {
  const graph = buildTreeGraph(input.people, input.links);
  const nodes = [...graph.persons.values(), ...graph.unions.values()];
  const metrics = CARD_METRICS[template];
  const layout = calculateLayout(nodes, graph.edges, metrics, undefined, input.centre);
  assert.deepEqual(layout, calculateLayout(nodes, graph.edges, metrics, undefined, input.centre), 'deterministic layout');
  assert.deepEqual(layout.nodes.map(n => n.id).sort(), nodes.map(n => n.id).sort(), 'all nodes preserved');
  const shapes = [];
  for (const entry of layout.nodes) {
    const { x, y } = entry.position;
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `nonfinite coordinate: ${entry.id}`);
    if (entry.node.kind === 'person') {
      const envelope = rect(x, y, metrics.width, metrics.height);
      const visible = template === 'round' ? circle(x, y + ROUND_AVATAR_SIZE / 2, ROUND_AVATAR_SIZE / 2) : envelope;
      shapes.push({ id: entry.id, person: true, envelope, visible });
    } else if (!entry.node.isSingleParent) {
      const partners = entry.node.partners.map(id => layout.nodes.find(n => n.id === id).position.x);
      assert.ok(x >= Math.min(...partners) - EPSILON && x <= Math.max(...partners) + EPSILON, `ring outside its partners: ${entry.id}`);
      shapes.push({ id: entry.id, person: false, visible: circle(x, y + (template === 'round' ? ROUND_AVATAR_SIZE : metrics.height) / 2, UNION_SIZE / 2) });
    }
  }
  const collisions = [];
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    const a = shapes[i], b = shapes[j];
    // Person envelopes protect round labels; rings are tested against actual photos.
    if (intersects(a.person && b.person ? a.envelope : a.visible, a.person && b.person ? b.envelope : b.visible)) {
      collisions.push({ a: a.id, b: b.id, shapes: [a.visible, b.visible] });
    }
  }
  return collisions;
}
for (const template of Object.keys(CARD_METRICS)) {
  test(`${template}: 200 seeded synthetic trees, including remarriage chains, have no overlaps`, () => {
    const failures = [];
    for (let i = 0; i < 200; i++) {
      const seed = 20261014 + i;
      const input = fixture(seed, i % 2 === 0);
      const original = JSON.stringify(input);
      const collisions = check(input, template);
      assert.equal(JSON.stringify(input), original, 'input unchanged');
      if (collisions.length) failures.push({ seed, collisions });
    }
    assert.equal(failures.length, 0, `${failures.length}/200 layouts overlap; first: ${JSON.stringify(failures[0])}`);
  });
}
