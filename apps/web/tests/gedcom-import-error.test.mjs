// Отказ импорта GEDCOM из-за цикла предков: человек видит объяснение, а не код RELATIONSHIP_CYCLE.
//
// Запуск: node --test apps/web/tests/gedcom-import-error.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

import { gedcomImportError } from '../src/features/gedcom/gedcomImportError.js';

const t = (key) => `<${key}>`;
const read = (file) => fs.readFile(new URL(`../src/${file}`, import.meta.url), 'utf8');

test('цикл предков объясняется своим текстом', () => {
  assert.equal(gedcomImportError(t, { body: { error: 'RELATIONSHIP_CYCLE' } }, false), '<imp-cycle>');
});

test('остальные ошибки и пустой файл — как раньше', () => {
  assert.equal(gedcomImportError(t, { body: { error: 'FILE_REQUIRED' } }, false), '<x-import>FILE_REQUIRED');
  assert.equal(gedcomImportError(t, new Error('нет сети'), false), '<x-import>нет сети');
  assert.equal(gedcomImportError(t, new Error('EMPTY_GEDCOM'), true), '<imp-empty-file>');
});

test('экран импорта пользуется этим текстом, ключ есть на всех трёх языках', async () => {
  assert.match(await read('features/gedcom/GedcomView.jsx'), /setError\(gedcomImportError\(t, e, emptyFile\)\)/);
  assert.equal((await read('i18n.jsx')).match(/'imp-cycle': '/g)?.length, 3);
});
