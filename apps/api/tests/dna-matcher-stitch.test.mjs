import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsToBuffer } from '../src/dnaGenotypes.js';
import {
  compareGenotypeStores,
  DNA_MATCH_ALGORITHM_VERSION,
  MIN_STITCH_IDENTICAL_SNPS,
  MIN_SEGMENT_IDENTICAL_SNPS,
  MAX_MISMATCHES_BETWEEN_STITCHES,
  MAX_SEGMENT_GAP_BP
} from '../src/dnaMatcher.js';
import { isGeneticMapAvailable } from '../src/geneticMap.js';

// Все данные синтетические. Коды: AA=9, AC=10 (полуидентичен AA), CC=18 (несовпадение с AA).
const AA = 9, AC = 10, CC = 18;
const STEP = 25000; // 400 маркеров = 10 Мб, заметно больше 7 cM

// Спецификация: список кусков { n, kind: 'id'|'half'|'mm', gap?: пар оснований перед куском, chr?, step? }.
function build(spec, { chr = 1, start = 1000000, step = STEP } = {}) {
  const a = [], b = [];
  let pos = start, curChr = chr;
  for (const part of spec) {
    if (part.chr && part.chr !== curChr) { curChr = part.chr; pos = start; }
    if (part.gap) pos += part.gap;
    const code = part.kind === 'id' ? [AA, AA] : part.kind === 'half' ? [AA, AC] : [AA, CC];
    for (let i = 0; i < part.n; i++) {
      pos += part.step || step;
      a.push({ chr: curChr, pos, code: code[0] }); b.push({ chr: curChr, pos, code: code[1] });
    }
  }
  return { a, b, bufA: recordsToBuffer(a), bufB: recordsToBuffer(b) };
}
const run = spec => { const x = build(spec); return compareGenotypeStores(x.bufA, x.bufB); };
const id = n => ({ n, kind: 'id' }), half = n => ({ n, kind: 'half' }), mm = n => ({ n, kind: 'mm' });

test('genetic map is available for the matcher tests', () => { assert.equal(isGeneticMapAvailable(), true); });

test('algorithm constants describe the stitch rule and version 3', () => {
  assert.equal(DNA_MATCH_ALGORITHM_VERSION, 3);
  assert.equal(MIN_STITCH_IDENTICAL_SNPS, 50);
  assert.equal(MIN_SEGMENT_IDENTICAL_SNPS, 400);
  assert.equal(MAX_MISMATCHES_BETWEEN_STITCHES, 1);
  assert.equal(MAX_SEGMENT_GAP_BP, 1000000);
});

test('399 identical markers do not form a segment, 400 do', () => {
  assert.equal(run([id(399)]).segmentCount, 0);
  const r = run([id(400)]);
  assert.equal(r.segmentCount, 1);
  assert.equal(r.segments[0].snps, 400);
});

test('half-identical markers do not count towards the 400, but stay inside the segment', () => {
  assert.equal(run([id(399), half(100)]).segmentCount, 0);
  assert.equal(run([id(200), half(100), id(199)]).segmentCount, 0);
  const r = run([id(200), half(100), id(200)]);
  assert.equal(r.segmentCount, 1);
  assert.equal(r.segments[0].snps, 400);
});

test('one mismatch between two chains is tolerated, two in a row are not', () => {
  const one = run([id(200), mm(1), id(200)]);
  assert.equal(one.segmentCount, 1);
  assert.equal(one.segments[0].snps, 400);
  assert.equal(run([id(200), mm(2), id(200)]).segmentCount, 0);
});

test('a clean stretch shorter than 50 identical markers breaks the segment, 50 keeps it', () => {
  assert.equal(run([id(200), mm(1), id(49), mm(1), id(200)]).segmentCount, 0);
  const r = run([id(200), mm(1), id(50), mm(1), id(200)]);
  assert.equal(r.segmentCount, 1);
  assert.equal(r.segments[0].snps, 450);
});

test('many single mismatches are fine while every chain between them has 50 identical', () => {
  const r = run([id(100), mm(1), id(100), mm(1), id(100), mm(1), id(100)]);
  assert.equal(r.segmentCount, 1);
  assert.equal(r.segments[0].snps, 400);
});

test('segment edges are the first and the last identical-run markers, not the mismatches', () => {
  const x = build([mm(1), id(400), mm(1)]);
  const r = compareGenotypeStores(x.bufA, x.bufB);
  assert.equal(r.segmentCount, 1);
  assert.equal(r.segments[0].startPosition, x.a[1].pos);
  assert.equal(r.segments[0].endPosition, x.a[400].pos);
});

test('a gap above 1 Mb inside a clean stretch cannot bridge two sparse islands', () => {
  assert.equal(run([id(350), { ...id(350), gap: 30000000 }]).segmentCount, 0);
});

test('a gap of exactly 1 000 000 bp is allowed, 1 000 001 is not', () => {
  const edge = run([id(200), { ...id(200), gap: 1000000 - STEP }]);
  assert.equal(edge.segmentCount, 1);
  const over = run([id(200), { ...id(200), gap: 1000001 - STEP }]);
  assert.equal(over.segmentCount, 0);
});

test('chromosome changes never join segments', () => {
  assert.equal(run([id(350), { ...id(350), chr: 2 }]).segmentCount, 0);
  const two = run([id(400), { ...id(400), chr: 2 }]);
  assert.equal(two.segmentCount, 2);
});

test('a span below 7 cM is not a segment', () => {
  const x = build([id(400)], { step: 1000 });
  assert.equal(compareGenotypeStores(x.bufA, x.bufB).segmentCount, 0);
});

test('the comparison is symmetric', () => {
  const x = build([id(250), mm(1), id(250), mm(3), id(500), half(80), id(120)]);
  const ab = compareGenotypeStores(x.bufA, x.bufB), ba = compareGenotypeStores(x.bufB, x.bufA);
  assert.deepEqual(ab, ba);
  assert.ok(ab.segmentCount >= 1);
});

test('empty stores give no segments and a truncated store is rejected', () => {
  assert.equal(compareGenotypeStores(Buffer.alloc(0), Buffer.alloc(0)).segmentCount, 0);
  assert.throws(() => compareGenotypeStores(Buffer.alloc(7), Buffer.alloc(6)), /INVALID_GENOTYPE_STORE/);
});

test('result fields keep their names and totalCm is the sum of segments', () => {
  const r = run([id(400), mm(2), id(400)]);
  assert.equal(r.segmentCount, 2);
  for (const s of r.segments) assert.deepEqual(Object.keys(s).sort(), ['chromosome', 'cm', 'endPosition', 'snps', 'startPosition']);
  assert.ok(Math.abs(r.totalCm - r.segments.reduce((n, s) => n + s.cm, 0)) <= 0.01);
  assert.equal(r.sharedSnps, 802);
  assert.ok(r.coverage > 0 && r.coverage <= 1);
});

test('a fully identical pair gives one segment per chromosome and full coverage', () => {
  const r = run([id(500), { ...id(500), chr: 2 }]);
  assert.equal(r.segmentCount, 2);
  assert.ok(r.coverage >= 0.95);
});
