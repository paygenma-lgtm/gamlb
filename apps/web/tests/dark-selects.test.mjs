// Выпадающие списки сайта раскрываются тёмными, в цветах сайта.
//
// Замечание владельца 04.10.2026: список «Мать» раскрывался светлым, «то же
// самое и в других разделах — всё должно быть в дизайне нашего сайта и никак
// иначе». Браузер рисует раскрытый <select> системным оформлением; тёмным
// разделам нужен color-scheme: dark и явный цвет пунктов. Светлая админка
// встроена в кабинет — у неё схема светлая. Цвета пунктов — как у панели
// «Настройки отображения» древа (образец владельца 04.10): #12293c, белый,
// выбранный — золото #d9a441.
//
// Запуск: node --test apps/web/tests/dark-selects.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('кабинет: тёмная схема, тёмные пункты, выбранный — золотом', () => {
  assert.match(styles, /\.app-shell \{ color-scheme: dark; \}/);
  assert.match(styles, /\.app-shell select option, \.app-shell select optgroup \{ background: #12293c; color: #fff; \}/);
  assert.match(styles, /\.app-shell select option:checked \{ background: #d9a441;/);
});

test('форум: пункты в тех же цветах', () => {
  assert.match(styles, /\.modal-card select\.forum-select option\{background:#12293c;color:#fff\}/);
});

test('встроенная в кабинет админка остаётся светлой', () => {
  assert.match(styles, /\.app-shell \.admin-shell \{ color-scheme: light; \}/);
  assert.match(styles, /\.app-shell \.admin-shell select option, \.app-shell \.admin-shell select optgroup \{ background: #fff;/);
});

test('лента событий: пункты не тёмные по тёмному', () => {
  assert.match(styles, /\.timeline-filter select option \{ background: #12293c; color: #fff; \}/);
  assert.doesNotMatch(styles, /\.timeline-filter select option \{ color: #16324a; \}/);
});

test('фильтр архива и проверка данных — в оформлении кабинета', () => {
  assert.match(styles, /\.panel \.form-grid input:not\(\[type=checkbox\]\):not\(\[type=radio\]\), \.panel \.form-grid select \{/);
  assert.match(styles, /\.chk-filter select \{ background: rgba\(255,255,255,\.05\);/);
});

test('главная: тёмные списки только в окнах виджета', () => {
  assert.match(index, /\.hti-backdrop \{ color-scheme: dark; \}/);
  assert.match(index, /\.hti-backdrop select option, \.hti-backdrop select optgroup \{ background: #12293c; color: #fff; \}/);
  // На всю главную тёмная схема не ставится: там есть светлые карточки.
  assert.doesNotMatch(index, /:root\s*\{[^}]*color-scheme/);
});
