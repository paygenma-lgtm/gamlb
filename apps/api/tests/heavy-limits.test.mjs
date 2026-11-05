// Ограничители тяжёлых маршрутов (heavyLimits.js): частота по пользователю и число одновременных запросов.
// Решение владельца 05.11.2026 (пакет 2). Дефект: у экспорта, импорта, OCR, дублей, сравнений ДНК и других
// тяжёлых маршрутов не было ограничений: один аккаунт мог занять пул БД (10 соединений) и процессор.
// База не нужна: на маленьком приложении подключаются те же ограничители, что и в маршрутах.
//
// Запуск: node --test apps/api/tests/heavy-limits.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import express from 'express';

const { HEAVY_LIMITS, createHeavyLimiters } = await import('../src/heavyLimits.js');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function startApp(config) {
  const heavy = createHeavyLimiters(config);
  const app = express();
  // Вместо requireUser: пользователь из заголовка.
  app.use((req, _res, next) => { const id = req.get('x-user'); if (id) req.user = { id }; next(); });
  for (const name of Object.keys(heavy)) {
    app.get('/h/' + name, ...heavy[name], async (req, res) => {
      const ms = Number(req.query.ms || 0);
      if (ms) await sleep(ms);
      res.json({ ok: true });
    });
  }
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref();
  });
}

const call = (url, name, user, query = '') => fetch(`${url}/h/${name}${query}`, { headers: user ? { 'x-user': user } : {} });

test('таблица лимитов утверждена владельцем 05.11.2026', () => {
  assert.deepEqual(HEAVY_LIMITS, {
    search: { windowMs: MINUTE, limit: 30 },
    searchCounts: { windowMs: MINUTE, limit: 60 },
    duplicates: { windowMs: 10 * MINUTE, limit: 6, perUser: 1, global: 1 },
    treeMatches: { windowMs: HOUR, limit: 10, perUser: 1, global: 1 },
    consistency: { windowMs: 10 * MINUTE, limit: 20 },
    stats: { windowMs: MINUTE, limit: 30 },
    kinship: { windowMs: MINUTE, limit: 60 },
    ydna: { windowMs: MINUTE, limit: 30 },
    exportGedcom: { windowMs: 10 * MINUTE, limit: 10 },
    backup: { windowMs: HOUR, limit: 5, perUser: 1, global: 2 },
    importGedcom: { windowMs: HOUR, limit: 5, perUser: 1, global: 2 },
    dnaFile: { windowMs: HOUR, limit: 10, perUser: 1 },
    dnaAction: { windowMs: HOUR, limit: 20, perUser: 1 },
    ocr: { windowMs: HOUR, limit: 10, perUser: 1, global: 2 },
    documentUpload: { windowMs: HOUR, limit: 120 }
  });
});

test('N запросов проходят, N+1-й получает 429 с телом TOO_MANY_REQUESTS и временем ожидания', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 3 } });
  for (let i = 0; i < 3; i += 1) assert.equal((await call(url, 'a', 'u1')).status, 200);
  const blocked = await call(url, 'a', 'u1');
  assert.equal(blocked.status, 429);
  const body = await blocked.json();
  assert.equal(body.error, 'TOO_MANY_REQUESTS');
  assert.ok(Number.isInteger(body.retryAfterSeconds) && body.retryAfterSeconds >= 1 && body.retryAfterSeconds <= 60);
  assert.ok(blocked.headers.get('retry-after'), 'есть заголовок Retry-After');
});

test('пользователи независимы: счётчик по user.id, а не по IP', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 1 } });
  assert.equal((await call(url, 'a', 'u1')).status, 200);
  assert.equal((await call(url, 'a', 'u1')).status, 429);
  assert.equal((await call(url, 'a', 'u2')).status, 200, 'второй пользователь с того же адреса не затронут');
});

