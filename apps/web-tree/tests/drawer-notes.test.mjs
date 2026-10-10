// Вкладка «Заметки» в панели человека (решение владельца 11.10.2026): заметки
// из GRanDMA лежат в таблице person_notes и показываются здесь.
//
// Запуск: node --test apps/web-tree/tests/drawer-notes.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const drawer = read('widgets/person-drawer/ui/PersonDrawer.tsx');
const api = read('entities/person/api/personApi.ts');

test('четвёртая вкладка панели — «Заметки», после «Связей»', () => {
  const tabs = drawer.match(/const TABS[^=]*=\s*\[([^\]]+)\]/)?.[1] ?? '';
  const order = [...tabs.matchAll(/id: '(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(order, ['overview', 'events', 'relations', 'notes']);
  assert.match(drawer, /labelKey: 'drawer\.tabNotes'/);
});

test('слова вкладки согласованы с владельцем: Заметки, Notizen, Notes', () => {
  assert.match(read('shared/i18n/ru.ts'), /'drawer\.tabNotes': 'Заметки'/);
  assert.match(read('shared/i18n/de.ts'), /'drawer\.tabNotes': 'Notizen'/);
  assert.match(read('shared/i18n/en.ts'), /'drawer\.tabNotes': 'Notes'/);
});

test('заметки запрашиваются только при открытой вкладке и не у скрытого живого', () => {
  assert.match(drawer, /enabled: active === 'notes' && !person\.privacyMasked/);
  assert.match(api, /\/trees\/\$\{treeId\}\/people\/\$\{personId\}\/notes/);
});

test('на вкладке — заметки человека как есть, с переводами строк; заметки событий ждут подписей событий', () => {
  assert.match(drawer, /filter\(\(note\) => note\.kind === 'note'\)/);
  assert.match(drawer, /whitespace-pre-line/);
  assert.match(drawer, /\{note\.body\}/);
});
