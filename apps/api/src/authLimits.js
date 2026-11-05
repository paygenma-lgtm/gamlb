// Ограничители частоты для регистрации, входа и писем с кодами.
//
// Почему не один общий счётчик на IP. До 04.11.2026 при trust proxy = 1 приложение видело один и
// тот же адрес у всех посетителей (WORK_PLAN, «Безопасность», 1.7), и счётчик «по IP» был общим
// на весь сайт. После замера цепочки и перехода на trust proxy = 2 (trustProxy.js) req.ip — адрес
// посетителя, но потолки по IP оставлены прежними и высокими (их снижение — отдельное решение
// владельца): настоящую защиту даёт счётчик по адресу почты, а счётчик по IP — потолок против
// потока запросов.
//
// Что не считается: чтение (GET /api/auth/me вызывается на каждой загрузке
// страницы и раньше съедал общий лимит), успешные входы.
//
// Отказ — всегда JSON { error: 'TOO_MANY_REQUESTS', retryAfterSeconds }, чтобы
// клиент показал причину, а не «Fehler: 429».

import rateLimit from 'express-rate-limit';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const EMAIL_KEY_MAX = 254;

// Потолки по IP высокие намеренно: они служат защитой от потока запросов, а не от одного человека.
// Точная защита — счётчики по адресу почты. Теперь, когда trust proxy исправлен (trustProxy.js),
// потолки по IP можно снижать — только по слову владельца.
export const AUTH_LIMITS = {
  general: { windowMs: 15 * MINUTE, limit: 3000 },
  loginByIp: { windowMs: 15 * MINUTE, limit: 1000 },
  loginByEmail: { windowMs: 15 * MINUTE, limit: 8 },
  registerByIp: { windowMs: HOUR, limit: 600 },
  registerByEmail: { windowMs: HOUR, limit: 3 },
  // Код из 6 цифр живёт 30 минут и действует один: 5 попыток за 15 минут на адрес, а суточный
  // потолок неудач — 10. Больше 10 попыток в сутки угадать код нельзя: вероятность около 1e-5
  // в сутки на адрес.
  verifyByIp: { windowMs: 15 * MINUTE, limit: 400 },
  verifyByEmail: { windowMs: 15 * MINUTE, limit: 5 },
  verifyByEmailDay: { windowMs: DAY, limit: 10 },
  resetByIp: { windowMs: 15 * MINUTE, limit: 400 },
  resetByEmail: { windowMs: 15 * MINUTE, limit: 5 },
  // Суточный потолок неудачных попыток сброса на адрес. Каждая попытка сверяется со всеми
  // активными кодами (на стыке окон их до шести): 10 попыток × 6 кодов — около 6e-5 в сутки.
  // Честный человек за сутки столько ошибок не делает.
  resetByEmailDay: { windowMs: DAY, limit: 10 },
  resendByIp: { windowMs: HOUR, limit: 600 },
  resendByEmailHour: { windowMs: HOUR, limit: 3 },
  resendByEmailDay: { windowMs: DAY, limit: 10 },
  // Ответ 502 (сбой отправки письма) не расходует счётчики выше, а считается отдельными потолками неудач
  // (решение владельца 05.11.2026): письмо при 502 не уходит, но сбой возможен и после приёма письма
  // почтовым сервером, поэтому без предела на неудачи адрес стал бы источником неограниченной рассылки.
  resendFailByEmailHour: { windowMs: HOUR, limit: 5 },
  resendFailByEmailDay: { windowMs: DAY, limit: 15 },
  forgotByIp: { windowMs: HOUR, limit: 600 },
  forgotByEmail: { windowMs: HOUR, limit: 3 }
};

