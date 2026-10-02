import type { Person } from '@/entities/person/model/types';
import { orderedPeople } from '../../person-list/model/ordering.ts';

/**
 * Сколько найденных показывать в выпадающем списке. Остальные не теряются:
 * общее число выводится над списком, и человек уточняет запрос.
 */
export const SEARCH_LIST_LIMIT = 20;

export interface SearchResult {
  /** Сколько людей совпало во всём дереве. */
  readonly total: number;
  /** Первые из них по алфавиту — не больше `limit`. */
  readonly people: readonly Person[];
}

/**
 * Поиск по имени во всём дереве, а не среди карточек на экране.
 *
 * Правило совпадения то же, что у списка персон (`orderedPeople`): имя,
 * фамилия и девичья фамилия, без учёта регистра. Пустой запрос — пустой
 * результат: иначе выпадающий список открывался бы на всё дерево.
 */
export function searchPeople(
  people: readonly Person[],
  query: string,
  limit: number = SEARCH_LIST_LIMIT
): SearchResult {
  if (!query.trim()) return { total: 0, people: [] };
  const found = orderedPeople(people, [], 'alpha', query);
  return { total: found.length, people: found.slice(0, limit) };
}

/**
 * Где в строке стоит запрос — для подсветки совпадения в списке.
 * Без учёта регистра; `null`, если совпадения нет или запрос пуст.
 */
export function matchRange(text: string, query: string): readonly [number, number] | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const start = text.toLowerCase().indexOf(needle);
  return start < 0 ? null : [start, start + needle.length];
}
