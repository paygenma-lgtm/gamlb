import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  hashPassword,
  verifyPassword,
  needsRehash,
  issueSession,
  verifySession,
  isSessionCurrent,
  verifyGoogleCredential,
  exchangeGoogleCode,
  generateNumericCode,
  hashCode,
  verifyCode
} from './auth.js';
import {
  findUserByEmail,
  findUserByGoogleId,
  findUserById,
  createUser,
  updateUser,
  publicUser,
  getUserPlan,
  assignPlanToUser,
  getPlanByName,
  createPasswordReset,
  findActivePasswordResets,
  claimPasswordReset,
  closeActivePasswordResets,
  bumpSessionVersion,
  createEmailChangeRequest,
  consumeEmailChangeAttempt,
  closeEmailChangeRequest,
  confirmEmailChange
} from './store.js';
import { sendVerificationEmail, sendPasswordResetEmail, sendEmailChangeCodeEmail, sendEmailChangeNoticeEmail } from './mailer.js';
import { EMAIL_CHANGE_MAX_ATTEMPTS, canStartEmailChange, isSameEmail } from './emailChange.js';
import { getDb } from './db.js';
import { getDeletionPreview, deleteAccount } from './account.js';
import genealogyRouter from './genealogy.js';
import messagesRouter from './messages.js';
import backupRouter from './backup.js';
import archiveCatalogRouter from './archive-catalog.js';
import userAvatarRouter from './user-avatar.js';
import profilesRouter from './profiles.js';
import joinRequestsRouter from './joinRequests.js';
import dnaRouter from './dna.js';
import dnaToolsRouter from './dnaTools.js';
import plansRouter from './plans.js';
import adminRouter, { requireAdmin, isAdminUser } from './admin.js';
import { recordLogin, recordLoginFailure, startLoginRetention, touchLastLogin } from './adminActivity.js';
import { startGeoIp } from './geoip.js';
import { requireAllowedIp } from './adminIpAllowlist.js';
import { isPgInputError } from './pgErrors.js';
import { createAdminMfa } from './adminMfa.js';
import searchRouter from './search.js';
import grandmaRefRouter from './grandmaRef.js';
import { searchRefreshAfterChanges, refreshSearchIndexOnStart } from './searchRefresh.js';
import homeRouter from './home.js';
import treeToolsRouter from './treeTools.js';
import ydnaRouter from './ydna.js';
import { status as migrationStatus } from './migrator.js';
import { csrfProtection, csrfTokenHandler, parseAllowedOrigins } from './csrf.js';
import { MODULE_REGISTRY } from './moduleRegistry.js';
import { mountAuthLimiters } from './authLimits.js';
import { registerAccount, issueVerificationCode } from './registration.js';
import { TRUST_PROXY_HOPS } from './trustProxy.js';
import { createReadyHandler } from './readiness.js';
import { shutdownServer } from './gracefulShutdown.js';

const app = express();
app.set('trust proxy', TRUST_PROXY_HOPS);
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const cookieName = process.env.COOKIE_NAME || 'gamlb_session';
const { router: adminMfaRouter, requireAdminMfa } = createAdminMfa({ cookieName, isProduction });
// FRONTEND_ORIGIN — один адрес сайта или несколько через запятую.
const allowedOrigins = parseAllowedOrigins(process.env.FRONTEND_ORIGIN, `http://localhost:${port}`);

const EMAIL_VERIFY_TTL_MS = 30 * 60 * 1000;   // 30 минут
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 минут

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set and contain at least 32 characters');
}
if (!process.env.GOOGLE_CLIENT_ID) {
  throw new Error('GOOGLE_CLIENT_ID must be set');
}
if (isProduction && !String(process.env.ADMIN_EMAIL || '').trim()) {
  console.warn('ADMIN_EMAIL is not configured; admin access requires a user with role=admin');
}

app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
// Ответы API не кэшируются: почти каждый из них содержит данные конкретного
// человека — профиль, древо, документы, ДНК. Без этого заголовка браузер
// вправе оставить их у себя и показать после выхода, а промежуточный прокси —
// отдать следующему запросившему.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
// CSRF: проверка идёт до маршрутов, после cookieParser (нужны куки) и после
// express.json (нужно тело). GET/HEAD/OPTIONS пропускаются, включая выдачу
// самого токена. Ограничитель частоты стоит после — незачем тратить его квоту
// на запросы, отбитые по происхождению.
app.get('/api/csrf-token', csrfTokenHandler({ secure: isProduction }));
app.use(csrfProtection({ allowedOrigins, secure: isProduction }));