const isRead = (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
const isNotPost = (req) => req.method !== 'POST';
// 502 — сбой отправки письма с кодом (registration.js, emailSendFailed): статус выставляется до записи ответа.
const isNotMailFailure = (_req, res) => res.statusCode !== 502;

// Адрес из тела запроса в нормальном виде; без адреса — ключ по IP, чтобы запрос
// без поля email тоже оставался под ограничением.
export function emailKey(req) {
  const raw = req.body && typeof req.body.email === 'string' ? req.body.email : '';
  const email = raw.trim().toLowerCase().slice(0, EMAIL_KEY_MAX);
  return email ? `email:${email}` : `ip:${req.ip}`;
}

function tooMany(req, res) {
  const resetTime = req.rateLimit && req.rateLimit.resetTime ? new Date(req.rateLimit.resetTime).getTime() : 0;
  const retryAfterSeconds = resetTime > Date.now() ? Math.ceil((resetTime - Date.now()) / 1000) : 60;
  res.status(429).json({ error: 'TOO_MANY_REQUESTS', retryAfterSeconds });
}

function limiter(spec, extra) {
  return rateLimit({
    windowMs: spec.windowMs,
    limit: spec.limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: tooMany,
    ...extra
  });
}

const byIp = (spec, extra) => limiter(spec, { skip: isNotPost, ...extra });
const byEmail = (spec, extra) => limiter(spec, { skip: isNotPost, keyGenerator: emailKey, ...extra });

// Подключает ограничители ДО маршрутов /api/auth/*. Один и тот же порядок
// используют сервер и тест, поэтому поведение в тесте совпадает с боевым.
// limits — только для теста (малые значения вместо тысяч запросов).
export function mountAuthLimiters(app, limits = AUTH_LIMITS) {
  app.use('/api/auth', limiter(limits.general, { skip: isRead }));

  // Вход: считаются только неудачи (неверный пароль, неподтверждённая почта).
  app.use('/api/auth/login',
    byIp(limits.loginByIp, { skipSuccessfulRequests: true }),
    byEmail(limits.loginByEmail, { skipSuccessfulRequests: true }));

  // Регистрация: каждое обращение может породить письмо на чужой ящик.
  app.use('/api/auth/register',
    byIp(limits.registerByIp),
    byEmail(limits.registerByEmail));

  // Коды из 6 цифр перебираемы: ограничение по адресу почты, не по IP.
  app.use('/api/auth/verify-email',
    byIp(limits.verifyByIp),
    byEmail(limits.verifyByEmail),
    byEmail(limits.verifyByEmailDay, { skipSuccessfulRequests: true }));
  app.use('/api/auth/reset-password',
    byIp(limits.resetByIp),
    byEmail(limits.resetByEmail),
    byEmail(limits.resetByEmailDay, { skipSuccessfulRequests: true }));

  // Письма с кодами. «Повторить код» и «забыли пароль» считаются раздельно.
  // Потолок по IP считает всё, включая 502. Счётчики адреса пропускают 502 (skipFailedRequests с
  // requestWasSuccessful: «неудачей» считается только 502, а 200, 400 и 429 считаются как раньше);
  // отдельные счётчики неудач, наоборот, считают только 502.
  app.use('/api/auth/resend-verification',
    byIp(limits.resendByIp),
    // Потолки неудач стоят первыми: запрос, отбитый ими (429), не тратит счётчики адреса 3 и 10.
    byEmail(limits.resendFailByEmailHour, { skipSuccessfulRequests: true, requestWasSuccessful: isNotMailFailure }),
    byEmail(limits.resendFailByEmailDay, { skipSuccessfulRequests: true, requestWasSuccessful: isNotMailFailure }),
    byEmail(limits.resendByEmailHour, { skipFailedRequests: true, requestWasSuccessful: isNotMailFailure }),
    byEmail(limits.resendByEmailDay, { skipFailedRequests: true, requestWasSuccessful: isNotMailFailure }));
  app.use('/api/auth/forgot-password',
    byIp(limits.forgotByIp),
    byEmail(limits.forgotByEmail));
}
