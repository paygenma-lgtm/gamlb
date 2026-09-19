// Геометрия линий родословной.
//
// Владелец сравнил новый экран с виджетом на главной и сказал: «там всё
// плавно и ровно, а тут топорная работа». Причина была буквальная — в
// edges.tsx стоял радиус скругления 0, а функция сборки пути дуги вообще
// не умела. Тест держит два свойства, которые легко потерять обратно:
//
//   1. повороты скруглены, но радиус ужимается под длину отрезков, иначе
//      на близко стоящих карточках дуги наезжают друг на друга;
//   2. координаты сажаются на полпикселя — без этого линия толщиной 2 px
//      размывается на две серые полосы вместо одной чёткой.
//
// Функция чистая, поэтому проверяется напрямую, без браузера и React Flow.
// Модуль на TypeScript компилируется на лету тем же компилятором, что уже
// есть в зависимостях пакета: в edges.tsx есть JSX, и снять типы импортом
// нельзя.
//
// Запуск: node --test apps/web-tree/tests/edges-geometry.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-edges-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/ui/edges.tsx', import.meta.url), 'utf8');

// Из модуля нужна только геометрия: компоненты тянут за собой reactflow и
// react, которых в прогоне тестов нет. Обрезаем файл по первому компоненту.
const geometryOnly = source.slice(0, source.indexOf('/**\n * Ребро «партнёр → союз»'));
writeFileSync(
  join(outDir, 'edges.js'),
  ts.transpileModule(geometryOnly.replace(/^import .*$/gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);

const { roundedPolyline } = await import(`file://${join(outDir, 'edges.js')}`);

/** Команды пути одной строкой: удобно сравнивать состав, а не числа. */
const commandsOf = (path) => (path.match(/[MLQ]/g) ?? []).join('');

test('из одной точки получается только переход к ней', () => {
  assert.equal(roundedPolyline([[10, 20]], 12), 'M 10.5 20.5');
});

test('прямая линия остаётся прямой', () => {
  const path = roundedPolyline(
    [
      [10, 20],
      [10, 200]
    ],
    12
  );
  assert.equal(commandsOf(path), 'ML');
  assert.equal(path, 'M 10.5 20.5 L 10.5 200.5');
});

test('поворот скругляется дугой', () => {
  // Ломаная вниз, вбок и снова вниз — форма линии от родителя к ребёнку.
  const path = roundedPolyline(
    [
      [100, 0],
      [100, 100],
      [300, 100],
      [300, 200]
    ],
    12
  );
  // Два поворота: у каждого отрезок до дуги и сама дуга, в конце — выход.
  assert.equal(commandsOf(path), 'MLQLQL');
  assert.match(path, /Q 100\.5 100\.5/, 'первый поворот опирается на угол');
  assert.match(path, /Q 300\.5 100\.5/, 'второй поворот опирается на угол');
});

test('на коротких отрезках радиус ужимается', () => {
  // Отрезки по 6 px: половина — 3 px, это меньше запрошенных 12.
  const path = roundedPolyline(
    [
      [0, 0],
      [0, 6],
      [6, 6]
    ],
    12
  );
  assert.equal(commandsOf(path), 'MLQL');
  // Дуга начинается на 3 px выше угла, а не на 12: иначе она вышла бы
  // за пределы самого отрезка.
  assert.match(path, /L 0\.5 3\.5/);
});

test('совсем короткий отрезок скругления не получает', () => {
  const path = roundedPolyline(
    [
      [0, 0],
      [0, 1],
      [1, 1]
    ],
    12
  );
  assert.equal(commandsOf(path), 'MLL', 'остаётся прямой угол');
});

test('радиус ноль возвращает строгие прямые углы', () => {
  const path = roundedPolyline(
    [
      [0, 0],
      [0, 100],
      [100, 100]
    ],
    0
  );
  assert.equal(commandsOf(path), 'MLL');
});

test('координаты садятся на полпикселя', () => {
  const path = roundedPolyline(
    [
      [10.2, 20.8],
      [10.2, 200.4]
    ],
    12
  );
  assert.equal(path, 'M 10.5 21.5 L 10.5 200.5');
});

test('повтор точки не ломает путь', () => {
  // Раскладка может выдать совпадающие координаты: деление на длину
  // отрезка в этом случае дало бы NaN.
  const path = roundedPolyline(
    [
      [50, 50],
      [50, 50],
      [150, 50]
    ],
    12
  );
  assert.ok(!path.includes('NaN'), `в пути NaN: ${path}`);
  assert.equal(commandsOf(path), 'MLL');
});

test('пустой список точек даёт пустой путь', () => {
  assert.equal(roundedPolyline([], 12), '');
});
