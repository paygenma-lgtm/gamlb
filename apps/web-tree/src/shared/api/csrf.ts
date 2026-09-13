/**
 * CSRF-токен для изменяющих запросов.
 *
 * Сервер (`apps/api/src/csrf.js`) требует для всех не-GET запросов заголовок
 * `X-CSRF-Token`, значение которого совпадает с кукой `gamlb_csrf` и несёт
 * валидную подпись. Без него любой POST, PATCH и DELETE получает
 * `403 CSRF_TOKEN_MISSING`.
 *
 * На остальном сайте ту же задачу решает `apps/web/csrf.js` — глобальная
 * обёртка над `window.fetch`. Здесь она не подходит: этот пакет собирается
 * как модуль и ходит в API единственной функцией `apiFetch`, поэтому токен
 * добавляется прямо в ней. Подменять глобальный `fetch` ради одного вызова
 * значило бы менять поведение всей страницы из библиотеки.
 *
 * Кука доступна скриптам намеренно (`httpOnly: false` на сервере): клиент
 * обязан скопировать её значение в заголовок — в этом и состоит проверка
 * double-submit.
 */

const COOKIE_NAME = 'gamlb_csrf';
const TOKEN_PATH = '/api/csrf-token';

/** Коды, которыми сервер сообщает, что дело именно в токене. */
const CSRF_ERROR_CODES: ReadonlySet<string> = new Set([
  'CSRF_TOKEN_MISSING',
  'CSRF_TOKEN_MISMATCH',
  'CSRF_TOKEN_INVALID'
]);

/** Ответ `GET /api/csrf-token`. */
interface CsrfTokenResponse {
  csrfToken: string;
}

/** Читает куку по имени. Возвращает null, если её нет. */
function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const item = part.trim();
    if (item.startsWith(prefix)) return decodeURIComponent(item.slice(prefix.length));
  }
  return null;
}

/**
 * Параллельные запросы не должны тянуть каждый свой токен: пока идёт
 * получение, все ждут один и тот же промис.
 */
let pending: Promise<string> | null = null;

async function requestToken(): Promise<string> {
  const response = await fetch(TOKEN_PATH, { credentials: 'include' });
  if (!response.ok) throw new Error('CSRF_TOKEN_REQUEST_FAILED');
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('csrfToken' in body) ||
    typeof (body as CsrfTokenResponse).csrfToken !== 'string'
  ) {
    throw new Error('CSRF_TOKEN_MALFORMED');
  }
  return (body as CsrfTokenResponse).csrfToken;
}

/**
 * Возвращает действующий токен. При `forceRefresh` кука игнорируется и
 * токен запрашивается заново — это нужно, когда сервер отверг старый.
 */
export async function ensureCsrfToken(forceRefresh: boolean): Promise<string> {
  if (!forceRefresh) {
    const existing = readCookie(COOKIE_NAME);
    if (existing) return existing;
  }
  if (!pending) {
    pending = requestToken().finally(() => {
      pending = null;
    });
  }
  return pending;
}

/** Истёк ли токен: ответ 403 с одним из кодов CSRF. */
export function isCsrfRejection(status: number, code: string): boolean {
  return status === 403 && CSRF_ERROR_CODES.has(code);
}
