// Мелкие правки аудита: год «0000», обработчик OCR, ошибки PostgreSQL для ввода.
// Без базы: чистые функции, подставная база и разбор исходников.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { parseDate } from '../src/dateParse.js';
import { isPgInputError } from '../src/pgErrors.js';
import { markOcrFailed } from '../src/ocrStatus.js';
import { dateFrom } from '../src/grandmaGedcom.js';

const read = (name) => fs.readFile(fileURLToPath(new URL(`../src/${name}`, import.meta.url)), 'utf8');

// ── Дата: в PostgreSQL нет нулевого года, '0000-01-01'::date даёт 22008 → 500 ──
test('год 0000 даёт null, а не недопустимую дату', () => {
  for (const value of ['0000', 'ABT 0000', '0000-05-05', '10.05.0000', '00001']) {
    assert.equal(parseDate(value), null, value);
  }
});

test('остальные даты считаются как раньше: первый год → ГГГГ-01-01', () => {
  assert.equal(parseDate('1850'), '1850-01-01');
  assert.equal(parseDate('ABT 1850'), '1850-01-01');
  assert.equal(parseDate('bef 1819'), '1819-01-01');
  assert.equal(parseDate('0001'), '0001-01-01');
  assert.equal(parseDate('9999'), '9999-01-01');
  assert.equal(parseDate('12345'), '1234-01-01');
  assert.equal(parseDate('1850-02-30'), '1850-01-01');
});

test('пусто и без года — null', () => {
  for (const value of [null, undefined, '', 'без даты', '44 BC']) assert.equal(parseDate(value), null, String(value));
});

test('genealogy.js, timeline.js и gedcom.js не держат своих копий parseDate', async () => {
  for (const name of ['genealogy.js', 'timeline.js', 'gedcom.js']) {
    assert.ok(!/function parseDate\(/.test(await read(name)), `${name}: локальная parseDate`);
  }
  for (const name of ['genealogy.js', 'timeline.js']) {
    assert.match(await read(name), /import \{ parseDate \} from '\.\/dateParse\.js';/, name);
  }
});

// ── Справочник GRanDMA: dateFrom идёт в events.date_from (колонка date) при импорте в дерево ──
test('dateFrom: год 0000 даёт null, а не недопустимую дату', () => {
  for (const value of ['0000', 'ABT 0000', '0000-05-05']) assert.equal(dateFrom(value), null, value);
});

test('dateFrom совпадает с parseDate на остальных значениях', () => {
  for (const value of ['bef 1819', 'без даты', '12345', '1850-02-30', '0001', '9999', '', null, undefined]) {
    assert.equal(dateFrom(value), parseDate(value), String(value));
  }
  assert.equal(dateFrom('bef 1819'), '1819-01-01');
  assert.equal(dateFrom('без даты'), null);
});

test('grandmaGedcom.js не держит своей копии разбора года', async () => {
  const source = await read('grandmaGedcom.js');
  assert.ok(!/\$\{m\[1\]\}-01-01/.test(source), 'остался собственный разбор года');
  assert.match(source, /from '\.\/dateParse\.js'/);
});

// ── OCR: ошибка не должна менять документ чужого дерева или уже готовый ──
test('markOcrFailed обновляет только документ этого дерева в статусе processing', async () => {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push({ sql, params }); return { rowCount: 1 }; } };
  await markOcrFailed(db, { treeId: 'tree-1', documentId: 'doc-1' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /set ocr_status\s*=\s*'failed'/);
  assert.match(calls[0].sql, /where id\s*=\s*\$1 and tree_id\s*=\s*\$2 and ocr_status\s*=\s*'processing'/);
  assert.deepEqual(calls[0].params, ['doc-1', 'tree-1']);
});

test('markOcrFailed не бросает ошибку, если база недоступна', async () => {
  const db = { query: async () => { throw new Error('db down'); } };
  await assert.doesNotReject(markOcrFailed(db, { treeId: 't', documentId: 'd' }));
});

test('обработчик OCR использует markOcrFailed и не пишет статус напрямую по одному id', async () => {
  const source = await read('genealogy.js');
  const route = source.slice(source.indexOf("router.post('/trees/:treeId/documents/:documentId/ocr'"));
  const handler = route.slice(0, route.indexOf('export default router'));
  assert.match(handler, /markOcrFailed\(getDb\(\), \{ treeId: treeId\(req\), documentId: req\.params\.documentId \}\)/);
  assert.ok(!/ocr_status='failed' where id=\$1"/.test(handler), 'остался прямой update по одному id');
});

// ── Ошибки PostgreSQL от некорректного ввода → 400, остальное без изменений ──
test('22P02, 22007, 22008 — ошибки ввода', () => {
  for (const code of ['22P02', '22007', '22008']) {
    assert.equal(isPgInputError(Object.assign(new Error('x'), { code })), true, code);
  }
});

test('другие коды и ошибки без кода ошибками ввода не считаются', () => {
  for (const code of ['23505', '23503', '22003', '42601', '40001', 'ECONNRESET']) {
    assert.equal(isPgInputError(Object.assign(new Error('x'), { code })), false, code);
  }
  assert.equal(isPgInputError(new Error('x')), false);
  assert.equal(isPgInputError(null), false);
  assert.equal(isPgInputError({ code: 22007 }), false);
});

test('общий обработчик отвечает 400 INVALID_INPUT константой, без error.message', async () => {
  const source = await read('server.js');
  const handler = source.slice(source.indexOf("app.use((error, req, res, _next) => {"));
  const body = handler.slice(0, handler.indexOf('const start = async'));
  const pg = body.indexOf('isPgInputError(error)');
  const generic = body.indexOf('console.error(error)');
  assert.ok(pg > 0 && pg < generic, 'проверка pg-ошибок должна стоять до общего console.error');
  assert.match(body, /isPgInputError\(error\)[\s\S]{0,300}status\(400\)\.json\(\{ error: 'INVALID_INPUT' \}\)/);
  assert.ok(!/isPgInputError\(error\)[\s\S]{0,300}error\.message/.test(body), 'ответ не должен содержать error.message');
});
