// Опорная карточка не прыгает при пересчёте раскладки (keepAnchor.ts).
//
// Запуск: node --test apps/web-tree/tests/keep-anchor.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-keep-anchor-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/keepAnchor.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
writeFileSync(join(outDir, 'keepAnchor.js'), js);
const { viewportKeepingAnchor, MAX_ZOOM } = await import(`file://${join(outDir, 'keepAnchor.js')}`);

const pts = (entries) => new Map(Object.entries(entries));
const viewport = { x: 100, y: 50, zoom: 0.5 };

test('корень линии остаётся на месте: окно сдвигается на его смещение, умноженное на масштаб', () => {
  const before = pts({ a: { x: 0, y: 0 }, b: { x: 200, y: 150 } });
  const after = pts({ a: { x: 400, y: 0 }, b: { x: 600, y: 150 } });
  const next = viewportKeepingAnchor(before, after, ['b'], viewport);
  assert.deepEqual(next, { x: 100 - 400 * 0.5, y: 50, zoom: 0.5 });
});

test('приоритет: сначала корень линии, потом выделенный, потом любой общий', () => {
  const before = pts({ a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, c: { x: 400, y: 0 } });
  const after = pts({ a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, c: { x: 1000, y: 0 } });
  // Корня линии нет в новом наборе — берётся выделенный c.
  assert.deepEqual(viewportKeepingAnchor(before, after, ['x', 'c'], viewport), { x: 100 - 600 * 0.5, y: 50, zoom: 0.5 });
  // Ни корня, ни выделенного — первый общий по порядку нового набора: a, он не сдвинулся.
  assert.equal(viewportKeepingAnchor(before, after, [null, undefined], viewport), null);
});

test('без общих карточек или без смещения окно не трогается', () => {
  assert.equal(viewportKeepingAnchor(pts({ a: { x: 0, y: 0 } }), pts({ b: { x: 5, y: 5 } }), ['a'], viewport), null);
  assert.equal(viewportKeepingAnchor(pts({ a: { x: 7, y: 7 } }), pts({ a: { x: 7, y: 7 } }), ['a'], viewport), null);
  assert.equal(viewportKeepingAnchor(new Map(), pts({ a: { x: 7, y: 7 } }), ['a'], viewport), null);
});

test('контейнер холста не прокручивается: фокус карточки не сдвигает дерево', () => {
  // Замечание владельца 03.10: «при клике на карточку выбранная персона всегда
  // уезжает в сторону». Щелчок даёт карточке фокус, и браузер прокручивал
  // `.react-flow` (у него `overflow: hidden`, но программно он прокручивается),
  // чтобы показать её: на домашней копии scrollTop стал 86 px. Камера при этом
  // целилась верно, а весь холст уже съехал. `overflow: clip` запрещает любую
  // прокрутку контейнера. Без `!important` правило не действует: React Flow
  // ставит `overflow: hidden` во встроенный стиль обёртки.
  const css = readFileSync(new URL('../src/app/styles/index.css', import.meta.url), 'utf8');
  const rule = css.match(/^\.react-flow\s*\{([^}]*)\}/m);
  assert.ok(rule, 'в index.css нет правила для .react-flow');
  assert.match(rule[1], /overflow:\s*clip\s*!important/);
});

test('окно меняет размер: середина остаётся серединой, масштаб — по меньшему из отношений сторон', async () => {
  // Замечание владельца 03.10 (№1, вариант А): при уменьшении страницы
  // дерево оставалось крупным. Что было в середине экрана, там и остаётся.
  const { viewportOnResize } = await import(`file://${join(outDir, 'keepAnchor.js')}`);
  const before = { x: 100, y: 50, zoom: 1 };
  const next = viewportOnResize(before, { width: 1400, height: 800 }, { width: 700, height: 800 });
  assert.equal(next.zoom, 0.5, 'вдвое уже — вдвое мельче');
  // Точка холста в середине старого окна: ((700 - 100) / 1, (400 - 50) / 1) = (600, 350).
  assert.equal(next.x, 350 - 600 * 0.5);
  assert.equal(next.y, 400 - 350 * 0.5);
  // Пределы масштаба React Flow не нарушаются.
  assert.equal(viewportOnResize({ x: 0, y: 0, zoom: 0.12 }, { width: 1000, height: 600 }, { width: 200, height: 600 }).zoom, 0.1);
  assert.equal(viewportOnResize({ x: 0, y: 0, zoom: 1.8 }, { width: 500, height: 300 }, { width: 1000, height: 600 }).zoom, MAX_ZOOM);
  // Окно стало шире, высота та же — дерево не раздувается за верх и низ.
  assert.equal(viewportOnResize({ x: 0, y: 0, zoom: 0.7 }, { width: 1000, height: 800 }, { width: 1400, height: 800 }).zoom, 0.7);
  // Нулевая ширина (окно свёрнуто) окно не трогает.
  assert.equal(viewportOnResize(before, { width: 0, height: 0 }, { width: 700, height: 800 }), null);
});

test('холст следит за своим размером и пересчитывает окно', () => {
  const canvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /new ResizeObserver/, 'холст не следит за размером');
  assert.match(canvas, /viewportOnResize\(/, 'размер меняется, а окно не пересчитывается');
  assert.match(canvas, /minZoom=\{MIN_ZOOM\}/);
  assert.match(canvas, /maxZoom=\{MAX_ZOOM\}/);
});

test('самое крупное увеличение — как у MyHeritage: карточка не больше их максимума', () => {
  // Замечание владельца 10.10 со снимками: на самом крупном увеличении у нас
  // карточка вдвое больше, чем у MyHeritage. У них предел 130 % от карточки
  // 220 единиц = 286 px (docs/GAMLB-myheritage-drevo, раздел 6); наша
  // стандартная карточка с 10.10 — 154 px, как у них; предел 286 / 154 ≈ 1.86.
  assert.ok(Math.abs(154 * MAX_ZOOM - 220 * 1.3) <= 2, `на максимуме карточка ${154 * MAX_ZOOM} px, у MyHeritage 286`);
});