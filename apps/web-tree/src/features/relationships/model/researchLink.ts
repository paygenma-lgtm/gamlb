/**
 * Ссылка «Исследовать персону»: открывает поиск сайта (`/search`) с полями человека.
 * Страницу поиска разбирает `apps/web/src/searchPrefill.js`: она берёт те же имена
 * полей и сама запускает поиск. Чистые вычисления, без React и без запросов.
 *
 * Скрытый сервером человек (`privacyMasked`) ссылки не имеет: его имя и даты не
 * должны уходить в адрес. Поле не передаётся, если оно пустое; без единого поля
 * ссылки нет (поиск нечего искать).
 */

import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { sortedRelationships } from './relationPath.ts';

/** Первый четырёхзначный год в строке даты («27.08.1966», «ABT 1890», «1911»). */
export function yearOf(date: string | undefined): string {
  if (!date) return '';
  const found = /(?<!\d)(\d{4})(?!\d)/.exec(date);
  if (!found) return '';
  const year = Number(found[1]);
  return year >= 1400 && year <= 2100 ? String(year) : '';
}

function openName(person: Person | undefined): string {
  if (!person || person.privacyMasked) return '';
  return person.fullName.trim();
}

export function researchHref(
  person: Person,
  peopleById: ReadonlyMap<string, Person>,
  relationships: readonly Relationship[]
): string | null {
  if (person.privacyMasked) return null;

  const params = new URLSearchParams();
  const put = (key: string, value: string | undefined): void => {
    const clean = (value ?? '').trim();
    if (clean) params.set(key, clean);
  };

  put('firstName', person.givenName);
  put('lastName', person.surname);
  put('birthYear', yearOf(person.birthDate));
  put('birthPlace', person.birthPlace);
  put('deathYear', yearOf(person.deathDate));
  put('deathPlace', person.deathPlace);

  // Родные: по порядку внесения связей, первый подходящий; скрытых людей пропускаем.
  let father = '';
  let mother = '';
  let spouse = '';
  for (const rel of sortedRelationships(relationships)) {
    if (rel.type === 'parent' && rel.toPersonId === person.id) {
      const parent = peopleById.get(rel.fromPersonId);
      if (parent?.sex === 'male' && !father) father = openName(parent);
      else if (parent?.sex === 'female' && !mother) mother = openName(parent);
    } else if (rel.type === 'spouse' && !spouse) {
      const otherId = rel.fromPersonId === person.id ? rel.toPersonId : rel.toPersonId === person.id ? rel.fromPersonId : null;
      if (otherId) spouse = openName(peopleById.get(otherId));
    }
  }
  put('fatherName', father);
  put('motherName', mother);
  put('spouseName', spouse);

  const query = params.toString();
  return query ? `/search?${query}` : null;
}
