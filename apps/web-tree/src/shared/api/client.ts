/**
 * Единая точка обращения к Express API.
 *
 * Сессия держится в httpOnly-cookie, поэтому обязателен `credentials: 'include'`,
 * а токен в localStorage не хранится — это защищает от кражи сессии через XSS.
 *
 * Изменяющие запросы сопровождаются заголовком `X-CSRF-Token` (см. `csrf.ts`):
 * без него сервер отвечает `403 CSRF_TOKEN_MISSING`, то есть «добавить персону»
 * и «добавить связь» не работают вовсе.
 */

import { ensureCsrfToken, isCsrfRejection } from './csrf';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
}

/** Методы, которые не меняют данные и не требуют токена. */
const SAFE_METHODS: ReadonlySet<HttpMethod> = new Set<HttpMethod>(['GET']);

/** Собирает заголовки запроса: тип содержимого и, где нужно, токен. */
function buildHeaders(hasBody: boolean, csrfToken: string | null): HeadersInit {
  const headers: Record<string, string> = {};
  if (hasBody) headers['Content-Type'] = 'application/json';
  if (csrfToken !== null) headers['X-CSRF-Token'] = csrfToken;
  return headers;
}

/** Достаёт код ошибки из тела ответа; при любом сомнении — общий код. */
function readErrorCode(parsed: unknown): string {
  if (parsed !== null && typeof parsed === 'object' && 'error' in parsed) {
    const value = (parsed as { error: unknown }).error;
    if (typeof value === 'string') return value;
  }
  return 'REQUEST_FAILED';
}

/** Тело ответа не всегда JSON (например, страница ошибки прокси) — не роняем приложение. */
function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

interface RawResponse {
  status: number;
  ok: boolean;
  parsed: unknown;
}

/** Один сетевой вызов без разбора ошибок: разбор идёт уровнем выше. */
async function performRequest(
  path: string,
  method: HttpMethod,
  body: unknown,
  signal: AbortSignal | undefined,
  csrfToken: string | null
): Promise<RawResponse> {
  const hasBody = body !== undefined;
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: buildHeaders(hasBody, csrfToken),
    ...(signal ? { signal } : {}),
    ...(hasBody ? { body: JSON.stringify(body) } : {})
  });

  if (response.status === 204) return { status: 204, ok: true, parsed: null };

  const text = await response.text();
  return { status: response.status, ok: response.ok, parsed: text ? safeJsonParse(text) : null };
}

/**
 * Выполняет запрос к /api и разбирает ответ.
 *
 * Если сервер отверг токен (он живёт 12 часов и мог истечь на открытой
 * вкладке), запрос повторяется ровно один раз с новым токеном — так истёкший
 * токен не превращается в ошибку у человека.
 *
 * @throws {ApiError} при любом статусе вне 2xx; код ошибки берётся из поля `error` тела.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const needsToken = !SAFE_METHODS.has(method);

  const token = needsToken ? await ensureCsrfToken(false) : null;
  let result = await performRequest(path, method, body, signal, token);

  if (!result.ok && needsToken && isCsrfRejection(result.status, readErrorCode(result.parsed))) {
    const fresh = await ensureCsrfToken(true);
    result = await performRequest(path, method, body, signal, fresh);
  }

  if (result.status === 204) return undefined as T;
  if (!result.ok) throw new ApiError(result.status, readErrorCode(result.parsed));
  return result.parsed as T;
}

/** Один вызов с файлом: тело уходит как есть, без упаковки в JSON. */
async function performUpload(
  path: string,
  form: FormData,
  csrfToken: string
): Promise<RawResponse> {
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'include',
    // Заголовка типа содержимого здесь нет намеренно: для `FormData` его
    // ставит браузер вместе с границей частей. Свой `multipart/form-data`
    // без границы сервер разобрать не сможет.
    headers: { 'X-CSRF-Token': csrfToken },
    body: form
  });

  if (response.status === 204) return { status: 204, ok: true, parsed: null };
  const text = await response.text();
  return { status: response.status, ok: response.ok, parsed: text ? safeJsonParse(text) : null };
}

/**
 * Отправляет файл на `/api` многочастным запросом.
 *
 * Отдельная функция, а не ключ у `apiFetch`: тот всегда упаковывает тело в
 * JSON и ставит свой заголовок типа содержимого, а для файла нужно ровно
 * обратное. Защита от подделки запроса та же самая, включая повтор с новым
 * токеном: старые страницы получают её от общего перехватчика `/csrf.js`,
 * а этот экран его не подключает и ставит заголовок сам.
 *
 * @throws {ApiError} при любом статусе вне 2xx.
 */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const token = await ensureCsrfToken(false);
  let result = await performUpload(path, form, token);

  if (!result.ok && isCsrfRejection(result.status, readErrorCode(result.parsed))) {
    const fresh = await ensureCsrfToken(true);
    result = await performUpload(path, form, fresh);
  }

  if (result.status === 204) return undefined as T;
  if (!result.ok) throw new ApiError(result.status, readErrorCode(result.parsed));
  return result.parsed as T;
}
