// Двухэтапный вход администратора, часть без базы (план 2.3н, кабинет
// администратора, пункт 3): код из приложения-аутентификатора (TOTP, RFC 6238),
// шифрование секрета, резервные коды, токен «код введён».
//
// Работу с базой и маршрутами проверяет scripts/test-admin-mfa.mjs.
//
// Запуск: node --test apps/api/tests/totp.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-totp-0123456789abcdef0123456789';
const totp = await import('../src/totp.js');

// Секрет из приложения B к RFC 6238: ASCII "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('base32: круг туда и обратно', () => {
  const bytes = Buffer.from('12345678901234567890');
  assert.equal(totp.base32Encode(bytes), RFC_SECRET);
  assert.deepEqual(totp.base32Decode(RFC_SECRET), bytes);
});

test('base32: строчные буквы, пробелы и «=» допустимы', () => {
  assert.deepEqual(totp.base32Decode('gezd gnbv GY3TQOJQ GEZDGNBVGY3TQOJQ=='), Buffer.from('12345678901234567890'));
});

test('base32: чужие символы — ошибка', () => {
  assert.throws(() => totp.base32Decode('GEZD!NBV'));
});

test('TOTP: векторы RFC 6238 (SHA-1, 6 цифр)', () => {
  assert.equal(totp.totpCode(RFC_SECRET, 59 * 1000), '287082');
  assert.equal(totp.totpCode(RFC_SECRET, 1111111109 * 1000), '081804');
  assert.equal(totp.totpCode(RFC_SECRET, 1234567890 * 1000), '005924');
});

test('verifyTotp: текущий код принят', () => {
  assert.equal(totp.verifyTotp(RFC_SECRET, '287082', { now: 59 * 1000 }), true);
});

test('verifyTotp: соседние окна (±30 с) приняты, дальше — нет', () => {
  assert.equal(totp.verifyTotp(RFC_SECRET, '287082', { now: 89 * 1000 }), true);
  assert.equal(totp.verifyTotp(RFC_SECRET, '287082', { now: 29 * 1000 }), true);
  assert.equal(totp.verifyTotp(RFC_SECRET, '287082', { now: 119 * 1000 }), false);
});

test('verifyTotp: неверные и кривые коды отклоняются', () => {
  assert.equal(totp.verifyTotp(RFC_SECRET, '000000', { now: 59 * 1000 }), false);
  assert.equal(totp.verifyTotp(RFC_SECRET, '28708', { now: 59 * 1000 }), false);
  assert.equal(totp.verifyTotp(RFC_SECRET, '2870822', { now: 59 * 1000 }), false);
  assert.equal(totp.verifyTotp(RFC_SECRET, 'abcdef', { now: 59 * 1000 }), false);
  assert.equal(totp.verifyTotp(RFC_SECRET, '', { now: 59 * 1000 }), false);
  assert.equal(totp.verifyTotp(RFC_SECRET, undefined, { now: 59 * 1000 }), false);
});

test('verifyTotp: пробелы в коде допустимы (приложения показывают «287 082»)', () => {
  assert.equal(totp.verifyTotp(RFC_SECRET, '287 082', { now: 59 * 1000 }), true);
});

test('generateSecret: 32 символа base32, каждый раз новый', () => {
  const a = totp.generateSecret();
  const b = totp.generateSecret();
  assert.match(a, /^[A-Z2-7]{32}$/);
  assert.notEqual(a, b);
});

test('шифрование секрета: круг, разные записи, подмена ломает расшифровку', () => {
  const secret = totp.generateSecret();
  const one = totp.encryptSecret(secret);
  const two = totp.encryptSecret(secret);
  assert.match(one, /^v1:/);
  assert.notEqual(one, two);
  assert.ok(!one.includes(secret), 'секрет не должен лежать открытым текстом');
  assert.equal(totp.decryptSecret(one), secret);
  const parts = one.split(':');
  parts[3] = Buffer.from('подмена').toString('base64url');
  assert.throws(() => totp.decryptSecret(parts.join(':')));
  assert.throws(() => totp.decryptSecret('мусор'));
});

