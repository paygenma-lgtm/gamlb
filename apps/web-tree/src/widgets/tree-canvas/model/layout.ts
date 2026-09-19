import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';

/** Размеры карточки и промежутки. Держим числами, а не в CSS: по ним считаются координаты нод. */
export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 96;
export const COLUMN_GAP = 40;
export const ROW_GAP = 120;
/** Промежуток между супругами внутри пары — меньше обычного, чтобы пара читалась как блок. */
export const SPOUSE_GAP = 16;

export interface PositionedPerson {
  person: Person;
  generation: number;
  x: number;
  y: number;
}

export interface TreeLayout {
  positions: Map<string, PositionedPerson>;
  /** Пары супругов, обе карточки которых есть в раскладке. */
  spousePairs: Array<readonly [string, string]>;
  /** Связи родитель → ребёнок, обе стороны которых есть в раскладке. */
  parentLinks: Array<{ parentId: string; childId: string }>;
  width: number;
  height: number;
}

/**
 * Считает уровень (поколение) каждого человека.
 *
 * Два правила, и оба обязательны:
 *  1. ребёнок всегда ниже любого своего родителя;
 *  2. супруги стоят в одном ряду — иначе жена, у которой нет родителей в дереве,
 *     оказывается в самом верхнем ряду вместо ряда мужа.
 *
 * Уровни только повышаются, поэтому цикл конечен; ограничение по числу проходов
 * дополнительно защищает от циклических данных (импорт GEDCOM их допускает).
 */
export function computeGenerations(people: Person[], relationships: Relationship[]): Map<string, number> {
  const ids = new Set(people.map((p) => p.id));
  const parentsOf = new Map<string, string[]>();
  const spouseLinks: Array<readonly [string, string]> = [];

  people.forEach((p) => parentsOf.set(p.id, []));
  relationships.forEach((r) => {
    // Связь персоны на саму себя недопустима в семейном графе, но встречается
    // в импортированных и старых данных. Самородительство сделало бы человека
    // собственным предком: его уровень рос бы на каждом проходе, цикл ниже
    // отрабатывал бы все N + 2 итерации, а карточка уезжала бы в нижний ряд.
    if (r.fromPersonId === r.toPersonId) return;

    if (r.type === 'parent' && ids.has(r.fromPersonId) && ids.has(r.toPersonId)) {
      parentsOf.get(r.toPersonId)?.push(r.fromPersonId);
    } else if (r.type === 'spouse' && ids.has(r.fromPersonId) && ids.has(r.toPersonId)) {
      spouseLinks.push([r.fromPersonId, r.toPersonId] as const);
    }
  });

  const gen = new Map<string, number>();
  people.forEach((p) => gen.set(p.id, 0));

  for (let pass = 0; pass < people.length + 2; pass += 1) {
    let changed = false;

    people.forEach((p) => {
      const current = gen.get(p.id) ?? 0;
      (parentsOf.get(p.id) ?? []).forEach((parentId) => {
        const want = (gen.get(parentId) ?? 0) + 1;
        if (want > current && want > (gen.get(p.id) ?? 0)) {
          gen.set(p.id, want);
          changed = true;
        }
      });
    });

    spouseLinks.forEach(([a, b]) => {
      const want = Math.max(gen.get(a) ?? 0, gen.get(b) ?? 0);
      if ((gen.get(a) ?? 0) < want) {
        gen.set(a, want);
        changed = true;
      }
      if ((gen.get(b) ?? 0) < want) {
        gen.set(b, want);
        changed = true;
      }
    });

    if (!changed) break;
  }

  return gen;
}

/**
 * Порядок персон при прочих равных: по имени, при совпадении — по
 * идентификатору. Без него положение карточек зависело бы от ORDER BY в SQL
 * и порядка страниц API, то есть одно и то же дерево перестраивалось бы
 * визуально без изменения данных.
 *
 * Это запасной ключ, а не основной: основной — дата рождения (см. ниже),
 * а порядок рядов задаётся родителями.
 */
