// Защита регистрации, входа и сброса пароля: проверка по тексту server.js, store.js и home.js
// (поведение с базой проверяется отдельно на тестовой копии). Здесь — то, что нельзя потерять
// при правках: порядок действий в сбросе пароля, ответ verify-email, лимит приглашений.
//
// Запуск: node --test apps/api/tests/auth-hardening.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';

// \r\n → \n: в Windows-копии с core.autocrlf исходники читаются с CRLF, а разбор ищет '\n}\n'.
const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const server = read('server.js');
const store = read('store.js');
const home = read('home.js');
const registration = read('registration.js');

function handlerBody(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `нет маршрута ${signature}`);
  const next = source.indexOf('\napp.', start + signature.length);
  return source.slice(start, next === -1 ? undefined : next);
}

function functionBody(source, name) {
  const start = source.indexOf(`export async function ${name}(`);
  assert.ok(start >= 0, `нет функции ${name}`);
  const end = source.indexOf('\n}\n', start);
  return source.slice(start, end + 2);
}

test('сброс пароля: код занимается атомарно до смены пароля', () => {
  const body = handlerBody(server, "app.post('/api/auth/reset-password'");
  const claim = body.indexOf('claimPasswordReset(matched.id)');
  const update = body.indexOf('updateUser(user.id');
  assert.ok(claim >= 0, 'код не занимается атомарно');
  assert.ok(update > claim, 'пароль меняется раньше, чем занят код: два параллельных запроса пройдут оба');
  assert.doesNotMatch(body, /markPasswordResetUsed/, 'неатомарная пометка кода не должна вернуться');
  assert.doesNotMatch(store, /markPasswordResetUsed/, 'неиспользуемая неатомарная функция удалена');
});

test('сброс пароля подтверждает почту, гасит остальные коды и отзывает сессии — в этом порядке', () => {
  const body = handlerBody(server, "app.post('/api/auth/reset-password'");
  assert.match(body, /emailVerified: true/, 'код с почты доказывает владение адресом');
  assert.match(body, /emailVerifyCodeHash: null/);
  const update = body.indexOf('updateUser(user.id');
  const close = body.indexOf('closeActivePasswordResets(user.id)');
  const bump = body.indexOf('bumpSessionVersion(user.id)');
  assert.ok(close > update, 'остальные коды гасятся после смены пароля');
  assert.ok(bump > close, 'сессии отзываются после смены пароля');
});

test('forgot-password не подтверждает почту и не гасит прежние коды при выдаче нового', () => {
  const body = handlerBody(server, "app.post('/api/auth/forgot-password'");
  assert.doesNotMatch(body, /emailVerified/);
  assert.doesNotMatch(body, /closeActivePasswordResets/, 'выдача нового кода не должна гасить код, который человек ещё не ввёл');
});

test('store: занятие кода атомарно, гашение остальных не удаляет записи', () => {
  const claim = functionBody(store, 'claimPasswordReset');
  assert.match(claim, /used_at is null/);
  assert.match(claim, /rowCount === 1/);
  const close = functionBody(store, 'closeActivePasswordResets');
  assert.match(close, /update password_resets set used_at = now\(\)/);
  assert.doesNotMatch(close, /\bdelete\b/i, 'записи только помечаются использованными');
});

test('verify-email: неизвестный адрес и неверный код отвечают одним и тем же кодом', () => {
  const body = handlerBody(server, "app.post('/api/auth/verify-email'");
  assert.doesNotMatch(body, /INVALID_CODE/, 'разные тексты ошибки выдают, есть ли такой аккаунт');
  assert.match(body, /if \(!user\) return res\.status\(400\)\.json\(\{ error: 'INVALID_OR_EXPIRED_CODE' \}\)/);
});

test('приглашения: лимит 20 в сутки на пользователя навешен на маршрут', () => {
  assert.match(home, /export const INVITATIONS_PER_DAY = 20/);
  assert.match(home, /windowMs: 24 \* 60 \* 60 \* 1000/);
  assert.match(home, /keyGenerator: \(req\) => req\.user\.id/);
  assert.match(home, /router\.post\('\/trees\/:treeId\/invitations', inviteLimiter,/, 'лимитер не навешен на маршрут');
  // С этой опцией оборванный клиентом запрос возвращал единицу квоты, а письмо уже уходило.
  assert.doesNotMatch(home, /skipFailedRequests:|skipSuccessfulRequests:/);
});

test('приглашения: оборванные и неудачные запросы тоже тратят квоту, лимит нельзя обойти обрывом соединения', async () => {
  const { inviteLimiter, INVITATIONS_PER_DAY } = await import('../src/home.js');
  const app = express();
  app.use((req, _res, next) => { req.user = { id: 'invite-limit-user' }; next(); });
  // Письмо «уходит» в обработчике, ответ приходит позже, чем клиент обрывает соединение.
  let started = 0;
  app.post('/invite', inviteLimiter, (req, res) => {
    started += 1;
    setTimeout(() => res.status(201).json({ ok: true }), 300);
  });
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  server.unref();
  const url = `http://127.0.0.1:${server.address().port}/invite`;
  try {
    for (let i = 0; i < INVITATIONS_PER_DAY; i += 1) {
      const controller = new AbortController();
      const request = fetch(url, { method: 'POST', signal: controller.signal }).catch(() => null);
      // Обрываем только после того, как сервер уже начал обработку (на нагруженной машине не по таймеру).
      for (let wait = 0; started <= i && wait < 400; wait += 1) await new Promise(r => setTimeout(r, 10));
      assert.equal(started, i + 1, `запрос №${i + 1} не дошёл до обработчика`);
      controller.abort();
      await request;
    }
    // Все двадцать запросов оборваны клиентом, но обработчик (с письмом) уже запущен: квота израсходована.
    const next = await fetch(url, { method: 'POST' });
    assert.equal(next.status, 429);
    assert.equal((await next.json()).error, 'TOO_MANY_REQUESTS');
  } finally {
    server.close();
  }
});

test('регистрация: существующий адрес не получает код и не меняется', () => {
  // Отправка кода допустима только для нового аккаунта: sendCode вызывается один раз, после создания.
  const calls = registration.match(/await sendCode\(deps, /g) ?? [];
  assert.equal(calls.length, 1, 'код по регистрации уходит только новому аккаунту');
  assert.match(registration, /if \(existing\) return \{ status: 409/);
});
