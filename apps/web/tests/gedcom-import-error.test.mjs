// Отказ импорта GEDCOM из-за цикла предков или лимита тарифа: человек видит объяснение, а не код.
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

test('лимит тарифа по деревьям и по людям объясняется своим текстом с числами', () => {
  const trees = { body: { error: 'PLAN_LIMIT_REACHED', resource: 'trees', limit: 1, current: 1 } };
  const people = { body: { error: 'PLAN_LIMIT_REACHED', resource: 'persons', limit: 500, current: 480 } };
  assert.equal(gedcomImportError(t, trees, false), '<imp-limit-trees> (1 / 1)');
  assert.equal(gedcomImportError(t, people, false), '<imp-limit-people> (480 / 500)');
});

test('лимит тарифа без чисел от сервера: текст без скобок, не код', () => {
  assert.equal(gedcomImportError(t, { body: { error: 'PLAN_LIMIT_REACHED', resource: 'trees' } }, false), '<imp-limit-trees>');
  assert.equal(gedcomImportError(t, { body: { error: 'PLAN_LIMIT_REACHED' } }, false), '<imp-limit-people>');
});

test('остальные ошибки и пустой файл — как раньше', () => {
  assert.equal(gedcomImportError(t, { body: { error: 'FILE_REQUIRED' } }, false), '<x-import>FILE_REQUIRED');
  assert.equal(gedcomImportError(t, new Error('нет сети'), false), '<x-import>нет сети');
  assert.equal(gedcomImportError(t, new Error('EMPTY_GEDCOM'), true), '<imp-empty-file>');
});

test('экран импорта пользуется этим текстом, ключ есть на всех трёх языках', async () => {
  assert.match(await read('features/gedcom/GedcomView.jsx'), /setError\(gedcomImportError\(t, e, emptyFile\)\)/);
  const i18n = await read('i18n.jsx');
  for (const key of ['imp-cycle', 'imp-limit-trees', 'imp-limit-people']) {
    assert.equal(i18n.match(new RegExp(`'${key}': '`, 'g'))?.length, 3, key);
  }
});
