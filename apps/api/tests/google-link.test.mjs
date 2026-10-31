// Проверка привязки входа через Google к существующему аккаунту.
//
// До 02.10.2026 вход через Google находил аккаунт по почте и помечал его
// подтверждённым, оставляя прежний пароль. Атакующий регистрировался с чужой
// почтой и своим паролем, код не вводил; после входа владельца почты через
// Google атакующий входил в аккаунт своим паролем (аудит 01.10.2026, п. 3).
// Кроме того, Google-id не сохранялся: providerId не было в PATCHABLE_COLUMNS.
//
// Тест читает исходники server.js и store.js, как verify-email.test.mjs.
// База и сеть не нужны.
//
// Запуск: node --test apps/api/tests/google-link.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const store = readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');

/** Текст обработчика от его объявления до следующего app.<метод>(. */
function handlerBody(text, route) {
  const start = text.indexOf(`app.post('${route}'`);
  assert.ok(start >= 0, `обработчик ${route} не найден в server.js`);
  const rest = text.slice(start + 1);
  const next = rest.search(/\napp\.(get|post|put|patch|delete|use)\(/);
  return next >= 0 ? rest.slice(0, next) : rest;
}

for (const route of ['/api/auth/google', '/api/auth/google/code']) {
  test(`${route}: пароль неподтверждённого аккаунта стирается при входе через Google`, () => {
    const body = handlerBody(server, route);
    const reset = body.match(/if \(!user\.emailVerified\)[^\n]*passwordHash = null/);
    assert.ok(reset, 'нет сброса passwordHash для аккаунта с неподтверждённой почтой');
    const update = body.indexOf('updateUser(user.id');
    assert.ok(update >= 0, 'нет обновления найденного аккаунта');
    assert.ok(reset.index < update, 'сброс пароля должен попасть в то же обновление аккаунта');
  });
}

// Вход через Google на панели «Войти» не должен создавать аккаунт: для
// неизвестной почты сервер отвечает 404, а клиент переводит на регистрацию.
test('/api/auth/google: mode=login без аккаунта отвечает 404 и не создаёт пользователя', () => {
  const body = handlerBody(server, '/api/auth/google');
  const guard = body.search(/if \(!user && data\.mode === 'login'\)/);
  assert.ok(guard >= 0, 'нет ветки для mode=login без найденного пользователя');
  const create = body.indexOf('createUser(');
  assert.ok(create >= 0, 'обработчик перестал создавать пользователя при регистрации через Google');
  assert.ok(guard < create, 'ветка mode=login должна стоять до createUser');
  const branch = body.slice(guard, create);
  assert.match(branch, /status\(404\)/);
  assert.match(branch, /GOOGLE_NOT_REGISTERED/);
});

test('googleSchema: mode допускает только login', () => {
  const schema = server.match(/const googleSchema = [\s\S]*?\}\);/);
  assert.ok(schema, 'googleSchema не найдена в server.js');
  assert.match(schema[0], /mode:\s*z\.literal\('login'\)\.optional\(\)/);
});

test('/api/auth/google/code: режим входа не добавлялся', () => {
  assert.doesNotMatch(handlerBody(server, '/api/auth/google/code'), /GOOGLE_NOT_REGISTERED/);
});

test('store: Google-id сохраняется при обновлении аккаунта', () => {
  const columns = store.match(/const PATCHABLE_COLUMNS = \{[\s\S]*?\};/);
  assert.ok(columns, 'PATCHABLE_COLUMNS не найден в store.js');
  assert.match(columns[0], /providerId: 'provider_id'/);
});
