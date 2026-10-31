// Страница входа и регистрации (apps/web/index.html): честные сообщения вместо
// «Fehler: 429», повторная отправка кода с проверкой ответа, ввод кода с пробелами.
// Проверка по исходнику; функции разбора выполняются в изолированном контексте.
//
// Запуск: node --test apps/web/tests/auth-messages.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// \r\n → \n: в Windows-копии с core.autocrlf index.html читается с CRLF, а разбор ищет '\n}\n'.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `нет функции ${name}`);
  const end = html.indexOf('\n}\n', start);
  return html.slice(start, end + 2);
}

const NEW_KEYS = ['err-too-many', 'err-server', 'err-mail-failed', 'err-origin', 'err-cookies', 'verify-wait'];

function context(lang = 'de') {
  const translations = {};
  for (const l of ['de', 'ru', 'en']) translations[l] = Object.fromEntries(NEW_KEYS.map(k => [k, `${l}:${k}`]));
  const sandbox = { translations, currentLang: lang };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction('authErrorMessage') + '\n' + extractFunction('digitsOnlyCode'), sandbox);
  return sandbox;
}

test('новые тексты есть во всех трёх языках', () => {
  for (const key of NEW_KEYS) {
    const count = (html.match(new RegExp(`"${key}":`, 'g')) ?? []).length;
    assert.equal(count, 3, `ключ ${key} должен быть в словарях DE, RU и EN`);
  }
});

test('429, ошибки сервера, письма и проверки безопасности получают понятный текст', () => {
  const { authErrorMessage } = context('ru');
  const text = (status, error) => authErrorMessage({ status }, error ? { error } : {});
  assert.equal(text(429), 'ru:err-too-many');
  assert.equal(text(429, 'TOO_MANY_REQUESTS'), 'ru:err-too-many');
  assert.equal(text(400, 'TOO_MANY_EMAIL_REQUESTS'), 'ru:err-too-many');
  assert.equal(text(502, 'EMAIL_SEND_FAILED'), 'ru:err-mail-failed');
  assert.equal(text(403, 'CSRF_ORIGIN_NOT_ALLOWED'), 'ru:err-origin');
  assert.equal(text(403, 'CSRF_REFERER_NOT_ALLOWED'), 'ru:err-origin');
  assert.equal(text(403, 'CSRF_TOKEN_MISSING'), 'ru:err-cookies');
  assert.equal(text(500, 'INTERNAL_SERVER_ERROR'), 'ru:err-server');
  assert.equal(text(504), 'ru:err-server');
});

test('тексты конкретного действия важнее общих, незнакомый код показывается как есть', () => {
  const { authErrorMessage } = context();
  const known = { INVALID_CREDENTIALS: 'неверный пароль' };
  assert.equal(authErrorMessage({ status: 401 }, { error: 'INVALID_CREDENTIALS' }, known), 'неверный пароль');
  assert.equal(authErrorMessage({ status: 400 }, { error: 'SOMETHING_NEW' }), 'Fehler: SOMETHING_NEW');
  assert.equal(authErrorMessage({ status: 418 }, undefined), 'Fehler: 418');
});

test('код из письма: пробелы и текст вокруг отбрасываются, берутся первые шесть цифр', () => {
  const { digitsOnlyCode } = context();
  assert.equal(digitsOnlyCode('123456'), '123456');
  assert.equal(digitsOnlyCode(' 123 456 '), '123456');
  assert.equal(digitsOnlyCode('Ihr Code: 654321.'), '654321');
  assert.equal(digitsOnlyCode('12345'), '12345');
  assert.equal(digitsOnlyCode(null), '');
});

test('поля кода не обрезают вставленное значение до шести символов', () => {
  for (const id of ['verify-code', 'reset-code']) {
    const tag = html.match(new RegExp(`<input id="${id}"[^>]*>`));
    assert.ok(tag, `нет поля ${id}`);
    assert.doesNotMatch(tag[0], /maxlength="6"/, `${id}: maxlength="6" ломает вставку «123 456»`);
  }
});

test('повторная отправка кода и «забыли пароль» проверяют ответ сервера', () => {
  const resend = extractFunction('resendVerification');
  assert.match(resend, /if \(!res\.ok\)/, 'успех нельзя показывать при любом ответе');
  assert.match(resend, /authErrorMessage\(res, body\)/);
  assert.match(resend, /resendCooldownUntil/, 'есть пауза между повторами');
  const forgot = extractFunction('submitForgotPassword');
  assert.match(forgot, /if \(!res\.ok\)/);
});

test('регистрация сообщает, что письмо не ушло', () => {
  const register = extractFunction('submitRegister');
  assert.match(register, /body\.emailSent === false/);
  assert.match(register, /authErrorMessage\(res, body, msgs\)/);
});

test('вход с неподтверждённой почтой открывает окно кода и сразу отправляет код', () => {
  const login = extractFunction('submitLogin');
  const branch = login.match(/if \(body\.error === 'EMAIL_NOT_VERIFIED'\) \{([\s\S]*?)\n      \}/);
  assert.ok(branch, 'нет ветки EMAIL_NOT_VERIFIED');
  assert.match(branch[1], /openVerifyPanel\(/);
  assert.match(branch[1], /resendVerification\(\)/, 'код должен отправляться сам, тем же маршрутом «повторить код»');
});

test('ответ «уже зарегистрирован» подсказывает вход и сброс пароля на всех трёх языках', () => {
  const texts = [...html.matchAll(/"err-email-exists": "([^"]*)"/g)].map(match => match[1]);
  assert.equal(texts.length, 3);
  assert.match(texts[0], /Passwort zurück/);
  assert.match(texts[1], /сбросьте пароль/);
  assert.match(texts[2], /reset your password/);
});

test('все обработчики входа и регистрации используют общий разбор ошибок', () => {
  for (const name of ['submitLogin', 'submitRegister', 'submitVerifyEmail', 'submitResetPassword']) {
    assert.match(extractFunction(name), /authErrorMessage\(/, `${name} показывает «Fehler: код» напрямую`);
  }
});