test('окно сбрасывается: после windowMs запрос снова проходит', async () => {
  const url = await startApp({ a: { windowMs: 300, limit: 1 } });
  assert.equal((await call(url, 'a', 'u1')).status, 200);
  assert.equal((await call(url, 'a', 'u1')).status, 429);
  await sleep(400);
  assert.equal((await call(url, 'a', 'u1')).status, 200);
});

test('разные лимитеры не делят счётчик', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 1 }, b: { windowMs: MINUTE, limit: 1 } });
  assert.equal((await call(url, 'a', 'u1')).status, 200);
  assert.equal((await call(url, 'a', 'u1')).status, 429);
  assert.equal((await call(url, 'b', 'u1')).status, 200);
});

test('без входа — 401, а не 500', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 1, perUser: 1 }, b: { windowMs: MINUTE, limit: 1 } });
  assert.equal((await call(url, 'a')).status, 401);
  assert.equal((await call(url, 'b')).status, 401);
});

test('один одновременный запрос на пользователя: второй параллельный — 429, после завершения слот свободен', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 100, perUser: 1 } });
  const first = call(url, 'a', 'u1', '?ms=300');
  await sleep(80);
  const busy = await call(url, 'a', 'u1');
  assert.equal(busy.status, 429);
  const body = await busy.json();
  assert.equal(body.error, 'TOO_MANY_REQUESTS');
  assert.equal(body.retryAfterSeconds, 30);
  assert.equal((await call(url, 'a', 'u2')).status, 200, 'другой пользователь не заблокирован');
  assert.equal((await first).status, 200);
  assert.equal((await call(url, 'a', 'u1')).status, 200, 'слот освобождён');
});

test('отказ по одновременности не расходует квоту окна', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 2, perUser: 1 } });
  const first = call(url, 'a', 'u1', '?ms=250');
  await sleep(60);
  assert.equal((await call(url, 'a', 'u1')).status, 429, 'занято');
  assert.equal((await first).status, 200);
  assert.equal((await call(url, 'a', 'u1')).status, 200, 'квота: второй из двух');
  assert.equal((await call(url, 'a', 'u1')).status, 429, 'третий — по окну');
});

test('общий потолок одновременных: третий пользователь при двух занятых слотах получает 429, затем проходит', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 100, global: 2 } });
  const one = call(url, 'a', 'u1', '?ms=300');
  const two = call(url, 'a', 'u2', '?ms=300');
  await sleep(80);
  const third = await call(url, 'a', 'u3');
  assert.equal(third.status, 429);
  assert.equal((await third.json()).retryAfterSeconds, 30);
  assert.equal((await one).status, 200);
  assert.equal((await two).status, 200);
  assert.equal((await call(url, 'a', 'u3')).status, 200, 'слоты освобождены');
});

test('слот освобождается при обрыве соединения клиентом', async () => {
  const url = await startApp({ a: { windowMs: MINUTE, limit: 100, perUser: 1 } });
  const controller = new AbortController();
  const aborted = fetch(`${url}/h/a?ms=1500`, { headers: { 'x-user': 'u1' }, signal: controller.signal }).catch((error) => error);
  await sleep(80);
  controller.abort();
  await aborted;
  await sleep(120);
  assert.equal((await call(url, 'a', 'u1')).status, 200, 'после обрыва слот свободен');
});

