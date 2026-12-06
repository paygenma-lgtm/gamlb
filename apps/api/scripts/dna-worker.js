#!/usr/bin/env node
// Процесс-воркер ДНК (шаг 4 плана, D4/D8 в DECISIONS.md).
//
// Зачем отдельный процесс. API больше не считает ДНК и не ставит наборы в очередь
// (dna.js только отмечает match_status='PENDING'; server.js при старте ничего по ДНК
// не планирует — см. комментарии там). Этот скрипт — отдельный процесс с собственным
// пулом соединений: сравнение ДНК (CPU, десятки секунд на пару) не делит с API ни
// event loop, ни лимит запроса пула (db.js, 120 с).
//
// Как берёт работу. PostgreSQL SKIP LOCKED (решение владельца D4 — без нового
// хранилища): claimPendingBatch атомарно помечает порцию PENDING-наборов как RUNNING
// и возвращает их id; дальше используется тот же createDnaQueue()/drain() с его
// повторными попытками и таймаутами, что и раньше — изменился только вызывающий код,
// не сам алгоритм сопоставления (D92 не трогается).
//
// Запуск: node scripts/dna-worker.js (внутри контейнера — отдельный сервис compose,
// тот же образ api, другая команда).
import { createDnaQueue, claimWhenIdle } from '../src/dnaQueue.js';
import { getDb } from '../src/db.js';
import { createHeartbeat } from '../src/dnaWorkerHealth.js';

const POLL_MS = Number(process.env.DNA_WORKER_POLL_MS) || 3000;
const BATCH_SIZE = Number(process.env.DNA_WORKER_BATCH_SIZE) || 5;

const queue = createDnaQueue();
const heartbeat = createHeartbeat({ activity: queue.activity });
let stopping = false;
let wake = null;

async function sweepOnStart() {
  // Наборы, оставшиеся RUNNING после падения предыдущего воркера, и PENDING,
  // накопившиеся, пока ни один воркер не работал, — разовая проверка при старте
  // (переиспользует фильтр шага D7, тот же, что у API при старте раньше).
  const n = await queue.enqueueAllShared();
  if (n) console.log('[dna-worker] при старте поставлено в очередь:', n);
}

async function pollOnce() {
  const n = await claimWhenIdle(queue, BATCH_SIZE);
  if (n) console.log('[dna-worker] забрано из очереди:', n);
  return n;
}

async function loop() {
  heartbeat.start();
  await sweepOnStart();
  console.log(`[dna-worker] запущен: опрос каждые ${POLL_MS} мс, пачка до ${BATCH_SIZE}`);
  while (!stopping) {
    try { await pollOnce(); heartbeat.markPolled(); }
    catch (error) { console.error('[dna-worker] опрос не удался:', error.code || error.message); }
    if (!stopping) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, POLL_MS);
        wake = () => { clearTimeout(timer); resolve(); };
      });
    }
  }
  // Начатый расчёт досчитывается. Если он не уложится в stop_grace_period, принудительная
  // остановка безопасна: наборы остаются RUNNING и ставятся в очередь при следующем старте.
  await queue.whenIdle();
}

// Корректное завершение: дать текущему проходу досчитаться, не убивать процесс
// посреди сравнения — PID 1 в контейнере получает SIGTERM при остановке сервиса.
function requestStop(signal) {
  console.log(`[dna-worker] получен ${signal}, досчитываю начатые наборы и завершаюсь`);
  stopping = true;
  wake?.();
}
process.on('SIGTERM', () => requestStop('SIGTERM'));
process.on('SIGINT', () => requestStop('SIGINT'));

loop()
  .catch(error => { console.error('[dna-worker] остановлен ошибкой:', error.message); process.exitCode = 1; })
  .finally(async () => { heartbeat.stop(); try { await getDb().end(); } catch { /* пул мог не открыться */ } });
