#!/usr/bin/env node
import { getDb } from '../src/db.js';

function milliseconds(name, fallback) {
  const value = process.env[name] === undefined ? fallback : Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

const pollMs = milliseconds('SEARCH_WORKER_POLL_MS', 1000);
const delayMs = milliseconds('SEARCH_WORKER_DELAY_MS', 5000);
let stopping = false;
let wake;

async function refreshPending() {
  const client = await getDb().connect();
  let broken = false;
  let refreshed = false;
  try {
    await client.query('begin');
    const { rows: [lock] } = await client.query(
      'select pg_try_advisory_xact_lock($1, $2) as acquired', [1195461964, 1]
    );
    if (lock.acquired) {
      const { rows: [pending] } = await client.query(
        "select exists(select 1 from search_refresh_jobs where requested_at <= clock_timestamp() - $1 * interval '1 millisecond') as ready",
        [delayMs]
      );
      if (pending.ready) {
        await client.query(
          "delete from search_refresh_jobs where requested_at <= clock_timestamp() - $1 * interval '1 millisecond'",
          [delayMs]
        );
        await client.query('select refresh_search_index()');
        refreshed = true;
      }
    }
    await client.query('commit');
    if (refreshed) console.log('[search-worker] индекс обновлён');
  } catch (error) {
    try {
      await client.query('rollback');
    } catch (rollbackError) {
      broken = true;
      console.error('[search-worker] ошибка отката:', rollbackError.code || 'DB_ROLLBACK_ERROR');
    }
    throw error;
  } finally {
    client.release(broken);
  }
}

function requestStop() {
  stopping = true;
  wake?.();
}

process.on('SIGTERM', requestStop);
process.on('SIGINT', requestStop);

async function loop() {
  console.log('[search-worker] запущен');
  while (!stopping) {
    try {
      await refreshPending();
    } catch (error) {
      console.error('[search-worker] ошибка обновления:', error.code || 'SEARCH_REFRESH_ERROR');
    }
    if (!stopping) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, pollMs);
        wake = () => { clearTimeout(timer); resolve(); };
      });
      wake = undefined;
    }
  }
}

loop()
  .catch(error => {
    console.error('[search-worker] остановлен:', error.code || 'SEARCH_WORKER_ERROR');
    process.exitCode = 1;
  })
  .finally(async () => {
    await getDb().end();
  });
