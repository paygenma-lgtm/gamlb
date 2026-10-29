// Регистрация с паролем (registration.js): сбой письма, повтор неподтверждённого
// адреса, гонка. Зависимости подставные: база и почта не нужны.
//
// Запуск: node --test apps/api/tests/registration.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { registerAccount, emailSendFailed, ensureDelivered } = await import('../src/registration.js');

const DATA = { lastName: 'Мартенс', firstName: 'Йоган', email: 'New@Example.test', password: 'secret-pass-1' };

function makeDeps(overrides = {}) {
  const calls = { created: [], sent: [], hashed: [], plan: [] };
  const deps = {
    calls,
    findUserByEmail: async () => null,
    createUser: async (input) => { calls.created.push(input); return { id: 'u1', email: input.email, emailVerified: false }; },
    hashPassword: async (password) => { calls.hashed.push(password); return `hash(${password})`; },
    assignFreePlan: async (user) => { calls.plan.push(user.id); return { name: 'Free' }; },
    issueEmailVerification: async (user) => { calls.sent.push(user.id); },
    ...overrides
  };
  return deps;
}

test('новый адрес: аккаунт создан, код отправлен, адрес в нижнем регистре, тариф Free выдан', async () => {
  const deps = makeDeps();
  const result = await registerAccount(DATA, deps);
  assert.equal(result.status, 201);
  assert.deepEqual(
    { verificationRequired: result.body.verificationRequired, emailSent: result.body.emailSent, email: result.body.email },
    { verificationRequired: true, emailSent: true, email: 'new@example.test' }
  );
  assert.equal(deps.calls.created.length, 1);
  assert.equal(deps.calls.created[0].emailVerified, false);
  assert.equal(deps.calls.created[0].passwordHash, 'hash(secret-pass-1)');
  assert.deepEqual(deps.calls.sent, ['u1']);
  assert.deepEqual(deps.calls.plan, ['u1']);
});

test('письмо не ушло: аккаунт остаётся, ответ 201 с emailSent=false, а не 500', async () => {
  const deps = makeDeps({ issueEmailVerification: async () => { throw emailSendFailed(); } });
  const result = await registerAccount(DATA, deps);
  assert.equal(result.status, 201);
  assert.equal(result.body.emailSent, false);
  assert.equal(result.body.verificationRequired, true);
  assert.equal(deps.calls.created.length, 1, 'аккаунт не удаляется');
});

test('прочие ошибки отправки не маскируются под «письмо не ушло»', async () => {
  const deps = makeDeps({ issueEmailVerification: async () => { throw new Error('база недоступна'); } });
  await assert.rejects(() => registerAccount(DATA, deps), /база недоступна/);
});

test('любой существующий адрес — «уже зарегистрирован»: ничего не создаётся, не хешируется и не отправляется', async () => {
  // Подтверждённый, неподтверждённый с паролем (сценарий захвата: чужой адрес, пароль злоумышленника)
  // и аккаунт без пароля (Google): ответ один и ничего не меняется.
  for (const existing of [
    { id: 'u2', emailVerified: true, passwordHash: 'h' },
    { id: 'u9', emailVerified: false, passwordHash: 'attacker-hash' },
    { id: 'u3', emailVerified: false, passwordHash: null }
  ]) {
    const deps = makeDeps({ findUserByEmail: async () => existing });
    const result = await registerAccount({ ...DATA, password: 'another-password' }, deps);
    assert.equal(result.status, 409);
    assert.equal(result.body.error, 'EMAIL_ALREADY_EXISTS');
    assert.equal(deps.calls.created.length, 0, 'второй аккаунт не создаётся');
    assert.equal(deps.calls.hashed.length, 0, 'присланный пароль не хешируется и нигде не сохраняется');
    assert.equal(deps.calls.sent.length, 0, 'код на чужой адрес не отправляется');
    assert.equal(deps.calls.plan.length, 0);
  }
});

test('одновременная регистрация одного адреса (нарушение уникальности 23505) — 409, а не 500', async () => {
  const deps = makeDeps({ createUser: async () => { throw Object.assign(new Error('duplicate'), { code: '23505' }); } });
  const result = await registerAccount(DATA, deps);
  assert.equal(result.status, 409);
  assert.equal(result.body.error, 'EMAIL_ALREADY_EXISTS');
  assert.equal(deps.calls.sent.length, 0);
});

test('другая ошибка создания пользователя пробрасывается', async () => {
  const deps = makeDeps({ createUser: async () => { throw Object.assign(new Error('сбой базы'), { code: '08006' }); } });
  await assert.rejects(() => registerAccount(DATA, deps), /сбой базы/);
});

test('ensureDelivered: delivered=false без LOG_AUTH_CODES — сбой отправки; с ним (тестовая копия) и при успехе — нет', () => {
  assert.throws(() => ensureDelivered({ delivered: false }, false), (error) => error.status === 502);
  assert.doesNotThrow(() => ensureDelivered({ delivered: false }, true));
  assert.doesNotThrow(() => ensureDelivered({ delivered: true }, false));
  assert.doesNotThrow(() => ensureDelivered(undefined, false));
});

test('emailSendFailed: статус 502 и код EMAIL_SEND_FAILED', () => {
  const error = emailSendFailed();
  assert.equal(error.status, 502);
  assert.equal(error.message, 'EMAIL_SEND_FAILED');
});
