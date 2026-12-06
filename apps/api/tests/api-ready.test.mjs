// Готовность и остановка API (дефект D13 плана модульного монолита) и проверки сторожа.
// Дефекты: /api/health отвечал ok при неработающей базе; по SIGTERM API не дожидался
// запросов; сторож не видел ни готовность API, ни search-worker.
//
// Запуск: node --test apps/api/tests/api-ready.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createReadyHandler } from '../src/readiness.js';
import { shutdownServer } from '../src/gracefulShutdown.js';

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function response() {
  const res = { code: 200, body: null, status(code) { res.code = code; return res; }, json(body) { res.body = body; return res; } };
  return res;
}

test('/api/ready: 200 при живой базе, 503 при ошибке базы', async () => {
  const ok = response();
  await createReadyHandler({ ping: async () => {} })({}, ok);
  assert.deepEqual([ok.code, ok.body], [200, { ok: true }]);
  const down = response();
  await createReadyHandler({ ping: async () => { throw new Error('db down'); } })({}, down);
  assert.deepEqual([down.code, down.body], [503, { ok: false }]);
});

test('/api/ready: зависшая база даёт 503 по сроку, новые вызовы не занимают новые соединения', async () => {
  let pings = 0;
  const handler = createReadyHandler({ ping: () => { pings++; return new Promise(() => {}); }, timeoutMs: 30 });
  const first = response(), second = response();
  await Promise.all([handler({}, first), handler({}, second)]);
  const third = response();
  await handler({}, third);
  assert.deepEqual([first.code, second.code, third.code], [503, 503, 503]);
  assert.equal(pings, 1);
});

test('server.js отдаёт /api/ready без входа и не меняет /api/health', () => {
  const server = read('../src/server.js');
  assert.match(server, /app\.get\('\/api\/ready', createReadyHandler\(\{ ping: \(\) => getDb\(\)\.query\('select 1'\) \}\)\);/);
  assert.match(server, /app\.get\('\/api\/health', \(_req, res\) => res\.json\(\{ ok: true \}\)\);/);
});

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

test('остановка: начатый запрос получает ответ, пул закрывается после него', async () => {
  const order = [];
  let release;
  let arrived;
  const started = new Promise((resolve) => { arrived = resolve; });
  const { server, url } = await listen((_req, res) => { release = () => { order.push('ответ'); res.end('готово'); }; arrived(); });
  const request = fetch(url).then((r) => r.text());
  await started;
  const stopping = shutdownServer({ server, closePool: async () => { order.push('пул'); }, timeoutMs: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(order, [], 'пул не закрыт, пока идёт запрос');
  release();
  assert.equal(await request, 'готово');
  assert.deepEqual(await stopping, { forced: false });
  assert.deepEqual(order, ['ответ', 'пул']);
  await assert.rejects(fetch(url), 'новые соединения не принимаются');
});

test('остановка: зависший запрос обрывается по сроку, пул всё равно закрывается', async () => {
  let arrived;
  const started = new Promise((resolve) => { arrived = resolve; });
  const { server, url } = await listen(() => arrived());
  const request = fetch(url).then(() => 'ответ', () => 'обрыв');
  await started;
  let closed = false;
  const result = await shutdownServer({ server, closePool: async () => { closed = true; }, timeoutMs: 100 });
  assert.deepEqual(result, { forced: true });
  assert.equal(closed, true);
  assert.equal(await request, 'обрыв');
});

test('остановка: пул, который не закрывается, не держит процесс дольше срока', async () => {
  const { server } = await listen((_req, res) => res.end());
  const before = Date.now();
  await shutdownServer({ server, closePool: () => new Promise(() => {}), timeoutMs: 100, poolTimeoutMs: 100 });
  assert.ok(Date.now() - before < 2000);
});

test('server.js: по SIGTERM и SIGINT закрывает HTTP-сервер и пул', () => {
  const server = read('../src/server.js');
  assert.match(server, /for \(const signal of \['SIGTERM', 'SIGINT'\]\) process\.on\(signal, /);
  assert.match(server, /shutdownServer\(\{ server: httpServer, closePool: \(\) => getDb\(\)\.end\(\) \}\)/);
});

const haveBash = spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok';

// Блоки сторожа выполняются как есть, с подставными docker, curl и record.
function runBlock(pattern, outputs) {
  const block = pattern.exec(read('../../../ops/gamlb-check.sh'))?.[0];
  assert.ok(block, `в gamlb-check.sh нет блока ${pattern}`);
  const source = [
    'set -u', 'STATE_DIR="$(mktemp -d)"', 'record() { echo "$1 $2 $3"; }',
    'docker() { if [ "$FAKE" = missing ]; then echo; return 1; fi; echo "$FAKE"; }',
    'curl() { echo "$FAKE"; }',
    'check() {', block, '}',
    ...outputs.map((output) => `FAKE='${output}'; echo "== $FAKE"; check`),
    'rm -rf "$STATE_DIR"'
  ].join('\n');
  const result = spawnSync('bash', [], { input: source, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split(/^== .*\n/m).slice(1).map((chunk) => chunk.trim());
}

test('сторож: /api/ready 200 — ok, 503 и нет ответа — сбой, 401 и 404 старого api — без вывода', { skip: !haveBash }, () => {
  const [ready, down, silent, old, guarded] = runBlock(/^# 2а\. Готовность API[\s\S]*?(?=^# 3\. База)/m, ['200', '503', '000', '404', '401']);
  assert.match(ready, /^api_ready ok /);
  assert.match(down, /^api_ready fail .*503/);
  assert.match(silent, /^api_ready fail /);
  assert.equal(old, '');
  assert.equal(guarded, '', 'на неизвестный путь /api старый api отвечает 401');
});

test('сторож: search-worker — не запущен или перезапускался сам — сбой', { skip: !haveBash }, () => {
  const [running, restarted, calm, exited, missing] = runBlock(/^# 5а\. Воркер поиска[\s\S]*?(?=^# 6\. Воркер ДНК)/m,
    ['0 running', '3 running', '3 running', '3 exited', 'missing']);
  assert.match(running, /^search_worker ok /);
  assert.match(restarted, /^search_worker fail .*0 → 3/);
  assert.match(calm, /^search_worker ok /);
  assert.match(exited, /^search_worker fail .*exited/);
  assert.match(missing, /^search_worker fail .*missing/);
});
