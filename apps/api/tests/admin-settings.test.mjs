// Настройки панели и учёт загрузок GEDCOM — без настоящей базы.
// Запуск: node --test apps/api/tests/admin-settings.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SEARCH_TREE_PERSONS, readSetting, writeSetting, recordGedcomImport } from '../src/adminSettings.js';

const fakeDb = ({ table = true, row = null } = {}) => {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('to_regclass')) return { rows: [{ ok: table }] };
      if (sql.startsWith('select value')) return { rows: row ? [row] : [] };
      return { rows: [], rowCount: 1 };
    }
  };
};

test('поиск людей в деревьях по умолчанию разрешён (решение владельца 17.10.2026)', async () => {
  assert.deepEqual(await readSetting(fakeDb({ table: false }), SEARCH_TREE_PERSONS), { value: true, available: false });
  assert.deepEqual(await readSetting(fakeDb(), SEARCH_TREE_PERSONS), { value: true, available: true });
  assert.deepEqual(await readSetting(fakeDb({ row: { value: false } }), SEARCH_TREE_PERSONS), { value: false, available: true });
});

test('выключить можно только при наличии таблицы настроек; неизвестная настройка — ошибка', async () => {
  assert.deepEqual(await writeSetting(fakeDb({ table: false }), SEARCH_TREE_PERSONS, false, 'u1'), { error: 'MIGRATION_REQUIRED' });
  const db = fakeDb();
  assert.deepEqual(await writeSetting(db, SEARCH_TREE_PERSONS, false, 'u1'), { before: true, after: false });
  const insert = db.calls.find((call) => call.sql.includes('insert into admin_settings'));
  assert.deepEqual(insert.params, [SEARCH_TREE_PERSONS, 'false', 'u1']);
  await assert.rejects(() => readSetting(fakeDb(), 'unknown'), /Unknown admin setting/);
});

test('учёт загрузки GEDCOM: запись параметрами; без таблицы или при сбое загрузка не ломается', async () => {
  const db = fakeDb();
  await recordGedcomImport({ treeId: 't1', userId: 'u1', fileName: 'family.ged', sizeBytes: 2048, people: 10, families: 3, relationships: 12 }, db);
  const insert = db.calls.find((call) => call.sql.includes('insert into gedcom_imports'));
  assert.deepEqual(insert.params, ['t1', 'u1', 'family.ged', 2048, 10, 3, 12]);
  const none = fakeDb({ table: false });
  await recordGedcomImport({ treeId: 't1', userId: 'u1', fileName: 'x.ged', sizeBytes: 1, people: 0, families: 0, relationships: 0 }, none);
  assert.equal(none.calls.some((call) => call.sql.includes('insert')), false);
  const originalError = console.error;
  console.error = () => {};
  try {
    await recordGedcomImport({ treeId: 't1' }, { query: async () => { throw new Error('boom'); } });
  } finally {
    console.error = originalError;
  }
});
