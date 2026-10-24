// Раздел «БД»: правила приёма файла и состояния операции — без базы.
// Запуск: node --test apps/api/tests/admin-db.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MAX_UPLOAD_BYTES, isGedcomName, isBusy, publicJob, applyUpload, cancelUpload, errorCode } from '../src/adminDb.js';
import { countPlan, familyHash } from '../src/grandmaReferenceLoad.js';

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

test('проверка без записи раскладывает пачку чтением, параметром: новые, изменённые, без изменений', async () => {
  const calls = [];
  const fam = (id) => ({ fam: { fam: id, husband: null, wife: null }, children: [], events: [], notes: [], citations: [] });
  const reader = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ key: 'F2', content_hash: familyHash(fam('F2')), last_import_id: '1' }, { key: 'F3', content_hash: 'старый', last_import_id: '1' }] }; } };
  const report = { added: { people: 0, families: 0 }, updated: { people: 0, families: 0 }, unchanged: { people: 0, families: 0 } };
  await countPlan(reader, 'gm_families', [fam('F1'), fam('F1'), fam('F2'), fam('F3')], true, report);
  assert.match(calls[0].sql, /^select fam as key, content_hash, last_import_id from gm_families where fam = any\(\$1::text\[\]\)$/);
  assert.deepEqual(calls[0].params, [['F1', 'F2', 'F3']]);
  // Повтор номера внутри пачки запись пропускает — он считается «без изменений».
  assert.deepEqual(report, { added: { people: 0, families: 1 }, updated: { people: 0, families: 1 }, unchanged: { people: 0, families: 2 } });
  // До миграции 036 хеша нет: каждая имеющаяся запись — изменённая.
  await countPlan(reader, 'gm_families', [fam('F9')], false, report);
  assert.match(calls[1].sql, /null as content_hash/);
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
