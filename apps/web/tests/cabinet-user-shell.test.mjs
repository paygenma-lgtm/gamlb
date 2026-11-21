// Кабинет пользователя в оболочке админки (D48, решение владельца 17.10.2026).
//
// Тест читает исходники: оболочка и панель подключены, подписи есть на трёх
// языках, а панель только читает данные (запись в БД не входит в задачу).
//
// Запуск: node --test apps/web/tests/cabinet-user-shell.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pickSummary } from '../src/features/cabinet/dashboardData.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');
const count = (text, key) => text.split(`'${key}':`).length - 1;

const SITE_KEYS = [
  'cab-nav-aria', 'cab-group-work', 'cab-group-account', 'cab-dashboard', 'cab-hello', 'cab-dash-desc',
  'cab-tree-label', 'cab-updated', 'cab-m-people', 'cab-m-families', 'cab-m-sources', 'cab-m-docs',
  'cab-m-events', 'cab-male', 'cab-female', 'cab-shared-note'
];

test('кабинет собирается из оболочки и панели; выбор режима — в блоке с логотипом', async () => {
  const cabinet = await read('features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /<UserShell\b/);
  assert.match(cabinet, /<UserDashboard\b/);
  assert.match(cabinet, /<AdminApp onSwitchToUser=/);
  const shell = await read('features/cabinet/UserShell.jsx');
  assert.match(shell, /<ModeSwitch current="user"/);
  assert.match(shell, /admin-shell/);
});

test('разделы сайта открываются внутри оболочки кабинета через renderSection из main.jsx', async () => {
  const main = await read('main.jsx');
  const call = main.match(/<CabinetView\b[^>]*\/>/);
  assert.ok(call && /\brenderSection=\{sectionContent\}/.test(call[0]));
  for (const id of ['persons', 'photos', 'archive', 'messages']) {
    assert.match(main, new RegExp(`case '${id}': return <`), `sectionContent не отдаёт раздел ${id}`);
  }
  const cabinet = await read('features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /renderSection\(page\)/);
  assert.doesNotMatch(cabinet, /onOpenTree\(treeId, item\.section\)/, 'разделы не уводят из оболочки кабинета');
});

test('подписи панели и оболочки есть на немецком, английском и русском', async () => {
  const text = await read('i18n.jsx');
  for (const key of SITE_KEYS) assert.equal(count(text, key), 3, `ключ ${key}: нужно 3 словаря, найдено ${count(text, key)}`);
  const admin = await read('adminI18n.js');
  assert.equal(count(admin, 'mode.labelUser'), 3);
});

test('панель кабинета только читает: запросы GET, без записи и без маршрутов админки', async () => {
  const text = await read('features/cabinet/UserDashboard.jsx');
  assert.doesNotMatch(text, /method\s*:/, 'в панели не должно быть запросов с method (запись)');
  assert.doesNotMatch(text, /\/api\/admin|['"`]\/admin\//, 'панель пользователя не обращается к /api/admin');
  assert.match(text, /\/summary/);
  assert.doesNotMatch(text, /\/activity/, 'ленты активности на панели больше нет');
  assert.doesNotMatch(text, /\/anniversaries/, 'блока дат на панели больше нет');
});

test('summary читается из ответа { summary }', () => {
  const body = { summary: { people: 12, families: 4, sources: 0, events: 20, last_update: '2026-10-17T10:00:00Z' } };
  const summary = pickSummary(body);
  assert.equal(summary.people, 12);
  assert.equal(pickSummary({ people: 12 }), null, 'плоский ответ — не summary');
  assert.equal(pickSummary(null), null);
});

test('панель не показывает владельческую статистику участнику чужого дерева', async () => {
  const text = await read('features/cabinet/UserDashboard.jsx');
  assert.match(text, /ownsTree && treeId \? `\/trees\/\$\{treeId\}\/summary`/);
  assert.match(text, /ownsTree && treeId \? `\/trees\/\$\{treeId\}\/stats`/);
});