test('слот освобождается и при ошибке обработчика (500)', async () => {
  const heavy = createHeavyLimiters({ a: { windowMs: MINUTE, limit: 100, perUser: 1 } });
  const app = express();
  app.use((req, _res, next) => { req.user = { id: 'u1' }; next(); });
  let fail = true;
  app.get('/h', ...heavy.a, (req, res) => { if (fail) return res.status(500).json({ error: 'boom' }); return res.json({ ok: true }); });
  const url = await new Promise((resolve) => { const server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`)); server.unref(); });
  assert.equal((await fetch(url + '/h')).status, 500);
  fail = false;
  assert.equal((await fetch(url + '/h')).status, 200);
});

test('повторное создание ограничителей не делит счётчик со старыми', async () => {
  const first = await startApp({ a: { windowMs: MINUTE, limit: 1 } });
  assert.equal((await call(first, 'a', 'u1')).status, 200);
  assert.equal((await call(first, 'a', 'u1')).status, 429);
  const second = await startApp({ a: { windowMs: MINUTE, limit: 1 } });
  assert.equal((await call(second, 'a', 'u1')).status, 200);
});

// Подключение к маршрутам (проверка по тексту, как в соседних тестах).
const read = async (file) => (await fs.readFile(new URL('../src/' + file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const WIRING = [
  ['search.js', '/search', 'search'],
  ['search.js', '/search/counts', 'searchCounts'],
  ['treeTools.js', '/trees/:treeId/duplicates', 'duplicates'],
  ['treeTools.js', '/trees/:treeId/tree-matches', 'treeMatches'],
  ['treeTools.js', '/trees/:treeId/consistency', 'consistency'],
  ['treeTools.js', '/trees/:treeId/stats', 'stats'],
  ['treeTools.js', '/trees/:treeId/kinship', 'kinship'],
  ['ydna.js', '/trees/:treeId/ydna', 'ydna'],
  ['backup.js', '/trees/:treeId/backup', 'backup'],
  ['genealogy.js', '/trees/:treeId/export/gedcom', 'exportGedcom'],
  ['genealogy.js', '/trees/:treeId/import/gedcom', 'importGedcom'],
  ['genealogy.js', '/trees/:treeId/documents', 'documentUpload', 'post'],
  ['genealogy.js', '/trees/:treeId/documents/:documentId/ocr', 'ocr'],
  ['dna.js', '/trees/:treeId/dna/profiles/:profileId/file', 'dnaFile'],
  ['dna.js', '/trees/:treeId/dna/profiles/:profileId/analyze', 'dnaAction'],
  ['dna.js', '/trees/:treeId/dna/profiles/:profileId/rematch', 'dnaAction'],
  ['dna.js', '/trees/:treeId/dna/profiles/:profileId/matches', 'dnaAction', 'post'],
  ['dnaTools.js', '/trees/:treeId/dna/compare', 'dnaAction']
];
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('каждый тяжёлый маршрут подключён к своему ограничителю', async () => {
  for (const [file, route, name, method] of WIRING) {
    const source = await read(file);
    const pattern = new RegExp(`router\\.${method || '(?:get|post)'}\\('${escape(route)}',[^\\n]*\\.\\.\\.heavy\\.${name}\\b`);
    assert.match(source, pattern, `${file}: ${route} → heavy.${name}`);
    assert.match(source, /import \{ heavy \} from '\.\/heavyLimits\.js';/, `${file}: нет импорта heavy`);
  }
});

test('загрузки: ограничитель стоит до разбора файла, отказанный запрос не пишет файл на диск', async () => {
  const gen = await read('genealogy.js');
  assert.ok(gen.indexOf('...heavy.importGedcom') < gen.indexOf('gedcomUpload.single'), 'импорт GEDCOM');
  const upload = gen.match(/router\.post\('\/trees\/:treeId\/documents',[^\n]*/)[0];
  assert.ok(upload.indexOf('...heavy.documentUpload') < upload.indexOf('upload.single'), 'загрузка документов');
  const dna = await read('dna.js');
  const dnaLine = dna.match(/router\.post\('\/trees\/:treeId\/dna\/profiles\/:profileId\/file',[^\n]*/)[0];
  assert.ok(dnaLine.indexOf('...heavy.dnaFile') < dnaLine.indexOf('reserveProtectedUpload'), 'ДНК-файл');
  assert.ok(dnaLine.indexOf('...heavy.dnaFile') < dnaLine.indexOf('dnaUpload.single'), 'ДНК-файл до разбора');
});
