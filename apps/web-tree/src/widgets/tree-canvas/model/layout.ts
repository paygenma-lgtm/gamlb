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
 * Порядок персон в раскладке: по имени, при совпадении — по идентификатору.
 * Без него положение карточек зависит от ORDER BY в SQL и порядка страниц API,
 * то есть одно и то же дерево перестраивается визуально без изменения данных.
 */
export function comparePeople(left: Person, right: Person): number {
  const byName = left.fullName.localeCompare(right.fullName, undefined, { sensitivity: 'base' });
  if (byName !== 0) return byName;
  return left.id.localeCompare(right.id);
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

  // Ряды сортируются по номеру поколения, люди внутри ряда — компаратором,
  // чтобы ширина ряда и координаты считались по одному и тому же порядку.
  const ordered: Array<[number, Person[]]> = [...rows.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([generation, row]) => [generation, [...row].sort(comparePeople)]);

  // Ширина ряда: карточки + промежутки, внутри пары промежуток меньше.
  const rowWidths = ordered.map(([, row]) => {
    const clusters = buildSpouseClusters(row, spouseMap);
    const cards = row.length;
    const withinClusterGaps = clusters.reduce((sum, c) => sum + Math.max(0, c.length - 1), 0);
    const betweenClusterGaps = Math.max(0, clusters.length - 1);
    return cards * NODE_WIDTH + withinClusterGaps * SPOUSE_GAP + betweenClusterGaps * COLUMN_GAP;
  });
  const maxWidth = Math.max(NODE_WIDTH, ...rowWidths);

  const positions = new Map<string, PositionedPerson>();
  ordered.forEach(([generation, row], rowIndex) => {
    const clusters = buildSpouseClusters(row, spouseMap);
    let x = (maxWidth - (rowWidths[rowIndex] ?? 0)) / 2;
    const y = rowIndex * (NODE_HEIGHT + ROW_GAP);

    clusters.forEach((cluster, clusterIndex) => {
      cluster.forEach((person, personIndex) => {
        positions.set(person.id, { person, generation, x, y });
        x += NODE_WIDTH;
        if (personIndex < cluster.length - 1) x += SPOUSE_GAP;
      });
      if (clusterIndex < clusters.length - 1) x += COLUMN_GAP;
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
