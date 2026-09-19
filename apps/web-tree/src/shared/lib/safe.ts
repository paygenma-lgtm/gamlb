/**
 * Помощники безопасности.
 *
 * React экранирует текст сам, поэтому обычные подстановки в JSX безопасны, и
 * `dangerouslySetInnerHTML` в этом приложении не используется нигде.
 * Отдельного внимания требуют две вещи: адреса, которые попадают в атрибуты
 * (`src`, `href`), и данные из базы, попадающие в путь URL.
 */

/** Разрешены только идентификаторы формата UUID — они и только они уходят в путь запроса. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * Строит ссылку на файл документа (аватар, скан).
 * Возвращает `undefined`, если идентификаторы не являются UUID: так подставленное
 * в базу значение вида `javascript:...` или `../../` не попадёт в атрибут src.
 */
export function documentFileUrl(treeId: string, documentId: string | undefined): string | undefined {
  if (!isUuid(treeId) || !isUuid(documentId)) return undefined;
  return `/api/trees/${encodeURIComponent(treeId)}/documents/${encodeURIComponent(documentId)}/file`;
}

/**
 * Строит ссылку на миниатюру документа.
 *
 * Карточка на холсте показывает фотографию размером 60 px, а `…/file` отдаёт
 * исходный файл целиком — на дереве в несколько тысяч человек это десятки
 * мегабайт впустую. Маршрут `…/thumbnail` отдаёт уменьшенную копию, а если её
 * нет — тот же исходный файл, так что старые документы не пропадут.
 *
 * Проверка идентификаторов та же, что и у ссылки на файл.
 */
export function documentThumbnailUrl(treeId: string, documentId: string | undefined): string | undefined {
  if (!isUuid(treeId) || !isUuid(documentId)) return undefined;
  return `/api/trees/${encodeURIComponent(treeId)}/documents/${encodeURIComponent(documentId)}/thumbnail`;
}

/** Инициалы для карточки без аватара. */
export function initialsOf(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
