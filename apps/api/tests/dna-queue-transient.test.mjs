// Очередь сравнения ДНК (dnaQueue.js): временные сбои не записываются как постоянные.
// Дефекты: любая ошибка, кроме трёх кодов, писалась в профиль как FAILED без повтора; временные
// ошибки сборки кэшировались на 10 минут как постоянные; временный сбой при проверке соседа
// помечал чужой профиль INPUT_UNAVAILABLE; сбой записи статуса ронял весь цикл очереди.
// Политика (решение владельца 05.11.2026): 5 попыток, паузы 30, 60, 120, 240 с, затем FAILED.
//
// Запуск: node --test apps/api/tests/dna-queue-transient.test.mjs

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createDnaQueue, isTransientError } from '../src/dnaQueue.js';

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve)); };

function setup(options = {}) {
  const statuses = [];
  const builds = [];
  const peers = options.peers || [];
  const db = {
    async query(sql, values) {
      if (sql.includes('select d.*') && sql.includes('where d.id=$1')) {
        return { rows: [{ id: values[0], raw_file_document_id: 'doc-' + values[0], share_for_matching: true, created_by: 'owner', tree_id: 'tree' }] };
      }
      if (sql.includes('select storage_path')) return { rows: [{ storage_path: '/tmp/' + values[0] + '.txt' }] };
      if (sql.includes('where d.id=any')) return { rows: values[0].map((id) => ({ id, raw_file_document_id: 'doc-' + id })) };
      if (sql.includes('where d.id<>$1')) return { rows: peers };
      if (sql.startsWith('update dna_profiles set match_status')) {
        if (options.failStatus && options.failStatus(values)) throw Object.assign(new Error('db down'), { code: '57P01' });
        statuses.push(values);
      }
      return { rows: [] };
    }
  };
  const task = async (data) => {
    if (data.task === 'build') {
      builds.push(data.rawFileDocumentId);
      const outcome = options.build ? options.build(data.rawFileDocumentId, builds.filter((b) => b === data.rawFileDocumentId).length) : null;
      if (outcome) throw outcome;
      return { version: 2, rawFileDocumentId: data.rawFileDocumentId, genomeBuild: '37', snpCount: 700 };
    }
    if (options.compare) { const failure = options.compare(); if (failure) throw failure; }
    return { segmentCount: 0, totalCm: 0, largestSegmentCm: 0, coverage: 0 };
  };
  const readCache = async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); };
  const queue = createDnaQueue({ database: () => db, transaction: (fn) => fn(db), task, readCache, activeConsent: async () => true });
  return { queue, statuses, builds, last: (id) => statuses.filter((v) => v[1] === id).at(-1)?.[0] };
}

async function advance(ms) { mock.timers.tick(ms); await flush(); }

function withTimers(fn) {
  return async (t) => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    try { await fn(t); } finally { mock.timers.reset(); }
  };
}

test('isTransientError: сеть, БД, KMS, таймаут воркера — временные; коды формата и неизвестные — нет', () => {
  for (const e of [
    new Error('DNA_TIMEOUT'), new Error('DNA_WORKER_FAILED'), new Error('DNA_KMS_UNAVAILABLE'),
    new Error('timeout exceeded when trying to connect'), new Error('Connection terminated unexpectedly'),
    Object.assign(new Error('x'), { code: '57014' }), Object.assign(new Error('x'), { code: '53300' }),
    Object.assign(new Error('x'), { code: '08006' }), Object.assign(new Error('x'), { code: 'ECONNRESET' }),
    Object.assign(new Error('x'), { code: 'ETIMEDOUT' }), Object.assign(new Error('x'), { code: '57P01' })
  ]) assert.equal(isTransientError(e), true, e.message + ' ' + e.code);
  for (const e of [
    new Error('UNKNOWN_BUILD'), new Error('UNSUPPORTED_BUILD'), new Error('DNA_LEGACY_REUPLOAD_REQUIRED'),
    new Error('RAR_UNSUPPORTED'), new Error('weird'), Object.assign(new Error('x'), { code: '23505' }), null, undefined
  ]) assert.equal(isTransientError(e), false, String(e && e.message));
});

