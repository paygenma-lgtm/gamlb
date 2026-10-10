// Эталон MyHeritage: наша раскладка на их персонах против их координат.
//
// Для каждого из 56 срезов (docs/myheritage/layouts/*.json — ответы сервера
// MyHeritage с готовыми прямоугольниками карточек) строится наш граф и
// считается `calculateLayout` с тем же корнем. Сравниваются не пиксели, а
// правила: ряды поколений, порядок в ряду, зазоры между супругами и соседями,
// центр пары над блоком потомков, шаг рядов. Итог по каждому срезу — отчёт,
// который сверяется со снимком `fixtures/myheritage-layout.snapshot.json`.
//
// Снимок фиксирует ТЕКУЩЕЕ поведение, включая расхождения с образцом
// (план по древу, этап 1): так ни одна правка раскладки не пройдёт незамеченной,
// а каждый следующий этап меняет снимок только там, где владелец сказал «да».
// Обновить снимок: `$env:MH_SNAPSHOT_UPDATE='1'; node --test apps/web-tree/tests/myheritage-layout.test.mjs`.
//
// Запуск: node --test apps/web-tree/tests/myheritage-layout.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { MH_CARD, MH_GAPS, MH_ROW_STEP, loadSlices, sliceToTree } from './helpers/myheritage-slice.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const layoutsDir = join(here, '..', '..', '..', 'docs', 'myheritage', 'layouts');
const snapshotPath = join(here, 'fixtures', 'myheritage-layout.snapshot.json');

// ── Компиляция модулей раскладки, как в sugiyama-layout.test.mjs ────────────
const outDir = mkdtempSync(join(tmpdir(), 'gamlb-mh-layout-'));
mkdirSync(join(outDir, 'graph'), { recursive: true });
mkdirSync(join(outDir, 'person'), { recursive: true });

