// Страница «Конфиденциальность» кабинета: пять подстраниц внутри одного пункта (решение владельца
// 18.10.2026: вид и разделы как на образце MyHeritage; настройки без работающей функции не показываются;
// гости (D13) и распознавание лиц не показываются). Без базы: чистые правила — поведением, разметка и
// список cookie — по исходникам.
// Запуск: node --test apps/web/tests/cabinet-privacy.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, web), 'utf8');
const model = () => import('../src/features/cabinet/privacyModel.js');

test('подстраницы: пять, в порядке образца, а вкладки кабинета не тронуты', async () => {
  const { PRIVACY_PAGES } = await model();
  assert.deepEqual(PRIVACY_PAGES, ['personal', 'dna', 'cookie', 'tree-access', 'tree-content']);
  const cabinet = read('src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /const CABINET_TABS = \['account', 'privacy', 'trees', 'prefs', 'plan'\];/);
});

test('переключатель «дерево в поиске» меняет только public и не трогает tree_members', async () => {
  const { isInSearch, nextVisibility } = await model();
  assert.equal(isInSearch('public'), true);
  for (const v of ['private', 'tree_members', undefined, '', 'что-то']) assert.equal(isInSearch(v), false, String(v));
  assert.equal(nextVisibility(true, 'private'), 'public');
  assert.equal(nextVisibility(true, 'tree_members'), 'public');
  assert.equal(nextVisibility(true, 'public'), null, 'уже включено — запрос не нужен');
  assert.equal(nextVisibility(false, 'public'), 'private');
  assert.equal(nextVisibility(false, 'tree_members'), null, 'tree_members работает как private — не перезаписываем');
  assert.equal(nextVisibility(false, 'private'), null);
  assert.equal(nextVisibility(false, undefined), null);
});

test('страница не содержит гостевых настроек и распознавания лиц', () => {
  const page = read('src/features/cabinet/PrivacyPage.jsx');
  assert.doesNotMatch(page, /guest|гост|Gast|face|лиц|Gesicht/i);
  // из ДНК пишутся только согласие на сравнение и раскрытие, через готовые окна и маршруты
  const writes = (page.replace(/^import .*$/gm, '').match(/\/dna\/[^'`"]*/g) || []);
  for (const w of writes) assert.match(w, /\/dna\/profiles(\/|$)|\/consent|\/grants\/disclosure/, w);
});

test('окна согласия ДНК переиспользуются из DnaView без переноса', () => {
  const view = read('src/features/dna/DnaView.jsx');
  assert.match(view, /export function DnaConsentModal\(/);
  assert.match(view, /export function DnaDisclosureModal\(/);
  const page = read('src/features/cabinet/PrivacyPage.jsx');
  assert.match(page, /import \{[^}]*DnaConsentModal[^}]*\} from '\.\.\/dna\/DnaView\.jsx'/);
  assert.match(page, /DnaDisclosureModal/);
});

test('кабинет открывает страницу, а PrivacyView остаётся для раздела сайта', () => {
  const cabinet = read('src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /<PrivacyPage /);
  assert.match(cabinet, /export function PrivacyView\(/);
  assert.doesNotMatch(read('src/features/cabinet/PrivacyPage.jsx'), /from '\.\/CabinetView\.jsx'/, 'без цикла импорта');
});

test('участвующие в странице ключи i18n есть ровно на трёх языках', () => {
  const i18n = read('src/i18n.jsx');
  const keys = [...new Set((read('src/features/cabinet/PrivacyPage.jsx') + read('src/features/cabinet/privacyModel.js'))
    .match(/'(cab-(?:priv|ck)-[a-z0-9-]+)'/g) || [])].map((k) => k.replace(/'/g, ''));
  assert.ok(keys.length > 15, 'ключей страницы: ' + keys.length);
  for (const key of keys) {
    const found = i18n.match(new RegExp("'" + key + "':", 'g')) || [];
    assert.equal(found.length, 3, key);
  }
});

// Перечень cookie и записей браузера составлен по коду: каждый пункт должен буквально встречаться в исходниках.
const IGNORED = new Set(['node_modules', 'dist', 'tests', '.git']);
function sources(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (IGNORED.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(js|jsx|ts|tsx|html)$/.test(name)) out.push(full);
  }
  return out;
}

test('каждая cookie и запись браузера из перечня есть в исходниках сайта или сервера', async () => {
  const { COOKIE_ITEMS } = await model();
  assert.ok(COOKIE_ITEMS.length >= 10);
  const appsDir = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
  const files = sources(appsDir).filter((f) => !f.endsWith(path.join('features', 'cabinet', 'privacyModel.js')) && !f.endsWith('PrivacyPage.jsx'));
  const text = files.map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const item of COOKIE_ITEMS) assert.ok(text.includes(item.needle || item.name), item.name);
  assert.deepEqual(new Set(COOKIE_ITEMS.map((i) => i.kind)), new Set(['cookie', 'local', 'session']));
});
