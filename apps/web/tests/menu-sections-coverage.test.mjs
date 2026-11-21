// Страховка шага 0 (модульный монолит): каждый пункт меню из menu.js
// обрабатывается кабинетом. Фиксируется текущая связка «меню → раздел»:
// id пункта без href обязан входить в ALL_SECTIONS и ROUTABLE_SECTIONS
// (main.jsx строит их из window.GAMLB_MENU) и иметь ветку рендера в main.jsx
// (case в sectionContent, условие active === '<id>' или массив .includes(active)).
// Пункты с href ('my-tree', 'relationships', группа 'search') ведут на другие
// страницы и веток рендера не имеют — это намеренно (main.jsx:376).
//
// Браузер не нужен: menu.js исполняется в vm с подставным window
// (образец menu-birthdays.test.mjs), main.jsx разбирается как текст.
//
// Запуск: node --test apps/web/tests/menu-sections-coverage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf построчный разбор иначе ломается.
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const loadMenu = () => {
  const context = { window: {} };
  vm.runInNewContext(read('../menu.js'), context);
  return Array.from(context.window.GAMLB_MENU);
};

const mainSource = read('../src/main.jsx');

// Разделы, у которых есть ветка рендера в main.jsx.
function collectHandledSections(text) {
  const handled = new Set();
  // case 'persons': … в sectionContent (main.jsx:346-354)
  for (const m of text.matchAll(/case '([a-z-]+)':/g)) handled.add(m[1]);
  // {active === 'import' && …} (main.jsx:375-401)
  for (const m of text.matchAll(/active === '([a-z-]+)'/g)) handled.add(m[1]);
  // ['dna', 'dna-matches', …].includes(active) (main.jsx:381)
  for (const m of text.matchAll(/\[([^\]\n]+)\]\.includes\(active\)/g)) {
    for (const id of m[1].matchAll(/'([a-z-]+)'/g)) handled.add(id[1]);
  }
  return handled;
}

test('ALL_SECTIONS строится из общего меню, ROUTABLE_SECTIONS добавляет личные разделы', () => {
  // Конструкция main.jsx:56-61: все id пунктов меню плюс четыре раздела.
  assert.match(
    mainSource,
    /\.\.\.sharedMenu\.flatMap\(section => section\.items\.map\(item => item\.id\)\),\s*\n\s*'import', 'backup', 'manage'/,
    'ALL_SECTIONS должен собираться из window.GAMLB_MENU (main.jsx:56-61)'
  );
  // Маршрутизируемые разделы — ALL_SECTIONS плюс кабинет, страница участников и страница сообщений;
  // прежние profile, privacy, access переведены во вкладки кабинета (CABINET_TAB_ALIASES), activity убран (22.11.2026).
  assert.match(
    mainSource,
    /ROUTABLE_SECTIONS = new Set\(\[\s*\n\s*\.\.\.ALL_SECTIONS,\s*\n(?:\s*\/\/[^\n]*\n)?\s*'messages',\s*\n\s*'cabinet', 'member'/,
    'ROUTABLE_SECTIONS должен расширять ALL_SECTIONS личными разделами (main.jsx:160-163)'
  );
});

test('каждый пункт меню без href имеет ветку рендера в main.jsx', () => {
  const menu = loadMenu();
  const handled = collectHandledSections(mainSource);
  const missing = [];
  for (const group of menu) {
    for (const item of group.items) {
      if (item.href) continue; // переход на другую страницу, ветки нет и не должно быть
      if (!handled.has(item.id)) missing.push(group.id + '/' + item.id);
    }
  }
  assert.deepEqual(missing, [], 'пункт меню без ветки рендера — раздел открылся бы пустым');
});

test('пункты с href ведут на страницу древа и не рендерятся в кабинете', () => {
  const menu = loadMenu();
  const withHref = menu
    .flatMap(group => group.items)
    .filter(item => item.href)
    .map(item => [item.id, item.href]);
  assert.deepEqual(
    withHref,
    [['my-tree', '/tree/'], ['relationships', '/tree/?view=relationships']],
    'состав пунктов-ссылок зафиксирован; новый пункт с href — осознанное решение'
  );
  const search = menu.find(group => group.id === 'search');
  assert.equal(search.href, '/search', 'группа «Поиск» — отдельная страница');
  // Array.from: массив из vm-контекста имеет чужой прототип, deepEqual строгий.
  assert.equal(Array.from(search.items).length, 0, 'у группы «Поиск» нет разделов кабинета');
});

test('инструменты древа открываются из «Обзора» и не входят в меню', () => {
  // main.jsx:165 — TREE_TOOL_SECTIONS; в меню их быть не должно (menu.js:49-52).
  assert.match(
    mainSource,
    /TREE_TOOL_SECTIONS = \['consistency', 'duplicates', 'tree-stats', 'tree-matches'\]/,
    'состав инструментов древа зафиксирован (main.jsx:165)'
  );
  const menuIds = new Set(loadMenu().flatMap(group => group.items.map(item => item.id)));
  for (const toolId of ['consistency', 'duplicates', 'tree-stats', 'tree-matches']) {
    assert.equal(menuIds.has(toolId), false, `инструмент ${toolId} не должен быть пунктом меню`);
  }
});
