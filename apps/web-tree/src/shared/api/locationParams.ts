/**
 * Человек, на котором открыть дерево: параметр `?person=<uuid>` (ссылка «Переход к дереву» из раздела ДНК).
 * Только корректный идентификатор; всё остальное игнорируется и ничего не ломает.
 */
export function readPersonIdFromLocation(search: string): string | null {
  const match = search.match(/[?&]person=([0-9a-f-]{36})(?:&|$)/i);
  return match && match[1] ? match[1] : null;
}
