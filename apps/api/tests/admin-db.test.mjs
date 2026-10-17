// Раздел «БД»: правила приёма файла и состояния операции — без базы.
// Запуск: node --test apps/api/tests/admin-db.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MAX_UPLOAD_BYTES, isGedcomName, isBusy, publicJob, summary, applyUpload, cancelUpload, errorCode } from '../src/adminDb.js';
import { countExisting } from '../src/grandmaReferenceLoad.js';

test('принимается только файл .ged до 1 ГиБ', () => {
  assert.equal(MAX_UPLOAD_BYTES, 1073741824);
  assert.equal(isGedcomName('gm2610.ged'), true);
  assert.equal(isGedcomName('GM2610.GED'), true);
  assert.equal(isGedcomName('gm2610.zip'), false);
  assert.equal(isGedcomName('gm.ged.exe'), false);
  assert.equal(isGedcomName(undefined), false);
});

test('одновременно идёт одна операция: проверка, запись, удаление, восстановление', () => {
  for (const status of ['checking', 'loading', 'deleting', 'restoring']) assert.equal(isBusy({ status }), true, status);
  for (const status of ['ready', 'done', 'failed']) assert.equal(isBusy({ status }), false, status);
  assert.equal(isBusy(null), false);
});

test('панель не видит путь к временному файлу и автора', () => {
  const visible = publicJob({ id: 'j1', kind: 'upload', status: 'ready', fileName: 'gm.ged', size: 10, path: '/tmp/x.ged', actorId: 'u1', startedAt: 't' });
  assert.equal('path' in visible, false);
  assert.equal('actorId' in visible, false);
  assert.equal(visible.fileName, 'gm.ged');
  assert.equal(publicJob(null), null);
});

test('отчёт для панели: люди, семьи, источники, уже имеющиеся записи, живые', () => {
  const short = summary({ people: 5, families: 2, sources: 1, events: 9, notes: 3, citations: 4, living: { living: 2 }, skippedExisting: { people: 1, families: 0 } });
  assert.deepEqual(short, { people: 5, families: 2, sources: 1, events: 9, notes: 3, citations: 4, living: 2, skippedPeople: 1, skippedFamilies: 0 });
});

test('проверка без записи считает уже имеющиеся записи чтением, параметром', async () => {
  const calls = [];
  const reader = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ n: 2 }] }; } };
  assert.equal(await countExisting(reader, 'gm_persons', ['1', '2', '3']), 2);
  assert.match(calls[0].sql, /^select count\(\*\)::int as n from gm_persons where gm = any\(\$1::text\[\]\)$/);
  assert.deepEqual(calls[0].params, [['1', '2', '3']]);
  assert.equal(await countExisting(reader, 'gm_families', []), 0);
  assert.equal(calls.length, 1);
  // Повтор номера внутри пачки запись тоже пропускает.
  assert.equal(await countExisting(reader, 'gm_families', ['F1', 'F1', 'F2']), 3);
  assert.deepEqual(calls[1].params, [['F1', 'F2']]);
  await assert.rejects(() => countExisting(reader, 'users', ['x']), /Unknown reference table/);
});

test('сбой загрузки показывает код, а не текст ошибки базы', () => {
  assert.equal(errorCode(new Error('relation "gm_persons" does not exist')), 'LOAD_FAILED');
  assert.equal(errorCode(Object.assign(new Error('x'), { code: 'IMPORT_NOT_FOUND' })), 'IMPORT_NOT_FOUND');
  assert.equal(errorCode(Object.assign(new Error('x'), { code: '42P01' })), 'LOAD_FAILED');
});

test('без проверенного файла записать или отменить нельзя', async () => {
  assert.deepEqual(applyUpload('нет такого', 'u1'), { error: 'JOB_NOT_READY' });
  assert.deepEqual(await cancelUpload('нет такого'), { error: 'JOB_NOT_CANCELLABLE' });
});
