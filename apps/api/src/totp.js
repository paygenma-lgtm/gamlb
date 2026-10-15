// Двухэтапный вход администратора (план 2.3н): одноразовые коды из
// приложения-аутентификатора (TOTP, RFC 6238), резервные коды и токен
// «код введён». Без новых зависимостей: только node:crypto и jsonwebtoken.
//
// Секрет пользователя хранится зашифрованным (AES-256-GCM). Ключ шифрования
// берётся из TOTP_ENCRYPTION_KEY, а если переменная не задана — выводится из
// JWT_SECRET (как ключ подписи CSRF в csrf.js: один секрет не используется
// напрямую для двух целей). Смена ключа делает сохранённые секреты
// нечитаемыми — тогда администратор настраивает вход заново.

import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;
const SECRET_BYTES = 20;
const BACKUP_CODE_COUNT = 8;
const MFA_TOKEN_TTL = '12h';
const MFA_AUDIENCE = 'gamlb-mfa';
const ISSUER = 'GAMLB';

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const index = BASE32.indexOf(ch);
    if (index < 0) throw new Error('INVALID_BASE32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateSecret() {
  return base32Encode(crypto.randomBytes(SECRET_BYTES));
}

function hotp(key, counter) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(message).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** Код TOTP на момент now (миллисекунды). */
export function totpCode(secret, now = Date.now()) {
  return hotp(base32Decode(secret), Math.floor(now / 1000 / STEP_SECONDS));
}

/**
 * Проверка кода с допуском ±1 окно (30 секунд) на расхождение часов.
 * Сравнение за постоянное время.
 */
export function verifyTotp(secret, code, { now = Date.now(), window = 1 } = {}) {
  const normalized = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const key = base32Decode(secret);
  const counter = Math.floor(now / 1000 / STEP_SECONDS);
  const given = Buffer.from(normalized);
  let ok = false;
  for (let offset = -window; offset <= window; offset++) {
    if (counter + offset < 0) continue;
    const expected = Buffer.from(hotp(key, counter + offset));
    if (crypto.timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

export function otpauthUri({ secret, account, issuer = ISSUER }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

// ── Шифрование секрета ──

function derivedKey(info) {
  const source = process.env.TOTP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!source || source.length < 32) {
    throw new Error('TOTP_ENCRYPTION_KEY or JWT_SECRET must be set and contain at least 32 characters');
  }
  return Buffer.from(crypto.hkdfSync('sha256', source, '', info, 32));
}

/** Формат записи: v1:<iv>:<тег>:<шифртекст>, части в base64url. */
export function encryptSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey('gamlb-totp-secret-v1'), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join(':');
}

export function decryptSecret(stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('INVALID_ENCRYPTED_SECRET');
  const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey('gamlb-totp-secret-v1'), Buffer.from(parts[1], 'base64url'));
  decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
}

// ── Резервные коды ──
// Хранятся только хеши (SHA-256), как пароли. Код из 50 бит случайности; от
// перебора защищает ограничитель попыток на маршруте проверки.

export function generateBackupCodes(count = BACKUP_CODE_COUNT) {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

export function hashBackupCode(code) {
  const normalized = String(code ?? '').replace(/[\s-]/g, '').toUpperCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/** Список хешей без использованного кода или null, если кода в списке нет. */
export function consumeBackupCode(hashes, code) {
  const wanted = Buffer.from(hashBackupCode(code));
  let foundAt = -1;
  hashes.forEach((hash, index) => {
    const candidate = Buffer.from(String(hash));
    if (candidate.length === wanted.length && crypto.timingSafeEqual(candidate, wanted)) foundAt = index;
  });
  if (foundAt < 0) return null;
  return hashes.filter((_, index) => index !== foundAt);
}

// ── Токен «код введён» ──
// Отдельная кука со своим ключом и аудиторией: как токен сессии не принимается.
// Привязан к пользователю и номеру версии сессии, поэтому отзыв сессий
// (план 1.9) отзывает и его.

export function signMfaToken(user) {
  return jwt.sign(
    { sub: user.id, sv: user.sessionVersion ?? 0, mfa: true },
    derivedKey('gamlb-mfa-token-v1'),
    { algorithm: 'HS256', expiresIn: MFA_TOKEN_TTL, issuer: 'gamlb-api', audience: MFA_AUDIENCE }
  );
}

export function isMfaTokenValid(token, user) {
  if (typeof token !== 'string' || !token) return false;
  try {
    const claims = jwt.verify(token, derivedKey('gamlb-mfa-token-v1'), {
      algorithms: ['HS256'],
      issuer: 'gamlb-api',
      audience: MFA_AUDIENCE
    });
    return claims.mfa === true && claims.sub === user.id && (claims.sv ?? 0) === (user.sessionVersion ?? 0);
  } catch {
    return false;
  }
}
