// Карточки — размером как у MyHeritage (замечание владельца 10.10.2026 со
// снимками: «подгони размер карточек как у них, если надо менять шрифт —
// меняй»). У MyHeritage карточка на экране 154 × 71 px.
//
// Запуск: node --test apps/web-tree/tests/card-size-myheritage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { CARD_METRICS, RECT_CARD_DESIGN, RECT_CARD_SCALE } = await import('../src/entities/person/model/displaySettings.ts');

test('обычная карточка — 154 × 71, как у MyHeritage', () => {
  assert.deepEqual(CARD_METRICS.standard, { width: 154, height: 71 });
});

test('все прямоугольные шаблоны — шириной 154; внутри — прежняя раскладка, уменьшенная целиком', () => {
  for (const template of ['compact', 'standard', 'detailed']) {
    assert.equal(CARD_METRICS[template].width, 154, template);
    assert.equal(CARD_METRICS[template].height, Math.round(RECT_CARD_DESIGN[template].height * RECT_CARD_SCALE), template);
    assert.equal(RECT_CARD_DESIGN[template].width, 228, `${template}: расчёты ширины текста прежние`);
  }
});

test('карточка выводит содержимое уменьшенным вместе со шрифтом и фото', () => {
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /transform: `scale\(\$\{RECT_CARD_SCALE\}\)`/);
  assert.match(node, /transformOrigin: 'top left'/);
});

test('просвет между поколениями в «Древе» — 60, как у MyHeritage', () => {
  // Замечание владельца 10.10 со снимком: «слишком большое расстояние». У
  // MyHeritage при карточке 154 × 71 между рядами 60 px (снимки 1 и 12а),
  // у нас было 80.
  const layout = readFileSync(new URL('../src/widgets/tree-canvas/model/sugiyamaLayout.ts', import.meta.url), 'utf8');
  assert.match(layout, /export const LAYER_SPACING_WITH_ICONS = 60;/);
});

test('контур обычной карточки — тонкий, 0.5 px (внутренней тенью: рамку браузер округляет)', () => {
  // Замечание владельца 10.10: «обрамление вокруг карточки слишком жирное»;
  // на самом крупном увеличении 1 px становился почти 2.
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /'rounded-xl border-0 bg-white\/5 shadow-\[inset_0_0_0_0\.5px_rgba\(255,255,255,0\.12\)/);
});