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
  for (const name of ['register', 'forgot-password']) {
    app.post(`/api/auth/${name}`, (_req, res) => res.json({ ok: true }));
  }
  // Повтор кода: fail502 — сбой отправки письма (как в server.js: ошибка со статусом 502), fail — ошибка запроса (400).
  app.post('/api/auth/resend-verification', (req, res) => {
    if (req.body.fail502) return res.status(502).json({ error: 'EMAIL_SEND_FAILED' });
    return res.status(req.body.fail ? 400 : 200).json({ ok: !req.body.fail });
  });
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
  // Потолки по IP оставлены высокими и после исправления trust proxy (их снижение — решение владельца).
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

// Повтор кода при сбое отправки (решение владельца 05.11.2026): ответ 502 не расходует почасовой и суточный
// счётчики адреса (3 и 10), а считается отдельными счётчиками неудач (5 в час и 15 в сутки). Потолок по IP
// считает всё. Письмо при 502 не ушло, но сбой возможен и после приёма письма почтовым сервером, поэтому
// предел на неудачи нужен: без него адрес стал бы источником неограниченной рассылки.
const BIG = { windowMs: 60 * 60 * 1000, limit: 1000 };

test('повтор кода: потолки неудач 5 в час и 15 в сутки, обычные счётчики прежние', () => {
  assert.deepEqual(AUTH_LIMITS.resendFailByEmailHour, { windowMs: 60 * 60 * 1000, limit: 5 });
  assert.deepEqual(AUTH_LIMITS.resendFailByEmailDay, { windowMs: 24 * 60 * 60 * 1000, limit: 15 });
  assert.deepEqual(AUTH_LIMITS.resendByEmailHour, { windowMs: 60 * 60 * 1000, limit: 3 });
  assert.deepEqual(AUTH_LIMITS.resendByEmailDay, { windowMs: 24 * 60 * 60 * 1000, limit: 10 });
  assert.equal(AUTH_LIMITS.resendByIp.limit, 600);
});

test('повтор кода: ответы 502 не расходуют почасовой счётчик адреса, затем успехи считаются как раньше', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendByEmailHour: { windowMs: 60 * 60 * 1000, limit: 2 }, resendFailByEmailHour: BIG, resendFailByEmailDay: BIG });
  const email = 'limit-502-free@example.test';
  for (let i = 0; i < 6; i += 1) {
    assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502, `сбой №${i + 1} не должен давать 429`);
  }
  assert.equal((await post('resend-verification', { email }, url)).status, 200);
  assert.equal((await post('resend-verification', { email }, url)).status, 200);
  assert.equal((await post('resend-verification', { email }, url)).status, 429, 'успехи по-прежнему ограничены');
});

test('повтор кода: смесь 502 и успехов — считаются только успехи', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendFailByEmailHour: BIG, resendFailByEmailDay: BIG });
  const email = 'limit-502-mixed@example.test';
  assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502);
  assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502);
  for (let i = 0; i < AUTH_LIMITS.resendByEmailHour.limit; i += 1) {
    assert.equal((await post('resend-verification', { email }, url)).status, 200);
  }
  assert.equal((await post('resend-verification', { email }, url)).status, 429);
});

test('повтор кода: отдельный потолок неудач — после K ответов 502 следующий запрос получает 429, успехи его не тратят', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendFailByEmailHour: { windowMs: 60 * 60 * 1000, limit: 3 }, resendFailByEmailDay: BIG });
  const email = 'limit-502-cap@example.test';
  assert.equal((await post('resend-verification', { email }, url)).status, 200, 'успех не тратит потолок неудач');
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502);
  }
  const blocked = await post('resend-verification', { email, fail502: true }, url);
  assert.equal(blocked.status, 429);
  const body = await blocked.json();
  assert.equal(body.error, 'TOO_MANY_REQUESTS');
  assert.ok(body.retryAfterSeconds > 0);
  assert.equal((await post('resend-verification', { email: 'limit-502-other@example.test', fail502: true }, url)).status, 502,
    'другой адрес не затронут');
});

test('повтор кода: суточный потолок неудач действует независимо от почасового', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendFailByEmailHour: BIG, resendFailByEmailDay: { windowMs: 24 * 60 * 60 * 1000, limit: 2 } });
  const email = 'limit-502-day@example.test';
  assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502);
  assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 502);
  assert.equal((await post('resend-verification', { email, fail502: true }, url)).status, 429);
});

test('повтор кода: потолок по IP считает и ответы 502', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendByIp: { windowMs: 60 * 60 * 1000, limit: 3 }, resendFailByEmailHour: BIG, resendFailByEmailDay: BIG });
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await post('resend-verification', { email: `ip-cap-${i}@example.test`, fail502: true }, url)).status, 502);
  }
  assert.equal((await post('resend-verification', { email: 'ip-cap-x@example.test', fail502: true }, url)).status, 429);
});

test('повтор кода: ошибка запроса (400) и сам отказ 429 считаются как раньше', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendByEmailHour: { windowMs: 60 * 60 * 1000, limit: 2 }, resendFailByEmailHour: BIG, resendFailByEmailDay: BIG });
  const email = 'limit-400@example.test';
  assert.equal((await post('resend-verification', { email, fail: true }, url)).status, 400);
  assert.equal((await post('resend-verification', { email, fail: true }, url)).status, 400);
  assert.equal((await post('resend-verification', { email, fail: true }, url)).status, 429);
});

test('повтор кода: адрес без учёта регистра и пробелов делит потолок неудач', async () => {
  const url = await startApp({ ...AUTH_LIMITS, resendFailByEmailHour: { windowMs: 60 * 60 * 1000, limit: 2 }, resendFailByEmailDay: BIG });
  assert.equal((await post('resend-verification', { email: 'Case502@Example.test', fail502: true }, url)).status, 502);
  assert.equal((await post('resend-verification', { email: '  case502@example.test ', fail502: true }, url)).status, 502);
  assert.equal((await post('resend-verification', { email: 'CASE502@example.TEST', fail502: true }, url)).status, 429);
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
