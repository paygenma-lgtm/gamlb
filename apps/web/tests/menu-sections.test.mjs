// Страховка шага 0 плана: каждый пункт меню (apps/web/menu.js) открывает раздел,
// который кабинет (apps/web/src/main.jsx) умеет показать. Шаг 6 переведёт меню
// на реестр модулей; этот тест не должен меняться и покажет, что разделы не потерялись.
//
// Разбирается текст файлов, как в menu-birthdays.test.mjs: ни браузер, ни сеть не нужны.
//
// Запуск: node --test apps/web/tests/menu-sections.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const loadMenu = () => {
  const context = { window: {} };
  vm.runInNewContext(read('../menu.js'), context);
  return Array.from(context.window.GAMLB_MENU);
};
const mainSource = read('../src/main.jsx');

// Пункты со своим адресом (href) ведут на другую страницу и в кабинете не рисуются.
const cabinetItems = () => loadMenu().flatMap(group => Array.from(group.items).filter(item => !item.href));

test('меню не пустое, id пунктов уникальны, у каждого есть подписи ru, de, en', () => {
  const items = loadMenu().flatMap(group => Array.from(group.items));
  assert.ok(items.length >= 15, `пунктов ${items.length}, ожидалось не меньше 15`);
  const ids = items.map(item => item.id);
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [], 'id пунктов повторяются');
  for (const item of items) {
    for (const lang of ['ru', 'de', 'en']) {
      assert.ok(item.labels && item.labels[lang], `у пункта ${item.id} нет подписи ${lang}`);
    }
  }
});

test('main.jsx строит ALL_SECTIONS из меню, а ROUTABLE_SECTIONS из ALL_SECTIONS', () => {
  assert.match(mainSource, /const ALL_SECTIONS = \[[^\]]*\.\.\.sharedMenu\.flatMap\(section => section\.items\.map\(item => item\.id\)\)/);
  assert.match(mainSource, /const ROUTABLE_SECTIONS = new Set\(\[\s*\.\.\.ALL_SECTIONS/);
});

test('каждый пункт меню без href обрабатывается в main.jsx (case, active === или список dna)', () => {
  const unhandled = cabinetItems()
    .map(item => item.id)
    .filter(id => {
      const handled =
        mainSource.includes(`case '${id}':`) ||
        mainSource.includes(`active === '${id}'`) ||
        new RegExp(`\\[[^\\]]*'${id}'[^\\]]*\\]\\.includes\\(active\\)`).test(mainSource);
      return !handled;
    });
  assert.deepEqual(unhandled, [], 'пункт меню есть, а экрана для него в main.jsx нет');
});

test('пункты с href: дерево и отношения ведут на /tree/, поиск — на /search', () => {
  const menu = loadMenu();
  const items = menu.flatMap(group => Array.from(group.items));
  assert.equal(items.find(item => item.id === 'my-tree').href, '/tree/');
  assert.equal(items.find(item => item.id === 'relationships').href, '/tree/?view=relationships');
  assert.equal(menu.find(group => group.id === 'search').href, '/search');
});

test('группы меню: главное, дерево, архив, ДНК, поиск — в этом порядке', () => {
  assert.deepEqual(loadMenu().map(group => group.id), ['main', 'tree', 'archive', 'dna', 'search']);
});
