// Смена адреса электронной почты с подтверждением (владелец 18.10.2026, миграция 032): вошедший пользователь
// с паролем вводит новый адрес и текущий пароль, код приходит на НОВЫЙ адрес, почта меняется только после
// кода; остальные сессии отзываются, текущая перевыдаётся без записи «входа»; письма-уведомления на старый
// адрес. Без базы: чистые правила — поведением, маршруты, SQL и письма — по тексту исходников; поведение
// на данных проверяет scripts/test-email-change.mjs (нужна копия БД и отдельное разрешение владельца).
// Запуск: node --test apps/api/tests/email-change.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const migration = () => readFileSync(new URL('../data/migrations/032_email_change_requests.sql', import.meta.url), 'utf8');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();
const rules = () => import('../src/emailChange.js');

function routeBody(source, header) {
  const start = source.indexOf(header);
  assert.ok(start >= 0, 'нет маршрута ' + header);
  const end = source.indexOf('\napp.', start + header.length);
  return source.slice(start, end < 0 ? undefined : end);
}

test('миграция 032 только добавляет таблицу запросов смены адреса', () => {
  const sql = code(migration());
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|\binsert\b/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(create table if not exists email_change_requests|create (unique )?index if not exists)/, statement.slice(0, 60));
  }
  assert.match(sql, /user_id\s+uuid not null references users\(id\) on delete cascade/);
  assert.match(sql, /attempts\s+integer not null default 0 check \(attempts >= 0\)/);
  assert.match(sql, /create unique index if not exists \w+ on email_change_requests \(user_id\) where used_at is null/);
  assert.doesNotMatch(migration(), /\r/, 'окончания строк LF');
});

test('нормализация нового адреса: регистр, пробелы, предел 254 знака', async () => {
  const { normalizeNewEmail, isSameEmail } = await rules();
  assert.equal(normalizeNewEmail('  Neu@Example.DE '), 'neu@example.de');
  assert.equal(normalizeNewEmail(''), null);
  assert.equal(normalizeNewEmail(null), null);
  assert.equal(normalizeNewEmail('a'.repeat(243) + '@example.de'), 'a'.repeat(243) + '@example.de'); // ровно 254
  assert.equal(normalizeNewEmail('a'.repeat(244) + '@example.de'), null); // 255
  assert.equal(isSameEmail('Max@Example.de', ' max@example.DE '), true);
  assert.equal(isSameEmail('max@example.de', 'neu@example.de'), false);
  assert.equal(isSameEmail('', ''), false);
});

test('можно ли начать смену: нужен пароль; администратор только по ADMIN_EMAIL заблокирован', async () => {
  const { canStartEmailChange } = await rules();
  assert.deepEqual(canStartEmailChange({ email: 'a@x.de', passwordHash: null, role: 'user' }, ''), { ok: false, status: 400, error: 'PASSWORD_NOT_SET' });
  assert.deepEqual(canStartEmailChange(null, ''), { ok: false, status: 400, error: 'PASSWORD_NOT_SET' });
  assert.deepEqual(canStartEmailChange({ email: 'a@x.de', passwordHash: 'h', role: 'user' }, 'boss@x.de'), { ok: true });
  assert.deepEqual(canStartEmailChange({ email: 'Boss@x.de', passwordHash: 'h', role: 'user' }, 'boss@X.de'), { ok: false, status: 403, error: 'ADMIN_EMAIL_LOCKED' });
  assert.deepEqual(canStartEmailChange({ email: 'boss@x.de', passwordHash: 'h', role: 'admin' }, 'boss@x.de'), { ok: true }, 'роль admin права не теряет');
  assert.deepEqual(canStartEmailChange({ email: 'boss@x.de', passwordHash: 'h', role: 'user' }, undefined), { ok: true });
});

test('адрес в письме-уведомлении маскируется', async () => {
  const { maskEmail } = await rules();
  assert.equal(maskEmail('anna.meier@example.de'), 'a***@example.de');
  assert.equal(maskEmail('x@y.de'), 'x***@y.de');
  assert.equal(maskEmail('без-собаки'), '***');
  assert.equal(maskEmail(undefined), '***');
});