// Ограничители регистрации, входа и писем с кодами — authLimits.js. Письма на
// чужой ящик ограничены по адресу почты: без этого любой, зная адрес, завалил бы
// его письмами, а SendGrid счёл бы это рассылкой спама и закрыл отправку сайту.
mountAuthLimiters(app);

// Смена адреса почты (за вошедшим): письма — не больше 5 в час на пользователя (считаются только удавшиеся запросы),
// ошибки (неверный пароль, неверный код) — не больше 10 за 15 минут на пользователя. Ограничители стоят после
// requireUser, поэтому ключ — id пользователя, а не IP (счётчик следует за человеком, а не за адресом).
const emailChangeMailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => req.user.id,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'TOO_MANY_EMAIL_REQUESTS' }
});
const emailChangeFailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user.id,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'TOO_MANY_ATTEMPTS' }
});
// Ввод кода второго фактора (adminMfaRouter): 10 неудач за 15 минут на пользователя, GET не считается.
// Стоит после requireUser, ключ — id пользователя: до исправления trust proxy (trustProxy.js) IP за прокси
// был общим, и по IP неудачи любого вошедшего пользователя расходовали бы лимит всех администраторов.
const totpFailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  skip: req => req.method === 'GET',
  keyGenerator: (req) => req.user.id
});
const nameField = z.string().trim().min(1).max(100);

// Отчество из регистрации аккаунта убрано: у владельца учётной записи
// достаточно фамилии и имени. К отчествам персон в древе (person_names)
// это отношения не имеет — там оно остаётся как было.
// Тариф здесь тоже не принимается: все новые аккаунты получают единый
// базовый уровень доступа, подписка выбирается позже в кабинете.
const registerSchema = z.object({
  lastName: nameField,
  firstName: nameField,
  // Адрес больше не обязателен: в регистрации его не спрашивают, а для
  // подписки он запрашивается отдельно.
  address: z.string().trim().max(300).optional(),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});
// mode: 'login' — вход с панели «Войти»: неизвестной почте аккаунт не создаётся.
const googleSchema = z.object({
  credential: z.string().min(20),
  mode: z.literal('login').optional()
});
const googleCodeSchema = z.object({ code: z.string().min(20) });
const verifyEmailSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().trim().length(6)
});
const resendVerificationSchema = z.object({ email: z.string().trim().email().max(254) });
const forgotPasswordSchema = z.object({ email: z.string().trim().email().max(254) });
const emailChangeRequestSchema = z.object({
  newEmail: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128)
});
const emailChangeConfirmSchema = z.object({ code: z.string().trim().length(6) });
const resetPasswordSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().trim().length(6),
  newPassword: z.string().min(8).max(128)
});

const sessionCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/'
};

function setSession(res, user, req, method) {
  res.cookie(cookieName, issueSession(user), sessionCookieOptions);
  // Время входа и запись входа с IP и страной для панели администратора (D50);
  // вход не ждёт записи.
  touchLastLogin(user.id);
  recordLogin({ userId: user.id, method, ip: req.ip });
}

