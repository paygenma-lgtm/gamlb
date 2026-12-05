// Проверка живости dna-worker.
//
// Дефект: воркер собран из образа api и наследовал HEALTHCHECK на /api/health, а порт не открывает —
// статус всегда был unhealthy и ничего не сообщал. Теперь воркер пишет отметку в файл, а проверка
// считает его нездоровым, если давно не было успешного опроса очереди или обработка не продвигается
// (пороги — решение владельца 05.12.2026: 3 и 5 минут).
//
// Запуск: node --test apps/api/tests/dna-worker-health.test.mjs

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDnaQueue } from '../src/dnaQueue.js';
import { POLL_STALE_MS, PROGRESS_STALE_MS, evaluateHealth, createHeartbeat, readHeartbeat } from '../src/dnaWorkerHealth.js';

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve)); };
const NOW = 1_800_000_000_000;

function inTempDir(fn) {
  return async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dna-health-'));
    try { await fn(dir, t); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

test('пороги: 3 минуты без опроса и 5 минут без продвижения', () => {
  assert.equal(POLL_STALE_MS, 180000);
  assert.equal(PROGRESS_STALE_MS, 300000);
});

test('свежий опрос без обработки — здоров, даже если продвижения давно не было', () => {
  const result = evaluateHealth({ polledAt: NOW - 3000, busy: false, progressAt: NOW - 86_400_000 }, NOW);
  assert.equal(result.ok, true, result.reason);
});

test('опрос старше порога — нездоров; ровно на пороге — ещё здоров', () => {
  assert.equal(evaluateHealth({ polledAt: NOW - POLL_STALE_MS, busy: false, progressAt: 0 }, NOW).ok, true);
  const stale = evaluateHealth({ polledAt: NOW - POLL_STALE_MS - 1, busy: false, progressAt: 0 }, NOW);
  assert.equal(stale.ok, false);
  assert.match(stale.reason, /опрос/);
});

test('идёт обработка без продвижения — нездоров, хотя опрос свежий', () => {
  const hung = evaluateHealth({ polledAt: NOW - 1000, busy: true, progressAt: NOW - PROGRESS_STALE_MS - 1 }, NOW);
  assert.equal(hung.ok, false);
  assert.match(hung.reason, /обработка/);
  assert.equal(evaluateHealth({ polledAt: NOW - 1000, busy: true, progressAt: NOW - PROGRESS_STALE_MS }, NOW).ok, true);
});

test('нет отметки или она испорчена — нездоров', () => {
  for (const state of [null, undefined, {}, { polledAt: 'вчера', busy: false }, { polledAt: NOW, busy: true }]) {
    assert.equal(evaluateHealth(state, NOW).ok, false, JSON.stringify(state));
  }
});

test('отметка: пишется сразу при создании, markPolled обновляет время опроса, активность берётся из очереди', inTempDir((dir) => {
  const file = path.join(dir, 'health.json');
  let time = NOW;
  let activity = { busy: false, progressAt: 0 };
  const heartbeat = createHeartbeat({ file, activity: () => activity, now: () => time });
  heartbeat.write();
  assert.deepEqual(readHeartbeat(file), { polledAt: NOW, busy: false, progressAt: 0 });
  time = NOW + 5000;
  activity = { busy: true, progressAt: NOW + 4000 };
  heartbeat.write();
  assert.deepEqual(readHeartbeat(file), { polledAt: NOW, busy: true, progressAt: NOW + 4000 }, 'запись без опроса не омолаживает опрос');
  heartbeat.markPolled();
  assert.equal(readHeartbeat(file).polledAt, NOW + 5000);
}));

test('отметка пишется по таймеру и перестаёт после stop', inTempDir((dir) => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const file = path.join(dir, 'health.json');
    let busy = false;
    const heartbeat = createHeartbeat({ file, activity: () => ({ busy, progressAt: NOW }), now: () => NOW });
    heartbeat.start();
    busy = true;
    mock.timers.tick(5000);
    assert.equal(readHeartbeat(file).busy, true);
    heartbeat.stop();
    busy = false;
    mock.timers.tick(60000);
    assert.equal(readHeartbeat(file).busy, true);
  } finally { mock.timers.reset(); }
}));