test('запрос смены: пароль проверяется до занятости адреса, код уходит на новый, уведомление — на старый', () => {
  const server = read('server.js');
  assert.match(server, /app\.post\('\/api\/auth\/email-change\/request', requireUser, emailChangeMailLimiter,/);
  const body = routeBody(server, "app.post('/api/auth/email-change/request'");
  const order = ['canStartEmailChange(', 'verifyPassword(', 'isSameEmail(', 'findUserByEmail(', 'createEmailChangeRequest(', 'sendEmailChangeCodeEmail(', 'sendEmailChangeNoticeEmail('];
  let last = -1;
  for (const marker of order) {
    const at = body.indexOf(marker);
    assert.ok(at > last, 'нет или не в порядке: ' + marker);
    last = at;
  }
  assert.match(body, /EMAIL_ALREADY_EXISTS/);
  assert.match(body, /status\(403\)\.json\(\{ error: 'INVALID_PASSWORD' \}\)/, 'неверный пароль — 403: на 401 клиентская обёртка уводит со страницы как при истёкшей сессии');
  assert.doesNotMatch(body, /updateUser\(/, 'адрес не меняется до кода');
});

test('подтверждение: счётчик попыток до сверки кода, адрес меняется атомарно, сессия перевыдаётся без записи входа', () => {
  const server = read('server.js');
  assert.match(server, /app\.post\('\/api\/auth\/email-change\/confirm', requireUser,/);
  const body = routeBody(server, "app.post('/api/auth/email-change/confirm'");
  assert.ok(body.indexOf('consumeEmailChangeAttempt(') < body.indexOf('verifyCode('), 'попытка считается до сравнения кода');
  assert.ok(body.indexOf('verifyCode(') < body.indexOf('confirmEmailChange('));
  assert.match(body, /INVALID_OR_EXPIRED_CODE/);
  assert.match(body, /EMAIL_ALREADY_EXISTS/);
  assert.match(body, /res\.cookie\(cookieName, issueSession\(/);
  assert.doesNotMatch(body, /setSession\(|recordLogin|touchLastLogin/, 'смена почты — не вход: журнал входов не пишется');
  assert.match(body, /sendEmailChangeNoticeEmail\(/);
});

test('лимиты: письма — по пользователю и только за вошедшим; ошибки пароля тоже считаются', () => {
  const server = read('server.js');
  const limiter = server.slice(server.indexOf('const emailChangeMailLimiter'), server.indexOf('const emailChangeMailLimiter') + 500);
  assert.match(limiter, /keyGenerator: \(req\) => req\.user\.id/);
  assert.match(limiter, /limit: 5/);
  assert.match(limiter, /TOO_MANY_EMAIL_REQUESTS/);
  assert.match(server, /const emailChangeFailLimiter = rateLimit\(\{[\s\S]*?keyGenerator: \(req\) => req\.user\.id[\s\S]*?skipSuccessfulRequests: true/, 'ошибки пароля и кода считаются на пользователя');
});

test('хранилище: атомарный счётчик попыток, смена адреса в транзакции, закрытие кодов сброса пароля', () => {
  const store = read('store.js');
  assert.match(store, /export async function createEmailChangeRequest\(/);
  assert.match(store, /export async function consumeEmailChangeAttempt\(/);
  assert.match(store, /export async function confirmEmailChange\(/);
  assert.match(store, /attempts = attempts \+ 1/);
  assert.match(store, /attempts < \$\d/);
  assert.match(store, /expires_at > now\(\)/);
  assert.match(store, /session_version = session_version \+ 1/);
  assert.match(store, /update password_resets set used_at = now\(\) where user_id/);
  assert.match(store, /23505/);
  // регрессия: email не в общем списке изменяемых колонок (иначе вход через Google начнёт перезаписывать адрес)
  const patchable = store.slice(store.indexOf('const PATCHABLE_COLUMNS'), store.indexOf('};', store.indexOf('const PATCHABLE_COLUMNS')));
  assert.doesNotMatch(patchable, /\bemail\s*:/);
});

test('письма: код на новый адрес и уведомление на старый (запрошено / изменено)', () => {
  const mailer = read('mailer.js');
  assert.match(mailer, /export async function sendEmailChangeCodeEmail\(/);
  assert.match(mailer, /export async function sendEmailChangeNoticeEmail\(/);
  assert.match(mailer, /maskEmail/);
});
