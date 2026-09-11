// Единый источник истины для доменных словарей исторического каталога.
//
// Раньше одни и те же наборы значений были выписаны в трёх местах: в SQL-миграции,
// в роутере и в загрузчике. Расхождение между ними ничем не ловилось, кроме
// отдельного теста. Теперь backend берёт значения отсюда, а тест сверяет этот
// файл с SQL, загрузчиком, CSV и подписями интерфейса.
//
// Два потребителя импортировать этот файл не могут и делают это осознанно:
//   - SQL-миграция: Postgres не исполняет JavaScript, списки в check остаются
//     текстом. Совпадение проверяется тестом.
//   - apps/web: собирается отдельным Vite без workspaces, импорт из apps/api
//     сломал бы сборку образа. В интерфейсе лежат только локализованные подписи,
//     а не наборы значений; совпадение ключей тоже проверяется тестом.
//
// Массивы заморожены: случайная мутация на этапе выполнения изменила бы
// проверки сразу во всём приложении.

import { z } from 'zod';

/** @typedef {'exact'|'circa'|'before'|'after'|'range'|'unknown'} DatePrecision */
export const DATE_PRECISIONS = Object.freeze(['exact', 'circa', 'before', 'after', 'range', 'unknown']);

/** @typedef {'continuing'|'ended'|'unknown'} HistoricalStatus */
export const HISTORICAL_STATUSES = Object.freeze(['continuing', 'ended', 'unknown']);

/** @typedef {'active'|'transition_target'|'context_only'|'candidate'} CatalogStatus */
export const CATALOG_STATUSES = Object.freeze(['active', 'transition_target', 'context_only', 'candidate']);

/** @typedef {'region'|'province'|'city'|'settlement'|'estate'|'farmstead'|'unknown'} PlaceType */
export const PLACE_TYPES = Object.freeze(['region', 'province', 'city', 'settlement', 'estate', 'farmstead', 'unknown']);

/** @typedef {'netherlands'|'prussia'|'imperial_russia_ukraine'|'soviet_russia'|'turkestan'} PeriodScope */
export const PERIOD_SCOPES = Object.freeze(['netherlands', 'prussia', 'imperial_russia_ukraine', 'soviet_russia', 'turkestan']);

/** @typedef {'religious_migration'|'family_network'|'church_network'|'language_culture'|'publication_network'|'economic_network'|'other'} RouteType */
export const ROUTE_TYPES = Object.freeze([
  'religious_migration', 'family_network', 'church_network',
  'language_culture', 'publication_network', 'economic_network', 'other'
]);

/** @typedef {'directed'|'undirected'} RouteDirectionality */
export const ROUTE_DIRECTIONALITIES = Object.freeze(['directed', 'undirected']);

/** @typedef {'origin'|'waypoint'|'destination'|'node'} RoutePlaceRole */
export const ROUTE_PLACE_ROLES = Object.freeze(['origin', 'waypoint', 'destination', 'node']);

/** @typedef {'primary'|'secondary'|'hypothesis'} ConfidenceLevel */
export const CONFIDENCE_LEVELS = Object.freeze(['primary', 'secondary', 'hypothesis']);

/** @typedef {'primary_document'|'secondary_literature'|'web_reference'|'map'|'archival'} SourceType */
export const SOURCE_TYPES = Object.freeze(['primary_document', 'secondary_literature', 'web_reference', 'map', 'archival']);

// Набор у событий отличается от набора у библиографии: у события источник может
// быть не установлен, но не может быть архивным делом — оно описывается записью
// в библиографии, а не самим событием. Это разные столбцы с разными check в SQL.
/** @typedef {'primary_document'|'secondary_literature'|'web_reference'|'map'|'unknown'} EventSourceType */
export const EVENT_SOURCE_TYPES = Object.freeze(['primary_document', 'secondary_literature', 'web_reference', 'map', 'unknown']);

/** @typedef {'historical'|'modern'|'variant'|'transliteration'|'soviet'|'kolkhoz'} NameKind */
export const NAME_KINDS = Object.freeze(['historical', 'modern', 'variant', 'transliteration', 'soviet', 'kolkhoz']);

/**
 * Роли направленного маршрута. Для ненаправленной связи допустима единственная
 * роль node: у сети контактов нет начала и конца.
 * @type {ReadonlyArray<RoutePlaceRole>}
 */
export const DIRECTED_ROUTE_ROLES = Object.freeze(['origin', 'waypoint', 'destination']);

// ---------------------------------------------------------------------------
// Чистые функции
// ---------------------------------------------------------------------------

/**
 * Собирает список значений в том виде, в каком он записан в SQL-ограничении.
 * Используется тестом сверки и удобен при написании новой миграции.
 * @param {ReadonlyArray<string>} values
 * @returns {string}
 */