test('сбой записи отметки не роняет воркер, в журнал идёт только код', inTempDir((dir) => {
  const lines = [];
  const spy = mock.method(console, 'error', (...args) => lines.push(args.join(' ')));
  try {
    const heartbeat = createHeartbeat({ file: path.join(dir, 'нет-такого', 'health.json'), activity: () => ({ busy: false, progressAt: 0 }) });
    assert.doesNotThrow(() => heartbeat.write());
  } finally { spy.mock.restore(); }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /ENOENT/);
}));

test('readHeartbeat: нет файла или не JSON — null', inTempDir((dir) => {
  assert.equal(readHeartbeat(path.join(dir, 'нет.json')), null);
  const broken = path.join(dir, 'broken.json');
  writeFileSync(broken, '{"polledAt":');
  assert.equal(readHeartbeat(broken), null);
}));

function setupQueue(task) {
  const peers = [1, 2].map((n) => ({ id: 'peer' + n, raw_file_document_id: 'doc-peer' + n, created_by: 'owner', tree_id: 'tree' }));
  const db = {
    async query(sql, values) {
      if (sql.includes('select d.*') && sql.includes('where d.id=$1')) {
        return { rows: [{ id: values[0], raw_file_document_id: 'doc-' + values[0], share_for_matching: true, created_by: 'owner', tree_id: 'tree' }] };
      }
      if (sql.includes('select storage_path')) return { rows: [{ storage_path: '/tmp/' + values[0] + '.txt' }] };
      if (sql.includes('where d.id=any')) return { rows: values[0].map((id) => ({ id, raw_file_document_id: 'doc-' + id })) };
      if (sql.includes('where d.id<>$1')) return { rows: peers };
      return { rows: [] };
    }
  };
  const readCache = async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); };
  return createDnaQueue({ database: () => db, transaction: (fn) => fn(db), task, readCache, activeConsent: async () => true });
}

test('очередь: продвижение растёт между сравнениями и замирает, когда сравнение зависло', async () => {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  try {
    const compares = [];
    const queue = setupQueue((data) => {
      if (data.task === 'build') return Promise.resolve({ version: 2, rawFileDocumentId: data.rawFileDocumentId, genomeBuild: '37', snpCount: 700 });
      return new Promise((resolve) => compares.push(() => resolve({ segmentCount: 0, totalCm: 0, largestSegmentCm: 0, coverage: 0 })));
    });
    assert.equal(queue.activity().busy, false);
    queue.enqueueProfileMatching('main');
    await flush();
    assert.equal(compares.length, 1);
    assert.deepEqual(queue.activity(), { busy: true, progressAt: NOW });

    mock.timers.setTime(NOW + 200000);
    assert.equal(queue.activity().progressAt, NOW, 'без продвижения время не меняется');
    compares[0]();
    await flush();
    assert.equal(compares.length, 2);
    assert.equal(queue.activity().progressAt, NOW + 200000, 'после сравнения — новое время');

    mock.timers.setTime(NOW + 600000);
    const state = { polledAt: NOW + 600000, ...queue.activity() };
    assert.equal(evaluateHealth(state, NOW + 600000).ok, false, 'второе сравнение висит 400 с');

    compares[1]();
    await flush();
    assert.equal(queue.activity().busy, false);
  } finally { mock.timers.reset(); }
});

const script = fileURLToPath(new URL('../scripts/dna-worker-health.js', import.meta.url));
const runCheck = (file) => spawnSync(process.execPath, [script], { env: { ...process.env, DNA_WORKER_HEALTH_FILE: file }, encoding: 'utf8' });

