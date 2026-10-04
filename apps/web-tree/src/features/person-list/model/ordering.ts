/**
 * Порядок людей в списке персон.
 *
 * Два порядка, как в виджете на главной: по родству и по алфавиту.
 *
 * По родству — сверху поколения предков, снизу потомки, супруги стоят рядом.
 * Как считается поколение, описано у `generationOf`: правил четыре, и они
 * перенесены из виджета.
 *
 * Все функции чистые: входные массивы не изменяются, результат зависит только
 * от аргументов. Порядок устойчив — при равенстве сравниваются имя и
 * идентификатор, поэтому список не «дрожит» между перерисовками.
 */

import type { Person } from '@/entities/person/model/types';
import { shownName } from '../../../entities/person/model/mappers.ts';
import type { Relationship } from '@/entities/relationship/model/types';
import { filterPeopleByName } from '../../../shared/lib/nameMatch.ts';

/** Чем сортировать список. */
export type PersonSortMode = 'kinship' | 'alpha';

/** Имя для показа и сравнения: пустое имя не должно ломать сортировку. */
export function displayName(person: Person): string {
  return shownName(person, { noName: 'Без имени', hidden: '<Скрыто>' });
}

/**
 * Поколение каждого человека.
 *
 * Правила перенесены из виджета на главной (`computeHomeGenerations`), и их
 * четыре — одного «ребёнок ниже родителя» мало:
 *
 *   1. ребёнок всегда ниже любого своего родителя;
 *   2. родитель поднимается к своим детям — иначе отец жены, у которого в
 *      дереве нет родителей, остаётся в верхнем ряду, хотя дочь стоит двумя
 *      рядами ниже;
 *   3. братья и сёстры стоят в одном ряду;
 *   4. супруги стоят в одном ряду; берётся более глубокий уровень из двух.
 *
 * Правила применяются по кругу, пока уровни меняются. Уровень человека только
 * растёт, поэтому проход конечен; ограничение по числу проходов защищает от
 * цикла в данных, когда человек оказался собственным предком. Каждый проход
 * стоит один обход людей и связей, а проходов нужно примерно столько, какова
 * глубина дерева.
 */
export function generationOf(
  people: readonly Person[],
  relationships: readonly Relationship[]
): Map<string, number> {
  const ids = new Set(people.map((person) => person.id));
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spouseLinks: Array<[string, string]> = [];
  const siblingLinks: Array<[string, string]> = [];

  relationships.forEach((relationship) => {
    const { fromPersonId, toPersonId, type } = relationship;
    if (fromPersonId === toPersonId) return;
    if (!ids.has(fromPersonId) || !ids.has(toPersonId)) return;

    if (type === 'parent') {
      const parents = parentsOf.get(toPersonId);
      if (parents) parents.push(fromPersonId);
      else parentsOf.set(toPersonId, [fromPersonId]);

      const children = childrenOf.get(fromPersonId);
      if (children) children.push(toPersonId);
      else childrenOf.set(fromPersonId, [toPersonId]);
      return;
    }
    if (type === 'spouse') spouseLinks.push([fromPersonId, toPersonId]);
    else if (type === 'sibling') siblingLinks.push([fromPersonId, toPersonId]);
  });

  const generation = new Map<string, number>();
  people.forEach((person) => generation.set(person.id, 0));

  /** Поднимает человека до уровня `want`, если тот глубже. */
  const raise = (id: string, want: number): boolean => {
    const current = generation.get(id);
    if (current === undefined || want <= current) return false;
    generation.set(id, want);
    return true;
  };

  for (let pass = 0; pass < people.length + 2; pass += 1) {
    let changed = false;

    // 1. Ребёнок ниже любого своего родителя.
    people.forEach((person) => {
      (parentsOf.get(person.id) ?? []).forEach((parentId) => {
        const parentLevel = generation.get(parentId);
        if (parentLevel === undefined) return;
        if (raise(person.id, parentLevel + 1)) changed = true;
      });
    });

    // 2. Родитель поднимается к своим детям.
    childrenOf.forEach((children, parentId) => {
      let shallowest = Number.POSITIVE_INFINITY;
      children.forEach((childId) => {
        const level = generation.get(childId);
        if (level !== undefined && level < shallowest) shallowest = level;
      });
      if (!Number.isFinite(shallowest)) return;
      if (raise(parentId, shallowest - 1)) changed = true;
    });

    // 3 и 4. Братья, сёстры и супруги стоят в одном ряду.
    const levelUp = ([left, right]: [string, string]): void => {
      const leftLevel = generation.get(left);
      const rightLevel = generation.get(right);
      if (leftLevel === undefined || rightLevel === undefined) return;
      const want = Math.max(leftLevel, rightLevel);
      if (raise(left, want)) changed = true;
      if (raise(right, want)) changed = true;
    };
    siblingLinks.forEach(levelUp);
    spouseLinks.forEach(levelUp);

    if (!changed) break;
  }

  return generation;
}

