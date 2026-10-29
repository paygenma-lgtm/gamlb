// Защита от CSRF.
//
// Сессия хранится в httpOnly-куке, поэтому браузер прикладывает её к любому
// запросу, включая запрос, отправленный с чужого сайта. sameSite=lax закрывает
// только часть случаев: он не защищает формы, отправленные POST с верхнеуровневой
// навигации в некоторых браузерах, и полностью снимается при переходе на
// sameSite=none. Поэтому защита многослойная:
//
//   1. sameSite остаётся включённым на сессионной куке (первый слой, в server.js);
//   2. проверяется Origin по белому списку;
//   3. если Origin отсутствует — проверяется Referer;
//   4. учитывается Sec-Fetch-Site, когда браузер его прислал;
//   5. подписанный double-submit токен: значение в куке должно совпасть
//      со значением в заголовке X-CSRF-Token, и подпись должна быть валидной.
//
// Токен подписан HMAC-SHA256 на ключе, выведенном из JWT_SECRET. Подпись нужна,
// чтобы нельзя было подставить произвольную пару кука+заголовок с поддомена:
// сам факт совпадения двух значений без подписи такой атаке не мешает.
//
// GET, HEAD и OPTIONS не изменяют данные и не проверяются.
// Исключений для multipart нет: загрузка документов и импорт GEDCOM обязаны
// присылать X-CSRF-Token наравне с остальными запросами.

import crypto from 'node:crypto';

export const CSRF_COOKIE_NAME = 'gamlb_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN_BYTES = 32;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 часов

/**
 * Ключ подписи выводится из JWT_SECRET, но не совпадает с ним: один и тот же
 * секрет не должен использоваться для двух разных целей.
 */
function signingKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set and contain at least 32 characters');
  }
  return crypto.createHmac('sha256', secret).update('gamlb-csrf-key-v1').digest();
}

function sign(payload) {
  return crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url');
}

/** Создаёт новый токен вида "<nonce>.<issuedAt>.<подпись>". */
export function createCsrfToken() {
  const nonce = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  const issuedAt = Date.now().toString(36);
  const payload = `${nonce}.${issuedAt}`;
  return `${payload}.${sign(payload)}`;
}

/** Проверяет структуру, подпись и срок жизни токена. */
export function isValidCsrfToken(token) {
  if (typeof token !== 'string' || token.length > 400) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [nonce, issuedAt, signature] = parts;
  if (!nonce || !issuedAt || !signature) return false;

  const expected = sign(`${nonce}.${issuedAt}`);
  if (!safeEqual(signature, expected)) return false;

  const issued = Number.parseInt(issuedAt, 36);
  if (!Number.isFinite(issued)) return false;
  if (Date.now() - issued > TOKEN_TTL_MS) return false;
  if (issued - Date.now() > 60 * 1000) return false; // токен «из будущего»
  return true;
}

/**
 * Сравнение с постоянным временем. Разная длина обрабатывается отдельно:
 * timingSafeEqual на буферах разной длины бросает исключение.
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');
  if (bufferA.length !== bufferB.length) {
    // Всё равно выполняем сравнение, чтобы длина не измерялась по времени ответа.
    crypto.timingSafeEqual(bufferA, bufferA);
    return false;
  }
  return crypto.timingSafeEqual(bufferA, bufferB);
}

function originOf(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Разбирает FRONTEND_ORIGIN: один адрес или несколько через запятую
 * (например, "https://gamlb.org,https://www.gamlb.org"). Каждый приводится к
 * виду "схема://хост[:порт]" без пути и завершающего слеша; то, что не
 * разбирается как адрес, отбрасывается. Пустой результат заменяется запасным.
 */
export function parseAllowedOrigins(value, fallback) {
  const origins = String(value || '')
    .split(',')
    .map(item => originOf(item.trim()))
    // Строка без схемы разбирается как адрес с источником "null"; он не годится.
    .filter(origin => origin && origin !== 'null');
  return origins.length > 0 ? [...new Set(origins)] : [fallback];
}

/**
 * Проверка происхождения запроса. Возвращает null, если всё в порядке,
 * иначе — код ошибки.
 */
export function checkRequestOrigin(req, allowedOrigins) {
  const allowed = new Set(allowedOrigins.filter(Boolean));

  const origin = req.get('origin');
  if (origin) {
    // Значение "null" присылают песочницы iframe и data:-документы.
    if (origin === 'null' || !allowed.has(origin)) return 'CSRF_ORIGIN_NOT_ALLOWED';
    return null;
  }

  const referer = originOf(req.get('referer'));
  if (referer) {
    if (!allowed.has(referer)) return 'CSRF_REFERER_NOT_ALLOWED';
    return null;
  }

  // Origin и Referer отсутствуют. Sec-Fetch-Site присылают современные браузеры
  // даже там, где Origin опущен.
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return 'CSRF_CROSS_SITE_REQUEST';
  }

  // Ни одного заголовка происхождения нет: это не браузерный запрос.
  // Решение остаётся за подписанным токеном, который такой клиент обязан прислать.
  return null;
}

/** Ставит куку с токеном. Кука доступна скриптам: клиент копирует её в заголовок. */
export function setCsrfCookie(res, token, { secure }) {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    maxAge: TOKEN_TTL_MS,
    path: '/'
  });
}

/**
 * Middleware. allowedOrigins — белый список источников, secure — ставить ли
 * куку только по https.
 */
export function csrfProtection({ allowedOrigins, secure }) {
  return function csrfMiddleware(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    const originError = checkRequestOrigin(req, allowedOrigins);
    if (originError) return res.status(403).json({ error: originError });

    const headerToken = req.get(CSRF_HEADER_NAME);
    const cookieToken = req.cookies ? req.cookies[CSRF_COOKIE_NAME] : undefined;

    if (!headerToken || !cookieToken) return res.status(403).json({ error: 'CSRF_TOKEN_MISSING' });
    if (!safeEqual(headerToken, cookieToken)) return res.status(403).json({ error: 'CSRF_TOKEN_MISMATCH' });
    if (!isValidCsrfToken(headerToken)) return res.status(403).json({ error: 'CSRF_TOKEN_INVALID' });

    return next();
  };
}

/**
 * Обработчик выдачи и обновления токена. Ставит новую куку и возвращает
 * то же значение в теле — клиенту удобнее взять его оттуда, чем разбирать куку.
 */
export function csrfTokenHandler({ secure }) {
  return function handler(_req, res) {
    const token = createCsrfToken();
    setCsrfCookie(res, token, { secure });
    res.json({ csrfToken: token });
  };
}
