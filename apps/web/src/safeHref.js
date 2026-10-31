// Пользовательская ссылка в href: только http/https. Значения уже в базе не переписываются,
// поэтому проверка нужна и на выводе (находка аудита 31.10.2026: javascript: по клику).
// Возвращает очищенную строку или undefined — тогда ссылку рисовать нельзя.
const HTTP_PREFIX = /^https?:\/\//i;

export function safeHref(value) {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (!HTTP_PREFIX.test(v)) return undefined;
  try {
    const { protocol } = new URL(v);
    return protocol === 'http:' || protocol === 'https:' ? v : undefined;
  } catch {
    return undefined;
  }
}
