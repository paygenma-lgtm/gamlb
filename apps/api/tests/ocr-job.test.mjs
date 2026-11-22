// Обработчик OCR очереди (ocrJob.js) и маршруты OCR в genealogy.js (этап B1).
// База и Tesseract не нужны: подставные database() и loadTesseract().
//
// Запуск: node --test apps/api/tests/ocr-job.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const { createOcrHandler, OCR_JOB_TYPE, OCR_LANGUAGES } = await import('../src/ocrJob.js');

function setup({ doc, recognizeError = null } = {}) {
  const calls = [];
  const state = { terminated: 0, languages: null, recognized: null };
  const db = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: /^select/.test(sql.trim()) ? (doc ? [doc] : []) : [] };
    }
  };
  const loadTesseract = async () => ({
    createWorker: async (languages) => {
      state.languages = languages;
      return {
        recognize: async (file) => {
          state.recognized = file;
          if (recognizeError) throw recognizeError;
          return { data: { text: 'распознанный текст' } };
        },
        terminate: async () => { state.terminated += 1; }
      };
    }
  });
  return { handler: createOcrHandler({ database: () => db, loadTesseract }), calls, state };
}

const payload = { treeId: 'tree-1', documentId: 'doc-1' };
const image = { id: 'doc-1', mime_type: 'image/png', storage_path: 'data/uploads/a.png' };

test('тип задачи и языки распознавания', () => {
  assert.equal(OCR_JOB_TYPE, 'ocr');
  assert.deepEqual(OCR_LANGUAGES, ['rus', 'deu', 'eng']);
});

test('run: распознаёт изображение и пишет текст и статус done только в своём дереве', async () => {
  const { handler, calls, state } = setup({ doc: image });
  await handler.run({ payload });
  assert.match(calls[0].sql, /where d\.id=\$1 and d\.tree_id=\$2 and not /);
  assert.deepEqual(calls[0].params, ['doc-1', 'tree-1']);
  assert.match(calls[1].sql, /set ocr_status='processing' where id=\$1 and tree_id=\$2/);
  assert.match(calls[2].sql, /set ocr_text=\$1, ocr_status='done' where id=\$2 and tree_id=\$3/);
  assert.deepEqual(calls[2].params, ['распознанный текст', 'doc-1', 'tree-1']);
  assert.equal(state.recognized, 'data/uploads/a.png');
  assert.deepEqual(state.languages, OCR_LANGUAGES);
  assert.equal(state.terminated, 1);
});

test('run: воркер Tesseract завершается и при ошибке распознавания, ошибка идёт наверх для повтора', async () => {
  const { handler, state } = setup({ doc: image, recognizeError: new Error('boom') });
  await assert.rejects(handler.run({ payload }), (error) => error.message === 'boom' && error.permanent !== true);
  assert.equal(state.terminated, 1);
});

test('run: нет документа — постоянная ошибка DOCUMENT_NOT_FOUND без повторов', async () => {
  const { handler, state } = setup({ doc: null });
  await assert.rejects(handler.run({ payload }), (error) => error.message === 'DOCUMENT_NOT_FOUND' && error.permanent === true);
  assert.equal(state.languages, null, 'Tesseract не запускался');
});

test('run: не изображение — постоянная ошибка OCR_ONLY_FOR_IMAGES', async () => {
  const { handler } = setup({ doc: { ...image, mime_type: 'application/pdf' } });
  await assert.rejects(handler.run({ payload }), (error) => error.message === 'OCR_ONLY_FOR_IMAGES' && error.permanent === true);
});

test('run: пустой payload — постоянная ошибка OCR_BAD_PAYLOAD', async () => {
  const { handler, calls } = setup({ doc: image });
  await assert.rejects(handler.run({ payload: {} }), (error) => error.message === 'OCR_BAD_PAYLOAD' && error.permanent === true);
  assert.equal(calls.length, 0);
});

test('onFailed: ставит failed только у документа этого дерева в статусе processing', async () => {
  const { handler, calls } = setup({ doc: image });
  await handler.onFailed({ payload });
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /set ocr_status\s*=\s*'failed'/);
  assert.match(calls[0].sql, /where id\s*=\s*\$1 and tree_id\s*=\s*\$2 and ocr_status\s*=\s*'processing'/);
  assert.deepEqual(calls[0].params, ['doc-1', 'tree-1']);
});

// ── Маршруты и запуск: проверка исходников, как у остальных тестов маршрутов ──
const read = (name) => fs.readFile(new URL('../src/' + name, import.meta.url), 'utf8');

test('POST OCR ставит задачу с ключом дубля и отвечает 202, распознавания в запросе нет', async () => {
  const source = await read('genealogy.js');
  const start = source.indexOf("router.post('/trees/:treeId/documents/:documentId/ocr'");
  const handler = source.slice(start, source.indexOf('export default router'));
  assert.match(handler, /jobs\.enqueue\(OCR_JOB_TYPE, \{ treeId: treeId\(req\), documentId: doc\.id \}, \{ dedupeKey: 'ocr:' \+ doc\.id \}\)/);
  assert.match(handler, /res\.status\(202\)\.json\(\{ jobId: job\.id, status: 'processing' \}\)/);
  assert.ok(!/tesseract|createWorker|recognize\(/.test(handler), 'распознавание осталось в запросе');
});

test('GET статуса OCR ограничен деревом пользователя и отдаёт только статус и текст', async () => {
  const source = await read('genealogy.js');
  const start = source.indexOf("router.get('/trees/:treeId/documents/:documentId/ocr'");
  assert.ok(start > 0, 'маршрута нет');
  const handler = source.slice(start, source.indexOf("router.post('/trees/:treeId/documents/:documentId/ocr'"));
  assert.match(handler, /assertTree\(req\.user\.id, treeId\(req\)\)/);
  assert.match(handler, /select ocr_status, ocr_text from documents where id=\$1 and tree_id=\$2/);
  assert.match(handler, /res\.json\(\{ status: rows\[0\]\.ocr_status, ocrText: rows\[0\]\.ocr_text \}\)/);
});

test('server.js регистрирует обработчик ocr до listen и запускает воркер', async () => {
  const source = await read('server.js');
  const register = source.indexOf('jobs.register(OCR_JOB_TYPE, ocrHandler)');
  const listen = source.indexOf('const httpServer = app.listen');
  const startWorker = source.indexOf('jobs.start()');
  assert.ok(register > 0 && register < listen && listen < startWorker);
});
