// Срок ожидания геокодера и шаг «не чаще одного запроса в секунду» (geocode.js).
// Дефект: параллельные вызовы nominatimSearch читали один и тот же момент последнего запроса и стартовали
// вместе, а очередь добавлений ждала внешний сервис без общего срока и nginx отвечал 504 на 60-й секунде.
// Сеть и база не используются: fetchImpl, search и db подставные.
// Состояние ограничителя живёт в модуле и общее для всех тестов файла, поэтому моменты сравниваются относительно.
//
// Запуск: node --test apps/api/tests/geocode-budget.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const { nominatimSearch, geocodeAndUpsertPlace, GeocoderBusyError, GEOCODE_REQUEST_BUDGET_MS, GEOCODE_TIMEOUT_MS } =
  await import('../src/geocode.js');
const { createKeyedQueue } = await import('../src/keyedQueue.js');

function recordingFetch() {
  const starts = [];
  const fetchImpl = async () => {
    starts.push(Date.now());
    return { ok: true, json: async () => [{ lat: '1', lon: '2' }] };
  };
  return { starts, fetchImpl };
}

const gaps = (times) => times.slice(1).map((time, i) => time - times[i]);

// Занимает цикл событий: все назревшие за это время таймеры потом срабатывают разом.
function blockEventLoop(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until);
}

async function captureLog(fn) {
  const original = { warn: console.warn, error: console.error };
  const log = { warn: [], error: [] };
  console.warn = (...args) => { log.warn.push(args.join(' ')); };
  console.error = (...args) => { log.error.push(args.join(' ')); };
  try { await fn(); } finally { Object.assign(console, original); }
  return log;
}

function makeDb({ existing = null } = {}) {
  const places = existing ? [existing] : [];
  const db = {
    selects: 0,
    inserts: 0,
    async query(sql, params) {
      if (sql.startsWith('select')) {
        db.selects++;
        return { rows: places.filter(p => p.normalized_name === params[0]) };
      }
      assert.match(sql, /^insert into places/);
      db.inserts++;
      const row = { id: db.inserts, name: params[0], normalized_name: params[1], latitude: params[2], longitude: params[3] };
      places.push(row);
      return { rows: [row] };
    }
  };
  return db;
}

test('срок запроса — 20 секунд: вместе с таймаутом геокодера меньше 60 секунд nginx', () => {
  assert.equal(GEOCODE_REQUEST_BUDGET_MS, 20000);
  assert.ok(GEOCODE_REQUEST_BUDGET_MS + GEOCODE_TIMEOUT_MS < 60000);
});

test('пять одновременных вызовов: соседние обращения к сервису разнесены на шаг ограничителя', async () => {
  const { starts, fetchImpl } = recordingFetch();
  await Promise.all(Array.from({ length: 5 }, () => nominatimSearch('x', { fetchImpl, throttleMs: 50 })));
  assert.equal(starts.length, 5);
  assert.ok(gaps(starts).every(gap => gap >= 45), 'интервалы: ' + gaps(starts).join(', '));
});

test('после занятого цикла событий просроченные вызовы не уходят к сервису пачкой', async () => {
  const { starts, fetchImpl } = recordingFetch();
  const calls = Array.from({ length: 4 }, () => nominatimSearch('x', { fetchImpl, throttleMs: 50 }));
  blockEventLoop(250);
  await Promise.all(calls);
  assert.equal(starts.length, 4);
  assert.ok(gaps(starts).every(gap => gap >= 45), 'интервалы: ' + gaps(starts).join(', '));
});

test('срок раньше свободного момента: GeocoderBusyError без обращения к сервису, момент не занят', async () => {
  const { starts, fetchImpl } = recordingFetch();
  const refused = recordingFetch();
  await nominatimSearch('x', { fetchImpl, throttleMs: 300 });
  await assert.rejects(
    nominatimSearch('x', { fetchImpl: refused.fetchImpl, throttleMs: 300, deadlineAt: Date.now() + 50 }),
    GeocoderBusyError
  );
  assert.equal(refused.starts.length, 0);
  await nominatimSearch('x', { fetchImpl, throttleMs: 300 });
  const [gap] = gaps(starts);
  assert.ok(gap >= 295 && gap < 550, 'отказ не должен отодвигать следующий вызов, интервал: ' + gap);
});

test('срок истёк, пока вызов ждал своей очереди: обращения к сервису нет', async () => {
  const first = recordingFetch();
  const late = recordingFetch();
  const running = nominatimSearch('x', { fetchImpl: first.fetchImpl, throttleMs: 50 });
  await running;
  const waiting = nominatimSearch('x', { fetchImpl: late.fetchImpl, throttleMs: 50, deadlineAt: Date.now() + 80 });
  blockEventLoop(150);
  await assert.rejects(waiting, GeocoderBusyError);
  assert.equal(late.starts.length, 0);
});

