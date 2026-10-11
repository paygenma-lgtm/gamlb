// Отзыв сессий и «выйти везде» (план 1.9, кабинет администратора, пункт 2).
//
// До правки сессия жила 7 дней и отзывать её было нечем: блокировка
// пользователя и сброс пароля не отменяли уже выданный токен. Теперь в токене
// лежит номер версии сессии (sv), в users.session_version — текущий номер;
// requireUser пускает только совпадающие. Увеличение номера отзывает все
// выданные токены разом.
//
// Токен без sv (выдан до этого изменения) считается версией 0, поэтому
// действующие входы пользователей не обрываются.
//
// База и сеть не нужны: проверяется чистая логика auth.js и текст server.js и
// admin.js, как в mount-auth.test.mjs. Работу с базой проверяет
// scripts/test-session-revoke.mjs.
//
// Запуск: node --test apps/api/tests/session-revoke.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-session-revoke-0123456789abcdef';
const { issueSession, verifySession, isSessionCurrent } = await import('../src/auth.js');

const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const server = read('server.js');
const admin = read('admin.js');

/** Текст обработчика от его объявления до следующего app.<метод>( / router.<метод>(. */
function handlerBody(text, declaration) {
  const start = text.indexOf(declaration);
  assert.ok(start >= 0, `обработчик ${declaration} не найден`);
  const rest = text.slice(start + 1);
  const next = rest.search(/\n(app|router)\.(get|post|put|patch|delete|use)\(/);
  return next >= 0 ? rest.slice(0, next) : rest;
}

test('токен несёт номер версии сессии пользователя', () => {
  const user = { id: 'u1', email: 'a@example.com', name: 'A', sessionVersion: 3 };
  assert.equal(verifySession(issueSession(user)).sv, 3);
});

test('у пользователя без номера версия 0', () => {
  assert.equal(verifySession(issueSession({ id: 'u1', email: 'a@example.com', name: 'A' })).sv, 0);
});

test('номер совпал — сессия действует', () => {
  assert.equal(isSessionCurrent({ sv: 2 }, { sessionVersion: 2 }), true);
});

test('номер пользователя вырос — старый токен отозван', () => {
  assert.equal(isSessionCurrent({ sv: 2 }, { sessionVersion: 3 }), false);
});

test('токен без sv (выдан раньше) действует, пока версия пользователя 0', () => {
  assert.equal(isSessionCurrent({}, { sessionVersion: 0 }), true);
  assert.equal(isSessionCurrent({}, {}), true);
  assert.equal(isSessionCurrent({}, { sessionVersion: 1 }), false);
});

test('requireUser отклоняет отозванную сессию', () => {
  const body = handlerBody(server, 'async function requireUser(');
  assert.match(body, /isSessionCurrent\(claims, user\)/, 'requireUser не сверяет номер версии');
  assert.match(body, /SESSION_REVOKED/, 'нет ответа SESSION_REVOKED');
  assert.ok(body.indexOf('isSessionCurrent') < body.indexOf('req.user = user'), 'сверка должна идти до req.user = user');
});

test('сброс пароля отзывает все сессии', () => {
  const body = handlerBody(server, "app.post('/api/auth/reset-password'");
  assert.match(body, /bumpSessionVersion\(user\.id\)/, 'после сброса пароля версия сессии не растёт');
});

test('«выйти везде»: маршрут под входом, увеличивает версию и снимает куку', () => {
  const body = handlerBody(server, "app.post('/api/auth/logout-all'");
  assert.match(body, /bumpSessionVersion\(req\.user\.id\)/);
  assert.match(body, /clearSession\(res\)/);
  assert.match(server, /app\.post\('\/api\/auth\/logout-all', requireUser,/, 'маршрут должен быть за requireUser');
});

test('админка: принудительный выход пользователя', () => {
  const body = handlerBody(admin, "router.post('/users/:id/logout'");
  assert.match(body, /bumpSessionVersion\(/);
  assert.match(body, /SESSIONS_REVOKED/, 'действие должно писаться в журнал');
});

test('админка: блокировка пользователя отзывает его сессии', () => {
  const body = handlerBody(admin, "router.patch('/users/:id'");
  assert.match(body, /patch\.status === 'blocked'/);
  assert.match(body, /bumpSessionVersion\(/);
});

test('публичный пользователь не отдаёт номер версии сессии', () => {
  const storeSource = read('store.js');
  assert.match(storeSource, /sessionVersion/, 'store.js не знает про sessionVersion');
  const publicUser = handlerBody(storeSource, 'export function publicUser(');
  assert.match(publicUser, /sessionVersion/, 'publicUser должен убирать sessionVersion');
});