export function sqlCheckList(values) {
  return values.map(value => `'${value}'`).join(',');
}

/**
 * Выводит точность датировки из самих дат. Отдельного поля «приблизительно»
 * в данных нет, поэтому признак передаётся явно.
 * @param {number|null|undefined} yearFrom
 * @param {number|null|undefined} yearTo
 * @param {boolean} [approximate]
 * @returns {DatePrecision}
 */
export function derivePrecision(yearFrom, yearTo, approximate = false) {
  const from = Number.isFinite(yearFrom) ? yearFrom : null;
  const to = Number.isFinite(yearTo) ? yearTo : null;
  if (approximate) return 'circa';
  if (from !== null && to !== null && from !== to) return 'range';
  if (from !== null) return 'exact';
  return 'unknown';
}

/**
 * Открытый конец означает «продолжается», а не «нет данных»: год окончания
 * пуст, а исторический статус явно говорит о продолжении.
 * @param {{year_to?: number|null, historical_status?: string}} row
 * @returns {boolean}
 */
export function isOpenEnded(row) {
  if (!row) return false;
  const noEnd = row.year_to === null || row.year_to === undefined || row.year_to === '';
  return noEnd && row.historical_status === 'continuing';
}

/**
 * Допустима ли роль конца маршрута при данной направленности.
 * @param {RouteDirectionality} directionality
 * @param {RoutePlaceRole} role
 * @returns {boolean}
 */
export function routeRoleAllowed(directionality, role) {
  if (directionality === 'undirected') return role === 'node';
  if (directionality === 'directed') return DIRECTED_ROUTE_ROLES.includes(role);
  return false;
}

/**
 * Приводит строку места из CSV к значениям, пригодным для записи: пустые строки
 * становятся null, числовые поля — числами. Исходный объект не изменяется.
 * @param {Record<string, string>} row
 * @returns {Record<string, unknown>}
 */
export function normalizePlaceRow(row) {
  return Object.freeze({
    slug: trimmed(row.slug),
    parentSlug: emptyToNull(row.parent_slug),
    placeType: trimmed(row.place_type),
    historicalSection: trimmed(row.historical_section),
    catalogStatus: row.catalog_status || 'active',
    nameRu: trimmed(row.name_ru),
    nameDe: trimmed(row.name_de),
    nameEn: trimmed(row.name_en),
    modernName: emptyToNull(row.modern_name),
    modernCountry: emptyToNull(row.modern_country),
    yearFrom: toIntOrNull(row.year_from),
    yearTo: toIntOrNull(row.year_to),
    datePrecision: row.date_precision || 'unknown',
    historicalStatus: row.historical_status || 'unknown',
    confidenceLevel: row.confidence_level || 'secondary',
    sortOrder: toIntOrNull(row.sort_order) || 0
  });
}

/**
 * То же для строки события.
 * @param {Record<string, string>} row
 * @returns {Record<string, unknown>}
 */
export function normalizeEventRow(row) {
  return Object.freeze({
    slug: trimmed(row.slug),
    placeSlug: emptyToNull(row.place_slug),
    yearFrom: toIntOrNull(row.year_from),
    yearTo: toIntOrNull(row.year_to),
    datePrecision: row.date_precision || 'unknown',
    historicalStatus: row.historical_status || 'unknown',
    sourceType: row.source_type || 'secondary_literature',
    confidenceLevel: row.confidence_level || 'secondary',
    sortOrder: toIntOrNull(row.sort_order) || 0
  });
}

