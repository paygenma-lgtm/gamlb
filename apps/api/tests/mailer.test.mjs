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

async function sendWithoutSmtp(logCodes) {
  const logged = [];
  const origLog = console.log, origWarn = console.warn, origFlag = process.env.LOG_AUTH_CODES;
  console.log = (m) => logged.push(String(m));
  console.warn = () => {};
  if (logCodes === undefined) delete process.env.LOG_AUTH_CODES; else process.env.LOG_AUTH_CODES = logCodes;
  try {
    const result = await sendMail({ to: 'x@example.org', subject: 'Тест', text: 'код 123456' });
    return { result, logged };
  } finally {
    console.log = origLog; console.warn = origWarn;
    if (origFlag === undefined) delete process.env.LOG_AUTH_CODES; else process.env.LOG_AUTH_CODES = origFlag;
  }
}

test('без SMTP письмо не отправляется, не бросает исключение и код не попадает в лог', async () => {
  const { result, logged } = await sendWithoutSmtp(undefined);
  assert.deepEqual(result, { delivered: false });
  assert.ok(logged.length > 0, 'факт неотправки не записан');
  assert.ok(!logged.some((m) => m.includes('123456') || m.includes('x@example.org')));
});

test('LOG_AUTH_CODES=true: тело письма с кодом пишется в лог (тестовая копия)', async () => {
  const { result, logged } = await sendWithoutSmtp('true');
  assert.deepEqual(result, { delivered: false });
  assert.ok(logged.some((m) => m.includes('x@example.org') && m.includes('код 123456')));
});

test('LOG_AUTH_CODES со значением, отличным от true, код в лог не пускает', async () => {
  const { logged } = await sendWithoutSmtp('1');
  assert.ok(!logged.some((m) => m.includes('123456')));
});
