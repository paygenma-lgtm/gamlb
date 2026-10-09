// Вид «Альбом» на экране древа.
//
// Решение владельца 04.10.2026 (наброски и картинка владельца): переключатель
// «Вид: Древо | Альбом»; в «Альбоме» — те же люди, линии и кольца брака, но
// круглые фото с именем и годами, без значков; щелчок по фото открывает
// панель человека; раскрытие — стрелками ⌃ (предки) и ⌄ (дети и внуки) только
// у крайних рядов, где родня скрыта; повторное нажатие возвращает прежний вид.
//
// Запуск: node --test apps/web-tree/tests/album-view.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const store = read('../src/shared/model/treeStore.ts');
const canvas = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
const hook = read('../src/widgets/tree-canvas/model/useFamilyTree.ts');
const node = read('../src/entities/person/ui/PersonNode.tsx');
const toolbar = read('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx');
const drawer = read('../src/widgets/person-drawer/ui/PersonDrawer.tsx');
const app = read('../src/app/App.tsx');

test('переключатель «Вид: Древо | Альбом» на панели инструментов', () => {
  assert.match(toolbar, /aria-label=\{t\('toolbar\.view'\)\}/);
  assert.match(toolbar, /t\(isAlbum \? 'toolbar\.viewAlbum' : 'toolbar\.viewTree'\)/);
  assert.match(toolbar, /setView\('canvas'\);\s*setAlbum\(isAlbum\);/);
});

test('«Альбом»: круглые фото с годами, без значков и меню родни', () => {
  assert.match(
    canvas,
    /template: 'round' as const, showGhostButtons: false, showEditIcon: false, showLifeYears: true/
  );
  // Обработчики значков в «Альбоме» карточке не передаются.
  assert.match(canvas, /\.\.\.\(album\s*\?\s*\{ album: true, pressedArrow: albumArrow, onAlbumArrow: pressAlbumArrow \}/);
  assert.match(node, /\{album && yearsShort \? \(/);
});

test('щелчок по фото в «Альбоме» открывает панель, в «Древе» — только выбор', () => {
  assert.match(canvas, /if \(album\) openDrawer\(node\.id\);\s*else selectPerson\(node\.id\);/);
});

test('стрелки — только у крайних рядов и только где родня скрыта', () => {
  assert.match(hook, /entry\.position\.y === top &&[\s\S]*link\.toPersonId === id && !onScreen\.has\(link\.fromPersonId\)/);
  assert.match(hook, /entry\.position\.y === bottom &&[\s\S]*link\.fromPersonId === id && !onScreen\.has\(link\.toPersonId\)/);
  // Нажатая стрелка остаётся — чтобы вернуться повторным нажатием.
  assert.match(hook, /if \(pressedArrow\) \(pressedArrow\.direction === 'up' \? up : down\)\.add\(pressedArrow\.personId\);/);
  assert.match(node, /onAlbumArrow\(person\.id, 'up'\)/);
  assert.match(node, /onAlbumArrow\(person\.id, 'down'\)/);
});

test('⌃ — человек в центр, как пилюля (09.10); ⌄ — дети и внуки; повтор возвращает вид', () => {
  const body = store.slice(store.indexOf('pressAlbumArrow: (personId, direction) =>'));
  assert.match(body, /if \(pressed && pressed\.personId === personId && pressed\.direction === direction\) \{\s*return \{ \.\.\.pressed\.before, albumArrow: null \};/);
  assert.match(body, /direction === 'up'\s*\? nextPillState\(before, personId\)\s*: \{ lineFor: personId, lineMode: 'descendants' as const, genUp: 0, genDown: FAMILY_DEPTH \}/);
});

test('панель в «Альбоме»: «Открыть в древе» вместо правки и удаления', () => {
  assert.match(drawer, /\{album && onOpenInTree \? \(/);
  assert.match(drawer, /\{album \? null : \(/);
  assert.match(app, /onOpenInTree=\{\(id\) => \{\s*setAlbum\(false\);\s*selectPerson\(id\);/);
});

test('выбранное в «Альбоме» фото — золотом', () => {
  assert.match(node, /focus=\{isLineRoot \|\| \(album && selected\)\}/);
});
