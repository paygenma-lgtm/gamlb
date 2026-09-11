import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || 'postmessage'
);

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function issueSession(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name },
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
  return bcrypt.hash(code, 10);
}

export async function verifyCode(code, hash) {
  if (!hash) return false;
  return bcrypt.compare(code, hash);
}
