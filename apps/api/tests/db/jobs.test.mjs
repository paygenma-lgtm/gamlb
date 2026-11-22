// Очередь jobs (jobs.js, миграция 040) на настоящем Postgres: skip locked, дубли, повторы, зависшие задачи.
//
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/jobs.test.mjs
// Или против временной базы с применённой миграцией 040:
//   $env:DATABASE_URL="postgres://postgres:test@localhost:55432/gamlb_b1_test"; node --test apps/api/tests/db/jobs.test.mjs
//
// Тест пишет задачи типа test_job и удаляет только их. На базе без «test» в имени не запускается.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

import { getDb } from '../../src/db.js';
import { createJobs } from '../../src/jobs.js';

const url = process.env.DATABASE_URL || '';
const hasTestDatabase = url.length > 0 && /test/i.test(url.split('/').pop() || '');
const skipReason = !url ? 'DATABASE_URL не задан' : (!hasTestDatabase ? 'имя базы не содержит «test»' : false);
const silent = { error: () => {}, warn: () => {}, log: () => {} };

describe('очередь jobs', { skip: skipReason }, () => {
  const db = getDb();
  const made = () => createJobs({ database: () => db, log: silent, retryDelaysMs: [60000], lockTimeoutMs: 600000 });

  before(async () => {
    const { rows } = await db.query("select to_regclass('public.jobs') as t");
    assert.ok(rows[0].t, 'таблица jobs должна существовать — примените миграцию 040');
    await db.query("delete from jobs where type='test_job'");
  });

  after(async () => {
    await db.query("delete from jobs where type='test_job'");
    await db.end();
  });

  test('параллельные воркеры не берут одну задачу дважды (skip locked)', async () => {
    await db.query("delete from jobs where type='test_job'");
    const a = made();
    const b = made();
    for (const q of [a, b]) q.register('test_job', { run: async () => {} });
    for (let i = 0; i < 6; i += 1) await a.enqueue('test_job', { n: i });
    const claimed = await Promise.all([a.claim(), b.claim(), a.claim(), b.claim(), a.claim(), b.claim(), a.claim()]);
    const ids = claimed.filter(Boolean).map((job) => job.id);
    assert.equal(ids.length, 6, 'взяты все 6 задач, седьмой вызов пустой');
    assert.equal(new Set(ids).size, 6, 'повторов нет');
    assert.ok(claimed.filter(Boolean).every((job) => job.attempts === 1));
    const { rows } = await db.query("select count(*)::int as n from jobs where type='test_job' and status='running'");
    assert.equal(rows[0].n, 6);
  });

  test('дубль по ключу не создаётся, после завершения ключ свободен', async () => {
    await db.query("delete from jobs where type='test_job'");
    const q = made();
    q.register('test_job', { run: async () => {} });
    const first = await q.enqueue('test_job', {}, { dedupeKey: 'test:1' });
    const second = await q.enqueue('test_job', {}, { dedupeKey: 'test:1' });
    assert.equal(first.created, true);
    assert.deepEqual(second, { id: first.id, created: false });
    assert.equal(await q.runOnce(), true);
    const third = await q.enqueue('test_job', {}, { dedupeKey: 'test:1' });
    assert.equal(third.created, true);
    assert.notEqual(third.id, first.id);
    const { rows } = await db.query('select status from jobs where id=$1', [first.id]);
    assert.equal(rows[0].status, 'done');
  });

  test('сбой: задача возвращается с паузой и не берётся раньше срока', async () => {
    await db.query("delete from jobs where type='test_job'");
    const q = made();
    q.register('test_job', { run: async () => { throw new Error('TEST_TEMP'); } });
    const { id } = await q.enqueue('test_job', {});
    assert.equal(await q.runOnce(), true);
    const { rows } = await db.query("select status, attempts, error, run_after > now() + interval '30 seconds' as later from jobs where id=$1", [id]);
    assert.deepEqual(rows[0], { status: 'queued', attempts: 1, error: 'TEST_TEMP', later: true });
    assert.equal(await q.runOnce(), false, 'до run_after задачу не берут');
  });

  test('исчерпаны попытки: failed, finished_at и onFailed', async () => {
    await db.query("delete from jobs where type='test_job'");
    const q = made();
    const hooks = [];
    q.register('test_job', { run: async () => { throw new Error('boom: C:\\secret'); }, onFailed: async (job) => { hooks.push(job.id); } });
    const { id } = await q.enqueue('test_job', {}, { maxAttempts: 1 });
    await q.runOnce();
    const { rows } = await db.query('select status, error, finished_at is not null as finished from jobs where id=$1', [id]);
    assert.deepEqual(rows[0], { status: 'failed', error: 'JOB_FAILED', finished: true });
    assert.deepEqual(hooks, [id]);
  });

  test('зависшая running-задача возвращается в очередь, а при исчерпанных попытках получает failed', async () => {
    await db.query("delete from jobs where type='test_job'");
    const q = made();
    const hooks = [];
    q.register('test_job', { run: async () => {}, onFailed: async (job) => { hooks.push(job.id); } });
    const retry = (await q.enqueue('test_job', {}, { maxAttempts: 3 })).id;
    const last = (await q.enqueue('test_job', {}, { maxAttempts: 1 })).id;
    await q.claim();
    await q.claim();
    await db.query("update jobs set locked_at = now() - interval '1 hour' where type='test_job' and status='running'");
    assert.equal(await q.recoverStale(), 2);
    const { rows } = await db.query('select id, status, error from jobs where id = any($1::uuid[]) order by status', [[retry, last]]);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    assert.equal(byId[retry].status, 'queued');
    assert.equal(byId[last].status, 'failed');
    assert.equal(byId[last].error, 'JOB_STALE');
    assert.deepEqual(hooks, [last]);
  });
});