test('резервные коды: 8 штук, разные, формат XXXXX-XXXXX', () => {
  const codes = totp.generateBackupCodes();
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const code of codes) assert.match(code, /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
});

test('резервный код: хеш не равен коду, ввод без дефиса и в нижнем регистре принят', () => {
  const [code] = totp.generateBackupCodes(1);
  const hash = totp.hashBackupCode(code);
  assert.notEqual(hash, code);
  assert.equal(totp.hashBackupCode(code.replace('-', '').toLowerCase()), hash);
});

test('резервный код одноразовый: после использования его нет в списке', () => {
  const codes = totp.generateBackupCodes(3);
  const hashes = codes.map(totp.hashBackupCode);
  const left = totp.consumeBackupCode(hashes, codes[1]);
  assert.deepEqual(left, [hashes[0], hashes[2]]);
  assert.equal(totp.consumeBackupCode(left, codes[1]), null);
  assert.equal(totp.consumeBackupCode(hashes, 'AAAAA-AAAAA'), null);
});

test('otpauth: адрес для приложения-аутентификатора', () => {
  const uri = totp.otpauthUri({ secret: RFC_SECRET, account: 'admin@example.com' });
  assert.equal(uri, `otpauth://totp/GAMLB:admin%40example.com?secret=${RFC_SECRET}&issuer=GAMLB&algorithm=SHA1&digits=6&period=30`);
});

test('токен «код введён»: подходит только своему пользователю и своей версии сессии', () => {
  const user = { id: 'u1', sessionVersion: 2 };
  const token = totp.signMfaToken(user);
  assert.equal(totp.isMfaTokenValid(token, user), true);
  assert.equal(totp.isMfaTokenValid(token, { id: 'u2', sessionVersion: 2 }), false);
  assert.equal(totp.isMfaTokenValid(token, { id: 'u1', sessionVersion: 3 }), false, 'отзыв сессий отзывает и «код введён»');
  assert.equal(totp.isMfaTokenValid(token + 'x', user), false);
  assert.equal(totp.isMfaTokenValid(undefined, user), false);
  assert.equal(totp.isMfaTokenValid('мусор', user), false);
});

test('токен «код введён» не годится как токен сессии', async () => {
  const { verifySession } = await import('../src/auth.js');
  assert.throws(() => verifySession(totp.signMfaToken({ id: 'u1', sessionVersion: 0 })));
});

// ── Подключение в server.js (разбор текста, как в mount-auth.test.mjs) ──

const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('server.js: зона администратора закрыта проверкой кода', () => {
  // Между проверкой администратора и кодом — список разрешённых IP (D50, 17.10.2026).
  assert.match(server, /app\.use\('\/api\/admin', requireUser, requireAdmin, requireAllowedIp\(\), requireAdminMfa, adminRouter\)/);
  assert.match(server, /app\.use\('\/api\/grandma-ref', requireUser, requireAdmin, requireAdminMfa, grandmaRefRouter\)/);
});

test('server.js: маршруты кода смонтированы за входом и с ограничением попыток', () => {
  // Ограничитель — после requireUser и с ключом по id пользователя: за прокси IP общий,
  // и по IP десять неудач любого вошедшего пользователя блокировали ввод кода всем администраторам.
  assert.match(server, /app\.use\('\/api\/auth\/totp', requireUser, totpFailLimiter, adminMfaRouter\)/);
  assert.doesNotMatch(server, /app\.use\('\/api\/auth\/totp', rateLimit\(/, 'ограничитель кода снова стоит до requireUser');
  const limiter = server.match(/const totpFailLimiter = rateLimit\(\{[\s\S]*?\n\}\);/);
  assert.ok(limiter, 'totpFailLimiter не объявлен на уровне модуля');
  assert.match(limiter[0], /windowMs: 15 \* 60 \* 1000/);
  assert.match(limiter[0], /limit: 10\b/);
  assert.match(limiter[0], /skipSuccessfulRequests: true/);
  assert.match(limiter[0], /skip: req => req\.method === 'GET'/);
  assert.match(limiter[0], /keyGenerator: \(req\) => req\.user\.id/, 'ключ ограничителя кода не id пользователя');
});