/** Супруги каждого человека. */
function spousesOf(relationships: readonly Relationship[]): Map<string, Set<string>> {
  const spouses = new Map<string, Set<string>>();
  relationships.forEach((relationship) => {
    if (relationship.type !== 'spouse') return;
    const { fromPersonId, toPersonId } = relationship;
    if (fromPersonId === toPersonId) return;
    if (!spouses.has(fromPersonId)) spouses.set(fromPersonId, new Set());
    if (!spouses.has(toPersonId)) spouses.set(toPersonId, new Set());
    spouses.get(fromPersonId)?.add(toPersonId);
    spouses.get(toPersonId)?.add(fromPersonId);
  });
  return spouses;
}

/** Сравнение по дате рождения, затем по имени, затем по идентификатору. */
function compareWithinGeneration(left: Person, right: Person): number {
  const byBirth = (left.birthDate ?? '').localeCompare(right.birthDate ?? '');
  if (byBirth !== 0) {
    // Человек без даты идёт после тех, у кого она есть: пустая строка
    // сравнивается как самая ранняя, а это неверно.
    if (!left.birthDate) return 1;
    if (!right.birthDate) return -1;
    return byBirth;
  }
  const byName = displayName(left).localeCompare(displayName(right), 'ru');
  return byName !== 0 ? byName : left.id.localeCompare(right.id);
}

/** По алфавиту: имя, затем идентификатор — чтобы порядок не менялся. */
export function sortAlphabetically(people: readonly Person[]): Person[] {
  return [...people].sort((left, right) => {
    const byName = displayName(left).localeCompare(displayName(right), 'ru');
    return byName !== 0 ? byName : left.id.localeCompare(right.id);
  });
}

/**
 * По родству: поколение за поколением, супруги рядом.
 *
 * Внутри поколения люди идут по дате рождения; сразу за человеком ставятся
 * его супруги того же поколения, ещё не попавшие в список. Супруг из другого
 * поколения не перетаскивается: он выйдет в своём.
 */
export function sortByKinship(
  people: readonly Person[],
  relationships: readonly Relationship[]
): Person[] {
  const generation = generationOf(people, relationships);
  const spouses = spousesOf(relationships);
  const byId = new Map(people.map((person) => [person.id, person]));

  const byGeneration = new Map<number, Person[]>();
  people.forEach((person) => {
    const level = generation.get(person.id) ?? 0;
    const list = byGeneration.get(level);
    if (list) list.push(person);
    else byGeneration.set(level, [person]);
  });

  const levels = [...byGeneration.keys()].sort((left, right) => left - right);
  const ordered: Person[] = [];
  const placed = new Set<string>();

  levels.forEach((level) => {
    const list = [...(byGeneration.get(level) ?? [])].sort(compareWithinGeneration);
    list.forEach((person) => {
      if (placed.has(person.id)) return;
      ordered.push(person);
      placed.add(person.id);

      const partners = [...(spouses.get(person.id) ?? new Set<string>())]
        .map((id) => byId.get(id))
        .filter((partner): partner is Person => partner !== undefined)
        .filter((partner) => !placed.has(partner.id))
        .filter((partner) => (generation.get(partner.id) ?? 0) === level)
        .sort(compareWithinGeneration);

      partners.forEach((partner) => {
        ordered.push(partner);
        placed.add(partner.id);
      });
    });
  });

  return ordered;
}

/**
 * Люди, совпавшие с запросом: одно слово — по началу имени или фамилии,
 * несколько — строго по именам и фамилии, в любом порядке, можно
 * кириллицей (`shared/lib/nameMatch.ts`). Пустой запрос — все.
 */
export function filterByName(people: readonly Person[], query: string): readonly Person[] {
  return filterPeopleByName(people, query);
}

/** Список в выбранном порядке, отфильтрованный по строке поиска. */
export function orderedPeople(
  people: readonly Person[],
  relationships: readonly Relationship[],
  mode: PersonSortMode,
  query: string
): Person[] {
  const filtered = filterByName(people, query);

  return mode === 'alpha' ? sortAlphabetically(filtered) : sortByKinship(filtered, relationships);
}