export function comparePeople(left: Person, right: Person): number {
  const byName = left.fullName.localeCompare(right.fullName, undefined, { sensitivity: 'base' });
  if (byName !== 0) return byName;
  return left.id.localeCompare(right.id);
}

/** Дата неизвестна — человек встаёт после тех, у кого она есть. */
const UNKNOWN_BIRTH = Number.MAX_SAFE_INTEGER;

/**
 * Число вида ГГГГММДД для сортировки братьев и сестёр по старшинству.
 *
 * Дата в базе хранится так, как её ввёл человек (`events.date_original`),
 * поэтому разбираются три обычных записи: `1911-06-14`, `14.06.1911` и голый
 * год `1911`. Всё остальное считается неизвестной датой — догадываться о
 * формате нельзя, иначе порядок братьев начнёт зависеть от способа записи.
 */
export function birthSortKey(person: Person): number {
  const raw = (person.birthDate ?? '').trim();
  if (raw === '') return UNKNOWN_BIRTH;

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso && iso[1] && iso[2] && iso[3]) {
    return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3]);
  }

  const dotted = raw.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})/);
  if (dotted && dotted[1] && dotted[2] && dotted[3]) {
    return Number(dotted[3]) * 10000 + Number(dotted[2]) * 100 + Number(dotted[1]);
  }

  const year = raw.match(/(\d{4})/);
  if (year && year[1]) return Number(year[1]) * 10000;

  return UNKNOWN_BIRTH;
}

/** Братья и сёстры выстраиваются по старшинству, а не по алфавиту. */
export function compareByBirth(left: Person, right: Person): number {
  const byBirth = birthSortKey(left) - birthSortKey(right);
  if (byBirth !== 0) return byBirth;
  return comparePeople(left, right);
}

