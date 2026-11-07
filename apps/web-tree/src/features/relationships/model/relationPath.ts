/**
 * Родство между двумя людьми дерева: путь по связям, слово родства, сторона.
 *
 * Правила — копия серверных (`apps/api/src/treeTools.js`: `relationKeyFromPath`,
 * `buildRelationEdges`, `relationReach`, `relationPathTo`): сервер считает
 * родство в карточке ДНК и в разделе «Кто кому кем приходится», экран древа
 * обязан называть то же самое. Совпадение проверяет тест
 * `apps/api/tests/tree-relationships-parity.test.mjs`. Одно осознанное отличие:
 * `analyzeRelation` предпочитает кровный путь (общий предок не дальше 10 поколений)
 * кратчайшему пути через брак — по слову владельца; сервер берёт кратчайший.
 * Здесь только чтение: связи не создаются и не меняются (D37).
 *
 * Модуль без React и без алиасов в рабочем коде: его импортирует тест на node.
 */

import type { Person } from '../../../entities/person/model/types.ts';
import type { Relationship } from '../../../entities/relationship/model/types.ts';

/** Шаг пути: к родителю, к ребёнку, к супругу. */
export type StepKind = 'up' | 'down' | 'spouse';

/** Предел родства по общему предку: десять колен в каждую сторону; дальше — «Родственник». */
export const RELATION_MAX_GENERATIONS = 10;

/**
 * Слово родства по пути от `from` к `to`: ключ вида `rel-*`, описывающий `to`.
 * `sexes` — пол каждого узла пути, на единицу длиннее `kinds`.
 * `half` — сторона половинного родства (`halfSiblingSide`): действует только на путь «вверх, вниз»
 * (общий отец — единокровный брат или сестра, общая мать — единоутробный); без него слово обычное.
 */
export function relationKeyFromPath(
  kinds: readonly StepKind[],
  sexes: readonly (string | null | undefined)[],
  half: RelationSide | null = null
): string | null {
  const steps = kinds.length;
  if (!steps) return null;
  const sexOf = (i: number): 'male' | 'female' | null => {
    const value = sexes[i];
    return value === 'male' || value === 'female' ? value : null;
  };
  const toSex = sexOf(steps);
  const pick = (m: string, f: string, n: string): string => (toSex === 'male' ? m : toSex === 'female' ? f : n);
  const up = kinds.filter((k) => k === 'up').length;
  const down = kinds.filter((k) => k === 'down').length;
  const shape = kinds.join('>');

  if (up + down === steps) {
    const ordered = kinds.every((k, i) => (i < up ? k === 'up' : k === 'down'));
    if (!ordered || up > RELATION_MAX_GENERATIONS || down > RELATION_MAX_GENERATIONS) return 'rel-relative';
    if (down === 0) {
      if (up === 1) return pick('rel-father', 'rel-mother', 'rel-parent');
      if (up === 2) return pick('rel-grandfather', 'rel-grandmother', 'rel-grandparent');
      if (up === 3) return pick('rel-great-grandfather', 'rel-great-grandmother', 'rel-great-grandparent');
      return 'rel-ancestor-' + up;
    }
    if (up === 0) {
      if (down === 1) return pick('rel-son', 'rel-daughter', 'rel-child');
      if (down === 2) return pick('rel-grandson', 'rel-granddaughter', 'rel-grandchild');
      if (down === 3) return pick('rel-great-grandson', 'rel-great-granddaughter', 'rel-great-grandchild');
      return 'rel-descendant-' + down;
    }
    const near = Math.min(up, down);
    const gap = Math.abs(up - down);
    if (near === 1) {
      if (gap === 0) {
        if (up === 1 && (half === 'paternal' || half === 'maternal')) {
          return pick('rel-half-brother-' + half, 'rel-half-sister-' + half, 'rel-half-sibling-' + half);
        }
        return pick('rel-brother', 'rel-sister', 'rel-sibling');
      }
      if (up > down) {
        if (gap === 1) return pick('rel-uncle', 'rel-aunt', 'rel-uncle-aunt');
        if (gap === 2) return pick('rel-great-uncle', 'rel-great-aunt', 'rel-great-uncle-aunt');
        return 'rel-uncle-gen-' + gap;
      }
      if (gap === 1) return pick('rel-nephew', 'rel-niece', 'rel-nephew-niece');
      if (gap === 2) return pick('rel-great-nephew', 'rel-great-niece', 'rel-great-nephew-niece');
      return 'rel-nephew-gen-' + gap;
    }
    const degree = near - 1;
    if (gap === 0) return degree === 1 ? 'rel-cousin' : degree === 2 ? 'rel-second-cousin' : 'rel-cousin-' + degree;
    if (degree === 1 && gap === 1) {
      return up > down
        ? pick('rel-cousin-uncle', 'rel-cousin-aunt', 'rel-cousin-uncle-aunt')
        : pick('rel-cousin-nephew', 'rel-cousin-niece', 'rel-cousin-nephew-niece');
    }
    return 'rel-cousin-' + degree + (up > down ? '-older-' : '-younger-') + gap;
  }

  if (shape === 'spouse') return pick('rel-husband', 'rel-wife', 'rel-spouse');
  if (shape === 'up>spouse') return pick('rel-father', 'rel-mother', 'rel-parent');
  if (shape === 'spouse>down') return pick('rel-son', 'rel-daughter', 'rel-child');
  if (shape === 'down>spouse') return pick('rel-son-in-law', 'rel-daughter-in-law', 'rel-relative');
  if (shape === 'spouse>up' || shape === 'spouse>up>down') {
    const spouseSex = sexOf(1);
    if (!spouseSex || !toSex) return 'rel-relative';
    const wife = spouseSex === 'female';
    if (shape === 'spouse>up') {
      return toSex === 'male' ? (wife ? 'rel-wifes-father' : 'rel-husbands-father') : wife ? 'rel-wifes-mother' : 'rel-husbands-mother';
    }
    return toSex === 'male' ? (wife ? 'rel-wifes-brother' : 'rel-husbands-brother') : wife ? 'rel-wifes-sister' : 'rel-husbands-sister';
  }
  if (shape === 'up>down>spouse') return pick('rel-sisters-husband', 'rel-brothers-wife', 'rel-relative');
  return 'rel-relative';
}

