import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { hashInWorker, compareInWorker } from './bcryptPool.js';

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || 'postmessage'
);

// Решение владельца D2 (DECISIONS.md, 27.11.2026): cost снижен с 12 до 10 для новых
// хешей паролей. Старые хеши cost 12 продолжают приниматься verifyPassword — cost
// записан в самом хеше bcrypt, compare не зависит от того, каким cost хеш создан.
export const PASSWORD_BCRYPT_COST = 10;

export async function hashPassword(password) {
  return hashInWorker(password, PASSWORD_BCRYPT_COST);
}

export async function verifyPassword(password, hash) {
  return compareInWorker(password, hash);
}

// true — хеш сделан с другим cost, чем текущий целевой: верный пароль стоит
// пересчитать текущим cost при следующем успешном входе (store.js, server.js).
export function needsRehash(hash) {
  if (!hash) return false;
  const match = /^\$2[aby]\$(\d{2})\$/.exec(hash);
  if (!match) return false;
  return Number(match[1]) !== PASSWORD_BCRYPT_COST;
}

export function issueSession(user) {
  return jwt.sign(
    // sv — номер версии сессии: его увеличение отзывает все выданные токены.
    { sub: user.id, email: user.email, name: user.name, sv: user.sessionVersion ?? 0 },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '7d', issuer: 'gamlb-api', audience: 'gamlb-web' }
  );
}

export function verifySession(token) {
  // Явно закрепляем допустимый алгоритм: без этого jwt.verify доверяет
  // алгоритму, указанному в самом токене, что в общем случае — риск
  // (alg-confusion). Здесь используется только симметричный секрет,
  // но явная проверка — это защита на будущее (defense in depth).
  return jwt.verify(token, process.env.JWT_SECRET, {
    algorithms: ['HS256'],
    issuer: 'gamlb-api',
    audience: 'gamlb-web'
  });
}

/**
 * Действует ли сессия: номер в токене равен номеру пользователя. Токен без sv
 * выдан до появления отзыва и считается версией 0.
 */
export function isSessionCurrent(claims, user) {
  return (claims?.sv ?? 0) === (user?.sessionVersion ?? 0);
}

export async function exchangeGoogleCode(code) {
  const { tokens } = await googleClient.getToken(code);
  if (!tokens.id_token) throw new Error('Google did not return an ID token');
  return verifyGoogleCredential(tokens.id_token);
}

export async function verifyGoogleCredential(credential) {
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: process.env.GOOGLE_CLIENT_ID
  });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new Error('Google account is not verified');
  }
  return {
    provider: 'google',
    providerId: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email
    // Картинка Google-профиля как аватар не используется: фотографию человек
    // загружает сам в кабинете и сам управляет её видимостью.
  };
}

// ── Короткие цифровые коды (подтверждение email, сброс пароля) ──
// Генерируются криптографически стойким генератором случайных чисел,
// хранятся только в виде bcrypt-хеша (как пароли) — сам код нигде,
// кроме письма пользователю, не сохраняется в открытом виде.

export function generateNumericCode(length = 6) {
  const max = 10 ** length;
  const n = crypto.randomInt(0, max);
  return String(n).padStart(length, '0');
}

export async function hashCode(code) {
  return hashInWorker(code, 10);
}

export async function verifyCode(code, hash) {
  if (!hash) return false;
  return compareInWorker(code, hash);
}