function compile(sourceUrl, targetPath, rewrites) {
  const source = readFileSync(sourceUrl, 'utf8');
  let js = ts.transpileModule(source, {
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
const { calculateLayout, LAYER_SPACING, NODE_HEIGHT } = await import(`file://${join(outDir, 'sugiyamaLayout.js')}`);
const { CARD_METRICS } = await import(`file://${join(outDir, 'person/displaySettings.js')}`);

const metrics = CARD_METRICS.standard;
/** Их единица → наш пиксель: по ширине карточки, потому что всё горизонтальное у них кратно ей. */
const scaleX = metrics.width / MH_CARD.width;
const round1 = (value) => Math.round(value * 10) / 10;
/** Наш горизонтальный размер в их единицах. */
const toMh = (px) => round1(px / scaleX);

const slices = loadSlices(layoutsDir);

// ── Отчёт по одному срезу ───────────────────────────────────────────────────

/**
 * Что сравнивается:
 *  - rows: ряд поколения каждого человека у них (0 — верхний) против нашего слоя;
 *    `rowMismatches` — сколько людей стоят не в том ряду относительно корня;
 *  - orderMismatches — сколько людей в ряду стоят не на том месте слева направо;
 *  - gaps — наши зазоры (в их единицах) между соседями по ряду, отдельно для
 *    супругов, братьев/сестёр и остальных; у них 34 / 57 / 57;
 *  - coupleOffsetMax — насколько кольцо пары (центр между супругами) ушло от
 *    середины блока её потомков в этом срезе; у них всегда 0;
 *  - rowStep — наш шаг рядов в их единицах (их 188 при карточке 102).
 */
function reportFor(name, slice) {
  const tree = sliceToTree(slice);
  const graph = buildTreeGraph(tree.people, tree.relationships);
  const nodes = [...graph.persons.values(), ...graph.unions.values()];
  const result = calculateLayout(nodes, graph.edges, metrics, undefined, tree.rootId);
  const ours = new Map(result.nodes.map((entry) => [entry.id, entry]));
  const rootOurs = ours.get(tree.rootId);
  assert.ok(rootOurs, `${name}: корень ${tree.rootId} не разложен`);
  const rootMh = tree.layout.get(tree.rootId);

  // Ряды: относительно корня, чтобы не зависеть от нумерации слоёв.
  const rowMismatchIds = [];
  tree.people.forEach((person) => {
    const mh = tree.layout.get(person.id);
    const our = ours.get(person.id);
    if (!our || mh.row - rootMh.row !== our.layer - rootOurs.layer) rowMismatchIds.push(person.id);
  });
  rowMismatchIds.sort();

  // Порядок в ряду: их ряд → люди по l; у нас те же люди по x.
  const byRow = new Map();
  tree.people.forEach((person) => {
    const row = tree.layout.get(person.id).row;
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push(person.id);
  });
  let orderMismatches = 0;
  byRow.forEach((ids) => {
    const theirs = [...ids].sort((a, b) => tree.layout.get(a).left - tree.layout.get(b).left);
    const mine = [...ids].filter((id) => ours.has(id)).sort((a, b) => ours.get(a).position.x - ours.get(b).position.x);
    theirs.forEach((id, position) => {
      if (mine[position] !== id) orderMismatches += 1;
    });
  });

  // Зазоры между соседями одного ряда (по нашему порядку), классифицированные по их семьям.
  const spouseKey = new Set();
  const siblingsOf = new Map();
  tree.families.forEach((family) => {
    if (family.husband && family.wife) spouseKey.add(`${family.husband}|${family.wife}`).add(`${family.wife}|${family.husband}`);
    family.children.forEach((childId) => siblingsOf.set(childId, family.id));
  });
  // Зазор измеряется только между соседями, которые и у нас стоят в одном слое:
  // человек, ушедший в другой ряд, уже учтён в rowMismatchIds. Отрицательный
  // зазор — карточки наложились друг на друга.
  const gaps = { spouse: [], sibling: [], other: [] };
  let overlaps = 0;
  byRow.forEach((ids) => {
    const mine = ids.filter((id) => ours.has(id)).sort((a, b) => ours.get(a).position.x - ours.get(b).position.x);
    for (let i = 1; i < mine.length; i += 1) {
      const left = ours.get(mine[i - 1]);
      const right = ours.get(mine[i]);
      if (left.layer !== right.layer) continue;
      const gap = toMh(right.position.x - metrics.width / 2 - (left.position.x + metrics.width / 2));
      if (gap < 0) overlaps += 1;
      const pair = `${mine[i - 1]}|${mine[i]}`;
      if (spouseKey.has(pair)) gaps.spouse.push(gap);
      else if (siblingsOf.has(mine[i - 1]) && siblingsOf.get(mine[i - 1]) === siblingsOf.get(mine[i])) gaps.sibling.push(gap);
      else gaps.other.push(gap);
    }
  });
  const range = (values) => (values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values), n: values.length });

  // Пара над блоком потомков: центр между супругами против середины протяжения всех потомков.
  const childrenOfFamily = new Map(tree.families.map((family) => [family.id, family.children]));
  const familiesOfParent = new Map();
  tree.families.forEach((family) => {
    [family.husband, family.wife].forEach((id) => {
      if (!id) return;
      if (!familiesOfParent.has(id)) familiesOfParent.set(id, []);
      familiesOfParent.get(id).push(family.id);
    });
  });
  const descendantsOf = (familyId, seen = new Set()) => {
    const out = [];
    (childrenOfFamily.get(familyId) ?? []).forEach((childId) => {
      if (seen.has(childId)) return;
      seen.add(childId);
      out.push(childId);
      (familiesOfParent.get(childId) ?? []).forEach((next) => out.push(...descendantsOf(next, seen)));
    });
    return out;
  };
  let coupleOffsetMax = 0;
  tree.families.forEach((family) => {
    if (!family.husband || !family.wife || family.children.length === 0) return;
    const h = ours.get(family.husband);
    const w = ours.get(family.wife);
    const block = descendantsOf(family.id).map((id) => ours.get(id)).filter(Boolean);
    if (!h || !w || block.length === 0) return;
    const coupleCentre = (h.position.x + w.position.x) / 2;
    const left = Math.min(...block.map((entry) => entry.position.x)) - metrics.width / 2;
    const right = Math.max(...block.map((entry) => entry.position.x)) + metrics.width / 2;
    coupleOffsetMax = Math.max(coupleOffsetMax, Math.abs(toMh(coupleCentre - (left + right) / 2)));
  });

  return {
    persons: tree.people.length,
    families: tree.families.length,
    rows: tree.rows,
    rowMismatches: rowMismatchIds.length,
    rowMismatchIds,
    orderMismatches,
    overlaps,
    gaps: { spouse: range(gaps.spouse), sibling: range(gaps.sibling), other: range(gaps.other) },
    coupleOffsetMax: round1(coupleOffsetMax),
    rowStep: round1((NODE_HEIGHT + LAYER_SPACING) / (metrics.height / MH_CARD.height))
  };
}

// ── Тесты ───────────────────────────────────────────────────────────────────

test('срезы MyHeritage читаются: 56 файлов, у каждого корень среди карточек', () => {
  assert.equal(slices.length, 56);
  slices.forEach(({ name, slice }) => {
    const tree = sliceToTree(slice);
    assert.ok(tree.people.some((person) => person.id === tree.rootId), `${name}: нет корня`);
    assert.ok(tree.families.length > 0, `${name}: нет семей`);
    const ids = new Set(tree.people.map((person) => person.id));
    tree.relationships.forEach((rel) => {
      assert.ok(ids.has(rel.fromPersonId) && ids.has(rel.toPersonId), `${name}: связь ${rel.id} на отсутствующую персону`);
    });
  });
});

test('образец: их константы — 34 / 57, ряд 188, карточка 220×102', () => {
  assert.deepEqual(MH_GAPS, { spouse: 34, sibling: 57, family: 57 });
  assert.equal(MH_ROW_STEP, 188);
  assert.deepEqual(MH_CARD, { width: 220, height: 102 });
});

const reports = Object.fromEntries(slices.map(({ name, slice }) => [name, reportFor(name, slice)]));

const summary = (() => {
  const values = Object.values(reports);
  const sum = (pick) => values.reduce((total, report) => total + pick(report), 0);
  const allGaps = (kind) => values.flatMap((report) => (report.gaps[kind] ? [report.gaps[kind].min, report.gaps[kind].max] : []));
  const spread = (list) => (list.length === 0 ? null : { min: Math.min(...list), max: Math.max(...list) });
  return {
    slices: values.length,
    persons: sum((report) => report.persons),
    rowMismatches: sum((report) => report.rowMismatches),
    orderMismatches: sum((report) => report.orderMismatches),
    overlaps: sum((report) => report.overlaps),
    gaps: { spouse: spread(allGaps('spouse')), sibling: spread(allGaps('sibling')), other: spread(allGaps('other')) },
    coupleOffsetMax: Math.max(...values.map((report) => report.coupleOffsetMax)),
    rowStep: values[0]?.rowStep ?? null,
    cardMetrics: { width: metrics.width, height: metrics.height, scaleX: round1(scaleX) }
  };
})();

const snapshotNow = { _summary: summary, ...reports };

if (process.env.MH_SNAPSHOT_UPDATE === '1') {
  mkdirSync(join(here, 'fixtures'), { recursive: true });
  writeFileSync(snapshotPath, `${JSON.stringify(snapshotNow, null, 2)}\n`);
}

test('снимок текущей раскладки на срезах MyHeritage не изменился', () => {
  assert.ok(existsSync(snapshotPath), 'нет снимка: создать через MH_SNAPSHOT_UPDATE=1');
  const expected = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  assert.deepEqual(Object.keys(snapshotNow).sort(), Object.keys(expected).sort(), 'набор срезов изменился');

  // Сначала собрать все разошедшиеся срезы — в отчёте об ошибке видно, где
  // именно изменилась раскладка, а не только первый попавшийся срез.
  const changed = Object.keys(expected)
    .filter((name) => name !== '_summary')
    .filter((name) => JSON.stringify(snapshotNow[name]) !== JSON.stringify(expected[name]));
  assert.deepEqual(changed, [], `раскладка изменилась в срезах: ${changed.join(', ')}`);
  assert.deepEqual(snapshotNow._summary, expected._summary, 'изменилась сводка по всем срезам');
});
