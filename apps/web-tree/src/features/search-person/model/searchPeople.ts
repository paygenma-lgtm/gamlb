import type { Person } from '@/entities/person/model/types';
import { orderedPeople } from '../../person-list/model/ordering.ts';

export interface SearchResult {
  /** Сколько людей совпало во всём дереве. */
  readonly total: number;
  /** Все совпавшие, по алфавиту. */
  readonly people: readonly Person[];
}

/**
 * Поиск по имени во всём дереве, а не среди карточек на экране.
 *
 * Правило совпадения то же, что у списка персон (`orderedPeople`): слова
 * запроса в любом порядке — в имени, отчестве, фамилии или девичьей
 * фамилии, без учёта регистра, можно кириллицей. Пустой запрос — пустой
 * результат: иначе выпадающий список открывался бы на всё дерево.
 *
 * До 04.10.2026 список обрезался на 20 строках с просьбой «уточните запрос»;
 * владелец решил показывать всех найденных — список прокручивается.
 */
export function searchPeople(people: readonly Person[], query: string): SearchResult {
  if (!query.trim()) return { total: 0, people: [] };
  const found = orderedPeople(people, [], 'alpha', query);
  return { total: found.length, people: found };
}

export { matchRanges } from '../../../shared/lib/nameMatch.ts';
