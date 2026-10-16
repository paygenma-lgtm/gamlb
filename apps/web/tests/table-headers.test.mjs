// Заголовки таблиц сайта — серые, без белой полосы (замечание владельца
// 10.10.2026 со снимком «Alle Verwandten»: «сделай все такие заголовки
// серым цветом»; то же замечание 10.10 о белой строке заголовков в
// «Мои деревья»). Причина была одна: `admin.css` объявлял `table`, `th`
// и `td` без области действия, и `th { background:#fbfcfc }` красил
// заголовки всех таблиц сайта в белый. Правила админки действуют теперь
// только внутри `.admin-shell`. Админка тёмная (решение владельца, D46:
// заменило прежнее «светлая — это её дизайн»).
//
// Запуск: node --test apps/web/tests/table-headers.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const adminCss = readFileSync(new URL('../src/admin.css', import.meta.url), 'utf8');
const stylesCss = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('admin.css не объявляет table, th и td на весь сайт', () => {
  // Селектор таблицы без приставки `.admin-shell` действует на все
  // страницы: так белый фон заголовков попадал в кабинет и списки.
  assert.doesNotMatch(adminCss, /[};]\s*table\s*\{/, 'голый селектор table');
  assert.doesNotMatch(adminCss, /[};]\s*th\s*,\s*td\s*\{/, 'голый селектор th,td');
  assert.doesNotMatch(adminCss, /[};]\s*th\s*\{/, 'голый селектор th');
  assert.doesNotMatch(adminCss, /[};]\s*td\s*\{/, 'голый селектор td');
});

test('таблицы админки сохраняют свой вид внутри .admin-shell (тёмный, D46)', () => {
  assert.match(adminCss, /\.admin-shell table\{/, 'нет правила таблицы админки');
  assert.match(adminCss, /\.admin-shell th,\.admin-shell td\{/, 'нет общего правила ячеек админки');
  assert.match(adminCss, /\.admin-shell th\{[^}]*background:var\(--a-head\)/, 'у заголовка таблицы нет тёмного фона админки');
  assert.doesNotMatch(adminCss, /\.admin-shell th\{[^}]*background:#fbfcfc/, 'остался светлый заголовок');
  assert.match(adminCss, /\.admin-shell td\{/, 'нет правила td админки');
});

test('заголовок таблицы персон в тёмной теме — серые буквы, без своего фона', () => {
  assert.match(stylesCss, /\.persons-table th \{ color: #8fa8bd; \}/, 'нет серого цвета заголовка');
  const rule = stylesCss.match(/\.persons-table th \{[^}]*\}/g) ?? [];
  for (const r of rule) assert.ok(!r.includes('background'), `у заголовка свой фон: ${r}`);
});
