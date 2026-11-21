// Кабинет — страница «Настройки» с вкладками (решение владельца 02.10.2026,
// план работ: этап 3, п. 3, шаг 1).
//
// Порядок вкладок одобрен владельцем по макету: «Учётная запись»,
// «Конфиденциальность», «Мои деревья», «Деревья с доступом»,
// «Предпочтения», и «Тариф и использование» — последней. Сообщения в
// кабинет не входят: они открываются значком-конвертом в шапке.
//
// Тест читает исходники (как main-entry.test.mjs): порядок вкладок, подписи
// на трёх языках и то, что main.jsx передаёт кабинету список деревьев.
//
// Запуск: node --test apps/web/tests/cabinet-tabs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');
const EXPECTED_TABS = ['account', 'privacy', 'trees', 'activity', 'prefs', 'plan'];

async function read(file) {
  return fs.readFile(path.join(SRC, file), 'utf8');
}

test('вкладки кабинета — в порядке, одобренном владельцем, тариф последний', async () => {
  const text = await read('features/cabinet/CabinetView.jsx');
  const match = text.match(/const CABINET_TABS\s*=\s*\[([^\]]*)\]/);
  assert.ok(match, 'в CabinetView.jsx нет списка CABINET_TABS');
  const tabs = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(tabs, EXPECTED_TABS);
});

test('сообщений среди вкладок кабинета нет', async () => {
  const text = await read('features/cabinet/CabinetView.jsx');
  const match = text.match(/const CABINET_TABS\s*=\s*\[([^\]]*)\]/);
  assert.ok(match && !match[1].includes('messages'), 'сообщения открываются конвертом в шапке, не вкладкой');
});

test('у каждой вкладки есть подпись на немецком, английском и русском', async () => {
  const text = await read('i18n.jsx');
  for (const id of EXPECTED_TABS) {
    const count = text.split(`'cab-tab-${id}':`).length - 1;
    assert.equal(count, 3, `ключ cab-tab-${id} должен быть в трёх словарях, найдено: ${count}`);
  }
});

test('main.jsx передаёт кабинету список деревьев и переход к дереву', async () => {
  const text = await read('main.jsx');
  const call = text.match(/<CabinetView\b[^>]*\/>/);
  assert.ok(call, 'в main.jsx нет <CabinetView .../>');
  assert.match(call[0], /\btrees=\{/);
  assert.match(call[0], /\bonOpenTree=\{/);
});
