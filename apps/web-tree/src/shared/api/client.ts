/**
 * Единая точка обращения к Express API.
 * Сессия держится в httpOnly-cookie, поэтому обязателен `credentials: 'include'`,
 * а токен в localStorage не хранится — это защищает от кражи сессии через XSS.
 */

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

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Выполняет запрос к /api и разбирает ответ.
 * @throws {ApiError} при любом статусе вне 2xx; код ошибки берётся из поля `error` тела.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const res = await fetch('/api' + path, {
    method,
    credentials: 'include',
    ...(signal ? { signal } : {}),
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const parsed: unknown = text ? safeJsonParse(text) : null;

  if (!res.ok) {
    const code =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : 'REQUEST_FAILED';
    throw new ApiError(res.status, code);
  }
  return parsed as T;
}

/** Тело ответа не всегда JSON (например, страница ошибки прокси) — не роняем приложение. */
function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
