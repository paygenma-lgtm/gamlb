// Страховка шага 0 (модульный монолит): фиксация текущего поведения функций
// хеширования паролей и кодов из auth.js. До этого файла hashPassword,
// verifyPassword, hashCode и verifyCode не были покрыты ни одним тестом:
// registration.test.mjs подменяет hashPassword заглушкой.
//
// bcryptjs с cost 12 — медленный (сотни миллисекунд на вызов), поэтому
// вызовов cost 12 здесь ровно три (один hash, два compare), циклов нет.
//
// База и сеть не нужны: auth.js не обращается к БД, Google-клиент создаётся
// при импорте без запросов. JWT_SECRET задаётся фиктивный — только для
// issueSession/verifySession (auth.js читает его в момент вызова).
//
// Запуск: node --test apps/api/tests/auth-hashing.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret-0123456789-0123456789-ok';

const {
  hashPassword,
  verifyPassword,
  hashCode,
  verifyCode,
  generateNumericCode,
  issueSession,
  verifySession
} = await import('../src/auth.js');

test('hashPassword даёт bcrypt-хеш с cost 12, verifyPassword принимает верный пароль и отвергает неверный', async () => {
  const password = 'страховка-шага-0-Пароль!42';
  const hash = await hashPassword(password);

  assert.notEqual(hash, password, 'хеш не должен совпадать с паролем');
  assert.match(hash, /^\$2[aby]\$12\$/, 'ожидается bcrypt-хеш с cost 12 (auth.js:13)');

  assert.equal(await verifyPassword(password, hash), true, 'верный пароль должен приниматься');
  assert.equal(await verifyPassword('другой-пароль', hash), false, 'неверный пароль должен отвергаться');
});

test('hashCode даёт bcrypt-хеш с cost 10, verifyCode сверяет код и отвечает false на пустой хеш', async () => {
  const code = generateNumericCode();
  const hash = await hashCode(code);

  assert.match(hash, /^\$2[aby]\$10\$/, 'ожидается bcrypt-хеш с cost 10 (auth.js:86)');
  assert.equal(await verifyCode(code, hash), true, 'верный код должен приниматься');
  assert.equal(await verifyCode('000001', hash), code === '000001', 'чужой код должен отвергаться');
  assert.equal(await verifyCode(code, null), false, 'пустой хеш — false без обращения к bcrypt (auth.js:90)');
  assert.equal(await verifyCode(code, undefined), false, 'отсутствующий хеш — false (auth.js:90)');
});

test('generateNumericCode даёт строку из цифр нужной длины с ведущими нулями', () => {
  for (const length of [4, 6, 8]) {
    const code = generateNumericCode(length);
    assert.match(code, new RegExp('^\\d{' + length + '}$'), 'код — только цифры фиксированной длины');
  }
  assert.equal(generateNumericCode().length, 6, 'длина по умолчанию — 6 (auth.js:79)');
});

test('issueSession и verifySession: токен проходит проверку, подделка и чужая подпись отвергаются', () => {
  const user = { id: 'u-1', email: 'test@example.test', name: 'Тест', sessionVersion: 3 };
  const token = issueSession(user);

  const claims = verifySession(token);
  assert.equal(claims.sub, 'u-1');
  assert.equal(claims.email, 'test@example.test');
  assert.equal(claims.sv, 3, 'номер версии сессии входит в токен (auth.js:23)');
  assert.equal(claims.iss, 'gamlb-api');
  assert.equal(claims.aud, 'gamlb-web');

  const [header, payload] = token.split('.');
  const forged = header + '.' + payload + '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  assert.throws(() => verifySession(forged), 'токен с подменённой подписью должен отвергаться');
  assert.throws(() => verifySession('не-токен'), 'мусор вместо токена должен отвергаться');
});
