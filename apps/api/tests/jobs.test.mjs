// Очередь фоновых задач (jobs.js, миграция 040). База не нужна: подставной database() записывает запросы
// и отдаёт заготовленные строки. Реальное поведение skip locked проверяет tests/db/jobs.test.mjs на тестовой базе.
//
// Запуск: node --test apps/api/tests/jobs.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createJobs, jobErrorCode, JOB_RETRY_DELAYS_MS } = await import('../src/jobs.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeDb(reply) {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push({ sql, params }); return reply(sql, params, calls); } };
  return { db, calls };
}

const silent = { error: () => {}, warn: () => {}, log: () => {} };

test('jobErrorCode пропускает только константы, текст исключения не попадает в jobs.error', () => {
  assert.equal(jobErrorCode(new Error('DNA_TIMEOUT')), 'DNA_TIMEOUT');
  assert.equal(jobErrorCode(new Error('ENOENT: no such file C:\\secret\\a.png')), 'JOB_FAILED');
  assert.equal(jobErrorCode(null), 'JOB_FAILED');
});

test('enqueue отказывает для типа без обработчика', async () => {
  const { db, calls } = fakeDb(() => ({ rows: [] }));
  const jobs = createJobs({ database: () => db, log: silent });
  await assert.rejects(jobs.enqueue('ocr', {}), /JOB_TYPE_UNKNOWN/);
  assert.equal(calls.length, 0);
});

test('enqueue вставляет задачу и возвращает id', async () => {
  const { db, calls } = fakeDb(() => ({ rows: [{ id: 'job-1' }] }));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => {} });
  const result = await jobs.enqueue('ocr', { documentId: 'd1' }, { dedupeKey: 'ocr:d1' });
  assert.deepEqual(result, { id: 'job-1', created: true });
  assert.match(calls[0].sql, /insert into jobs/);
  assert.match(calls[0].sql, /on conflict \(dedupe_key\) where dedupe_key is not null and status in \('queued', 'running'\) do nothing/);
  assert.deepEqual(calls[0].params, ['ocr', '{"documentId":"d1"}', 'ocr:d1', 3]);
});

test('enqueue при активной задаче с тем же ключом возвращает её id и не создаёт дубль', async () => {
  const { db } = fakeDb((sql) => (/^insert/.test(sql.trim()) ? { rows: [] } : { rows: [{ id: 'job-old' }] }));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => {} });
  assert.deepEqual(await jobs.enqueue('ocr', {}, { dedupeKey: 'ocr:d1' }), { id: 'job-old', created: false });
});

test('claim берёт задачу через for update skip locked и только известных типов', async () => {
  const { db, calls } = fakeDb(() => ({ rows: [] }));
  const jobs = createJobs({ database: () => db, log: silent });
  assert.equal(await jobs.claim(), null);
  assert.equal(calls.length, 0, 'без обработчиков запроса нет');
  jobs.register('ocr', { run: async () => {} });
  await jobs.claim();
  assert.match(calls[0].sql, /for update skip locked/);
  assert.match(calls[0].sql, /type = any\(\$1::text\[\]\)/);
  assert.deepEqual(calls[0].params, [['ocr']]);
});

function oneJob(attempts, maxAttempts = 3) {
  return (sql) => (/set status='running'/.test(sql)
    ? { rows: [{ id: 'j1', type: 'ocr', payload: { documentId: 'd1' }, attempts, max_attempts: maxAttempts }] }
    : { rows: [] });
}

test('runOnce: успех завершает задачу статусом done', async () => {
  const { db, calls } = fakeDb(oneJob(1));
  const jobs = createJobs({ database: () => db, log: silent });
  let seen = null;
  jobs.register('ocr', { run: async (job) => { seen = job.payload; } });
  assert.equal(await jobs.runOnce(), true);
  assert.deepEqual(seen, { documentId: 'd1' });
  const last = calls[calls.length - 1];
  assert.match(last.sql, /set status='done'/);
  assert.deepEqual(last.params, ['j1']);
});

test('runOnce: пустая очередь — false, ничего не завершается', async () => {
  const { db, calls } = fakeDb(() => ({ rows: [] }));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => { throw new Error('не должен вызываться'); } });
  assert.equal(await jobs.runOnce(), false);
  assert.equal(calls.length, 1);
});

