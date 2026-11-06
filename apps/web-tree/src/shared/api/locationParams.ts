/**
 * Вид, с которого открыть дерево: параметр `?view=relationships` (пункт «Отношения»
 * в меню «Древо»). Белый список: любое другое значение игнорируется.
 */
export function readViewFromLocation(search: string): 'relationships' | null {
  return /[?&]view=relationships(?:&|$)/.test(search) ? 'relationships' : null;
}

/** Адрес без параметра `view`: после выхода из вида обновление страницы не должно возвращать в него. */
export function searchWithoutView(search: string): string {
  const kept = search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => part !== '' && !/^view=/.test(part));
  return kept.length ? `?${kept.join('&')}` : '';
}

/**
 * Человек, на котором открыть дерево: параметр `?person=<uuid>` (ссылка «Переход к дереву» из раздела ДНК).
 * Только корректный идентификатор; всё остальное игнорируется и ничего не ломает.
 */
export function readPersonIdFromLocation(search: string): string | null {
  const match = search.match(/[?&]person=([0-9a-f-]{36})(?:&|$)/i);
  return match && match[1] ? match[1] : null;
}
