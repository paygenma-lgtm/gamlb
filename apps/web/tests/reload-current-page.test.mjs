import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('app restores last section when section is absent', () => {
  const main = read('../src/main.jsx');
  assert.match(main, /const APP_SECTION_STORAGE = 'gamlb_last_app_section'/);
  assert.match(main, /if \(!section\)[\s\S]{0,240}localStorage\.getItem\(APP_SECTION_STORAGE\)/);
  assert.match(main, /localStorage\.setItem\(APP_SECTION_STORAGE, active\)/);
  assert.match(main, /const savedCabinetTab = localStorage\.getItem\(CABINET_TAB_STORAGE\)/);
  assert.match(main, /resolved === 'cabinet' && savedCabinetTab/);
});

test('cabinet tab is stored and reflected in the URL', () => {
  const cabinet = read('../src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /gamlb_last_cabinet_tab/);
  assert.match(cabinet, /url\.searchParams\.set\('section', 'cabinet'\)/);
  assert.match(cabinet, /url\.searchParams\.set\('tab', page\)/);
  assert.match(cabinet, /window\.history\.replaceState\(\{ section: 'cabinet', tab: page \}/);
});

test('popstate restores a cabinet tab from history state', () => {
  const cabinet = read('../src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /window\.addEventListener\('popstate', onPopState\)/);
  assert.match(cabinet, /const tab = event\.state && event\.state\.tab/);
  assert.match(cabinet, /CABINET_TABS\.includes\(tab\) \? tab : 'dashboard'/);
});