test('скрипт проверки: код 0 по свежей отметке, код 1 по устаревшей и без файла', inTempDir((dir) => {
  const file = path.join(dir, 'health.json');
  assert.equal(runCheck(file).status, 1);
  writeFileSync(file, JSON.stringify({ polledAt: Date.now(), busy: false, progressAt: 0 }));
  const fresh = runCheck(file);
  assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
  writeFileSync(file, JSON.stringify({ polledAt: Date.now() - POLL_STALE_MS - 60000, busy: false, progressAt: 0 }));
  const stale = runCheck(file);
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /опрос/);
  assert.equal(existsSync(file), true, 'проверка файл не меняет');
}));

test('воркер пишет отметку: после успешного опроса — markPolled, при остановке — stop', () => {
  const worker = read('../scripts/dna-worker.js');
  assert.match(worker, /createHeartbeat\(/);
  assert.match(worker, /await pollOnce\(\); heartbeat\.markPolled\(\);/);
  assert.match(worker, /heartbeat\.stop\(\)/);
});

test('compose (боевой и проверочный): у dna-worker своя проверка вместо унаследованной от api', () => {
  for (const name of ['../../../docker-compose.yml', '../../../docker-compose.test.yml']) {
    const block = /^ {2}dna-worker:\n([\s\S]*?)(?=^ {2}[a-z#]|(?![\s\S]))/m.exec(read(name))?.[1] || '';
    assert.match(block, /healthcheck:\n {6}test: \["CMD", "node", "scripts\/dna-worker-health\.js"\]/, name);
  }
});

const haveBash = spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok';

// Блок воркера из gamlb-check.sh выполняется как есть, с подставными docker и record.
// Прогоны идут подряд в одном каталоге состояния, как запуски сторожа из cron.
function runWatchdog(outputs) {
  const block = /^# 6\. Воркер ДНК[\s\S]*?(?=^# ---------- отправка письма)/m.exec(read('../../../ops/gamlb-check.sh'))?.[0];
  assert.ok(block, 'в gamlb-check.sh нет блока воркера ДНК');
  const source = [
    'set -u', 'STATE_DIR="$(mktemp -d)"', 'record() { echo "$1 $2 $3"; }',
    'docker() { if [ "$FAKE" = missing ]; then echo; return 1; fi; echo "$FAKE"; }',
    'check() {', block, '}',
    ...outputs.map((output) => `FAKE='${output}'; echo "== $FAKE"; check`),
    'rm -rf "$STATE_DIR"'
  ].join('\n');
  const result = spawnSync('bash', [], { input: source, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split(/^== .*\n/m).slice(1).map((chunk) => chunk.trim());
}

test('сторож: здоровый — ok; нездоровый, остановленный и отсутствующий — сбой', { skip: !haveBash }, () => {
  const [healthy, unhealthy, exited, missing] = runWatchdog(['0 running healthy', '0 running unhealthy', '0 exited unhealthy', 'missing']);
  assert.match(healthy, /^dna_worker ok /);
  assert.match(unhealthy, /^dna_worker fail /);
  assert.match(exited, /^dna_worker fail .*exited/);
  assert.match(missing, /^dna_worker fail .*missing/);
});

test('сторож: пока идёт первая проверка (starting), прежний сбой не объявляется восстановленным', { skip: !haveBash }, () => {
  const [, starting] = runWatchdog(['0 running unhealthy', '0 running starting']);
  assert.equal(starting, '', 'ни ok, ни fail: итог ещё неизвестен');
});

test('сторож: самостоятельные перезапуски между прогонами — сбой, даже если сейчас healthy или starting', { skip: !haveBash }, () => {
  const [first, looping, still, calm, recreated] = runWatchdog(['2 running healthy', '5 running healthy', '9 running starting', '9 running healthy', '0 running healthy']);
  assert.match(first, /^dna_worker ok /, 'первый прогон: сравнивать не с чем');
  assert.match(looping, /^dna_worker fail .*2 → 5/);
  assert.match(still, /^dna_worker fail .*5 → 9/);
  assert.match(calm, /^dna_worker ok /);
  assert.match(recreated, /^dna_worker ok /, 'после пересоздания контейнера счётчик начинается заново');
});