test('runOnce: сбой обработчика возвращает задачу в очередь с паузой 30 с после первой попытки', async () => {
  const { db, calls } = fakeDb(oneJob(1));
  const jobs = createJobs({ database: () => db, log: silent });
  let failedHook = 0;
  jobs.register('ocr', { run: async () => { throw new Error('OCR_TEMP'); }, onFailed: async () => { failedHook += 1; } });
  await jobs.runOnce();
  const last = calls[calls.length - 1];
  assert.match(last.sql, /set status='queued'/);
  assert.deepEqual(last.params, ['j1', 'OCR_TEMP', JOB_RETRY_DELAYS_MS[0] / 1000]);
  assert.equal(failedHook, 0);
});

test('runOnce: после второй попытки пауза 60 с', async () => {
  const { db, calls } = fakeDb(oneJob(2));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => { throw new Error('OCR_TEMP'); } });
  await jobs.runOnce();
  assert.deepEqual(calls[calls.length - 1].params, ['j1', 'OCR_TEMP', JOB_RETRY_DELAYS_MS[1] / 1000]);
});

test('runOnce: исчерпаны попытки — failed и вызов onFailed', async () => {
  const { db, calls } = fakeDb(oneJob(3));
  const jobs = createJobs({ database: () => db, log: silent });
  const hooks = [];
  jobs.register('ocr', { run: async () => { throw new Error('boom: C:\\path'); }, onFailed: async (job, error) => { hooks.push([job.id, error.message]); } });
  await jobs.runOnce();
  const last = calls[calls.length - 1];
  assert.match(last.sql, /set status='failed'/);
  assert.deepEqual(last.params, ['j1', 'JOB_FAILED']);
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0][0], 'j1');
});

test('runOnce: permanent-ошибка не повторяется даже с первой попытки', async () => {
  const { db, calls } = fakeDb(oneJob(1));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => { throw Object.assign(new Error('OCR_ONLY_FOR_IMAGES'), { permanent: true }); } });
  await jobs.runOnce();
  const last = calls[calls.length - 1];
  assert.match(last.sql, /set status='failed'/);
  assert.deepEqual(last.params, ['j1', 'OCR_ONLY_FOR_IMAGES']);
});

test('ошибка в onFailed не ломает воркер', async () => {
  const { db } = fakeDb(oneJob(3));
  const jobs = createJobs({ database: () => db, log: silent });
  jobs.register('ocr', { run: async () => { throw new Error('X'); }, onFailed: async () => { throw new Error('hook down'); } });
  assert.equal(await jobs.runOnce(), true);
});

test('recoverStale: зависшая задача с исчерпанными попытками получает onFailed', async () => {
  const { db, calls } = fakeDb((sql) => (/set\s+status = case/.test(sql)
    ? { rows: [{ id: 'a', type: 'ocr', payload: {}, status: 'failed' }, { id: 'b', type: 'ocr', payload: {}, status: 'queued' }] }
    : { rows: [] }));
  const jobs = createJobs({ database: () => db, lockTimeoutMs: 600000, log: silent });
  const hooks = [];
  jobs.register('ocr', { run: async () => {}, onFailed: async (job) => { hooks.push(job.id); } });
  assert.equal(await jobs.recoverStale(), 2);
  assert.deepEqual(hooks, ['a']);
  assert.deepEqual(calls[0].params, [['ocr'], 600]);
  assert.match(calls[0].sql, /status='running'/);
});

test('цикл воркера переживает сбой БД: один раз пишет код в журнал и не падает', async () => {
  const logged = [];
  const db = { query: async () => { throw Object.assign(new Error('relation "jobs" does not exist'), { code: '42P01' }); } };
  const jobs = createJobs({ database: () => db, startDelayMs: 0, pollMs: 5, failurePollMs: 5, log: { error: (...args) => logged.push(args.join(' ')) } });
  jobs.register('ocr', { run: async () => {} });
  jobs.start();
  await sleep(80);
  jobs.stop();
  assert.equal(logged.length, 1, 'один и тот же код пишется один раз');
  assert.match(logged[0], /42P01/);
  assert.ok(!/relation/.test(logged[0]), 'текст ошибки в журнал не попадает');
});
