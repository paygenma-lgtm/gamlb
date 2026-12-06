// Остановка dna-worker (дефекты D12 и D14 плана модульного монолита).
// Дефекты: по SIGTERM воркер закрывал пул, не дожидаясь начатого расчёта; новые наборы
// забирались в память, пока старые ещё считались; переменные search-worker стояли у dna-worker.
//
// Запуск: node --test apps/api/tests/dna-worker-shutdown.test.mjs

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDnaQueue, claimWhenIdle } from '../src/dnaQueue.js';

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve)); };

// build — что делает сборка набора; по умолчанию успешна. Соседей нет: статус доходит до DONE:0.
function setup({ build, peers = [], onRead } = {}) {
  const statuses = new Map();
  let builds = 0;
  const profile = (id) => ({ id, raw_file_document_id: 'doc-' + id, share_for_matching: true, created_by: 'owner', tree_id: 'tree' });
  const db = {
    async query(sql, values) {
      if (sql.includes('select d.*') && sql.includes('where d.id=$1')) {
        const row = profile(values[0]);
        onRead?.(values[0], statuses);
        return { rows: [row] };
      }
      if (sql.includes('where d.id<>$1')) return { rows: peers.map(profile) };
      if (sql.includes('select storage_path')) return { rows: [{ storage_path: '/tmp/' + values[0] + '.txt' }] };
      if (sql.includes('where d.id=any')) return { rows: values[0].map((id) => ({ id, raw_file_document_id: 'doc-' + id })) };
      if (sql.startsWith('update dna_profiles set match_status=$1')) {
        const keepsPending = sql.includes("match_status is distinct from 'PENDING'");
        if (!(keepsPending && statuses.get(values[1]) === 'PENDING')) statuses.set(values[1], values[0]);
      }
      if (sql.includes("where match_status = 'PENDING'")) {
        const ids = [...statuses].filter(([, state]) => state === 'PENDING').map(([id]) => id).slice(0, values[0]);
        ids.forEach((id) => statuses.set(id, 'RUNNING'));
        return { rows: ids.map((id) => ({ id })) };
      }
      if (sql.includes("d.match_status = 'RUNNING'")) {
        return { rows: [...statuses].filter(([, state]) => state === 'RUNNING').map(([id]) => ({ id })) };
      }
      return { rows: [] };
    }
  };
  const task = async (data) => {
    builds++;
    if (build) await build(builds);
    return { version: 2, rawFileDocumentId: data.rawFileDocumentId, genomeBuild: '37', snpCount: 700 };
  };
  const readCache = async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); };
  const queue = createDnaQueue({ database: () => db, transaction: (fn) => fn(db), task, readCache, activeConsent: async () => true });
  return { queue, statuses, db, builds: () => builds };
}

function gate() {
  let open;
  const wait = new Promise((resolve) => { open = resolve; });
  return { wait, open };
}

const settled = (promise) => { const state = { done: false }; promise.then(() => { state.done = true; }); return state; };

test('whenIdle: у пустой очереди разрешается сразу', async () => {
  const { queue } = setup();
  const idle = settled(queue.whenIdle());
  await flush();
  assert.equal(idle.done, true);
  assert.equal(queue.pendingCount(), 0);
});

test('whenIdle: ждёт и начатый расчёт, и ожидающие наборы', async () => {
  const hold = gate();
  const s = setup({ build: (n) => (n === 1 ? hold.wait : undefined) });
  s.queue.enqueueProfileMatching('first');
  s.queue.enqueueProfileMatching('second');
  await flush();
  const idle = settled(s.queue.whenIdle());
  await flush();
  assert.equal(idle.done, false, 'первый набор ещё считается');
  assert.equal(s.queue.pendingCount(), 1);
  hold.open();
  await flush();
  assert.equal(idle.done, true);
  assert.equal(s.statuses.get('second'), 'DONE:0');
});

test('whenIdle: ждёт секундный повтор после DNA_BUSY', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = setup({ build: (n) => { if (n === 1) throw new Error('DNA_BUSY'); } });
    s.queue.enqueueProfileMatching('busy');
    await flush();
    const idle = settled(s.queue.whenIdle());
    await flush();
    assert.equal(idle.done, false, 'набор ждёт повтора');
    mock.timers.tick(1000);
    await flush();
    assert.equal(idle.done, true);
    assert.equal(s.statuses.get('busy'), 'DONE:0');
  } finally { mock.timers.reset(); }
});

test('whenIdle: отложенный повтор после временной ошибки не ждёт, набор остаётся RUNNING', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const s = setup({ build: () => { throw new Error('DNA_TIMEOUT'); } });
    s.queue.enqueueProfileMatching('late');
    await flush();
    const idle = settled(s.queue.whenIdle());
    await flush();
    assert.equal(idle.done, true);
    assert.equal(s.statuses.get('late'), 'RUNNING');
  } finally { mock.timers.reset(); }
});

