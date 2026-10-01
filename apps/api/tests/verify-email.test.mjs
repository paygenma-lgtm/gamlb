// Проверка того, что POST /api/auth/verify-email не выдаёт сессию без кода.
//
// До 01.10.2026 обработчик для уже подтверждённой почты сразу вызывал
// setSession: достаточно было знать e-mail, чтобы войти в чужой аккаунт,
// в том числе администратора (аудит 01.10.2026, п. 1). Тест читает исходник
// server.js и падает, если сессия снова выдаётся раньше проверки кода.
//
// База и сеть не нужны: разбирается текст файла, как в mount-auth.test.mjs.
//
// Запуск: node --test apps/api/tests/verify-email.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');

/** Текст обработчика от его объявления до следующего app.<метод>(. */
function handlerBody(text, route) {
  const start = text.indexOf(`app.post('${route}'`);
  assert.ok(start >= 0, `обработчик ${route} не найден в server.js`);
  const rest = text.slice(start + 1);
  const next = rest.search(/\napp\.(get|post|put|patch|delete|use)\(/);
  return next >= 0 ? rest.slice(0, next) : rest;
}

const body = handlerBody(source, '/api/auth/verify-email');

test('verify-email: сессия выдаётся только после проверки кода', () => {
  const codeCheck = body.indexOf('if (!codeOk)');
  assert.ok(codeCheck >= 0, 'в обработчике нет проверки codeOk');
  const sessions = [...body.matchAll(/setSession\(/g)].map(m => m.index);
  assert.ok(sessions.length > 0, 'обработчик должен выдавать сессию после верного кода');
  for (const at of sessions) {
    assert.ok(at > codeCheck, 'setSession вызывается до проверки кода');
  }
});

test('verify-email: ветка уже подтверждённой почты не выдаёт сессию', () => {
  // Однострочная ветка или блок { ... } до закрывающей скобки с тем же отступом.
  const branch = body.match(/if \(user\.emailVerified\) (\{[\s\S]*?\n {4}\}|[^\n]*)/);
  assert.ok(branch, 'нет отдельной обработки уже подтверждённой почты');
  assert.doesNotMatch(branch[0], /setSession\(/);
  assert.match(branch[0], /status\(400\)/);
});