/** @param {unknown} value @returns {string} */
function trimmed(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {unknown} value @returns {string|null} */
function emptyToNull(value) {
  const text = trimmed(value);
  return text === '' ? null : text;
}

/** @param {unknown} value @returns {number|null} */
function toIntOrNull(value) {
  const text = trimmed(value);
  if (text === '') return null;
  const parsed = Number.parseInt(text, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Проверяет значение по словарю. Возвращает сообщение об ошибке или null.
 * @param {string} field
 * @param {unknown} value
 * @param {ReadonlyArray<string>} allowed
 * @param {boolean} required
 * @returns {string|null}
 */
export function validateEnumValue(field, value, allowed, required) {
  if (value === undefined || value === null || value === '') {
    return required ? `пустое обязательное поле ${field}` : null;
  }
  if (!allowed.includes(value)) return `недопустимое значение ${field}="${value}"`;
  return null;
}

// ---------------------------------------------------------------------------
// Zod-схемы. Строятся из тех же массивов, отдельных списков значений нет.
// ---------------------------------------------------------------------------

const enumOf = values => z.enum(/** @type {[string, ...string[]]} */ ([...values]));

export const slugField = z.string().trim().min(1).max(120)
  .regex(/^[a-z0-9-]+$/, 'slug: только строчные латинские буквы, цифры и дефис');
export const shortText = z.string().trim().min(1).max(300);
export const longText = z.string().trim().max(4000);
const yearField = z.coerce.number().int().min(1000).max(2100).nullable().optional();

export const placeSchema = z.object({
  slug: slugField,
  parentId: z.string().uuid().nullable().optional(),
  placeType: enumOf(PLACE_TYPES),
  historicalSection: z.string().trim().min(1).max(100),
  catalogStatus: enumOf(CATALOG_STATUSES).optional(),
  nameRu: shortText,
  nameDe: shortText,
  nameEn: shortText,
  modernName: z.string().trim().max(300).optional(),
  modernCountry: z.string().trim().max(100).optional(),
  descriptionRu: longText.optional(),
  descriptionDe: longText.optional(),
  descriptionEn: longText.optional(),
  yearFrom: yearField,
  yearTo: yearField,
  datePrecision: enumOf(DATE_PRECISIONS).optional(),
  historicalStatus: enumOf(HISTORICAL_STATUSES).optional(),
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000).optional()
});

export const nameSchema = z.object({
  lang: z.string().trim().min(2).max(10),
  name: shortText,
  nameKind: enumOf(NAME_KINDS).optional(),
  yearFrom: yearField,
  yearTo: yearField
});

// Конфессия остаётся свободным текстом: фиксированного словаря конфессий нет,
// и вводить его на этом шаге не требуется. Роль конфессии проверяется
// ограничением в SQL и в отдельный доменный словарь не выносится.
export const confessionSchema = z.object({
  confession: z.string().trim().min(1).max(100),
  role: z.string().trim().min(1).max(40).optional(),
  yearFrom: yearField,
  yearTo: yearField,
  sharePercent: z.coerce.number().min(0).max(100).nullable().optional(),
  headCount: z.coerce.number().int().min(0).max(100000000).nullable().optional(),
  note: z.string().trim().max(1000).optional(),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional()
});

export const periodSchema = z.object({
  slug: slugField,
  sortOrder: z.coerce.number().int().min(0).max(10000).optional(),
  scope: enumOf(PERIOD_SCOPES),
  yearFrom: yearField,
  yearTo: yearField,
  datePrecision: enumOf(DATE_PRECISIONS).optional(),
  historicalStatus: enumOf(HISTORICAL_STATUSES).optional(),
  titleRu: shortText,
  titleDe: shortText,
  titleEn: shortText,
  subtitleRu: z.string().trim().max(300).optional(),
  subtitleDe: z.string().trim().max(300).optional(),
  subtitleEn: z.string().trim().max(300).optional(),
  summaryRu: longText.optional(),
  summaryDe: longText.optional(),
  summaryEn: longText.optional(),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional()
});

export const routeSchema = z.object({
  slug: slugField,
  directionality: enumOf(ROUTE_DIRECTIONALITIES),
  titleRu: shortText,
  titleDe: shortText,
  titleEn: shortText,
  descriptionRu: longText.optional(),
  descriptionDe: longText.optional(),
  descriptionEn: longText.optional(),
  yearFrom: yearField,
  yearTo: yearField,
  datePrecision: enumOf(DATE_PRECISIONS).optional(),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000).optional(),
  types: z.array(enumOf(ROUTE_TYPES)).optional(),
  places: z.array(z.object({
    placeId: z.string().uuid(),
    role: enumOf(ROUTE_PLACE_ROLES),
    sortOrder: z.coerce.number().int().min(0).max(10000).optional()
  })).optional()
});

export const eventSchema = z.object({
  slug: slugField,
  placeId: z.string().uuid().nullable().optional(),
  yearFrom: yearField,
  yearTo: yearField,
  datePrecision: enumOf(DATE_PRECISIONS).optional(),
  historicalStatus: enumOf(HISTORICAL_STATUSES).optional(),
  titleRu: shortText,
  titleDe: shortText,
  titleEn: shortText,
  descriptionRu: longText.optional(),
  descriptionDe: longText.optional(),
  descriptionEn: longText.optional(),
  sourceType: enumOf(EVENT_SOURCE_TYPES).optional(),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000).optional(),
  periodIds: z.array(z.string().uuid()).optional()
});

export const sourceSchema = z.object({
  slug: slugField,
  title: shortText,
  author: z.string().trim().max(300).optional(),
  publication: z.string().trim().max(300).optional(),
  url: z.string().trim().max(500).url().optional().or(z.literal('')),
  sourceType: enumOf(SOURCE_TYPES).optional(),
  accessedOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  confidenceLevel: enumOf(CONFIDENCE_LEVELS).optional(),
  note: z.string().trim().max(1000).optional()
});

export const periodLinkSchema = z.object({ periodIds: z.array(z.string().uuid()) });
