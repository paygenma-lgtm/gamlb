// Очередь фоновых задач на таблице jobs (этап B1, миграция 040_jobs.sql).
//
// Общая часть без знания о конкретных задачах: постановка, взятие через `for update skip locked`,
// повтор при сбое, возврат зависших задач и цикл воркера. Обработчик типа задачи регистрируется
// отдельным модулем (для OCR — ocrJob.js) через jobs.register(type, { run, onFailed }).
//
// Устойчивость (решение владельца 14.11.2026: стабильность сайта важнее):
//  - воркер один на процесс и берёт одну задачу за раз; `skip locked` оставляет возможность второго процесса;
//  - сбой БД или отсутствие таблицы не роняют процесс: код ошибки в журнал (один раз на смену кода) и пауза;
//  - ошибка обработчика не роняет воркер: задача повторяется (3 попытки, паузы 30 и 60 с) или получает failed;
//  - ошибка с error.permanent === true не повторяется;
//  - зависшая running-задача (процесс упал) через JOB_LOCK_TIMEOUT_MS возвращается в очередь или получает failed;
//  - в jobs.error пишется только код-константа, не текст исключения (в нём бывают пути и данные).

import { getDb } from './db.js';

export const JOB_RETRY_DELAYS_MS = [30000, 60000];
export const JOB_LOCK_TIMEOUT_MS = 15 * 60 * 1000;
const POLL_MS = 2000;
const START_DELAY_MS = 5000;
const DB_FAILURE_POLL_MS = 30000;

// Код ошибки для записи в jobs.error: только константа вида DNA_TIMEOUT, иначе общий JOB_FAILED.
export function jobErrorCode(error) {
  const message = error && error.message;
  return typeof message === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(message) ? message : 'JOB_FAILED';
}

export function createJobs({
  database = getDb,
  retryDelaysMs = JOB_RETRY_DELAYS_MS,
  lockTimeoutMs = JOB_LOCK_TIMEOUT_MS,
  pollMs = POLL_MS,
  startDelayMs = START_DELAY_MS,
  failurePollMs = DB_FAILURE_POLL_MS,
  log = console
} = {}) {
  const handlers = Object.create(null);
  let timer = null;
  let stopped = true;
  let running = false;
  let lastLoggedCode = null;

  function register(type, handler) {
    if (typeof type !== 'string' || !type) throw new Error('JOB_TYPE_REQUIRED');
    if (!handler || typeof handler.run !== 'function') throw new Error('JOB_HANDLER_REQUIRED');
    handlers[type] = handler;
  }

  function types() {
    return Object.keys(handlers);
  }

  function schedule(ms) {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void loop(); }, ms);
    timer.unref?.();
  }

  // Постановка. dedupeKey: пока есть queued или running задача с тем же ключом, новая не создаётся,
  // возвращается id существующей (created: false).
  async function enqueue(type, payload = {}, { dedupeKey = null, maxAttempts = 3 } = {}) {
    if (!handlers[type]) throw new Error('JOB_TYPE_UNKNOWN');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const inserted = await database().query(
        `insert into jobs (type, payload, dedupe_key, max_attempts) values ($1, $2::jsonb, $3, $4)
         on conflict (dedupe_key) where dedupe_key is not null and status in ('queued', 'running') do nothing
         returning id`,
        [type, JSON.stringify(payload), dedupeKey, maxAttempts]
      );
      if (inserted.rows[0]) {
        if (!stopped && !running) schedule(0);
        return { id: inserted.rows[0].id, created: true };
      }
      const existing = await database().query(
        "select id from jobs where dedupe_key=$1 and status in ('queued', 'running') limit 1",
        [dedupeKey]
      );
      if (existing.rows[0]) return { id: existing.rows[0].id, created: false };
      // Задача с этим ключом успела завершиться между вставкой и чтением: пробуем вставить ещё раз.
    }
    throw new Error('JOB_NOT_QUEUED');
  }

  async function claim() {
    const known = types();
    if (!known.length) return null;
    const { rows } = await database().query(
      `update jobs set status='running', locked_at=now(), attempts=attempts+1
       where id = (
         select id from jobs
         where status='queued' and run_after <= now() and type = any($1::text[])
         order by run_after, created_at
         for update skip locked
         limit 1
       )
       returning id, type, payload, attempts, max_attempts`,
      [known]
    );
    return rows[0] || null;
  }

  async function complete(id) {
    await database().query(
      "update jobs set status='done', locked_at=null, error=null, finished_at=now() where id=$1 and status='running'",
      [id]
    );
  }

  async function notifyFailed(job, error) {
    const handler = handlers[job.type];
    if (!handler || typeof handler.onFailed !== 'function') return;
    try {
      await handler.onFailed(job, error);
    } catch (e) {
      log.error('[jobs] onFailed не выполнен:', (e && e.code) || 'ON_FAILED_ERROR');
    }
  }

  async function fail(job, error) {
    const code = jobErrorCode(error);
    const final = (error && error.permanent === true) || job.attempts >= job.max_attempts;
    if (final) {
      await database().query(
        "update jobs set status='failed', locked_at=null, error=$2, finished_at=now() where id=$1 and status='running'",
        [job.id, code]
      );
      await notifyFailed(job, error);
      return 'failed';
    }
    const delay = retryDelaysMs[Math.min(job.attempts - 1, retryDelaysMs.length - 1)] ?? 0;
    await database().query(
      "update jobs set status='queued', locked_at=null, error=$2, run_after=now() + make_interval(secs => $3::double precision) where id=$1 and status='running'",
      [job.id, code, delay / 1000]
    );
    return 'queued';
  }

  // Зависшие running-задачи: попытки не исчерпаны — обратно в очередь, исчерпаны — failed и onFailed.
  async function recoverStale() {
    const known = types();
    if (!known.length) return 0;
    const { rows } = await database().query(
      `update jobs set
         status = case when attempts >= max_attempts then 'failed' else 'queued' end,
         locked_at = null,
         error = 'JOB_STALE',
         finished_at = case when attempts >= max_attempts then now() else null end
       where status='running' and type = any($1::text[]) and locked_at < now() - make_interval(secs => $2::double precision)
       returning id, type, payload, status`,
      [known, lockTimeoutMs / 1000]
    );
    for (const row of rows) {
      if (row.status === 'failed') await notifyFailed(row, new Error('JOB_STALE'));
    }
    return rows.length;
  }

  // Одна задача: true, если что-то было взято (даже с неудачным итогом).
  async function runOnce() {
    const job = await claim();
    if (!job) return false;
    let failure = null;
    try {
      await handlers[job.type].run(job);
    } catch (error) {
      failure = error || new Error('JOB_FAILED');
    }
    if (failure) await fail(job, failure);
    else await complete(job.id);
    return true;
  }

  async function loop() {
    if (stopped || running) return;
    running = true;
    let delay = pollMs;
    try {
      await recoverStale();
      if (await runOnce()) delay = 0;
      lastLoggedCode = null;
    } catch (error) {
      const code = (error && error.code) || 'JOB_QUEUE_FAILED';
      if (code !== lastLoggedCode) log.error('[jobs] сбой очереди:', code);
      lastLoggedCode = code;
      delay = failurePollMs;
    } finally {
      running = false;
      schedule(delay);
    }
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    schedule(startDelayMs);
  }

  function stop() {
    stopped = true;
    if (timer) { clearTimeout(timer); timer = null; }
  }

  return { register, enqueue, claim, complete, fail, recoverStale, runOnce, start, stop };
}

export const jobs = createJobs();
