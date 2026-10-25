// «Использование» аккаунта (GET /api/user/usage, вкладка кабинета «Тариф и использование»,
// решение владельца 24.10.2026): только чтение и только деревья, где пользователь владелец;
// bigint из PostgreSQL приходит строкой. Без базы: подставной db и текст исходников.
// Запуск: node --test apps/api/tests/user-usage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { USAGE_SQL, readUsage } from '../src/usage.js';
import { generalDocumentSql } from '../src/dnaOwner.js';

const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');

function fakeDb(row) {
  const calls = [];
  return {
    calls,
    async query(sql, params) { calls.push({ sql, params }); return { rows: row === undefined ? [] : [row] }; }
  };
}

test('запрос только читает: ни insert, update, delete, drop, alter, create, truncate', () => {
  assert.match(USAGE_SQL, /^\s*select\b/i);
  assert.doesNotMatch(USAGE_SQL, /\b(insert|update|delete|drop|alter|create|truncate)\b/i);
});

test('все четыре подсчёта привязаны к владельцу дерева, персоны — только живые', () => {
  assert.equal(USAGE_SQL.split('t.owner_id = $1').length - 1, 4);
  assert.match(USAGE_SQL, /p\.deleted_at is null/);
  assert.doesNotMatch(USAGE_SQL, /tree_access/, 'деревья с доступом на просмотр не считаются');
});

test('сумма байт приводится к тексту (bigint), пустая сумма — 0', () => {
  assert.match(USAGE_SQL, /coalesce\(sum\(d\.size_bytes\), 0\)::text/);
});

test('readUsage передаёт только id пользователя и приводит строку байт к числу', async () => {
  const db = fakeDb({ trees: 2, persons: 10, documents: 3, bytes: '1048576' });
  const usage = await readUsage(db, 'u-1');
  assert.deepEqual(usage, { trees: 2, persons: 10, documents: 3, bytes: 1048576 });
  assert.equal(db.calls.length, 1);
  assert.deepEqual(db.calls[0].params, ['u-1']);
});

test('небезопасное целое и отрицательное значение — bytes null, а не неверное число', async () => {
  assert.equal((await readUsage(fakeDb({ trees: 0, persons: 0, documents: 0, bytes: '9007199254740993' }), 'u')).bytes, null);
  assert.equal((await readUsage(fakeDb({ trees: 0, persons: 0, documents: 0, bytes: '-5' }), 'u')).bytes, null);
});

test('нет деревьев: нули, байты 0; пустой ответ базы — нули и null, без падения', async () => {
  const zero = await readUsage(fakeDb({ trees: 0, persons: 0, documents: 0, bytes: '0' }), 'u');
  assert.deepEqual(zero, { trees: 0, persons: 0, documents: 0, bytes: 0 });
  const empty = await readUsage(fakeDb(undefined), 'u');
  assert.deepEqual(empty, { trees: 0, persons: 0, documents: 0, bytes: null });
});

test('маршрут /user/usage: вход обязателен, id берётся только из сессии', () => {
  const src = read('plans.js');
  const start = src.indexOf("router.get('/user/usage'");
  assert.ok(start >= 0, 'в plans.js нет маршрута /user/usage');
  const end = src.indexOf('\nrouter.', start + 10);
  const body = src.slice(start, end < 0 ? undefined : end);
  assert.match(body, /!req\.user[\s\S]*401/);
  assert.match(body, /readUsage\(getDb\(\), req\.user\.id\)/);
  assert.doesNotMatch(body, /req\.(params|query|body)/, 'чужой id из запроса принимать нельзя');
});

test('документы и байты исключают файлы ДНК тем же предикатом, что список документов дерева', () => {
  const predicate = generalDocumentSql('d');
  assert.equal(USAGE_SQL.split(predicate).length - 1, 2, 'ровно в подзапросах documents и bytes');
  const head = USAGE_SQL.slice(0, USAGE_SQL.indexOf('as persons'));
  const docs = USAGE_SQL.slice(USAGE_SQL.indexOf('as persons'), USAGE_SQL.indexOf('as documents'));
  const bytes = USAGE_SQL.slice(USAGE_SQL.indexOf('as documents'));
  assert.ok(docs.includes(predicate), 'в подсчёте документов');
  assert.ok(bytes.includes(predicate), 'в сумме байт');
  assert.ok(!head.includes('dna_profiles'), 'деревья и персоны предикатом не фильтруются');
  assert.equal(USAGE_SQL.split('$1').length - 1, 4, 'параметр один — $1');
  assert.doesNotMatch(USAGE_SQL, /\$[2-9]/);
});

test('usage.js: единственный import — предикат документов из dnaOwner.js', () => {
  const imports = read('usage.js').match(/^import\s.*$/gm) || [];
  assert.equal(imports.length, 1);
  assert.match(imports[0], /from '\.\/dnaOwner\.js'/);
});