/** Ребро графа связей: куда ведёт и каким шагом. */
export interface RelationEdge {
  readonly to: string;
  readonly kind: StepKind;
}

/**
 * Связи в порядке сервера: по времени создания, при равенстве — по id.
 * Порядок решает, какой из равных по длине путей выберет поиск в ширину.
 */
export function sortedRelationships(relationships: readonly Relationship[]): Relationship[] {
  return [...relationships].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Граф связей дерева: «родитель» — шаги вверх и вниз, «супруг» — в обе стороны; `sibling` не учитывается, как на сервере. */
export function buildRelationEdges(relationships: readonly Relationship[]): Map<string, RelationEdge[]> {
  const edges = new Map<string, RelationEdge[]>();
  const add = (a: string, b: string, kind: StepKind) => {
    const list = edges.get(a);
    if (list) list.push({ to: b, kind });
    else edges.set(a, [{ to: b, kind }]);
  };
  for (const link of sortedRelationships(relationships)) {
    if (link.type === 'parent') {
      add(link.toPersonId, link.fromPersonId, 'up');
      add(link.fromPersonId, link.toPersonId, 'down');
    } else if (link.type === 'spouse') {
      add(link.fromPersonId, link.toPersonId, 'spouse');
      add(link.toPersonId, link.fromPersonId, 'spouse');
    }
  }
  return edges;
}

/** Откуда пришли в узел при обходе в ширину от одного человека. */
export type RelationReach = ReadonlyMap<string, { readonly from: string; readonly kind: StepKind } | null>;

/** Поиск в ширину: кратчайший путь до всех достижимых; при равных — по порядку связей. Цикл в данных не зацикливает. */
export function relationReach(edges: ReadonlyMap<string, readonly RelationEdge[]>, fromId: string): RelationReach {
  const prev = new Map<string, { from: string; kind: StepKind } | null>([[fromId, null]]);
  const queue: string[] = [fromId];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head] as string;
    for (const edge of edges.get(current) ?? []) {
      if (prev.has(edge.to)) continue;
      prev.set(edge.to, { from: current, kind: edge.kind });
      queue.push(edge.to);
    }
  }
  return prev;
}

/** Путь до человека: узлы и шаги по порядку; null, если связи нет. */
export function relationPathTo(prev: RelationReach, toId: string): { nodes: string[]; kinds: StepKind[] } | null {
  if (!prev.has(toId)) return null;
  const kinds: StepKind[] = [];
  const nodes: string[] = [toId];
  for (let current = toId; ; ) {
    const step = prev.get(current);
    if (!step) break;
    kinds.unshift(step.kind);
    nodes.unshift(step.from);
    current = step.from;
  }
  return { nodes, kinds };
}

