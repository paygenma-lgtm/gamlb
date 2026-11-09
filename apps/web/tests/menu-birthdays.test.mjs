import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const loadMenu = () => {
  const context = { window: {} };
  vm.runInNewContext(read('../menu.js'), context);
  return Array.from(context.window.GAMLB_MENU);
};

test('«Дни рождения» стоят в группе «Главное» перед «Историей вероисповеданий» и только там', () => {
  const menu = loadMenu();
  const main = menu.find(group => group.id === 'main');
  assert.deepEqual(Array.from(main.items, item => item.id), ['forum', 'history', 'blog', 'events', 'anniversaries', 'faith-history']);
  const tree = menu.find(group => group.id === 'tree');
  assert.deepEqual(
    Array.from(tree.items, item => item.id),
    ['overview', 'my-tree', 'relationships', 'persons', 'photos', 'import', 'backup', 'manage']
  );
  const hits = menu.flatMap(group => Array.from(group.items, item => item.id)).filter(id => id === 'anniversaries');
  assert.equal(hits.length, 1, 'пункт должен встречаться во всём меню ровно один раз');
});

test('подписи пункта «Дни рождения» есть на русском, немецком и английском', () => {
  const main = loadMenu().find(group => group.id === 'main');
  const item = main.items.find(entry => entry.id === 'anniversaries');
  assert.equal(item.labels.ru, 'Дни рождения');
  assert.equal(item.labels.de, 'Geburtstage');
  assert.equal(item.labels.en, 'Birthdays');
});

test('метка кэша menu.js одинакова в трёх страницах и новая', () => {
  const marks = ['../index.html', '../app.html', '../../web-tree/index.html']
    .map(page => (read(page).match(/\/menu\.js\?v=(\w+)/) || [])[1]);
  assert.deepEqual(marks, ['20261107a', '20261107a', '20261107a']);
});

test('блок дат на главной кабинета: до 50 записей, лента активности остаётся с лимитом 6', () => {
  const text = read('../src/features/cabinet/UserDashboard.jsx');
  assert.match(text, /const DATES_LIMIT = 50;/);
  assert.match(text, /anniversaries\.slice\(0, DATES_LIMIT\)/);
  assert.doesNotMatch(text, /anniversaries\.slice\(0, FEED_LIMIT\)/);
  assert.match(text, /activity\?limit=\$\{FEED_LIMIT\}/);
});
