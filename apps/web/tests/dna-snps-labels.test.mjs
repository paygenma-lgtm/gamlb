import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { segmentCsv } from '../src/features/dna/dnaModel.js';
import { dnaTexts } from '../src/features/dna/dnaTexts.js';

// После правила сегментов версии 3 поле snps — число идентичных маркеров
// (apps/api/src/dnaMatcher.js). Подписи должны называть его так.
const read = rel => fs.readFile(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

test('CSV сегментов называет последний столбец числом идентичных маркеров', () => {
  const csv = segmentCsv({ segments: [{ chromosome: 1, startPosition: 100, endPosition: 500, cm: 7.5, snps: 400 }] });
  const [header, row, extra] = csv.split('\r\n');
  assert.equal(header, 'chromosome,start_bp_GRCh37,end_bp_GRCh37,candidate_HIR_cM,shared_identical_markers');
  assert.equal(row, '1,100,500,7.5,400');
  assert.equal(extra, undefined);
  assert.doesNotMatch(csv, /shared_callable_positions/);
});

test('ключ заголовка таблицы сегментов есть на трёх языках и называет идентичные SNP', () => {
  const expected = { de: /Identische SNP/, en: /Identical SNPs/, ru: /Идентичные SNP/ };
  for (const [lang, pattern] of Object.entries(expected)) {
    const text = dnaTexts[lang]['dna-identical-snps'];
    assert.equal(typeof text, 'string', lang);
    assert.match(text, pattern, lang);
  }
});

test('таблица сегментов не выводит голый заголовок SNP, а берёт его из словаря', async () => {
  const jsx = await read('../src/features/dna/DnaCompareResult.jsx');
  assert.doesNotMatch(jsx, /<th>SNP<\/th>/);
  assert.match(jsx, /<th>\{t\('dna-identical-snps'\)\}<\/th>/);
});

test('метка метода в предпросмотре ops совпадает с боевой', async () => {
  const preview = await read('../../../ops/preview-dna.mjs');
  const worker = await read('../../api/src/dnaWorker.js');
  assert.doesNotMatch(preview, /HIR_CANDIDATES_V2/);
  assert.match(preview, /HIR_STITCH_V3/);
  assert.match(worker, /HIR_STITCH_V3/);
});
