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
const { viewportKeepingAnchor } = await import(`file://${join(outDir, 'keepAnchor.js')}`);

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
