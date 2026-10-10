/**
 * Порядок детей в панели человека — по дате рождения, сверху старший
 * (замечание владельца 10.10.2026: «порядок детей сверху вниз по дате
 * рождения, сперва старший»).
 *
 * Даты хранятся текстом в том виде, в каком их внесли: «27.08.1966»,
 * «05.1939», «1939», из GEDCOM — «12 MAY 1939», «ABT 1785». Полные даты
 * разбирает `parseDateParts`; у остальных берётся год. Без даты рождения —
 * в конце, в прежнем порядке.
 */

import type { Person } from '@/entities/person/model/types';
import { parseDateParts } from '@/features/edit-person/model/dateParts';

/** Ключ сортировки «ггггммдд»; неизвестные месяц и день — нули. `null` — даты нет. */
export function birthKey(date: string | undefined): string | null {
  const text = (date ?? '').trim();
  if (!text) return null;
  const parts = parseDateParts(text);
  if (parts && parts.year) return `${parts.year}${parts.month || '00'}${parts.day || '00'}`;
  const year = text.match(/(\d{4})/);
  return year && year[1] ? `${year[1]}0000` : null;
}

/** Идентификаторы по дате рождения, старший первым. Порядок без даты не меняется. */
export function byBirthOldestFirst(ids: readonly string[], byId: ReadonlyMap<string, Person>): string[] {
  return ids
    .map((id, position) => ({ id, position, key: birthKey(byId.get(id)?.birthDate) }))
    .sort((left, right) => {
      if (left.key !== null && right.key !== null && left.key !== right.key) return left.key < right.key ? -1 : 1;
      if (left.key === null && right.key !== null) return 1;
      if (left.key !== null && right.key === null) return -1;
      return left.position - right.position;
    })
    .map((entry) => entry.id);
}
