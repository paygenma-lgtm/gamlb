// Выбранный язык и значок сообщений — золотом (замечания владельца №10 и 16.10.2026).
// Буквы выбранного языка DE/EN/RU золотые везде: шапка сайта, окно входа на главной,
// кабинет, правовые страницы. Значок сообщений золотой, когда есть непрочитанные;
// кружка «0» при нуле нет.
// Запуск: node --test apps/web/tests/header-gold.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { countUnread } from '../src/shared/unread.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const GOLD = '#d9a441';
const lastRule = (css, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rules = css.match(new RegExp(`${escaped}\\s*\\{[^}]*\\}`, 'g')) || [];
  return rules[rules.length - 1] || '';
};

test('непрочитанные: письма без read_at; нет списка — ноль', () => {
  assert.equal(countUnread(undefined), 0);
  assert.equal(countUnread(null), 0);
  assert.equal(countUnread([]), 0);
  assert.equal(countUnread([{ read_at: null }, { read_at: '2026-10-16T10:00:00Z' }, {}, null]), 2);
});

test('шапка сайта: выбранный язык золотом, значок при непрочитанных золотом, кружок 0 скрыт', () => {
  const css = read('../assets/header.css');
  assert.match(lastRule(css, '.lang-btn.active'), new RegExp(`color:\\s*${GOLD}`));
  assert.match(css, /\.nav-badge\[hidden\]\s*\{[^}]*display:\s*none/);
  assert.match(css, new RegExp(`\\.nav-icon-btn\\.has-unread[^{]*\\{[^}]*color:\\s*${GOLD}`));
  const js = read('../header.js');
  assert.match(js, /msgBtn\.classList\.toggle\('has-unread', state\.unreadCount > 0\)/);
});

test('окно входа на главной, кабинет и правовые страницы: выбранный язык золотом', () => {
  assert.match(lastRule(read('../index.html'), '.gate-lang-switcher .lang-btn.active'), new RegExp(`color:\\s*${GOLD}`));
  assert.match(lastRule(read('../src/styles.css'), '.app-lang-btn.active'), new RegExp(`color:\\s*${GOLD}`));
  assert.match(lastRule(read('../legal/legal.css'), ".legal-langs button[aria-pressed='true']"), new RegExp(`color:\\s*${GOLD}`));
});

test('правовые страницы берут новую версию legal.css (кеш на год)', () => {
  for (const page of ['datenschutz', 'impressum', 'kontakt', 'nutzungsbedingungen']) {
    assert.match(read(`../legal/${page}.html`), /href="\/legal\/legal\.css\?v=20261016"/, page);
  }
});
