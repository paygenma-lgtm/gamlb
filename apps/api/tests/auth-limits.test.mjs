// Ограничители регистрации, входа и писем с кодами (authLimits.js).
// База и почта не нужны: на маленьком приложении подключаются те же ограничители
// тем же вызовом mountAuthLimiters, что и в server.js.
//
// Запуск: node --test apps/api/tests/auth-limits.test.mjs

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

const { mountAuthLimiters, emailKey, AUTH_LIMITS } = await import('../src/authLimits.js');

let baseUrl;

// Поле fail в теле имитирует неверный пароль или код (статус 4xx), без него — успех.
async function startApp(limits) {
  const app = express();
  app.use(express.json());
  mountAuthLimiters(app, limits);

  app.get('/api/auth/me', (_req, res) => res.json({ me: true }));
  app.post('/api/auth/login', (req, res) => res.status(req.body.fail ? 401 : 200).json({ ok: !req.body.fail }));
  for (const name of ['register', 'resend-verification', 'forgot-password']) {
    app.post(`/api/auth/${name}`, (_req, res) => res.json({ ok: true }));
  }
  for (const name of ['verify-email', 'reset-password']) {
    app.post(`/api/auth/${name}`, (req, res) => res.status(req.body.fail ? 400 : 200).json({ ok: !req.body.fail }));
  }

  return new Promise(resolve => {
    const server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref();
  });
}

before(async () => {
  baseUrl = await startApp();
});

function post(path, body, url = baseUrl) {
  return fetch(url + '/api/auth/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('чтение (GET /api/auth/me) не расходует общий лимит, а POST расходует', async () => {
  // Раньше каждая загрузка страницы тратила запрос из общего лимита на весь сайт.
  const url = await startApp({ ...AUTH_LIMITS, general: { windowMs: 60 * 1000, limit: 5 } });
  for (let i = 0; i < 60; i += 1) {
    assert.equal((await fetch(url + '/api/auth/me')).status, 200, `GET №${i + 1} должен проходить`);
  }
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await post('register', { email: `get-skip-${i}@example.test` }, url)).status, 200);
  }
  assert.equal((await post('register', { email: 'get-skip-x@example.test' }, url)).status, 429,
    'общий лимит по-прежнему действует на изменяющие запросы');
});

test('сброс пароля: суточный потолок считает только неудачи, успешный сброс его не тратит', async () => {
  const url = await startApp({
    ...AUTH_LIMITS,
    resetByEmail: { windowMs: 15 * 60 * 1000, limit: 1000 },
    resetByEmailDay: { windowMs: 24 * 60 * 60 * 1000, limit: 3 }
  });
  const email = 'limit-reset-day@example.test';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await post('reset-password', { email }, url)).status, 200, 'успешные сбросы не считаются');
  }
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await post('reset-password', { email, fail: true }, url)).status, 400);
  }
  const blocked = await post('reset-password', { email, fail: true }, url);
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, 'TOO_MANY_REQUESTS');
  assert.equal((await post('reset-password', { email: 'other-reset-day@example.test', fail: true }, url)).status, 400,
    'другой адрес не затронут');
});

test('подтверждение почты: суточный потолок считает только неудачи', async () => {
  const url = await startApp({
    ...AUTH_LIMITS,
    verifyByEmail: { windowMs: 15 * 60 * 1000, limit: 1000 },
    verifyByEmailDay: { windowMs: 24 * 60 * 60 * 1000, limit: 3 }
  });
  const email = 'limit-verify-day@example.test';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await post('verify-email', { email }, url)).status, 200, 'успешное подтверждение не считается');
  }
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await post('verify-email', { email, fail: true }, url)).status, 400);
  }
  assert.equal((await post('verify-email', { email, fail: true }, url)).status, 429);
  assert.equal((await post('verify-email', { email: 'other-verify-day@example.test', fail: true }, url)).status, 400);
});

