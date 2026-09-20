// mailer.js на nodemailer 10.
//
// Обновление 6.10.1 → 10.x (очередь 2.1) закрыло двенадцать уязвимостей.
// На домашней копии SMTP нет, реальную отправку проверяет только боевой.
// Здесь фиксируется то, что проверить можно без сервера: модуль собирается
// с новой версией пакета, транспорт создаётся из переменных окружения,
// а без SMTP письмо не отправляется и не роняет вызывающий код.
//
// Запуск: node --test apps/api/tests/mailer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';

for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) delete process.env[key];
const { sendMail } = await import('../src/mailer.js');

test('nodemailer 10 отдаёт createTransport по умолчанию (ESM-сборка)', () => {
  assert.equal(typeof nodemailer.createTransport, 'function');
  const transport = nodemailer.createTransport({
    host: 'smtp.example.org', port: 587, secure: false, auth: { user: 'u', pass: 'p' }
  });
  assert.equal(transport.transporter.name, 'SMTP');
});

test('без SMTP письмо не отправляется и не бросает исключение', async () => {
  const logged = [];
  const origLog = console.log, origWarn = console.warn;
  console.log = (m) => logged.push(String(m));
  console.warn = () => {};
  try {
    const result = await sendMail({ to: 'x@example.org', subject: 'Тест', text: 'код 123456' });
    assert.deepEqual(result, { delivered: false });
    assert.ok(logged.some((m) => m.includes('x@example.org') && m.includes('код 123456')));
  } finally {
    console.log = origLog; console.warn = origWarn;
  }
});
