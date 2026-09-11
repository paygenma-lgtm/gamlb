// Единый перехватчик CSRF для обоих фронтендов: гостевой страницы index.html
// и кабинета на React. Подключается один раз и оборачивает window.fetch.
//
// Почему обёртка, а не правка каждого вызова: изменяющих запросов в проекте
// несколько десятков, часть из них — multipart (документы, GEDCOM, сырые файлы
// ДНК). Одна точка гарантирует, что ни один не останется без заголовка.
//
// Как работает:
//   - GET, HEAD, OPTIONS не трогаются;
//   - для остальных методов к нашему же /api дописывается X-CSRF-Token;
//   - значение берётся из куки gamlb_csrf; если её нет, сначала запрашивается
//     GET /api/csrf-token;
//   - при ответе 403 с кодом CSRF_* токен обновляется и запрос повторяется
//     ровно один раз — так истёкший токен не превращается в ошибку у человека;
//   - Content-Type не выставляется: для FormData его должен ставить браузер,
//     иначе потеряется boundary.

const COOKIE_NAME = 'gamlb_csrf';
const HEADER_NAME = 'X-CSRF-Token';
const TOKEN_PATH = '/api/csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_ERRORS = new Set([
  'CSRF_TOKEN_MISSING',
  'CSRF_TOKEN_MISMATCH',
  'CSRF_TOKEN_INVALID'
]);

function readCookie(name) {
  const prefix = name + '=';
  const parts = String(document.cookie || '').split(';');
  for (const part of parts) {
    const item = part.trim();
    if (item.startsWith(prefix)) return decodeURIComponent(item.slice(prefix.length));
  }
  return null;
}

// Параллельные запросы не должны каждый тянуть свой токен: держим один общий
// промис, пока идёт получение.
let pendingToken = null;

async function requestToken(originalFetch) {
  const res = await originalFetch(TOKEN_PATH, { credentials: 'include' });
  if (!res.ok) throw new Error('CSRF_TOKEN_REQUEST_FAILED');
  const body = await res.json();
  return body.csrfToken;
}

async function ensureToken(originalFetch, forceRefresh) {
  if (!forceRefresh) {
    const existing = readCookie(COOKIE_NAME);
    if (existing) return existing;
  }
  if (!pendingToken) {
    pendingToken = requestToken(originalFetch).finally(() => { pendingToken = null; });
  }
  return pendingToken;
}

function isOwnApiRequest(url) {
  try {
    const resolved = new URL(url, window.location.href);
    if (resolved.origin !== window.location.origin) return false;
    return resolved.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

function withToken(init, token) {
  const headers = new Headers((init && init.headers) || undefined);
  headers.set(HEADER_NAME, token);
  return { ...init, headers, credentials: (init && init.credentials) || 'include' };
}

async function isCsrfRejection(response) {
  if (response.status !== 403) return false;
  try {
    const clone = response.clone();
    const body = await clone.json();
    return CSRF_ERRORS.has(body && body.error);
  } catch {
    return false;
  }
}

function installCsrfInterceptor() {
  if (typeof window === 'undefined' || window.__gamlbCsrfInstalled) return;
  window.__gamlbCsrfInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async function csrfFetch(input, init) {
    const requestInit = init || {};
    const method = String(requestInit.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const url = input instanceof Request ? input.url : String(input);

    if (SAFE_METHODS.has(method) || !isOwnApiRequest(url)) {
      return originalFetch(input, init);
    }

    const token = await ensureToken(originalFetch, false);
    const response = await originalFetch(input, withToken(requestInit, token));

    if (await isCsrfRejection(response)) {
      const fresh = await ensureToken(originalFetch, true);
      return originalFetch(input, withToken(requestInit, fresh));
    }
    return response;
  };
}

installCsrfInterceptor();

if (typeof window !== 'undefined') {
  window.gamlbInstallCsrfInterceptor = installCsrfInterceptor;
}
