/**
 * Память вида древа на время вкладки: после обновления страницы человек
 * остаётся там, где был.
 *
 * До 04.10.2026 всё, что человек открыл на древе — чья линия, ползунок,
 * выбранный, схема предков, положение холста, — жило только в памяти
 * страницы, и обновление возвращало его к главной персоне (замечание
 * владельца 04.10).
 *
 * Решение владельца 04.10: вид восстанавливается **только при обновлении
 * страницы** — F5, кнопка браузера, «Обновить» в меню правой кнопки мыши.
 * Новый вход, новая вкладка, переход по ссылке «Stammbaum» — стартовый вид
 * (решение 03.10). Поэтому запись лежит в `sessionStorage` (живёт, пока
 * открыта вкладка), а читается, только если браузер говорит, что страницу
 * именно обновили (`PerformanceNavigationTiming.type === 'reload'`).
 *
 * На сервер ничего не уходит, адрес страницы не меняется. Окна правки, меню
 * «+» и текст поиска не запоминаются.
 *
 * Все функции чистые, хранилище передаётся аргументом: так их проверяют
 * тесты без браузера.
 */

/** Ключ с версией структуры: при её изменении старые записи не читаются. */
const KEY_PREFIX = 'gamlb_tree_view_v1:';

export type SavedLineMode = 'line' | 'family' | 'clan' | 'descendants';
export type SavedTreeView = 'canvas' | 'persons' | 'ancestors';

/** Положение и масштаб холста. */
export interface SavedViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** Что запоминается о виде одного дерева. */
export interface SavedView {
  readonly lineFor: string | null;
  readonly lineMode: SavedLineMode;
  readonly genUp: number;
  readonly genDown: number;
  readonly showCousins: boolean;
  readonly selectedPersonId: string | null;
  readonly view: SavedTreeView;
  readonly chartRootId: string | null;
  readonly collapsedIds: readonly string[];
  readonly viewport: SavedViewport | null;
  /** Вид «Альбом» вместо «Древа» (решение владельца 04.10). */
  readonly album: boolean;
}

/** То, что нужно от `sessionStorage`. */
export interface ViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const LINE_MODES: readonly string[] = ['line', 'family', 'clan', 'descendants'];
const VIEWS: readonly string[] = ['canvas', 'persons', 'ancestors'];

/** `sessionStorage` браузера или `null`, если он недоступен (приватный режим, запрет). */
export function sessionViewStorage(): ViewStorage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Обновили ли страницу (F5, кнопка, меню мыши), а не открыли заново.
 * `entries` — `performance.getEntriesByType('navigation')`.
 */
export function isReloadNavigation(entries: readonly { readonly type?: string }[]): boolean {
  return entries[0]?.type === 'reload';
}

/** То же для браузера; без сведений о навигации — «не обновляли». */
export function pageWasReloaded(): boolean {
  try {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return false;
    return isReloadNavigation(performance.getEntriesByType('navigation') as { type?: string }[]);
  } catch {
    return false;
  }
}

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isIdOrNull = (value: unknown): value is string | null => value === null || isId(value);
const isDepth = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 99;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readViewport(value: unknown): SavedViewport | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object' || value === undefined) return undefined;
  const { x, y, zoom } = value as Record<string, unknown>;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(zoom) || zoom <= 0) return undefined;
  return { x, y, zoom };
}

/**
 * Разбор записи. Всё, что не похоже на сохранённый вид (чужая запись,
 * испорченная строка, старая версия), — `null`: тогда откроется стартовый
 * вид, а не сломанный.
 */
export function parseView(raw: string | null): SavedView | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const v = data as Record<string, unknown>;
  const viewport = readViewport(v.viewport ?? null);
  if (
    !isIdOrNull(v.lineFor) ||
    typeof v.lineMode !== 'string' ||
    !LINE_MODES.includes(v.lineMode) ||
    !isDepth(v.genUp) ||
    !isDepth(v.genDown) ||
    typeof v.showCousins !== 'boolean' ||
    !isIdOrNull(v.selectedPersonId) ||
    typeof v.view !== 'string' ||
    !VIEWS.includes(v.view) ||
    !isIdOrNull(v.chartRootId) ||
    !Array.isArray(v.collapsedIds) ||
    !v.collapsedIds.every(isId) ||
    viewport === undefined ||
    (v.album !== undefined && typeof v.album !== 'boolean')
  ) {
    return null;
  }
  return {
    lineFor: v.lineFor,
    lineMode: v.lineMode as SavedLineMode,
    genUp: v.genUp,
    genDown: v.genDown,
    showCousins: v.showCousins,
    selectedPersonId: v.selectedPersonId,
    view: v.view as SavedTreeView,
    chartRootId: v.chartRootId,
    collapsedIds: v.collapsedIds as string[],
    viewport,
    // Записи до появления «Альбома» его не знают — это «Древо».
    album: v.album === true
  };
}

export function viewKey(treeId: string): string {
  return KEY_PREFIX + treeId;
}

/** Записать вид дерева. Ошибку хранилища (переполнено, запрещено) молча пропускаем: вид — удобство, не данные. */
export function saveView(storage: ViewStorage | null, treeId: string, view: SavedView): void {
  if (!storage) return;
  try {
    storage.setItem(viewKey(treeId), JSON.stringify(view));
  } catch {
    // Не записалось — после обновления откроется стартовый вид, как раньше.
  }
}

/** Прочитать вид дерева; нет записи или она испорчена — `null`. */
export function loadView(storage: ViewStorage | null, treeId: string): SavedView | null {
  if (!storage) return null;
  try {
    return parseView(storage.getItem(viewKey(treeId)));
  } catch {
    return null;
  }
}

/** Забыть вид дерева: следующий запуск — стартовый вид. */
export function clearView(storage: ViewStorage | null, treeId: string): void {
  if (!storage) return;
  try {
    storage.removeItem(viewKey(treeId));
  } catch {
    // Нечего делать: запись и так не прочитается без обновления страницы.
  }
}

/**
 * Все ли люди, на которых ссылается вид, ещё есть в дереве. Если кого-то
 * удалили или доступ сменился — стартовый вид, без ошибки (мини-ТЗ, п. 3).
 * Свёрнутые ветви не проверяются: лишний идентификатор в них ничего не ломает.
 */
export function viewFitsPeople(view: SavedView, personIds: ReadonlySet<string>): boolean {
  return [view.lineFor, view.selectedPersonId, view.chartRootId].every(
    (id) => id === null || personIds.has(id)
  );
}
