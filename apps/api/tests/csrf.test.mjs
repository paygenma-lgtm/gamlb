// Тесты CSRF-защиты. База данных не нужна: проверяется само middleware
// на маленьком приложении с теми же настройками, что в server.js.
//
// Запуск: node --test apps/api/tests/csrf.test.mjs

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-value-at-least-32-chars-long';

const {
  csrfProtection,
  csrfTokenHandler,
  createCsrfToken,
  isValidCsrfToken,
  checkRequestOrigin,
  safeEqual,
  CSRF_COOKIE_NAME
} = await import('../src/csrf.js');

const ORIGIN = 'https://gamlb.org';
let baseUrl;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.get('/api/csrf-token', csrfTokenHandler({ secure: false }));
  app.use(csrfProtection({ allowedOrigins: [ORIGIN], secure: false }));

  app.get('/api/items', (_req, res) => res.json({ ok: true, read: true }));
  app.post('/api/items', (_req, res) => res.json({ ok: true, created: true }));
  app.patch('/api/items/1', (_req, res) => res.json({ ok: true, patched: true }));
  app.delete('/api/items/1', (_req, res) => res.json({ ok: true, deleted: true }));

  const upload = multer({ storage: multer.memoryStorage() });
  app.post('/api/upload', upload.single('file'), (req, res) =>
    res.json({ ok: true, received: req.file ? req.file.originalname : null }));

  await new Promise(resolve => {
    const server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
    server.unref();
  });
});

async function getToken() {
  const res = await fetch(baseUrl + '/api/csrf-token');
  const setCookie = res.headers.get('set-cookie') || '';
  const body = await res.json();
  return { token: body.csrfToken, setCookie };
}

function cookieHeader(token) {
  return `${CSRF_COOKIE_NAME}=${token}`;
}

test('GET проходит без токена и не меняет данные', async () => {
  const res = await fetch(baseUrl + '/api/items', { headers: { origin: ORIGIN } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.read, true);
});

test('выдача токена ставит куку и возвращает то же значение', async () => {
  const { token, setCookie } = await getToken();
  assert.ok(token, 'токен не выдан');
  assert.ok(setCookie.includes(CSRF_COOKIE_NAME + '='), 'кука не поставлена');
  assert.ok(!/HttpOnly/i.test(setCookie), 'кука должна быть читаема скриптом');
  assert.ok(/SameSite=Lax/i.test(setCookie), 'кука должна быть SameSite=Lax');
  assert.ok(isValidCsrfToken(token));
});

test('POST с верным токеном и Origin проходит', async () => {
  const { token } = await getToken();
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: cookieHeader(token), 'x-csrf-token': token, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'x' })
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).created, true);
});

test('PATCH и DELETE защищены наравне с POST', async () => {
  const { token } = await getToken();
  const headers = { origin: ORIGIN, cookie: cookieHeader(token), 'x-csrf-token': token };

  const ok = await fetch(baseUrl + '/api/items/1', { method: 'DELETE', headers });
  assert.equal(ok.status, 200);

  const bad = await fetch(baseUrl + '/api/items/1', { method: 'PATCH', headers: { origin: ORIGIN } });
  assert.equal(bad.status, 403);
  assert.equal((await bad.json()).error, 'CSRF_TOKEN_MISSING');
});

test('чужой Origin отклоняется до проверки токена', async () => {
  const { token } = await getToken();
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: {
      origin: 'https://evil.example',
      cookie: cookieHeader(token),
      'x-csrf-token': token,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_ORIGIN_NOT_ALLOWED');
});

test('чужой Referer отклоняется, когда Origin отсутствует', async () => {
  const { token } = await getToken();
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: {
      referer: 'https://evil.example/page',
      cookie: cookieHeader(token),
      'x-csrf-token': token,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_REFERER_NOT_ALLOWED');
});

test('Sec-Fetch-Site: cross-site отклоняется без Origin и Referer', async () => {
  const { token } = await getToken();
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: {
      'sec-fetch-site': 'cross-site',
      cookie: cookieHeader(token),
      'x-csrf-token': token,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_CROSS_SITE_REQUEST');
});

test('запрос без токена отклоняется', async () => {
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_TOKEN_MISSING');
});

test('несовпадение куки и заголовка отклоняется', async () => {
  const first = await getToken();
  const second = await getToken();
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      cookie: cookieHeader(first.token),
      'x-csrf-token': second.token,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_TOKEN_MISMATCH');
});

test('подделанный токен с верной структурой отклоняется', async () => {
  const forged = 'nonce.' + Date.now().toString(36) + '.notarealsignature';
  const res = await fetch(baseUrl + '/api/items', {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      cookie: cookieHeader(forged),
      'x-csrf-token': forged,
      'content-type': 'application/json'
    },
    body: '{}'
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'CSRF_TOKEN_INVALID');
});

test('multipart-загрузка тоже требует токен', async () => {
  const form = () => {
    const data = new FormData();
    data.append('file', new Blob(['gedcom'], { type: 'text/plain' }), 'tree.ged');
    return data;
  };

  const without = await fetch(baseUrl + '/api/upload', {
    method: 'POST',
    headers: { origin: ORIGIN },
    body: form()
  });
  assert.equal(without.status, 403, 'загрузка без токена должна отклоняться');
  assert.equal((await without.json()).error, 'CSRF_TOKEN_MISSING');

  const { token } = await getToken();
  const withToken = await fetch(baseUrl + '/api/upload', {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: cookieHeader(token), 'x-csrf-token': token },
    body: form()
  });
  assert.equal(withToken.status, 200);
  assert.equal((await withToken.json()).received, 'tree.ged');
});

test('истёкший токен считается недействительным', () => {
  const old = Date.now() - 13 * 60 * 60 * 1000;
  const token = createCsrfToken();
  const [nonce, , signature] = token.split('.');
  const expired = `${nonce}.${old.toString(36)}.${signature}`;
  assert.equal(isValidCsrfToken(expired), false);
});

test('checkRequestOrigin пропускает запрос без заголовков происхождения', () => {
  const req = { get: () => undefined };
  assert.equal(checkRequestOrigin(req, [ORIGIN]), null);
});

test('safeEqual не падает на строках разной длины', () => {
  assert.equal(safeEqual('abc', 'abcdef'), false);
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual(null, 'abc'), false);
});
