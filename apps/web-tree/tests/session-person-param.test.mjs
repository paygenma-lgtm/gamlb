// Параметр ?person=<uuid> в адресе дерева (ссылка «Переход к дереву» из раздела ДНК): читается только
// корректный идентификатор, главная точка входа применяет его до показа дерева.
// Запуск: node --test apps/web-tree/tests/session-person-param.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { readPersonIdFromLocation } = await import('../src/shared/api/locationParams.ts');

const ID = '3f2a5c1e-8d4b-4a6e-9b1c-0a1b2c3d4e5f';

test('читается корректный идентификатор человека из адреса', () => {
  assert.equal(readPersonIdFromLocation('?person=' + ID), ID);
  assert.equal(readPersonIdFromLocation('?x=1&person=' + ID), ID);
  assert.equal(readPersonIdFromLocation('?person=' + ID + '&x=1'), ID);
  assert.equal(readPersonIdFromLocation('?person=' + ID.toUpperCase()), ID.toUpperCase());
});

test('мусор, короткий или длинный идентификатор и отсутствие параметра — null', () => {
  for (const search of ['', '?', '?person=', '?person=abc', '?person=' + ID + '0', '?person=<script>', '?personx=' + ID, '?x=person=' + ID]) {
    assert.equal(readPersonIdFromLocation(search), null, search);
  }
});

test('точка входа передаёт человека из адреса в App, а не задаёт фокус сама (установка дерева его бы затёрла)', () => {
  const main = read('../src/main.tsx');
  assert.match(main, /renderApp\(result\.session, readPersonIdFromLocation\(window\.location\.search\), readViewFromLocation\(window\.location\.search\)\)/);
  assert.match(main, /focusPersonId=\{focusPersonId\}/);
  assert.doesNotMatch(main, /getState\(\)\.focusPerson/);
});

test('App применяет фокус после установки дерева; восстановленный вид главнее ссылки', () => {
  const app = read('../src/app/App.tsx');
  const effect = app.slice(app.indexOf('setTreeId(treeId);'), app.indexOf('focusPersonId, focusPerson]'));
  assert.ok(effect.indexOf('setTreeId(treeId)') < effect.indexOf('focusPerson(focusPersonId)'), 'фокус после setTreeId');
  assert.match(effect, /if \(saved\) restoreView\(saved\);\s*\n\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*else if \(focusPersonId\) focusPerson\(focusPersonId\)/);
});

test('хранилище: установка дерева сбрасывает выбор человека, поэтому фокус задаётся после неё', () => {
  const store = read('../src/shared/model/treeStore.ts');
  assert.match(store, /setTreeId: \(id\) =>[\s\S]{0,700}selectedPersonId: null/, 'setTreeId сбрасывает выбор');
  assert.match(store, /focusPerson: \(personId\) =>[\s\S]{0,400}selectedPersonId: personId/, 'focusPerson задаёт выбор');
});
