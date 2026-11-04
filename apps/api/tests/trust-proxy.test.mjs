// Настройка доверия прокси (trustProxy.js): за какими звеньями Express берёт адрес посетителя.
// База и почта не нужны: маленькое приложение с той же настройкой, что в server.js.
//
// Запуск: node --test apps/api/tests/trust-proxy.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';

const { TRUST_PROXY_HOPS } = await import('../src/trustProxy.js');

const CLIENT = '198.51.100.23';
const PROXY_HOP = '172.18.0.1'; // адрес, который nginx контейнера дописывает последним
const SPOOF = '203.0.113.7';

function startApp(hops) {
  const app = express();
  app.set('trust proxy', hops);
  app.get('/ip', (req, res) => res.json({ ip: req.ip, ips: req.ips }));
  return new Promise(resolve => {
    const server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref();
  });
}

async function ipSeenBy(hops, forwardedFor) {
  const url = await startApp(hops);
  const headers = forwardedFor ? { 'x-forwarded-for': forwardedFor } : {};
  return (await (await fetch(url + '/ip', { headers })).json()).ip;
}

test('боевая цепочка: req.ip — адрес посетителя, а не прокси', async () => {
  // На входе в api: клиент и прокси-хоп, добавленный nginx контейнера.
  assert.equal(await ipSeenBy(TRUST_PROXY_HOPS, `${CLIENT}, ${PROXY_HOP}`), CLIENT);
});

test('боевая цепочка: подделанный клиентом X-Forwarded-For не подменяет адрес', async () => {
  // Клиент прислал свой заголовок: он стоит левее настоящего адреса клиента.
  assert.equal(await ipSeenBy(TRUST_PROXY_HOPS, `${SPOOF}, ${CLIENT}, ${PROXY_HOP}`), CLIENT);
  assert.equal(await ipSeenBy(TRUST_PROXY_HOPS, `${SPOOF}, 192.0.2.99, ${CLIENT}, ${PROXY_HOP}`), CLIENT);
});

test('прежнее значение 1 давало адрес прокси: он одинаков у всех посетителей (дефект до исправления)', async () => {
  assert.equal(await ipSeenBy(1, `${CLIENT}, ${PROXY_HOP}`), PROXY_HOP);
  assert.equal(await ipSeenBy(1, `198.51.100.99, ${PROXY_HOP}`), PROXY_HOP);
});

test('разные посетители дают разные req.ip', async () => {
  const a = await ipSeenBy(TRUST_PROXY_HOPS, `198.51.100.1, ${PROXY_HOP}`);
  const b = await ipSeenBy(TRUST_PROXY_HOPS, `198.51.100.2, ${PROXY_HOP}`);
  assert.notEqual(a, b);
});

test('без заголовка X-Forwarded-For req.ip — адрес соединения', async () => {
  assert.match(await ipSeenBy(TRUST_PROXY_HOPS, null), /127\.0\.0\.1$/);
});

test('server.js берёт значение из trustProxy.js, а не своё', () => {
  const src = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ TRUST_PROXY_HOPS \} from '\.\/trustProxy\.js';/);
  assert.match(src, /app\.set\('trust proxy', TRUST_PROXY_HOPS\);/);
  assert.doesNotMatch(src, /app\.set\('trust proxy', \d+\)/);
});

test('число звеньев — 2 (замер 04.11.2026)', () => {
  assert.equal(TRUST_PROXY_HOPS, 2);
});
