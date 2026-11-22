// Новое дерево создаёт импорт GEDCOM (слово владельца 22.11.2026).
//
// Раньше (пакет 6, решение 09.10.2026) в «Мои деревья» была кнопка «Добавить семейное дерево», а импорт
// шёл в выбранное дерево с предупреждением о дублях. Теперь кнопки добавления нет: каждый загруженный
// файл GEDCOM сам создаёт новое дерево с названием по имени файла, а при ошибке пустое дерево удаляется.
//
// Тест читает исходники, как cabinet-tabs.test.mjs.
//
// Запуск: node --test apps/web/tests/cabinet-add-tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { treeNameFromFile, TREE_NAME_MAX } from '../src/features/gedcom/gedcomTreeName.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');
const myTreesView = (cabinet) => cabinet.slice(cabinet.indexOf('function MyTreesView'), cabinet.indexOf('function SharedTreesView'));

test('«Мои деревья»: кнопки «Добавить семейное дерево» нет, «Импорт GEDCOM» стоит в действиях дерева', async () => {
  const view = myTreesView(await read('features/cabinet/CabinetView.jsx'));
  assert.doesNotMatch(view, /cab-add-tree|onCreateTree|setAdding/, 'кнопка добавления дерева удалена');
  assert.equal((view.match(/'import'\)/g) || []).length, 1, 'кнопка импорта ровно одна');
  const actions = view.slice(view.indexOf('cabinet-tree-actions'));
  assert.match(actions, /onOpenTree\(tr\.id, 'import'\)/, 'импорт стоит в действиях строки дерева, рядом с «Настроить» и экспортом');
  assert.match(actions, /t\('cab-act-import'\)/);
  const main = await read('main.jsx');
  assert.doesNotMatch(main, /createTree\b/, 'createTree в main.jsx больше не нужна');
  assert.doesNotMatch(main, /<CabinetView[^>]*onCreateTree=/);
});

test('«Мои деревья»: у каждого дерева — «Открыть древо» по его адресу /tree/<номер>', async () => {
  const view = myTreesView(await read('features/cabinet/CabinetView.jsx'));
  assert.match(view, /href=\{'\/tree\/' \+ tr\.id\}/);
  assert.match(view, /t\('cab-open-tree'\)/);
});

test('импорт GEDCOM создаёт новое дерево (POST /trees), грузит в него файл и при ошибке удаляет пустое дерево', async () => {
  const gedcom = await read('features/gedcom/GedcomView.jsx');
  assert.match(gedcom, /apiFetch\('\/trees', \{ method: 'POST'/, 'дерево не создаётся');
  assert.match(gedcom, /'\/trees\/' \+ created\.id \+ '\/import\/gedcom'/, 'файл грузится не в новое дерево');
  assert.match(gedcom, /method: 'DELETE'/, 'пустое дерево после ошибки не удаляется');
  assert.match(gedcom, /EMPTY_GEDCOM/, 'файл без людей не считается неудачей');
  assert.match(gedcom, /treeNameFromFile\(file\.name/, 'название дерева берётся не из имени файла');
  assert.doesNotMatch(gedcom, /imp-target|peopleCount|treeName=/, 'старое «загрузка в дерево» и предупреждение о дублях убраны');
  const main = await read('main.jsx');
  assert.match(main, /<ImportGedcomView[^>]*onTreeCreated=/, 'main.jsx не обновляет список деревьев после импорта');
  assert.doesNotMatch(main, /<ImportGedcomView[^>]*(treeName|peopleCount)=/);
});

test('название дерева из имени файла: без пути и расширения, пробелы сжаты, не длиннее 120, запасное имя при пустом', () => {
  assert.equal(treeNameFromFile('Martens.ged'), 'Martens');
  assert.equal(treeNameFromFile('Martens.GED'), 'Martens');
  assert.equal(treeNameFromFile('C:\\Users\\a\\Мартенс  семья.gedx'), 'Мартенс семья');
  assert.equal(treeNameFromFile('/tmp/some/dir/Family tree.ged'), 'Family tree');
  assert.equal(treeNameFromFile('архив.v2.ged'), 'архив.v2', 'точка внутри имени остаётся');
  assert.equal(treeNameFromFile('.ged', 'Imported'), 'Imported', 'пустое имя — запасное');
  assert.equal(treeNameFromFile('', 'Imported'), 'Imported');
  assert.equal(treeNameFromFile(null, 'Imported'), 'Imported');
  const long = 'a'.repeat(300) + '.ged';
  assert.equal(treeNameFromFile(long).length, TREE_NAME_MAX);
});

test('новые подписи — на трёх языках, старые убраны', async () => {
  const i18n = await read('i18n.jsx');
  const blocks = { de: i18n.indexOf('  de: {'), en: i18n.indexOf('  en: {'), ru: i18n.indexOf('  ru: {') };
  const sections = {
    de: i18n.slice(blocks.de, blocks.en),
    en: i18n.slice(blocks.en, blocks.ru),
    ru: i18n.slice(blocks.ru)
  };
  for (const key of ['cab-open-tree', 'cab-act-import', 'imp-new-tree-note', 'imp-created', 'imp-default-name', 'imp-open-tree', 'imp-to-trees', 'imp-empty-file']) {
    for (const [lang, text] of Object.entries(sections)) {
      assert.ok(text.includes(`'${key}':`), `${lang}: нет ключа ${key}`);
    }
  }
  for (const key of ['cab-add-tree', 'imp-target', 'imp-target-warn']) {
    assert.ok(!i18n.includes(`'${key}':`), `ключ ${key} должен быть удалён`);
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
  const view = myTreesView(await read('features/cabinet/CabinetView.jsx'));
  assert.match(view, /t\('cab-summary-title'\)/, 'нет «Общих сведений»');
  assert.match(view, /t\('cab-about-title'\)/, 'нет «О нашем семейном дереве»');
  assert.match(view, /\/summary'/, 'сводка не запрашивается');
  assert.match(view, /\/export\/gedcom'/, 'нет экспорта GEDCOM в действиях');
  assert.doesNotMatch(view, /method: 'DELETE'/, 'удаление дерева в таблице — решение владельца 09.10: пока нет');
});
