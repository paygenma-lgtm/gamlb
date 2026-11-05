// Выдача кода подтверждения почты (registration.js, issueVerificationCode): письмо раньше записи хеша.
// Дефект: хеш нового кода записывался до отправки, и при сбое письма прежний рабочий код терялся.
// Зависимости подставные: база, почта и часы не нужны.
//
// Запуск: node --test apps/api/tests/issue-verification.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { issueVerificationCode } = await import('../src/registration.js');

const USER = { id: 'u1', email: 'person@example.test' };
const TTL = 30 * 60 * 1000;

function makeDeps(overrides = {}) {
  const log = [];
  let clock = 1_000_000;
  const deps = {
    log,
    advance: (ms) => { clock += ms; },
    generateCode: () => '123456',
    hashCode: async (code) => { log.push('hash'); return `hash(${code})`; },
    sendEmail: async (email, code) => { log.push(`send:${email}:${code}`); return { delivered: true }; },
    updateUser: async (id, fields) => { log.push('update'); deps.saved = { id, fields }; },
    now: () => clock,
    logCodes: false,
    ttlMs: TTL,
    ...overrides
  };
  return deps;
}

async function captureErrors(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => { lines.push(args.join(' ')); };
  try { await fn(); } finally { console.error = original; }
  return lines;
}

test('успех: порядок hash → send → update, хеш и срок записаны один раз', async () => {
  const deps = makeDeps();
  await issueVerificationCode(USER, deps);
  assert.deepEqual(deps.log, ['hash', 'send:person@example.test:123456', 'update']);
  assert.equal(deps.saved.id, 'u1');
  assert.equal(deps.saved.fields.emailVerifyCodeHash, 'hash(123456)');
  assert.equal(deps.saved.fields.emailVerifyExpires.getTime(), 1_000_000 + TTL);
});

test('сбой отправки (исключение): хеш не записан, ответ 502, в журнал только код ошибки', async () => {
  const deps = makeDeps({ sendEmail: async () => { throw Object.assign(new Error('550 person@example.test rejected'), { code: 'EENVELOPE' }); } });
  let error;
  const lines = await captureErrors(async () => {
    error = await issueVerificationCode(USER, deps).then(() => null, (e) => e);
  });
  assert.ok(error, 'ошибка должна быть выброшена');
  assert.equal(error.status, 502);
  assert.equal(error.message, 'EMAIL_SEND_FAILED');
  assert.ok(!deps.log.includes('update'), 'прежний хеш и срок не затронуты');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /EENVELOPE/);
  assert.doesNotMatch(lines[0], /person@example\.test|550/);
});

test('delivered=false без LOG_AUTH_CODES: 502, хеш не записан', async () => {
  const deps = makeDeps({ sendEmail: async () => ({ delivered: false }) });
  const error = await issueVerificationCode(USER, deps).then(() => null, (e) => e);
  assert.equal(error && error.status, 502);
  assert.ok(!deps.log.includes('update'));
});

test('delivered=false при LOG_AUTH_CODES=true (тестовая копия): ошибки нет, хеш записан', async () => {
  const deps = makeDeps({ logCodes: true, sendEmail: async () => ({ delivered: false }) });
  await issueVerificationCode(USER, deps);
  assert.ok(deps.log.includes('update'));
});

test('результат отправки без поля delivered (undefined, null, delivered=true) — успех', async () => {
  for (const result of [undefined, null, { delivered: true }]) {
    const deps = makeDeps({ sendEmail: async () => result });
    await issueVerificationCode(USER, deps);
    assert.ok(deps.log.includes('update'), `результат ${JSON.stringify(result)}`);
  }
});

test('срок 30 минут считается от записи, после отправки: медленный SMTP не укорачивает срок', async () => {
  const deps = makeDeps();
  deps.sendEmail = async () => { deps.advance(45_000); return { delivered: true }; };
  await issueVerificationCode(USER, deps);
  assert.equal(deps.saved.fields.emailVerifyExpires.getTime(), 1_000_000 + 45_000 + TTL);
});

test('сбой записи после успешной отправки: ошибка не маскируется под 502, письмо отправлено один раз', async () => {
  const deps = makeDeps({ updateUser: async () => { throw new Error('база недоступна'); } });
  const error = await issueVerificationCode(USER, deps).then(() => null, (e) => e);
  assert.ok(error);
  assert.notEqual(error.status, 502);
  assert.match(error.message, /база недоступна/);
  assert.equal(deps.log.filter((entry) => entry.startsWith('send:')).length, 1);
});

test('сбой хеширования: письмо не отправляется, запись не делается', async () => {
  const deps = makeDeps({ hashCode: async () => { throw new Error('hash failed'); } });
  await assert.rejects(() => issueVerificationCode(USER, deps), /hash failed/);
  assert.deepEqual(deps.log, []);
});
