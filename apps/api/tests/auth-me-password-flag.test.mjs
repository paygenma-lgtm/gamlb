// /api/auth/me отдаёт производный признак hasPassword (есть ли у аккаунта пароль): интерфейс смены пароля
// кодом на почту не должен обещать письмо тем, у кого пароля нет (вход только через Google). Сам хеш наружу
// не уходит. Без базы — по тексту server.js и store.js.
// Запуск: node --test apps/api/tests/auth-me-password-flag.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');

function routeBody(source, header) {
  const start = source.indexOf(header);
  assert.ok(start >= 0, 'нет маршрута ' + header);
  const end = source.indexOf('\napp.', start + header.length);
  return source.slice(start, end < 0 ? undefined : end);
}

test('GET /api/auth/me отдаёт hasPassword как булево из хеша, а не сам хеш', () => {
  const me = routeBody(read('server.js'), "app.get('/api/auth/me'");
  assert.match(me, /hasPassword: Boolean\(req\.user\.passwordHash\)/);
  assert.doesNotMatch(me, /passwordHash:\s*req\.user\.passwordHash/);
});

test('publicUser по-прежнему убирает passwordHash', () => {
  const store = read('store.js');
  const start = store.indexOf('export function publicUser(');
  const body = store.slice(start, store.indexOf('\n}', start));
  assert.match(body, /passwordHash/);
  assert.doesNotMatch(body, /hasPassword/, 'признак добавляется только в /auth/me, а не во все публичные ответы');
});