function clearSession(res) {
  res.clearCookie(cookieName, { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/' });
}

// Порядок «письмо, затем запись хеша» — в issueVerificationCode (registration.js).
function issueEmailVerification(user) {
  return issueVerificationCode(user, {
    generateCode: () => generateNumericCode(6),
    hashCode,
    sendEmail: sendVerificationEmail,
    updateUser,
    now: () => Date.now(),
    logCodes: process.env.LOG_AUTH_CODES === 'true',
    ttlMs: EMAIL_VERIFY_TTL_MS
  });
}

async function assignFreePlan(user) {
  try {
    const freePlan = await getPlanByName('Free');
    return freePlan ? await assignPlanToUser(user.id, freePlan.id) : null;
  } catch (planError) {
    console.error('Failed to assign plan:', planError.message);
    return null;
  }
}

async function requireUser(req, res, next) {
  try {
    const token = req.cookies[cookieName];
    if (!token) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    const claims = verifySession(token);
    const user = await findUserById(claims.sub);
    if (!user) return res.status(401).json({ error: 'SESSION_USER_NOT_FOUND' });
    if ((user.status || 'active') === 'blocked') return res.status(403).json({ error: 'ACCOUNT_BLOCKED' });
    // Отозванная сессия (сброс пароля, «выйти везде», принудительный выход).
    if (!isSessionCurrent(claims, user)) return res.status(401).json({ error: 'SESSION_REVOKED' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'INVALID_SESSION' });
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/ready', createReadyHandler({ ping: () => getDb().query('select 1') }));

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    // Логика — registration.js: повтор неподтверждённого адреса заново шлёт код,
    // сбой письма не превращается в 500. Единый уровень доступа (тариф Free)
    // выдаётся всем новым аккаунтам, выбор тарифа с клиента не принимается.
    const result = await registerAccount(data, {
      findUserByEmail,
      createUser,
      hashPassword,
      assignFreePlan,
      issueEmailVerification
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

app.post('/api/auth/verify-email', async (req, res, next) => {
  try {
    const data = verifyEmailSchema.parse(req.body);
    const user = await findUserByEmail(data.email.toLowerCase());
    // Один ответ для неизвестного адреса и неверного кода: иначе по тексту ошибки видно, есть ли аккаунт.
    if (!user) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });
    // Подтверждённая почта: код уже стёрт, сессию здесь не выдаём — иначе
    // вход в чужой аккаунт по одному e-mail (аудит 01.10.2026, п. 1).
    if (user.emailVerified) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });
    const notExpired = user.emailVerifyExpires && new Date(user.emailVerifyExpires) > new Date();
    const codeOk = notExpired && await verifyCode(data.code, user.emailVerifyCodeHash);
    if (!codeOk) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });

    const updated = await updateUser(user.id, {
      emailVerified: true,
      emailVerifyCodeHash: null,
      emailVerifyExpires: null
    });
    const userPlan = await getUserPlan(updated.id);
    setSession(res, updated, req, 'email_verified');
    return res.json({ user: publicUser(updated), plan: userPlan || null });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

app.post('/api/auth/resend-verification', async (req, res, next) => {
  try {
    const data = resendVerificationSchema.parse(req.body);
    const user = await findUserByEmail(data.email.toLowerCase());
    // Не раскрываем, существует ли аккаунт — единый ответ в любом случае.
    if (user && !user.emailVerified) {
      await issueEmailVerification(user);
    }
    return res.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

// Смена адреса электронной почты с подтверждением (миграция 032). Шаг 1: вошедший пользователь с паролем вводит
// новый адрес и текущий пароль; код уходит на НОВЫЙ адрес, на старый — уведомление. Адрес в users не меняется.
// Порядок проверок: пароль раньше занятости адреса, чтобы без пароля нельзя было узнавать, какие адреса заняты.
app.post('/api/auth/email-change/request', requireUser, emailChangeMailLimiter, emailChangeFailLimiter, async (req, res, next) => {
  try {
    const data = emailChangeRequestSchema.parse(req.body);
    const start = canStartEmailChange(req.user, process.env.ADMIN_EMAIL);
    if (!start.ok) return res.status(start.status).json({ error: start.error });
    // 403, а не 401: клиентская обёртка apiFetch на любой 401 считает сессию истёкшей и уводит со страницы.
    if (!(await verifyPassword(data.password, req.user.passwordHash))) {
      return res.status(403).json({ error: 'INVALID_PASSWORD' });
    }
    if (isSameEmail(req.user.email, data.newEmail)) return res.status(400).json({ error: 'SAME_EMAIL' });
    if (await findUserByEmail(data.newEmail)) return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });

    const code = generateNumericCode(6);
    const request = await createEmailChangeRequest(req.user.id, data.newEmail, await hashCode(code));
    try {
      await sendEmailChangeCodeEmail(data.newEmail, code);
    } catch (error) {
      await closeEmailChangeRequest(request.id);
      throw error;
    }
    // Уведомление на старый адрес не должно ломать запрос: ошибка отправки только пишется в лог.
    sendEmailChangeNoticeEmail(req.user.email, { kind: 'requested', newEmail: data.newEmail })
      .catch((error) => console.error('[email-change] уведомление на старый адрес не отправлено:', error.message));
    res.json({ ok: true, expiresAt: request.expiresAt });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

// Шаг 2: код с нового адреса. Попытка засчитывается ДО сравнения (после EMAIL_CHANGE_MAX_ATTEMPTS неверных запрос
// закрывается). Успех: адрес меняется, остальные сессии отзываются, текущая перевыдаётся тем же способом, что
// и при входе, но БЕЗ записи входа (это не вход); уведомление уходит на старый адрес.
app.post('/api/auth/email-change/confirm', requireUser, emailChangeFailLimiter, async (req, res, next) => {
  try {
    const data = emailChangeConfirmSchema.parse(req.body);
    const pending = await consumeEmailChangeAttempt(req.user.id, EMAIL_CHANGE_MAX_ATTEMPTS);
    if (!pending) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });
    if (!(await verifyCode(data.code, pending.codeHash))) {
      if (pending.attempts >= EMAIL_CHANGE_MAX_ATTEMPTS) await closeEmailChangeRequest(pending.id);
      return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });
    }

    const oldEmail = req.user.email;
    let updated;
    try {
      updated = await confirmEmailChange({ requestId: pending.id, userId: req.user.id, newEmail: pending.newEmail });
    } catch (error) {
      if (error && error.code === 'EMAIL_ALREADY_EXISTS') {
        await closeEmailChangeRequest(pending.id);
        return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
      }
      throw error;
    }
    if (!updated) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });

    res.cookie(cookieName, issueSession(updated), sessionCookieOptions);
    sendEmailChangeNoticeEmail(oldEmail, { kind: 'changed', newEmail: updated.email })
      .catch((error) => console.error('[email-change] уведомление на старый адрес не отправлено:', error.message));
    res.json({ user: { ...publicUser(updated), isAdmin: isAdminUser(updated), hasPassword: Boolean(updated.passwordHash) } });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});
// Удаление аккаунта. Два шага: сперва человек видит, что именно будет
// стёрто, и лишь отдельный запрос с паролем выполняет удаление.
app.get('/api/account/deletion-preview', requireUser, async (req, res, next) => {
  try {
    const preview = await getDeletionPreview(getDb(), req.user.id);
    res.json(preview);
  } catch (error) {
    next(error);
  }
});

const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });
app.delete('/api/account', requireUser, async (req, res, next) => {
  try {
    const data = deleteAccountSchema.parse(req.body);

    // Пароль обязателен: иначе чужой человек за открытым ноутбуком
    // сотрёт весь архив одним нажатием.
    if (!req.user.passwordHash) {
      return res.status(400).json({ error: 'PASSWORD_NOT_SET' });
    }
    if (!(await verifyPassword(data.password, req.user.passwordHash))) {
      return res.status(401).json({ error: 'INVALID_PASSWORD' });
    }

    const result = await deleteAccount(getDb(), req.user.id);
    if (!result) return res.status(404).json({ error: 'USER_NOT_FOUND' });

    clearSession(res);
    res.json({ deleted: true, removed: result });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await findUserByEmail(data.email.toLowerCase());
    if (!user?.passwordHash || !(await verifyPassword(data.password, user.passwordHash))) {
      recordLoginFailure({ email: data.email, userId: user?.id, ip: req.ip, reason: 'INVALID_CREDENTIALS' });
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    if (!user.emailVerified) {
      recordLoginFailure({ email: data.email, userId: user.id, ip: req.ip, reason: 'EMAIL_NOT_VERIFIED' });
      return res.status(403).json({ error: 'EMAIL_NOT_VERIFIED', email: user.email });
    }
    // D2 (DECISIONS.md): пароль уже проверен текущим хешем — rehash на новый cost
    // не блокирует ответ пользователю и не может провалить вход при ошибке записи.
    if (needsRehash(user.passwordHash)) {
      hashPassword(data.password)
        .then(newHash => updateUser(user.id, { passwordHash: newHash }))
        .catch(error => console.error('[auth] rehash пароля не выполнен:', error.message));
    }

    const userPlan = await getUserPlan(user.id);

    setSession(res, user, req, 'password');
    return res.json({
      user: publicUser(user),
      plan: userPlan || null
    });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

app.post('/api/auth/forgot-password', async (req, res, next) => {
  try {
    const data = forgotPasswordSchema.parse(req.body);
    const user = await findUserByEmail(data.email.toLowerCase());
    // Единый ответ независимо от того, найден ли пользователь — иначе
    // эндпоинт превращается в способ проверить, какие email зарегистрированы.
    if (user && user.passwordHash) {
      const code = generateNumericCode(6);
      const codeHash = await hashCode(code);
      await createPasswordReset(user.id, codeHash, new Date(Date.now() + PASSWORD_RESET_TTL_MS));
      await sendPasswordResetEmail(user.email, code);
    }
    return res.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

app.post('/api/auth/reset-password', async (req, res, next) => {
  try {
    const data = resetPasswordSchema.parse(req.body);
    const user = await findUserByEmail(data.email.toLowerCase());
    if (!user) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });

    const candidates = await findActivePasswordResets(user.id);
    let matched = null;
    for (const candidate of candidates) {
      if (await verifyCode(data.code, candidate.codeHash)) { matched = candidate; break; }
    }
    if (!matched) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });

    // Код занимается атомарно: второй параллельный запрос с тем же кодом отказывает.
    if (!(await claimPasswordReset(matched.id))) return res.status(400).json({ error: 'INVALID_OR_EXPIRED_CODE' });
    // Код пришёл на ящик владельца адреса, поэтому сброс заодно подтверждает почту:
    // человек не обязан получать второй код при входе, а пароль, заданный кем-то
    // до подтверждения, перестаёт действовать.
    await updateUser(user.id, {
      passwordHash: await hashPassword(data.newPassword),
      emailVerified: true,
      emailVerifyCodeHash: null,
      emailVerifyExpires: null
    });
    // Остальные выданные коды сброса больше не годятся.
    await closeActivePasswordResets(user.id);
    // Пароль меняли потому, что мог утечь: выданные раньше сессии больше не действуют.
    await bumpSessionVersion(user.id);
    return res.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

// Причина отказа при входе через Google раньше терялась: обработчик превращал
// ошибку в код INVALID_GOOGLE_TOKEN и наружу, и в лог ничего не попадало.
// Пишем в лог тип, текст и вложенную причину (для «fetch failed» именно в ней
// лежит ETIMEDOUT/ECONNREFUSED). Сам токен в сообщениях библиотеки не бывает,
// но тело запроса сюда намеренно не передаём.
function logGoogleAuthFailure(route, error) {
  const cause = error && error.cause ? `; причина: ${error.cause.code || ''} ${error.cause.message || ''}`.trim() : '';
  console.error(`[auth/${route}] отказ Google: ${error.name || 'Error'}: ${error.message}${cause}`);
}

app.post('/api/auth/google', async (req, res, next) => {
  try {
    const data = googleSchema.parse(req.body);
    const googleUser = await verifyGoogleCredential(data.credential);
    let user = await findUserByGoogleId(googleUser.providerId);
    if (!user) user = await findUserByEmail(googleUser.email);
    if (user) {
      // Почта не была подтверждена — пароль мог задать любой, кто знал адрес.
      // Владелец почты подтвердил её через Google, чужой пароль стираем
      // (аудит 01.10.2026, п. 3).
      const patch = { ...googleUser, emailVerified: true };
      if (!user.emailVerified) patch.passwordHash = null;
      user = await updateUser(user.id, patch);
    } else {
      if (!user && data.mode === 'login') {
        return res.status(404).json({ error: 'GOOGLE_NOT_REGISTERED' });
      }
      user = await createUser({ ...googleUser, emailVerified: true });
      try {
        const freePlan = await getPlanByName('Free');
        if (freePlan) await assignPlanToUser(user.id, freePlan.id);
      } catch (planError) {
        console.error('Failed to assign plan to Google user:', planError.message);
      }
    }

    const userPlan = await getUserPlan(user.id);

    setSession(res, user, req, 'google');
    return res.json({
      user: publicUser(user),
      plan: userPlan || null
    });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    if (/Google|Token|Wrong number|Invalid/i.test(error.message)) {
      logGoogleAuthFailure('google', error);
      recordLoginFailure({ ip: req.ip, reason: 'INVALID_GOOGLE_TOKEN' });
      return res.status(401).json({ error: 'INVALID_GOOGLE_TOKEN' });
    }
    next(error);
  }
});

app.post('/api/auth/google/code', async (req, res, next) => {
  try {
    const data = googleCodeSchema.parse(req.body);
    const googleUser = await exchangeGoogleCode(data.code);
    let user = await findUserByGoogleId(googleUser.providerId);
    if (!user) user = await findUserByEmail(googleUser.email);
    if (user) {
      // Почта не была подтверждена — пароль стираем, как в /api/auth/google.
      const patch = { ...googleUser, emailVerified: true };
      if (!user.emailVerified) patch.passwordHash = null;
      user = await updateUser(user.id, patch);
    } else {
      user = await createUser({ ...googleUser, emailVerified: true });
      try {
        const freePlan = await getPlanByName('Free');
        if (freePlan) await assignPlanToUser(user.id, freePlan.id);
      } catch (planError) {
        console.error('Failed to assign plan to Google user:', planError.message);
      }
    }

    const userPlan = await getUserPlan(user.id);

    setSession(res, user, req, 'google');
    return res.json({
      user: publicUser(user),
      plan: userPlan || null
    });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    if (/Google|Token|Wrong number|Invalid/i.test(error.message)) {
      logGoogleAuthFailure('google/code', error);
      recordLoginFailure({ ip: req.ip, reason: 'INVALID_GOOGLE_CODE' });
      return res.status(401).json({ error: 'INVALID_GOOGLE_CODE' });
    }
    next(error);
  }
});

app.get('/api/auth/me', requireUser, async (req, res, next) => {
  try {
    const userPlan = await getUserPlan(req.user.id);
    res.json({
      // isAdmin считается тем же правилом, что requireAdmin: роль или ADMIN_EMAIL.
      // hasPassword — только булево (хеш наружу не уходит): вход через Google оставляет аккаунт без пароля,
      // и интерфейс не предлагает ему сменить пароль кодом на почту (письма для такого аккаунта нет).
      user: { ...publicUser(req.user), isAdmin: isAdminUser(req.user), hasPassword: Boolean(req.user.passwordHash) },
      plan: userPlan || null
    });
  } catch (error) {
    next(error);
  }
});

const profileUpdateSchema = z.object({
  lastName: z.string().trim().min(1).max(100).optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  patronymic: z.string().trim().max(100).optional(),
  address: z.string().trim().min(3).max(300).optional()
});

app.patch('/api/auth/profile', requireUser, async (req, res, next) => {
  try {
    const data = profileUpdateSchema.parse(req.body);
    const lastName = data.lastName ?? req.user.lastName;
    const firstName = data.firstName ?? req.user.firstName;
    const patronymic = data.patronymic ?? req.user.patronymic;
    const name = [lastName, firstName, patronymic].filter(Boolean).join(' ') || req.user.name;
    const updated = await updateUser(req.user.id, { ...data, name });
    res.json({ user: publicUser(updated) });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

// Гостевого доступа в проекте нет: сайт целиком за регистрацией (решение
// владельца 13.09.2026). Поэтому оба роутера смонтированы за requireUser
// наравне с остальными. Побочные следствия, ради которых это и делалось:
// поиск наконец видит req.user и показывает вошедшему его собственные
// непубличные деревья, а POST /api/search/refresh (перестройка поискового
// индекса) перестаёт быть доступным кому угодно из интернета.
// После успешного изменяющего запроса поисковый индекс обновляется в фоне
// (план работ, п. 1.23, src/searchRefresh.js).
app.use('/api', searchRefreshAfterChanges);

app.use('/api', requireUser, plansRouter);
app.use('/api', requireUser, searchRouter);

// Двухэтапный вход администратора: маршруты настройки и ввода кода открыты
// любому вошедшему администратору, сама зона закрыта замком requireAdminMfa.
// Считаются только неудачные попытки (код 4xx): 10 неверных кодов за 15 минут на пользователя (totpFailLimiter).
app.use('/api/auth/totp', requireUser, totpFailLimiter, adminMfaRouter);
// Список разрешённых IP (D50) действует только на /api/admin.
app.use('/api/admin', requireUser, requireAdmin, requireAllowedIp(), requireAdminMfa, adminRouter);
app.use('/api/grandma-ref', requireUser, requireAdmin, requireAdminMfa, grandmaRefRouter);

app.post('/api/auth/logout', (req, res) => {
  clearSession(res);
  res.status(204).end();
});

// «Выйти везде»: отзывает все сессии пользователя, в том числе текущую.
app.post('/api/auth/logout-all', requireUser, async (req, res, next) => {
  try {
    await bumpSessionVersion(req.user.id);
    clearSession(res);
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get('/api/modules', requireUser, (_req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json({ modules: MODULE_REGISTRY });
});

app.use('/api', requireUser, genealogyRouter);
app.use('/api', requireUser, messagesRouter);
app.use('/api', requireUser, homeRouter);
app.use('/api', requireUser, treeToolsRouter);
app.use('/api', requireUser, ydnaRouter);
app.use('/api', requireUser, backupRouter);
app.use('/api', requireUser, archiveCatalogRouter);
app.use('/api', requireUser, userAvatarRouter);
app.use('/api', requireUser, profilesRouter);
app.use('/api', requireUser, joinRequestsRouter);
app.use('/api', requireUser, dnaRouter);
app.use('/api', requireUser, dnaToolsRouter);

app.use(express.static(new URL('../public', import.meta.url).pathname));
app.use((error, req, res, _next) => {
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'FILE_TOO_LARGE' });
  if (error.message === 'UNSUPPORTED_FILE_TYPE') return res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
  if (error.code === 'PLAN_LIMIT_REACHED') {
    return res.status(error.status || 403).json({
      error: error.code,
      resource: error.resource,
      limit: error.limit,
      current: error.current
    });
  }
  // Неверный uuid или дата от клиента — ошибка ввода (400), а не сбой сервера. В журнал идут
  // только код и функция PostgreSQL: текст ошибки содержит присланное значение.
  if (isPgInputError(error)) {
    console.warn(`[api] ввод отклонён PostgreSQL ${error.code} ${error.routine || ''} (${req.method})`);
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  console.error(error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  res.status(status).json({ error: status === 500 ? 'INTERNAL_SERVER_ERROR' : error.message || 'REQUEST_FAILED' });
});

const start = async () => {
  // Миграции при старте не применяются: они запускаются отдельной командой
  // (node scripts/migrate.js up). Сервер только сообщает о неприменённых —
  // так неожиданное изменение схемы не происходит во время обычного рестарта.
  try {
    const state = await migrationStatus();
    if (state.pending.length > 0) {
      console.warn(`Неприменённые миграции (${state.pending.length}): ${state.pending.map(m => m.version).join(', ')}`);
      console.warn('Примените их командой: node scripts/migrate.js up');
    }
    if (state.changed.length > 0) {
      console.error(`Изменены уже применённые миграции: ${state.changed.map(m => m.version).join(', ')}`);
    }
  } catch (error) {
    console.warn('Не удалось прочитать состояние миграций:', error.message);
  }
  const httpServer = app.listen(port, () => console.log(`GAMLB API listening on http://localhost:${port}`));
  // Файл справочника (около 536 МБ) приходит потоком в темпе отправителя: 5 минут по
  // умолчанию хватает только при 14 Мбит/с. Заголовки по-прежнему ограничены 60 с,
  // тело остальных запросов — 30 МБ на nginx.
  httpServer.requestTimeout = 30 * 60 * 1000;
  // Node в контейнере — PID 1: без своего обработчика SIGTERM он игнорирует.
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    console.log(`GAMLB API: получен ${signal}, дорабатываю начатые запросы`);
    shutdownServer({ server: httpServer, closePool: () => getDb().end() })
      .then(({ forced }) => { if (forced) console.warn('GAMLB API: часть запросов оборвана по сроку'); process.exit(0); })
      .catch(error => { console.error('GAMLB API: ошибка остановки:', error.code || error.message); process.exit(1); });
  });
  refreshSearchIndexOnStart();
  // Страна по IP (файл DB-IP из GEOIP_CSV, в фоне) и удаление записей входов старше
  // 30 дней — при старте и раз в сутки (D50).
  startGeoIp().then(state => { if (state.status === 'ready') console.log(`[geoip] диапазонов загружено: ${state.ranges}`); });
  startLoginRetention();

  // Шаг 4 (D4/D8, DECISIONS.md): постановка в очередь и само сравнение ДНК больше не
  // живут в API-процессе — отдельный процесс apps/api/scripts/dna-worker.js опрашивает
  // dna_profiles (match_status) через PostgreSQL SKIP LOCKED. API-процесс после старта
  // ничего по ДНК не считает и не планирует.
};
start().catch(error => { console.error(error); process.exit(1); });
