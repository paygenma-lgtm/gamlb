import { z } from 'zod';

// Пользовательская ссылка: только http/https, до 500 знаков, пустая строка допустима.
// Голый z.string().url() пропускает javascript: — клик по такой ссылке исполняет скрипт
// (находка аудита 31.10.2026), поэтому схема проверяется отдельно и по началу строки.
const HTTP_PREFIX = /^https?:\/\//i;

export function isHttpUrl(value) {
  if (typeof value !== 'string' || !HTTP_PREFIX.test(value)) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export const httpUrl = z.string().trim().max(500)
  .refine((value) => value === '' || isHttpUrl(value), { message: 'INVALID_URL' })
  .optional();
