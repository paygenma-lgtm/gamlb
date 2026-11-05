// Геокодер (geocode.js): таймаут внешнего запроса и устойчивость сохранения места.
// Дефект: fetch к Nominatim не имел таймаута и мог висеть неограниченно.
//
// Запуск: node --test apps/api/tests/geocode-timeout.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { nominatimSearch, geocodeAndUpsertPlace, GEOCODE_TIMEOUT_MS } = await import('../src/geocode.js');

async function captureErrors(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => { lines.push(args.join(' ')); };
  try { await fn(); } finally { console.error = original; }
  return lines;
}

test('таймаут геокодера по умолчанию — 8 секунд', () => {
  assert.equal(GEOCODE_TIMEOUT_MS, 8000);
});

test('запрос получает AbortSignal и User-Agent; зависший ответ обрывается по таймауту', async () => {
  let seen;
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    seen = init;
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });
  // Таймер AbortSignal.timeout не удерживает цикл событий (в бою его держит сетевой запрос). В тесте запроса нет:
  // без своего таймера на CI (Node 22) цикл пустеет раньше срабатывания и тест падает с «event loop has already resolved».
  const keepAlive = setTimeout(() => {}, 10000);
  const started = Date.now();
  try {
    await assert.rejects(() => nominatimSearch('Berlin', { fetchImpl, timeoutMs: 20, throttleMs: 0 }));
  } finally {
    clearTimeout(keepAlive);
  }
  assert.ok(Date.now() - started < 2000, 'таймаут должен сработать быстро в тесте');
  assert.ok(seen.signal instanceof AbortSignal);
  assert.match(seen.headers['User-Agent'], /GAMLB/);
});

test('ответ не ok (429, 503) — null; пустой список — null; успех — первый результат', async () => {
  const make = (res) => async () => res;
  assert.equal(await nominatimSearch('x', { fetchImpl: make({ ok: false }), throttleMs: 0 }), null);
  assert.equal(await nominatimSearch('x', { fetchImpl: make({ ok: true, json: async () => [] }), throttleMs: 0 }), null);
  const found = await nominatimSearch('x', { fetchImpl: make({ ok: true, json: async () => [{ lat: '1', lon: '2' }, { lat: '3', lon: '4' }] }), throttleMs: 0 });
  assert.deepEqual(found, { lat: '1', lon: '2' });
});

function makeDb({ existing = null } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith('select')) return { rows: existing ? [existing] : [] };
      return { rows: [{ id: 'p1', name: values[0], latitude: values[2], longitude: values[3] }] };
    }
  };
}

test('пустое и пробельное название — null, база и сеть не используются', async () => {
  const db = makeDb();
  assert.equal(await geocodeAndUpsertPlace('', { db, search: async () => { throw new Error('не должен вызываться'); } }), null);
  assert.equal(await geocodeAndUpsertPlace('   ', { db, search: async () => { throw new Error('не должен вызываться'); } }), null);
  assert.equal(await geocodeAndUpsertPlace(undefined, { db }), null);
  assert.equal(db.calls.length, 0);
});

test('существующее место возвращается без обращения к геокодеру', async () => {
  const db = makeDb({ existing: { id: 'old', name: 'Berlin' } });
  const place = await geocodeAndUpsertPlace(' Berlin ', { db, search: async () => { throw new Error('не должен вызываться'); } });
  assert.equal(place.id, 'old');
  assert.equal(db.calls.length, 1);
});

test('геокодер недоступен или оборвался по таймауту — место сохраняется без координат, операция не падает', async () => {
  const db = makeDb();
  let place;
  const lines = await captureErrors(async () => {
    place = await geocodeAndUpsertPlace('Orenburg', { db, search: async () => { throw new DOMException('timed out', 'TimeoutError'); } });
  });
  assert.equal(place.latitude, null);
  assert.equal(place.longitude, null);
  assert.deepEqual(db.calls[1].values, ['Orenburg', 'orenburg', null, null]);
  assert.equal(lines.length, 1);
});

test('найденные координаты сохраняются числами', async () => {
  const db = makeDb();
  const place = await geocodeAndUpsertPlace('Halbstadt', { db, search: async () => ({ lat: '52.5', lon: '13.4' }) });
  assert.equal(place.latitude, 52.5);
  assert.equal(place.longitude, 13.4);
});