/** Карта «человек → его супруги» для группировки пар. */
export function buildSpouseMap(relationships: Relationship[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  relationships.forEach((r) => {
    if (r.type !== 'spouse') return;
    // Тот же фильтр, что и в расчёте поколений: проход по связям независимый,
    // поэтому защита нужна в каждом из них, а не в одном месте.
    if (r.fromPersonId === r.toPersonId) return;
    if (!map.has(r.fromPersonId)) map.set(r.fromPersonId, new Set());
    if (!map.has(r.toPersonId)) map.set(r.toPersonId, new Set());
    map.get(r.fromPersonId)?.add(r.toPersonId);
    map.get(r.toPersonId)?.add(r.fromPersonId);
  });
  return map;
}

/**
 * Собирает людей одного ряда в семейные блоки: супруги идут подряд.
 *
 * Обход в ширину по супружеским связям, а не проверка соседства в массиве:
 * иначе пара разъезжается, стоит появиться третьему человеку между ними,
 * и порядок начинает зависеть от того, в каком порядке карточки создавали.
 */
export function buildSpouseClusters(row: Person[], spouseMap: Map<string, Set<string>>): Person[][] {
  const byId = new Map(row.map((p) => [p.id, p]));
  const used = new Set<string>();
  const clusters: Person[][] = [];

  row.forEach((person) => {
    if (used.has(person.id)) return;
    const cluster: Person[] = [];
    const queue = [person.id];
    used.add(person.id);

    while (queue.length) {
      const currentId = queue.shift();
      if (currentId === undefined) continue;
      const current = byId.get(currentId);
      if (!current) continue;
      cluster.push(current);

      // Порядок обхода супругов задаётся компаратором, а не порядком вставки
      // в Set: при повторных браках иначе меняется расположение внутри блока.
      const neighbours = [...(spouseMap.get(currentId) ?? [])]
        .map((spouseId) => byId.get(spouseId))
        .filter((spouse): spouse is Person => spouse !== undefined)
        .sort(comparePeople);

      neighbours.forEach((spouse) => {
        if (used.has(spouse.id)) return;
        used.add(spouse.id);
        queue.push(spouse.id);
      });
    }
    clusters.push(cluster);
  });

  return clusters;
}

/** Родители каждого человека, ограниченные теми, кто есть в раскладке. */
export function buildParentsMap(
  people: Person[],
  relationships: Relationship[]
): Map<string, string[]> {
  const ids = new Set(people.map((person) => person.id));
  const map = new Map<string, string[]>();
  people.forEach((person) => map.set(person.id, []));
  relationships.forEach((relationship) => {
    if (relationship.type !== 'parent') return;
    if (relationship.fromPersonId === relationship.toPersonId) return;
    if (!ids.has(relationship.fromPersonId) || !ids.has(relationship.toPersonId)) return;
    map.get(relationship.toPersonId)?.push(relationship.fromPersonId);
  });
  return map;
}

/** Положение самого левого родителя в предыдущем ряду; нет родителей — null. */
function anchorOf(
  personId: string,
  parentsOfId: Map<string, string[]>,
  previousOrder: Map<string, number>
): number | null {
  let best: number | null = null;
  (parentsOfId.get(personId) ?? []).forEach((parentId) => {
    const index = previousOrder.get(parentId);
    if (index === undefined) return;
    if (best === null || index < best) best = index;
  });
  return best;
}

/**
 * Выстраивает один ряд: супружеские блоки идут в порядке своих родителей,
 * дети одной пары стоят подряд и по старшинству.
 *
 * Блок без родителей в предыдущем ряду (пришедший в семью супруг, корень
 * дерева) наследует положение того, с кем он в браке, — иначе жена уезжала бы
 * к краю ряда только потому, что её родителей в дереве нет.
 */
export function orderRow(
  row: Person[],
  spouseMap: Map<string, Set<string>>,
  parentsOfId: Map<string, string[]>,
  previousOrder: Map<string, number>
): Person[] {
  const clusters = buildSpouseClusters([...row].sort(compareByBirth), spouseMap);

  const decorated = clusters.map((cluster) => {
    // Внутри блока первым идёт тот, чьи родители выше: он «кровный», супруг
    // пристраивается к нему.
    const members = [...cluster].sort((left, right) => {
      const leftAnchor = anchorOf(left.id, parentsOfId, previousOrder);
      const rightAnchor = anchorOf(right.id, parentsOfId, previousOrder);
      if (leftAnchor !== null && rightAnchor === null) return -1;
      if (leftAnchor === null && rightAnchor !== null) return 1;
      return compareByBirth(left, right);
    });

    let anchor: number | null = null;
    members.forEach((member) => {
      const value = anchorOf(member.id, parentsOfId, previousOrder);
      if (value === null) return;
      if (anchor === null || value < anchor) anchor = value;
    });

    const first = members[0];
    return { members, anchor, first };
  });

  decorated.sort((left, right) => {
    // Блоки без родителей выше по дереву идут после остальных, но между собой
    // сохраняют порядок по старшинству — результат детерминирован всегда.
    if (left.anchor !== null && right.anchor !== null && left.anchor !== right.anchor) {
      return left.anchor - right.anchor;
    }
    if (left.anchor !== null && right.anchor === null) return -1;
    if (left.anchor === null && right.anchor !== null) return 1;
    if (left.first && right.first) return compareByBirth(left.first, right.first);
    return 0;
  });

  return decorated.flatMap((entry) => entry.members);
}

/**
 * Полная раскладка: координаты каждой карточки плюс списки связей для рёбер.
 * Ряды центрируются относительно самого широкого ряда, поэтому дерево
 * выглядит симметрично независимо от числа людей в поколении.
 */
export function computeLayout(people: Person[], relationships: Relationship[]): TreeLayout {
  const generations = computeGenerations(people, relationships);
  const spouseMap = buildSpouseMap(relationships);

  const rows = new Map<number, Person[]>();
  people.forEach((person) => {
    const generation = generations.get(person.id) ?? 0;
    const row = rows.get(generation);
    if (row) row.push(person);
    else rows.set(generation, [person]);
  });

  // Порядок внутри ряда задаётся не алфавитом, а родителями: иначе дети
  // четырёх разных пар перемешиваются, а линии родства идут через всё дерево
  // и пересекаются. Ряды обрабатываются сверху вниз, каждый следующий
  // выстраивается по положению родителей в предыдущем.
  const parentsOfId = buildParentsMap(people, relationships);
  const ordered: Array<[number, Person[]]> = [];
  let previousOrder = new Map<string, number>();

  [...rows.entries()]
    .sort((a, b) => a[0] - b[0])
    .forEach(([generation, row]) => {
      const arranged = orderRow(row, spouseMap, parentsOfId, previousOrder);
      ordered.push([generation, arranged]);
      previousOrder = new Map(arranged.map((person, index) => [person.id, index]));
    });

  // Ширина ряда: карточки + промежутки. Порядок карточек уже задан выше,
  // поэтому промежуток выбирается по соседям: между супругами он меньше,
  // между семьями — обычный. Пересобирать блоки здесь нельзя — это сбило бы
  // выстроенный порядок.
  const gapAfter = (row: Person[], index: number): number => {
    const current = row[index];
    const next = row[index + 1];
    if (!current || !next) return 0;
    return spouseMap.get(current.id)?.has(next.id) ? SPOUSE_GAP : COLUMN_GAP;
  };

  const rowWidths = ordered.map(([, row]) =>
    row.reduce((sum, _person, index) => sum + NODE_WIDTH + gapAfter(row, index), 0)
  );
  const maxWidth = Math.max(NODE_WIDTH, ...rowWidths);

  const positions = new Map<string, PositionedPerson>();
  ordered.forEach(([generation, row], rowIndex) => {
    let x = (maxWidth - (rowWidths[rowIndex] ?? 0)) / 2;
    const y = rowIndex * (NODE_HEIGHT + ROW_GAP);

    row.forEach((person, index) => {
      positions.set(person.id, { person, generation, x, y });
      x += NODE_WIDTH + gapAfter(row, index);
    });
  });

  const seenPairs = new Set<string>();
  const spousePairs: Array<readonly [string, string]> = [];
  const parentLinks: Array<{ parentId: string; childId: string }> = [];

  relationships.forEach((r) => {
    // Иначе React Flow нарисует ребро персоны в саму себя.
    if (r.fromPersonId === r.toPersonId) return;
    if (!positions.has(r.fromPersonId) || !positions.has(r.toPersonId)) return;
    if (r.type === 'spouse') {
      const key = [r.fromPersonId, r.toPersonId].sort().join('|');
      if (seenPairs.has(key)) return;
      seenPairs.add(key);
      spousePairs.push([r.fromPersonId, r.toPersonId] as const);
    } else if (r.type === 'parent') {
      parentLinks.push({ parentId: r.fromPersonId, childId: r.toPersonId });
    }
  });

  return {
    positions,
    spousePairs,
    parentLinks,
    width: maxWidth,
    height: Math.max(0, ordered.length * (NODE_HEIGHT + ROW_GAP) - ROW_GAP)
  };
}

/** Родители человека — выводятся из связей, отдельного поля в базе нет. */
export function parentsOf(personId: string, relationships: Relationship[]): string[] {
  return relationships.filter((r) => r.type === 'parent' && r.toPersonId === personId).map((r) => r.fromPersonId);
}

/** Дети человека. */
export function childrenOf(personId: string, relationships: Relationship[]): string[] {
  return relationships.filter((r) => r.type === 'parent' && r.fromPersonId === personId).map((r) => r.toPersonId);
}

/** Супруги человека. */
export function spousesOf(personId: string, relationships: Relationship[]): string[] {
  return relationships
    .filter((r) => r.type === 'spouse' && (r.fromPersonId === personId || r.toPersonId === personId))
    .map((r) => (r.fromPersonId === personId ? r.toPersonId : r.fromPersonId));
}