/** Кровное родство по общему предку: `up` шагов вверх от первого, затем `down` вниз ко второму. */
export interface BloodShape {
  readonly up: number;
  readonly down: number;
}

export type RelationSide = 'paternal' | 'maternal';

/** Результат сравнения двух людей. */
export type RelationOutcome =
  | { readonly status: 'same' }
  | { readonly status: 'missing' }
  | { readonly status: 'none' }
  | {
      readonly status: 'found';
      readonly nodes: readonly string[];
      readonly kinds: readonly StepKind[];
      /** Слово родства: кем второй приходится первому. */
      readonly key: string;
      /** Обратное слово: кем первый приходится второму. */
      readonly reverseKey: string;
      /** Сторона первого человека; только при кровном родстве от двух поколений вверх и известном поле родителя. */
      readonly side: RelationSide | null;
      /** Форма кровного пути; null, если путь идёт через брак или не по общему предку. */
      readonly blood: BloodShape | null;
      /** Второй родитель, общий для обеих ветвей под общим предком (только при двух ветвях). */
      readonly otherParentId: string | null;
    };

const FLIP: Record<StepKind, StepKind> = { up: 'down', down: 'up', spouse: 'spouse' };

/** Форма кровного пути: сначала все шаги вверх, затем все вниз. */
export function bloodShape(kinds: readonly StepKind[]): BloodShape | null {
  const up = kinds.filter((k) => k === 'up').length;
  const down = kinds.filter((k) => k === 'down').length;
  if (up + down !== kinds.length) return null;
  const ordered = kinds.every((k, i) => (i < up ? k === 'up' : k === 'down'));
  return ordered ? { up, down } : null;
}

/** Люди, перечисленные родителями у каждого ребёнка, в порядке связей. */
export function parentsByChild(relationships: readonly Relationship[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of sortedRelationships(relationships)) {
    if (link.type !== 'parent') continue;
    const list = map.get(link.toPersonId);
    if (list) list.push(link.fromPersonId);
    else map.set(link.toPersonId, [link.fromPersonId]);
  }
  return map;
}


/**
 * Сторона половинного родства двоих детей общего родителя: `paternal` (общий отец), `maternal` (общая мать)
 * или null. Слово ставится, только если общий родитель ровно один, у каждого из двоих записан ещё один
 * родитель и известен пол общего родителя; иначе дерево неполное или родство полное — слово обычное.
 * Копия серверной `halfSiblingSide` (`apps/api/src/treeTools.js`).
 */
export function halfSiblingSide(
  parentsOf: ReadonlyMap<string, Iterable<string>>,
  fromId: string,
  toId: string,
  sharedParentId: string,
  sharedParentSex: string | null | undefined
): RelationSide | null {
  const a = new Set(parentsOf.get(fromId) ?? []);
  const b = new Set(parentsOf.get(toId) ?? []);
  if (!a.has(sharedParentId) || !b.has(sharedParentId)) return null;
  let common = 0;
  for (const id of a) if (b.has(id)) common++;
  if (common !== 1 || a.size < 2 || b.size < 2) return null;
  return sharedParentSex === 'male' ? 'paternal' : sharedParentSex === 'female' ? 'maternal' : null;
}

/** Предки человека по связям «родитель»: расстояние и шаг назад, в порядке обхода в ширину (ближние раньше). */
function ancestorsOf(byChild: ReadonlyMap<string, readonly string[]>, id: string): Map<string, { dist: number; child: string | null }> {
  const seen = new Map<string, { dist: number; child: string | null }>([[id, { dist: 0, child: null }]]);
  const queue: string[] = [id];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head] as string;
    const dist = (seen.get(current) as { dist: number }).dist;
    if (dist >= RELATION_MAX_GENERATIONS) continue;
    for (const parent of byChild.get(current) ?? []) {
      if (seen.has(parent)) continue;
      seen.set(parent, { dist: dist + 1, child: current });
      queue.push(parent);
    }
  }
  return seen;
}

/**
 * Кровный путь: ближайший общий предок по связям «родитель» (не дальше
 * `RELATION_MAX_GENERATIONS` поколений в каждую сторону), сначала вверх, затем вниз.
 * При равной сумме шагов берётся предок, найденный раньше при обходе от первого
 * человека, то есть тот, чья связь внесена раньше. Нет общего предка — null.
 */
