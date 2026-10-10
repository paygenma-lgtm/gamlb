// Второе дерево (пакет 6, решение владельца 09.10.2026).
//
// Владелец выбрал «новое дерево из файла линии Cornelius и Johann», но в
// кабинете не было кнопки создать второе дерево: экран создания появлялся
// только у того, у кого деревьев нет, а функция createTree в main.jsx ни к
// чему не была подключена. Импорт GEDCOM молча ушёл в единственное дерево —
// на домашней копии там оказался двойной набор людей.
//
// Тест читает исходники, как cabinet-tabs.test.mjs.
//
// Запуск: node --test apps/web/tests/cabinet-add-tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');

test('«Мои деревья»: кнопка «Добавить семейное дерево» создаёт дерево (POST /trees)', async () => {
  const cabinet = await read('features/cabinet/CabinetView.jsx');
  const view = cabinet.slice(cabinet.indexOf('function MyTreesView'), cabinet.indexOf('function SharedTreesView'));
  assert.match(view, /t\('cab-add-tree'\)/, 'нет кнопки добавления дерева');
  assert.match(view, /onCreateTree\(/, 'кнопка не создаёт дерево');
  const main = await read('main.jsx');
  assert.match(main, /<CabinetView[^>]*onCreateTree=\{createTree\}/, 'main.jsx не передаёт createTree кабинету');
});

test('«Мои деревья»: у каждого дерева — «Открыть древо» по его адресу /tree/<номер>', async () => {
  const cabinet = await read('features/cabinet/CabinetView.jsx');
  const view = cabinet.slice(cabinet.indexOf('function MyTreesView'), cabinet.indexOf('function SharedTreesView'));
  assert.match(view, /href=\{'\/tree\/' \+ tr\.id\}/);
  assert.match(view, /t\('cab-open-tree'\)/);
});

test('импорт GEDCOM крупно показывает, в какое дерево идёт загрузка, и предупреждает о дублях', async () => {
  const gedcom = await read('features/gedcom/GedcomView.jsx');
  assert.match(gedcom, /t\('imp-target'\)/, 'не показано дерево назначения');
  assert.match(gedcom, /\{treeName\}/);
  assert.match(gedcom, /peopleCount > 0/, 'нет предупреждения для непустого дерева');
  assert.match(gedcom, /t\('imp-target-warn'\)/);
  const main = await read('main.jsx');
  assert.match(main, /<ImportGedcomView[^>]*treeName=/, 'main.jsx не передаёт имя дерева');
  assert.match(main, /<ImportGedcomView[^>]*peopleCount=/, 'main.jsx не передаёт число людей');
});

test('новые подписи — на трёх языках', async () => {
  const i18n = await read('i18n.jsx');
  const blocks = { de: i18n.indexOf('  de: {'), en: i18n.indexOf('  en: {'), ru: i18n.indexOf('  ru: {') };
  const sections = {
    de: i18n.slice(blocks.de, blocks.en),
    en: i18n.slice(blocks.en, blocks.ru),
    ru: i18n.slice(blocks.ru)
  };
  for (const key of ['cab-add-tree', 'cab-open-tree', 'imp-target', 'imp-target-warn']) {
    for (const [lang, text] of Object.entries(sections)) {
      assert.ok(text.includes(`'${key}':`), `${lang}: нет ключа ${key}`);
    }
  }
});

test('api: сводка дерева — только владельцу, без удалённых; список деревьев — с числом людей и обновлением', async () => {
  const api = await fs.readFile(path.resolve(HERE, '../../api/src/genealogy.js'), 'utf8');
  const summary = api.slice(api.indexOf("router.get('/trees/:treeId/summary'"));
  assert.ok(api.includes("router.get('/trees/:treeId/summary'"), 'нет маршрута сводки');
  assert.match(summary.slice(0, 400), /owner_id\s*=\s*\$2/, 'сводка не проверяет владельца');
  assert.match(summary.slice(0, 4000), /deleted_at is null/, 'сводка считает удалённых');
  const list = api.slice(api.indexOf("router.get('/trees',"), api.indexOf("router.post('/trees',"));
  assert.match(list, /as people_count/);
  assert.match(list, /as last_update/);
});

test('«Мои деревья» по макету: таблица, «Общие сведения», «О нашем семейном дереве»; без «Удалить» в таблице', async () => {
  const cabinet = await read('features/cabinet/CabinetView.jsx');
  const view = cabinet.slice(cabinet.indexOf('function MyTreesView'), cabinet.indexOf('function SharedTreesView'));
  assert.match(view, /t\('cab-summary-title'\)/, 'нет «Общих сведений»');
  assert.match(view, /t\('cab-about-title'\)/, 'нет «О нашем семейном дереве»');
  assert.match(view, /\/summary'/, 'сводка не запрашивается');
  assert.match(view, /\/export\/gedcom'/, 'нет экспорта GEDCOM в действиях');
  assert.doesNotMatch(view, /method: 'DELETE'/, 'удаление дерева в таблице — решение владельца 09.10: пока нет');
});