test('временная ошибка сборки: статус не FAILED, набор остаётся в очереди и повторяется', withTimers(async () => {
  for (const make of [
    () => new Error('DNA_TIMEOUT'), () => new Error('DNA_WORKER_FAILED'), () => new Error('DNA_KMS_UNAVAILABLE'),
    () => Object.assign(new Error('x'), { code: '57014' }), () => Object.assign(new Error('x'), { code: 'ECONNRESET' }),
    () => new Error('timeout exceeded when trying to connect')
  ]) {
    const s = setup({ build: (doc, n) => (n === 1 ? make() : null) });
    s.queue.enqueueProfileMatching('main');
    await flush();
    assert.equal(s.builds.length, 1);
    assert.notEqual(s.last('main'), 'FAILED');
    await advance(30000);
    assert.equal(s.builds.length, 2, 'повтор через 30 с');
    assert.equal(s.last('main'), 'DONE:0');
  }
}));

test('постоянная временная ошибка: ровно 5 попыток, паузы 30/60/120/240 с, затем FAILED и тишина', withTimers(async () => {
  const s = setup({ build: () => new Error('DNA_TIMEOUT') });
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.builds.length, 1);
  for (const [wait, expected] of [[30000, 2], [60000, 3], [120000, 4], [240000, 5]]) {
    await advance(wait - 1);
    assert.equal(s.builds.length, expected - 1, 'раньше срока повтора нет (' + wait + ')');
    await advance(1);
    assert.equal(s.builds.length, expected, 'попытка ' + expected);
  }
  assert.equal(s.last('main'), 'FAILED');
  await advance(3600000);
  assert.equal(s.builds.length, 5, 'после FAILED повторов больше нет');
}));

test('успех на третьей попытке: DONE, дальше повторов нет', withTimers(async () => {
  const s = setup({ build: (doc, n) => (n <= 2 ? new Error('DNA_WORKER_FAILED') : null) });
  s.queue.enqueueProfileMatching('main');
  await flush();
  await advance(30000);
  await advance(60000);
  assert.equal(s.builds.length, 3);
  assert.equal(s.last('main'), 'DONE:0');
  await advance(3600000);
  assert.equal(s.builds.length, 3);
}));

test('постоянная ошибка пишется сразу и не повторяется', withTimers(async () => {
  for (const [error, expected] of [
    [new Error('UNKNOWN_BUILD'), 'UNKNOWN_BUILD'],
    [new Error('UNSUPPORTED_BUILD'), 'UNSUPPORTED_BUILD'],
    [new Error('weird failure'), 'FAILED'],
    [new Error('RAR_UNSUPPORTED'), 'FAILED']
  ]) {
    const s = setup({ build: () => error });
    s.queue.enqueueProfileMatching('main');
    await flush();
    assert.equal(s.last('main'), expected);
    await advance(3600000);
    assert.equal(s.builds.length, 1, String(error.message));
  }
}));

test('временная ошибка не кэшируется как постоянная, постоянная кэшируется по-прежнему', async () => {
  const profile = { id: 'main', raw_file_document_id: 'doc-main', created_by: 'owner', tree_id: 'tree' };
  const transient = setup({ build: () => new Error('DNA_TIMEOUT') });
  await assert.rejects(transient.queue.ensureGenotypeStore(profile), /DNA_TIMEOUT/);
  await assert.rejects(transient.queue.ensureGenotypeStore(profile), /DNA_TIMEOUT/);
  assert.equal(transient.builds.length, 2, 'временная ошибка пересобирается');
  const permanent = setup({ build: () => new Error('weird failure') });
  await assert.rejects(permanent.queue.ensureGenotypeStore(profile), /DNA_SOURCE_UNREADABLE/);
  await assert.rejects(permanent.queue.ensureGenotypeStore(profile), /DNA_SOURCE_UNREADABLE/);
  assert.equal(permanent.builds.length, 1, 'постоянная ошибка в кэше 10 минут');
});