test('потолки по IP достаточно высоки, чтобы один IP не блокировал вход сразу всем', () => {
  // Пока адрес у всех посетителей один (trust proxy = 1 за двумя прокси), эти потолки общие на весь сайт.
  assert.ok(AUTH_LIMITS.loginByIp.limit >= 1000);
  assert.ok(AUTH_LIMITS.registerByIp.limit >= 600);
  assert.ok(AUTH_LIMITS.verifyByIp.limit >= 400);
  assert.ok(AUTH_LIMITS.resetByIp.limit >= 400);
  assert.ok(AUTH_LIMITS.general.limit >= 3000);
  // А точная защита по адресу осталась строгой.
  assert.ok(AUTH_LIMITS.loginByEmail.limit <= 8);
  assert.ok(AUTH_LIMITS.verifyByEmail.limit <= 5);
  assert.ok(AUTH_LIMITS.resetByEmail.limit <= 5);
});

test('регистрация: после лимита по адресу — 429 с JSON и временем ожидания, другой адрес проходит', async () => {
  const email = 'limit-register@example.test';
  for (let i = 0; i < AUTH_LIMITS.registerByEmail.limit; i += 1) {
    assert.equal((await post('register', { email })).status, 200);
  }
  const blocked = await post('register', { email });
  assert.equal(blocked.status, 429);
  const body = await blocked.json();
  assert.equal(body.error, 'TOO_MANY_REQUESTS');
  assert.ok(body.retryAfterSeconds > 0 && body.retryAfterSeconds <= 3600, 'время ожидания в пределах окна');
  assert.ok(blocked.headers.get('retry-after'), 'есть заголовок Retry-After');

  assert.equal((await post('register', { email: 'other-register@example.test' })).status, 200,
    'чужой адрес не блокируется из-за этого');
});

test('адрес почты считается без учёта регистра и пробелов', async () => {
  const limit = AUTH_LIMITS.registerByEmail.limit;
  for (let i = 0; i < limit; i += 1) {
    await post('register', { email: i % 2 ? '  Case@Example.test ' : 'case@example.test' });
  }
  assert.equal((await post('register', { email: 'CASE@example.TEST' })).status, 429);
});

test('вход: успешные входы не считаются, неудачи одного адреса блокируются, другой адрес свободен', async () => {
  const email = 'limit-login@example.test';
  for (let i = 0; i < AUTH_LIMITS.loginByEmail.limit + 4; i += 1) {
    assert.equal((await post('login', { email })).status, 200, 'успешный вход не расходует лимит');
  }
  for (let i = 0; i < AUTH_LIMITS.loginByEmail.limit; i += 1) {
    assert.equal((await post('login', { email, fail: true })).status, 401);
  }
  const blocked = await post('login', { email, fail: true });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, 'TOO_MANY_REQUESTS');

  assert.equal((await post('login', { email: 'free-login@example.test' })).status, 200);
});

test('повтор кода и «забыли пароль» считаются раздельно', async () => {
  const email = 'limit-resend@example.test';
  for (let i = 0; i < AUTH_LIMITS.resendByEmailHour.limit; i += 1) {
    assert.equal((await post('resend-verification', { email })).status, 200);
  }
  assert.equal((await post('resend-verification', { email })).status, 429);
  assert.equal((await post('forgot-password', { email })).status, 200,
    'повтор кода не съедает попытки сброса пароля');
});

test('подтверждение кода: после лимита попыток по адресу — 429', async () => {
  const email = 'limit-verify@example.test';
  for (let i = 0; i < AUTH_LIMITS.verifyByEmail.limit; i += 1) {
    assert.equal((await post('verify-email', { email, code: '000000' })).status, 200);
  }
  assert.equal((await post('verify-email', { email, code: '000000' })).status, 429);
  assert.equal((await post('verify-email', { email: 'free-verify@example.test', code: '000000' })).status, 200);
});

test('emailKey: без адреса ключ строится по IP, длинный адрес обрезается', () => {
  assert.equal(emailKey({ body: {}, ip: '10.0.0.1' }), 'ip:10.0.0.1');
  assert.equal(emailKey({ body: { email: 42 }, ip: '10.0.0.1' }), 'ip:10.0.0.1');
  assert.equal(emailKey({ body: { email: ' A@B.test ' }, ip: '10.0.0.1' }), 'email:a@b.test');
  assert.equal(emailKey({ body: { email: 'x'.repeat(400) }, ip: '10.0.0.1' }).length, 'email:'.length + 254);
});
