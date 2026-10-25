import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DNA_SECTIONS, chromosomeRows, segmentCsv } from '../src/features/dna/dnaModel.js';
import { dnaTexts } from '../src/features/dna/dnaTexts.js';
test('shared menu exposes exactly the six approved DNA sections in order', () => {
  const context = { window: {} }; vm.runInNewContext(readFileSync(new URL('../menu.js', import.meta.url), 'utf8'), context);
  const menu = context.window.GAMLB_MENU.find(s => s.id === 'dna');
  assert.deepEqual(Array.from(menu.items, p => p.id), DNA_SECTIONS);
  assert.deepEqual(Array.from(menu.items, p => p.labels.ru), ['Обзор','Совпадения ДНК','Y-ДНК','mtDNA','Инструменты ДНК','Управление наборами ДНК']);
});
test('all DNA text keys are translated into German, English and Russian', () => {
  assert.deepEqual(Object.keys(dnaTexts.de), Object.keys(dnaTexts.en)); assert.deepEqual(Object.keys(dnaTexts.en), Object.keys(dnaTexts.ru));
  for (const dict of Object.values(dnaTexts)) for (const value of Object.values(dict)) assert.equal(typeof value, 'string');
});
test('CSV contains explicit coordinate assembly and numeric segments', () => {
  const csv = segmentCsv({ segments: [{ chromosome: 1, startPosition: 100, endPosition: 500, cm: 7.5, snps: 700 }] });
  assert.match(csv, /start_bp_GRCh37/); assert.match(csv, /1,100,500,7.5,700/);
});
test('chromosome view includes 22 autosomes and preserves supplied scales', () => {
  const rows = chromosomeRows({ segments: [{ chromosome: 1, startPosition: 100, endPosition: 200 }], chromosomeSpans: { 1: 1000 } });
  assert.equal(rows.length, 22); assert.equal(rows[0].end, 1000); assert.equal(rows[0].segments.length, 1); assert.equal(rows[1].segments.length, 0);
});
