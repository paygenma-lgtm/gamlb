// Панель управления: чистые части.
//
//   - настройки показа карточки: чтение и запись под ключом с версией;
//   - состояние всплывающих панелей: аккордеон и закрытие по клику мимо.
//
// Оба модуля не зависят от React и браузера, поэтому проверяются напрямую:
// вместо localStorage — обычный объект.
//
// Запуск: node --test apps/web-tree/tests/tree-toolbar.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-toolbar-'));

function compile(relative, name) {
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
  writeFileSync(
    join(outDir, name),
    ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
    }).outputText
  );
}

compile('../src/entities/person/model/displaySettings.ts', 'displaySettings.js');
compile('../src/widgets/tree-toolbar/model/panels.ts', 'panels.js');

const {
  DEFAULT_CARD_DISPLAY,
  DISPLAY_SETTINGS_KEY,
  DISPLAY_SETTINGS_VERSION,
  loadDisplaySettings,
  saveDisplaySettings,
  parseDisplaySettings
} = await import(`file://${join(outDir, 'displaySettings.js')}`);
const { togglePanel, closeIfOutside } = await import(`file://${join(outDir, 'panels.js')}`);

/** Хранилище в памяти с тем же интерфейсом, что у localStorage. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    dump: () => Object.fromEntries(map)
  };
}

test('ключ хранения содержит версию структуры', () => {
  assert.ok(DISPLAY_SETTINGS_KEY.endsWith(`_v${DISPLAY_SETTINGS_VERSION}`), DISPLAY_SETTINGS_KEY);
});

test('пустое хранилище даёт значения по умолчанию', () => {
  assert.deepEqual(loadDisplaySettings(memoryStorage()), DEFAULT_CARD_DISPLAY);
  assert.deepEqual(loadDisplaySettings(null), DEFAULT_CARD_DISPLAY);
});

test('сохранённое читается обратно без потерь', () => {
  const storage = memoryStorage();
  const custom = { ...DEFAULT_CARD_DISPLAY, template: 'round', showLifeYears: false };
  saveDisplaySettings(storage, custom);
  assert.deepEqual(loadDisplaySettings(storage), custom);
});

test('запись старой версии не читается: другой ключ', () => {
  const storage = memoryStorage({ gamlb_tree_display_v0: JSON.stringify({ template: 'round' }) });
  assert.deepEqual(loadDisplaySettings(storage), DEFAULT_CARD_DISPLAY);
});

test('повреждённая запись не ломает форму', () => {
  const storage = memoryStorage({ [DISPLAY_SETTINGS_KEY]: '{не json' });
  assert.deepEqual(loadDisplaySettings(storage), DEFAULT_CARD_DISPLAY);
});

test('одно испорченное поле заменяется, остальные сохраняются', () => {
  const parsed = parseDisplaySettings({ template: 'что-то', showLifeYears: false, dimDeceased: 'yes' });
  assert.equal(parsed.template, DEFAULT_CARD_DISPLAY.template, 'незнакомый шаблон → по умолчанию');
  assert.equal(parsed.showLifeYears, false, 'правильное поле сохранено');
  assert.equal(parsed.dimDeceased, DEFAULT_CARD_DISPLAY.dimDeceased, 'строка вместо флага → по умолчанию');
});

test('отказ хранилища при записи не считается ошибкой', () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceeded');
    }
  };
  assert.doesNotThrow(() => saveDisplaySettings(broken, DEFAULT_CARD_DISPLAY));
});

test('аккордеон: открыта не более одной панели', () => {
  let state = null;
  state = togglePanel(state, 'visibility');
  assert.equal(state, 'visibility');
  state = togglePanel(state, 'settings');
  assert.equal(state, 'settings', 'открытие второй закрывает первую');
  state = togglePanel(state, 'settings');
  assert.equal(state, null, 'повторное нажатие закрывает');
});

test('клик мимо закрывает, клик внутри оставляет', () => {
  assert.equal(closeIfOutside('access', false), null);
  assert.equal(closeIfOutside('access', true), 'access');
  assert.equal(closeIfOutside(null, false), null);
});

// Название дерева — в самом левом краю панели, перед счётчиком людей
// (решение владельца 02.10.2026). Проверяется по исходнику: элемент с
// названием идёт в разметке раньше счётчика, и «GAMLB» вместо названия
// не подставляется.
test('название дерева — первым в панели, перед счётчиком людей', () => {
  const source = readFileSync(new URL('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx', import.meta.url), 'utf8');
  const markup = source.slice(source.indexOf('return (\n    <div\n      ref={rootRef}'));
  const nameAt = markup.indexOf('tree-toolbar-name');
  const countAt = markup.indexOf("t('canvas.peopleCount')");
  assert.ok(nameAt > 0, 'в панели нет элемента tree-toolbar-name');
  assert.ok(nameAt < countAt, 'название должно стоять левее счётчика людей');
  assert.doesNotMatch(source, /treeName = 'GAMLB'/, 'без названия дерева «GAMLB» не показывается');
});