test('набор, оставшийся RUNNING после остановки, новый воркер ставит в очередь снова', async () => {
  const stopped = setup();
  stopped.statuses.set('cut', 'RUNNING');
  const restarted = createDnaQueue({ database: () => stopped.db, transaction: (fn) => fn(stopped.db),
    task: async () => ({ version: 2, rawFileDocumentId: 'doc-cut', genomeBuild: '37', snpCount: 700 }),
    readCache: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); }, activeConsent: async () => true });
  assert.equal(await restarted.enqueueAllShared(), 1);
  await restarted.whenIdle();
  assert.equal(stopped.statuses.get('cut'), 'DONE:0');
});

// Пока воркер занят, новые PENDING не забираются. Значит запрос пересчёта, пришедший во время
// расчёта, должен остаться в базе: итог прежнего прохода не имеет права его затереть.
// Постоянная ошибка того же файла кэшируется на 10 минут, поэтому второй проход его не пересобирает.
for (const [name, failure, builds, final] of [['успехом', null, 2, 'DONE:0'], ['ошибкой', 'DNA_BROKEN', 1, 'FAILED']]) {
  test(`запрос пересчёта во время расчёта, закончившегося ${name}, не теряется`, async () => {
    const hold = gate();
    const s = setup({ build: async (n) => { if (n === 1) { await hold.wait; if (failure) throw new Error(failure); } } });
    s.statuses.set('kit', 'RUNNING');
    s.queue.enqueueProfileMatching('kit');
    await flush();
    s.statuses.set('kit', 'PENDING');
    assert.equal(await claimWhenIdle(s.queue, 5), 0, 'воркер занят');
    hold.open();
    await s.queue.whenIdle();
    assert.equal(s.statuses.get('kit'), 'PENDING');
    assert.equal(await claimWhenIdle(s.queue, 5), 1);
    await s.queue.whenIdle();
    assert.equal(s.builds(), builds);
    assert.equal(s.statuses.get('kit'), final);
  });
}

test('запрос пересчёта между чтением набора и отметкой RUNNING не теряется', async () => {
  let reads = 0;
  const s = setup({ onRead: (id, statuses) => { if (++reads === 1) statuses.set(id, 'PENDING'); } });
  s.statuses.set('kit', 'RUNNING');
  s.queue.enqueueProfileMatching('kit');
  await s.queue.whenIdle();
  assert.equal(s.statuses.get('kit'), 'PENDING');
});

test('неудачная пара не затирает запрос пересчёта соседнего набора', async () => {
  const s = setup({ peers: ['peer'], build: (n) => { if (n === 2) throw new Error('DNA_BROKEN'); } });
  s.statuses.set('kit', 'RUNNING');
  s.statuses.set('peer', 'PENDING');
  s.queue.enqueueProfileMatching('kit');
  await s.queue.whenIdle();
  assert.equal(s.statuses.get('kit'), 'DONE:0;SKIPPED:1');
  assert.equal(s.statuses.get('peer'), 'PENDING');
});

test('claimWhenIdle: не забирает новые наборы, пока есть ожидающие или идёт расчёт', async () => {
  const claims = [];
  const fake = (pending, busy) => ({ pendingCount: () => pending, activity: () => ({ busy }),
    claimPendingBatch: async (limit) => { claims.push(limit); return 3; } });
  assert.equal(await claimWhenIdle(fake(1, false), 5), 0);
  assert.equal(await claimWhenIdle(fake(0, true), 5), 0);
  assert.deepEqual(claims, []);
  assert.equal(await claimWhenIdle(fake(0, false), 5), 3);
  assert.deepEqual(claims, [5]);
});

test('воркер забирает только когда свободен и перед закрытием пула ждёт whenIdle', () => {
  const worker = read('../scripts/dna-worker.js');
  assert.match(worker, /await claimWhenIdle\(queue, BATCH_SIZE\)/);
  assert.match(worker, /await queue\.whenIdle\(\);[\s\S]*getDb\(\)\.end\(\)/);
});

const serviceBlock = (compose, name) => new RegExp(`^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[a-z#]|^[a-z]|(?![\\s\\S]))`, 'm').exec(compose)?.[1] || '';

test('compose: dna-worker получает 135 с на остановку, SEARCH_WORKER_* стоят у search-worker', () => {
  for (const name of ['../../../docker-compose.yml', '../../../docker-compose.test.yml']) {
    const compose = read(name);
    const dna = serviceBlock(compose, 'dna-worker');
    const search = serviceBlock(compose, 'search-worker');
    assert.match(dna, /^ {4}stop_grace_period: 135s$/m, name);
    assert.doesNotMatch(dna, /SEARCH_WORKER_/, name);
    assert.match(search, /^ {6}SEARCH_WORKER_POLL_MS: /m, name);
    assert.match(search, /^ {6}SEARCH_WORKER_DELAY_MS: /m, name);
  }
});
