// Размер прямоугольных карточек.
//
// 10.10.2026 владелец просил размер как у MyHeritage — 154 × 71 px. 11.10.2026,
// со снимком и стрелками, он попросил убрать лишнее место в трёх местах:
// над текстом, под ним и справа от него. Решение 11.10 новее и заменяет число
// 154 × 71; шрифт и фото остаются прежними (`RECT_CARD_SCALE` не менялся).
//
// Запуск: node --test apps/web-tree/tests/card-size-myheritage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { CARD_METRICS, RECT_CARD_DESIGN, RECT_CARD_SCALE } = await import('../src/entities/person/model/displaySettings.ts');

test('обычная карточка — 119 × 61: уже и ниже прежней 154 × 71 (замечание владельца 11.10)', () => {
  assert.deepEqual(CARD_METRICS.standard, { width: 119, height: 61 });
});

test('шрифт и фото прежние: масштаб содержимого не менялся', () => {
  assert.equal(RECT_CARD_SCALE, 154 / 228);
});

test('обычный и подробный шаблоны — 119 (внутри 176), компактный — 126 (внутри 186): фото 46 px требует места', () => {
  // Под текст остаётся 108 px и у компактного: у него фото крупнее (46, не 36).
  const design = { compact: 186, standard: 176, detailed: 176 };
  const outer = { compact: 126, standard: 119, detailed: 119 };
  for (const template of ['compact', 'standard', 'detailed']) {
    assert.equal(RECT_CARD_DESIGN[template].width, design[template], `${template}: расчётная ширина содержимого`);
    assert.equal(CARD_METRICS[template].width, outer[template], template);
    assert.equal(CARD_METRICS[template].height, Math.round(RECT_CARD_DESIGN[template].height * RECT_CARD_SCALE), template);
  }
});

test('в обычной карточке помещаются три строки имени и два ряда дат: 90 px внутри', () => {
  // 4 px сверху и снизу + имя до трёх строк по 16.25 + два ряда дат по 13.75.
  const need = 8 + 3 * 16.25 + 2 * 13.75;
  assert.ok(RECT_CARD_DESIGN.standard.height >= need, `нужно ${need}, есть ${RECT_CARD_DESIGN.standard.height}`);
  assert.equal(RECT_CARD_DESIGN.standard.height, 90);
});

test('карточка выводит содержимое уменьшенным вместе со шрифтом и фото', () => {
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /transform: `scale\(\$\{RECT_CARD_SCALE\}\)`/);
  assert.match(node, /transformOrigin: 'top left'/);
});

test('просвет между поколениями в «Древе» — 60, как у MyHeritage', () => {
  // Замечание владельца 10.10 со снимком: «слишком большое расстояние». У
  // MyHeritage между рядами 60 px (снимки 1 и 12а), у нас было 80.
  const layout = readFileSync(new URL('../src/widgets/tree-canvas/model/sugiyamaLayout.ts', import.meta.url), 'utf8');
  assert.match(layout, /export const LAYER_SPACING_WITH_ICONS = 60;/);
});

test('контур обычной карточки — тонкий, 0.5 px (внутренней тенью: рамку браузер округляет)', () => {
  // Замечание владельца 10.10: «обрамление вокруг карточки слишком жирное»;
  // на самом крупном увеличении 1 px становился почти 2.
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /'rounded-xl border-0 bg-white\/5 shadow-\[inset_0_0_0_0\.5px_rgba\(255,255,255,0\.12\)/);
});
