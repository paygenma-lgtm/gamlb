// Страницы списков админки (пользователи, деревья): разбор параметров адреса.
//
// Правила отличаются от журналов (changeLog.js: там limit 0 и отрицательный молча
// заменяются на 50): здесь неверный limit или offset — ошибка 400, а limit больше
// 200 не ошибка, а 200. Журналы не меняются.

import { z } from 'zod';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
export const MAX_OFFSET = 1_000_000;

const blankToUndefined = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const pageShape = {
  limit: blankToUndefined(z.coerce.number().int().min(1)).transform((n) => Math.min(n ?? DEFAULT_LIMIT, MAX_LIMIT)),
  offset: blankToUndefined(z.coerce.number().int().min(0).max(MAX_OFFSET)).transform((n) => n ?? 0)
};

const dropUndefined = (value) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));

export const adminPageQuery = z.object(pageShape);

export const adminUsersQuery = z
  .object({
    ...pageShape,
    q: blankToUndefined(z.string().trim().max(200)).transform((s) => s || undefined),
    status: blankToUndefined(z.enum(['active', 'blocked']))
  })
  .transform(dropUndefined);

/** Для LIKE/ILIKE: символы шаблона в поисковой строке становятся обычными. */
export function escapeLike(text) {
  return String(text).replace(/[\\%_]/g, '\\$&');
}
