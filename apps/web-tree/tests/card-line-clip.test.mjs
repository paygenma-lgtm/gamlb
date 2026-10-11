// Линия перед любой карточкой обрезается всегда (замечание владельца 11.10.2026):
// кольца между супругами, два-три брака, любая смена карточки — линия не идёт
// поверх или сквозь карточку, а кончается у её края. Карточка полупрозрачная,
// и линия, проходящая под ней, была видна на ней.
//
// Слой линий вырезается по прямоугольникам карточек (`clip-path`), поэтому
// правило общее и не зависит от того, чья это линия.
//
// Запуск: node --test apps/web-tree/tests/card-line-clip.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { cardRectsOf, clipPathData, CARD_CLIP_ID } = await import('../src/widgets/tree-canvas/model/cardClip.ts');

const RECT = { width: 119, height: 61 };
const ROUND = { width: 108, height: 96 };
const person = (id, x, y) => ({ id, type: 'person', position: { x, y } });

test('прямоугольная карточка вырезается целиком, по её размеру', () => {
  assert.deepEqual(cardRectsOf([person('a', 10, 20)], RECT, null), [{ x: 10, y: 20, width: 119, height: 61 }]);
});

test('круглая карточка: вырезается только фото 60 × 60 по центру, подпись под ним не режет линию', () => {
  assert.deepEqual(cardRectsOf([person('a', 0, 0)], ROUND, 60), [{ x: 24, y: 0, width: 60, height: 60 }]);
});

test('кольца браков и прочие узлы не вырезаются', () => {
  const nodes = [person('a', 0, 0), { id: 'u', type: 'union', position: { x: 130, y: 20 } }];
  assert.equal(cardRectsOf(nodes, RECT, null).length, 1);
});

test('контур: большой внешний прямоугольник и по одной дыре на каждую карточку', () => {
  const d = clipPathData([{ x: 10, y: 20, width: 119, height: 61 }, { x: 200, y: 20, width: 119, height: 61 }]);
  assert.equal((d.match(/M/g) ?? []).length, 3, 'внешний прямоугольник и две карточки');
  assert.ok(d.includes('M 10 20 h 119 v 61 h -119 Z'));
  assert.ok(d.includes('M 200 20 h 119 v 61 h -119 Z'));
});

test('без карточек линии не режутся вовсе', () => {
  assert.equal((clipPathData([]).match(/M/g) ?? []).length, 1);
});

test('слой линий в стилях и на холсте подключён к вырезу', () => {
  const css = readFileSync(new URL('../src/app/styles/index.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`\\.react-flow__edges\\s*\\{[^}]*clip-path:\\s*url\\(#${CARD_CLIP_ID}\\)`));
  const canvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /<clipPath id=\{CARD_CLIP_ID\} clipPathUnits="userSpaceOnUse">/);
  assert.match(canvas, /clipRule="evenodd"/);
});
