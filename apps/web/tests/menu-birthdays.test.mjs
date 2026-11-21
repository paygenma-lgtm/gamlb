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

test('в группе «Главное» остались «Дни рождения» и «История вероисповеданий», «Дни рождения» только там', () => {
  const menu = loadMenu();
  const main = menu.find(group => group.id === 'main');
  assert.deepEqual(Array.from(main.items, item => item.id), ['anniversaries', 'faith-history']);
  const tree = menu.find(group => group.id === 'tree');
  assert.deepEqual(
    Array.from(tree.items, item => item.id),
    ['my-tree', 'relationships', 'persons', 'photos', 'import', 'backup', 'manage']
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
  assert.deepEqual(marks, ['20261121a', '20261121a', '20261121a']);
});

test('блок дат на главной кабинета: до 50 записей, лента активности — выдержка из 5 карточек', () => {
  const text = read('../src/features/cabinet/UserDashboard.jsx');
  assert.match(text, /const DATES_LIMIT = 50;/);
  assert.match(text, /anniversaries\.slice\(0, DATES_LIMIT\)/);
  assert.doesNotMatch(text, /anniversaries\.slice\(0, FEED_CARDS\)/);
  assert.match(text, /const FEED_CARDS = 5;/);
  assert.match(text, /activity\?limit=\$\{FEED_FETCH\}/);
  assert.match(text, /groupActivity\(activity\.data\.activity\)\.slice\(0, FEED_CARDS\)/);
});