test('сосед: временный сбой не помечает чужой профиль, постоянный — помечает INPUT_UNAVAILABLE', withTimers(async () => {
  const peers = [{ id: 'peer', raw_file_document_id: 'doc-peer', tree_id: 'tree', created_by: 'other' }];
  const transient = setup({ peers, build: (doc) => (doc === 'doc-peer' ? new Error('DNA_TIMEOUT') : null) });
  transient.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(transient.last('peer'), undefined, 'чужой профиль не тронут');
  assert.notEqual(transient.last('main'), 'FAILED');
  const permanent = setup({ peers, build: (doc) => (doc === 'doc-peer' ? new Error('RAR_UNSUPPORTED') : null) });
  permanent.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(permanent.last('peer'), 'INPUT_UNAVAILABLE');
  assert.equal(permanent.last('main'), 'DONE:0;SKIPPED:1');
}));

test('сравнение пары дольше 45 с (DNA_TIMEOUT в compareStores): пара пропускается как раньше, повторов всего набора нет', withTimers(async () => {
  const peers = [{ id: 'peer', raw_file_document_id: 'doc-peer', tree_id: 'tree', created_by: 'other' }];
  const s = setup({ peers, compare: () => new Error('DNA_TIMEOUT') });
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.last('peer'), 'INPUT_UNAVAILABLE');
  assert.equal(s.last('main'), 'DONE:0;SKIPPED:1');
  const builds = s.builds.length;
  await advance(3600000);
  assert.equal(s.builds.length, builds, 'повторов нет');
}));

test('сбой воркера при сравнении пары (DNA_WORKER_FAILED) остаётся временным: сосед не тронут, набор повторится', withTimers(async () => {
  const peers = [{ id: 'peer', raw_file_document_id: 'doc-peer', tree_id: 'tree', created_by: 'other' }];
  let first = true;
  const s = setup({ peers, compare: () => { if (first) { first = false; return new Error('DNA_WORKER_FAILED'); } return null; } });
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.last('peer'), undefined);
  assert.notEqual(s.last('main'), 'FAILED');
  await advance(30000);
  assert.equal(s.last('main'), 'DONE:0');
}));

test('набор поставлен заново во время обработки и упал временно: нет второго возврата по старой паузе', withTimers(async () => {
  const holder = {};
  const s = setup({ build: (doc, n) => { if (n === 1) holder.queue.enqueueProfileMatching('main'); return new Error('DNA_TIMEOUT'); } });
  holder.queue = s.queue;
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.builds.length, 2, 'повторная постановка обработана сразу');
  await advance(59999);
  assert.equal(s.builds.length, 2, 'старого возврата через 30 с нет');
  await advance(1);
  assert.equal(s.builds.length, 3, 'возврат только по новой паузе 60 с');
}));

test('сбой записи статуса не роняет цикл: следующий набор обрабатывается', withTimers(async () => {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.join(' ')); };
  try {
    const s = setup({
      build: (doc) => (doc === 'doc-bad' ? new Error('weird failure') : null),
      failStatus: (values) => values[0] === 'FAILED'
    });
    s.queue.enqueueProfileMatching('bad');
    s.queue.enqueueProfileMatching('good');
    await flush();
    assert.equal(s.last('good'), 'DONE:0');
    assert.ok(lines.some((line) => line.includes('[dna]')), 'сбой записи отмечен в журнале');
    assert.ok(lines.every((line) => !/db down/.test(line)), 'текст ошибки БД в журнал не попадает');
  } finally { console.error = original; }
}));

test('повторная постановка в очередь во время паузы: обработка сразу, старая отложенная запись не дублирует', withTimers(async () => {
  const s = setup({ build: () => new Error('DNA_TIMEOUT') });
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.builds.length, 1);
  s.queue.enqueueProfileMatching('main');
  await flush();
  assert.equal(s.builds.length, 2, 'повторная постановка обрабатывается сразу');
  await advance(59999);
  assert.equal(s.builds.length, 2, 'прежняя пауза в 30 с отменена, новая — 60 с');
  await advance(1);
  assert.equal(s.builds.length, 3);
}));