export function bloodPathBetween(
  byChild: ReadonlyMap<string, readonly string[]>,
  fromId: string,
  toId: string
): { nodes: string[]; kinds: StepKind[] } | null {
  const fromSide = ancestorsOf(byChild, fromId);
  const toSide = ancestorsOf(byChild, toId);
  let best: { id: string; total: number } | null = null;
  for (const [id, a] of fromSide) {
    const b = toSide.get(id);
    if (!b) continue;
    const total = a.dist + b.dist;
    if (!best || total < best.total) best = { id, total };
  }
  if (!best) return null;
  // От предка назад по `child`: к первому человеку (потом разворачиваем) и ко второму.
  const upNodes: string[] = [];
  for (let current: string | null = best.id; current !== null; current = (fromSide.get(current) as { child: string | null }).child) {
    upNodes.unshift(current);
  }
  const downNodes: string[] = [];
  for (let current: string | null = best.id; current !== null; current = (toSide.get(current) as { child: string | null }).child) {
    downNodes.push(current);
  }
  const nodes = [...upNodes, ...downNodes.slice(1)];
  const upSteps = upNodes.length - 1;
  const downSteps = downNodes.length - 1;
  const kinds: StepKind[] = [...Array<StepKind>(upSteps).fill('up'), ...Array<StepKind>(downSteps).fill('down')];
  return { nodes, kinds };
}

/** Второй родитель, общий для двух детей предка: тот, кто записан родителем обоим и сам внесён в дерево. */
export function sharedSecondParent(
  byChild: ReadonlyMap<string, readonly string[]>,
  hasPerson: (id: string) => boolean,
  ancestorId: string,
  leftChildId: string,
  rightChildId: string
): string | null {
  const rightParents = new Set(byChild.get(rightChildId) ?? []);
  return (byChild.get(leftChildId) ?? []).find((id) => id !== ancestorId && rightParents.has(id) && hasPerson(id)) ?? null;
}

/**
 * Родство двух людей. `reach` — обход от `fromId`, посчитанный один раз на
 * смену первого человека (`relationReach`): смена второго обход не повторяет.
 */
export function analyzeRelation(
  people: ReadonlyMap<string, Person>,
  relationships: readonly Relationship[],
  reach: RelationReach,
  fromId: string,
  toId: string
): RelationOutcome {
  if (!people.has(fromId) || !people.has(toId)) return { status: 'missing' };
  if (fromId === toId) return { status: 'same' };
  const shortest = relationPathTo(reach, toId);
  if (!shortest) return { status: 'none' };
  // Кровное родство главнее свойства: если кратчайший путь идёт через брак, но общий предок
  // есть (не дальше предела поколений), показываем кровный путь, пусть он и длиннее.
  const byChild = parentsByChild(relationships);
  const path = bloodShape(shortest.kinds) ? shortest : (bloodPathBetween(byChild, fromId, toId) ?? shortest);

  const sexOf = (id: string): string | null => people.get(id)?.sex ?? null;
  const sexes = path.nodes.map(sexOf);
  // Половинное родство: только путь «вверх, вниз», общий родитель — второй узел; слово у обоих направлений одно.
  const half: RelationSide | null =
    path.kinds.length === 2 && path.kinds[0] === 'up' && path.kinds[1] === 'down'
      ? halfSiblingSide(byChild, path.nodes[0] as string, path.nodes[2] as string, path.nodes[1] as string, sexes[1])
      : null;
  const key = relationKeyFromPath(path.kinds, sexes, half) ?? 'rel-relative';
  const reverseKey =
    relationKeyFromPath(
      [...path.kinds].reverse().map((kind) => FLIP[kind]),
      [...sexes].reverse(),
      half
    ) ?? 'rel-relative';

  const blood = bloodShape(path.kinds);
  let side: RelationSide | null = null;
  if (blood && blood.up >= 2) {
    const firstParentSex = sexes[1];
    side = firstParentSex === 'male' ? 'paternal' : firstParentSex === 'female' ? 'maternal' : null;
  }

  let otherParentId: string | null = null;
  if (blood && blood.up >= 1 && blood.down >= 1) {
    const ancestorId = path.nodes[blood.up] as string;
    otherParentId = sharedSecondParent(byChild, (id) => people.has(id), ancestorId, path.nodes[blood.up - 1] as string, path.nodes[blood.up + 1] as string);
  }

  return { status: 'found', nodes: path.nodes, kinds: path.kinds, key, reverseKey, side, blood, otherParentId };
}
