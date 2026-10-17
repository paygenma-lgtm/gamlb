// Раздел «БД» не должен ронять всю страницу, если запрос /api/admin/db вернул ошибку
// (state.data равен null, state.error задан): раньше код доходил до state.data.softDelete
// и вся панель становилась пустым экраном (найдено 17.10.2026 при выкладке: сайт уже
// новый, а api ещё старый и отвечает 404 на новые маршруты).
//
// Тест читает исходник admin.jsx (как остальные тесты панели) и проверяет, что
// ветка таблицы в DbPage сначала отсекает случай «данных нет», а уже потом читает
// поля state.data.
//
// Запуск: node --test apps/web/tests/admin-db-null-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = await fs.readFile(path.join(HERE, '../src/admin.jsx'), 'utf8');

function functionBody(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `в admin.jsx нет функции ${name}`);
  const next = source.indexOf('\nfunction ', start + 10);
  const nextConst = source.indexOf('\nconst ', start + 10);
  const end = [next, nextConst].filter(i => i > 0).sort((a, b) => a - b)[0] || source.length;
  return source.slice(start, end);
}

test('DbPage: при ошибке запроса (данных нет) таблица импортов не читает state.data', () => {
  const body = functionBody('DbPage');
  const table = body.indexOf('<table>');
  assert.ok(table > 0, 'в DbPage нет таблицы импортов');
  const branch = body.lastIndexOf('state.data === null && !state.error', table);
  assert.ok(branch > 0, 'нет ветки «загрузка»');
  const guard = body.indexOf('!state.data ? null', branch);
  assert.ok(guard > branch && guard < table, 'перед таблицей нет ветки «данных нет → ничего не выводить»');
});

test('ArchiveSection: список файлов выводится только при наличии данных', () => {
  const body = functionBody('ArchiveSection');
  assert.match(body, /state\.data && state\.data\.available && <>/);
});