test('срок прошёл, места нет: null, поиска и вставки нет, одно предупреждение без названия', async () => {
  const db = makeDb();
  let searches = 0, place;
  const log = await captureLog(async () => {
    place = await geocodeAndUpsertPlace('Orenburg', { db, search: async () => { searches++; return null; }, deadlineAt: Date.now() - 1 });
  });
  assert.equal(place, null);
  assert.equal(searches, 0);
  assert.equal(db.inserts, 0);
  assert.equal(log.warn.length, 1);
  assert.equal(log.error.length, 0);
  assert.doesNotMatch(log.warn[0], /orenburg/i);
});

test('срок прошёл, место уже сохранено: возвращается', async () => {
  const existing = { id: 'old', name: 'Berlin', normalized_name: 'berlin' };
  const db = makeDb({ existing });
  const place = await geocodeAndUpsertPlace(' Berlin ', {
    db,
    search: async () => { throw new Error('не должен вызываться'); },
    deadlineAt: Date.now() - 1
  });
  assert.equal(place, existing);
  assert.equal(db.inserts, 0);
});

test('до срока: search получает тот же deadlineAt, найденное место сохраняется', async () => {
  const db = makeDb();
  const deadlineAt = Date.now() + 5000;
  let seen;
  const place = await geocodeAndUpsertPlace(' Halbstadt ', {
    db,
    deadlineAt,
    search: async (...args) => { seen = args; return { lat: '52.5', lon: '13.4' }; }
  });
  assert.deepEqual(seen, ['Halbstadt', { deadlineAt }]);
  assert.equal(place.latitude, 52.5);
  assert.equal(db.inserts, 1);
});

test('search ответил GeocoderBusyError: null, вставки нет, одно предупреждение без названия', async () => {
  const db = makeDb();
  let place;
  const log = await captureLog(async () => {
    place = await geocodeAndUpsertPlace('Orenburg', { db, search: async () => { throw new GeocoderBusyError(); } });
  });
  assert.equal(place, null);
  assert.equal(db.inserts, 0);
  assert.equal(log.warn.length, 1);
  assert.equal(log.error.length, 0);
  assert.doesNotMatch(log.warn[0], /orenburg/i);
});

test('20 добавлений одного пользователя: ожидание в очереди входит в срок, после него сервис не вызывается', async () => {
  const db = makeDb();
  let searches = 0;
  const search = async () => {
    searches++;
    await new Promise(resolve => setTimeout(resolve, 100));
    return { lat: '51.7', lon: '55.1' };
  };
  const queue = createKeyedQueue();
  const started = Date.now();
  const deadlineAt = started + 250;
  let results;
  await captureLog(async () => {
    results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      queue.run('user', () => geocodeAndUpsertPlace('Место ' + i, { db, search, deadlineAt }))));
  });
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 700, 'все 20 должны завершиться быстрее 700 мс, прошло ' + elapsed);
  assert.ok(searches >= 1 && searches <= 3, 'обращений к search: ' + searches);
  assert.equal(db.inserts, searches);
  assert.equal(results.filter(Boolean).length, searches);
});

function handlerOf(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'маршрут не найден: ' + signature);
  const next = source.indexOf('\nrouter.', start + 10);
  return source.slice(start, next > 0 ? next : undefined);
}

test('genealogy.js: один срок на запрос в POST и PATCH человека, и его получает каждый вызов геокодера', async () => {
  const source = (await fs.readFile(new URL('../src/genealogy.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  // assert.ok, а не assert.match: при провале match печатает весь genealogy.js.
  assert.ok(/^import \{[^}]*\bGEOCODE_REQUEST_BUDGET_MS\b[^}]*\} from '\.\/geocode\.js';$/m.test(source), 'срок берётся из geocode.js');
  const routes = [
    { signature: "router.post('/trees/:treeId/people',", calls: 2 },
    { signature: "router.patch('/trees/:treeId/people/:personId',", calls: 3 }
  ];
  for (const { signature, calls } of routes) {
    const handler = handlerOf(source, signature);
    const declarations = handler.match(/const deadlineAt = Date\.now\(\) \+ GEOCODE_REQUEST_BUDGET_MS;/g) || [];
    assert.equal(declarations.length, 1, signature + ' — срок вычисляется один раз');
    const declared = handler.indexOf('const deadlineAt =');
    assert.ok(handler.indexOf('assertTree(') < declared, signature + ' — сначала проверка доступа');
    assert.ok(handler.indexOf('.parse(req.body)') < declared, signature + ' — сначала разбор входных данных');
    assert.ok(declared < handler.indexOf('geocodeAndUpsertPlace('), signature + ' — срок раньше первого вызова');
    assert.equal((handler.match(/geocodeAndUpsertPlace\(/g) || []).length, calls, signature);
    assert.equal((handler.match(/geocodeAndUpsertPlace\(d\.\w+, \{ deadlineAt \}\)/g) || []).length, calls,
      signature + ' — каждый вызов получает { deadlineAt }');
  }
  const post = handlerOf(source, routes[0].signature);
  assert.ok(post.indexOf('const deadlineAt =') < post.indexOf('personGeocodeQueue.run('),
    'в POST срок вычисляется до постановки в очередь');
  assert.equal((source.match(/geocodeAndUpsertPlace\(/g) || []).length, 5, 'других вызовов геокодера в genealogy.js нет');
});
