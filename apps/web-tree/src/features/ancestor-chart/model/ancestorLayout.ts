/**
 * Раскладка «Схемы предков»: выбранный человек слева, предки веером вправо.
 *
 * Классическая родословная таблица: столбец — поколение, в каждом узле отец
 * сверху, мать снизу. Высота узла — сумма высот его родителей (или одна
 * строка, если родителей нет), сам узел стоит по центру своего блока. Так
 * ветви не наезжают друг на друга при любой глубине.
 *
 * Цвет карточки — по ветви второго поколения, как на образце владельца
 * от 19.09: линия отца отца — голубая, матери отца — зелёная, отца матери —
 * розовая, матери матери — жёлтая. Родители красятся по своей стороне
 * (отец — как его отец, мать — как её отец), выбранный человек — без цвета.
 * Глубже второго поколения цвет наследуется от прадеда к правнуку без изменений.
 *
 * Данные — те же люди и связи, что у холста; здесь только чтение.
 */

import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';

/** Ветвь второго поколения; `self` — сам выбранный человек. */
export type AncestorLineage = 'self' | 'ff' | 'fm' | 'mf' | 'mm';

export interface AncestorSlot {
  readonly person: Person;
  /** 0 — выбранный человек, 1 — родители, 2 — деды и так далее. */
  readonly generation: number;
  readonly lineage: AncestorLineage;
  /** Левый верхний угол карточки. */
  readonly x: number;
  readonly y: number;
  /** Есть ли у человека родители, которые сейчас не показаны. */
  readonly hasHiddenParents: boolean;
  /** Показан ли на схеме хоть один его родитель: тогда ветку можно свернуть. */
  readonly hasShownParents: boolean;
  /** Ребёнок, от которого к этому узлу идёт линия; у выбранного — нет. */
  readonly childId: string | null;
}

export interface AncestorLayout {
  readonly slots: readonly AncestorSlot[];
  readonly width: number;
  readonly height: number;
}

export interface AncestorMetrics {
  readonly cardWidth: number;
  readonly cardHeight: number;
  /** Просвет между столбцами: здесь проходят линии. */
  readonly columnGap: number;
  /** Просвет между строками одного столбца. */
  readonly rowGap: number;
}

export const ANCESTOR_METRICS: AncestorMetrics = {
  cardWidth: 210,
  cardHeight: 72,
  columnGap: 36,
  rowGap: 12
};

/** Сколько поколений предков показывать, пока человек не попросил больше. */
export const DEFAULT_ANCESTOR_DEPTH = 3;

interface Parents {
  readonly father: Person | undefined;
  readonly mother: Person | undefined;
}

/**
 * Родители человека: отец — мужчина, мать — женщина. Если пол не задан,
 * первый по порядку связи занимает место отца, второй — матери: слот пустым
 * оставаться не должен, иначе человек с двумя родителями без пола показал бы
 * только одного.
 */
export function parentsOf(
  people: ReadonlyMap<string, Person>,
  parentIds: ReadonlyMap<string, readonly string[]>,
  personId: string
): Parents {
  const parents = (parentIds.get(personId) ?? [])
    .map((id) => people.get(id))
    .filter((person): person is Person => person !== undefined);

  let father = parents.find((person) => person.sex === 'male');
  let mother = parents.find((person) => person.sex === 'female' && person !== father);
  parents.forEach((person) => {
    if (person === father || person === mother) return;
    if (!father) father = person;
    else if (!mother) mother = person;
  });
  return { father, mother };
}

/** Родители каждого человека, в порядке создания связи. */
export function indexParents(relationships: readonly Relationship[]): Map<string, string[]> {
  const parentIds = new Map<string, string[]>();
  [...relationships]
    .filter((relationship) => relationship.type === 'parent')
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
    .forEach((relationship) => {
      const list = parentIds.get(relationship.toPersonId) ?? [];
      if (!list.includes(relationship.fromPersonId)) list.push(relationship.fromPersonId);
      parentIds.set(relationship.toPersonId, list);
    });
  return parentIds;
}

interface TreeNode {
  readonly person: Person;
  readonly generation: number;
  readonly lineage: AncestorLineage;
  readonly childId: string | null;
  readonly father: TreeNode | null;
  readonly mother: TreeNode | null;
  readonly hasHiddenParents: boolean;
  readonly hasShownParents: boolean;
  /** Высота блока в строках. */
  readonly rows: number;
}

function lineageFor(parentLineage: AncestorLineage, generation: number, isFather: boolean): AncestorLineage {
  // Родители: сторона отца — «ff», сторона матери — «mf»; их цвет совпадает
  // с цветом их собственного отца, чтобы линия читалась сверху вниз.
  if (generation === 1) return isFather ? 'ff' : 'mf';
  // Деды: по слоту второго поколения.
  if (generation === 2) {
    if (parentLineage === 'ff') return isFather ? 'ff' : 'fm';
    return isFather ? 'mf' : 'mm';
  }
  return parentLineage;
}

/**
 * Строит дерево предков в глубину.
 *
 * `depth` — сколько поколений показывать от выбранного; у человека из
 * `expanded` отсчёт начинается заново, так кнопка «›» раскрывает ветвь дальше.
 * У человека из `collapsed` ветвь обрывается на нём самом: кнопка «‹»
 * сворачивает его предков (решение владельца 03.10).
 * Человек, уже стоящий на пути к корню, второй раз не берётся: цикл в данных
 * (кто-то записан собственным предком) не должен зациклить обход.
 */
function buildTree(
  people: ReadonlyMap<string, Person>,
  parentIds: ReadonlyMap<string, readonly string[]>,
  person: Person,
  generation: number,
  lineage: AncestorLineage,
  childId: string | null,
  budget: number,
  depth: number,
  expanded: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
  path: ReadonlySet<string>
): TreeNode {
  const { father, mother } = parentsOf(people, parentIds, person.id);
  const remaining = collapsed.has(person.id) ? 0 : expanded.has(person.id) ? Math.max(budget, depth) : budget;
  const nextPath = new Set(path);
  nextPath.add(person.id);

  const child = (parent: Person | undefined, isFather: boolean): TreeNode | null => {
    if (!parent || remaining <= 0 || nextPath.has(parent.id)) return null;
    return buildTree(
      people,
      parentIds,
      parent,
      generation + 1,
      lineageFor(lineage, generation + 1, isFather),
      person.id,
      remaining - 1,
      depth,
      expanded,
      collapsed,
      nextPath
    );
  };

  const fatherNode = child(father, true);
  const motherNode = child(mother, false);
  const hasParents = Boolean(father || mother);
  const shownParents = Boolean(fatherNode || motherNode);
  const rows = Math.max(1, (fatherNode?.rows ?? 0) + (motherNode?.rows ?? 0));

  return {
    person,
    generation,
    lineage,
    childId,
    father: fatherNode,
    mother: motherNode,
    hasHiddenParents: hasParents && !shownParents,
    hasShownParents: shownParents,
    rows
  };
}

/**
 * Раскладывает дерево предков в координаты.
 *
 * @param rootId выбранный человек; если его нет среди людей — пустая раскладка
 * @param depth поколений предков от выбранного
 * @param expanded люди, у которых раскрыто дальше глубины
 * @param collapsed люди, чьи предки свёрнуты
 */
export function calculateAncestorLayout(
  peopleList: readonly Person[],
  relationships: readonly Relationship[],
  rootId: string | null,
  depth: number = DEFAULT_ANCESTOR_DEPTH,
  expanded: ReadonlySet<string> = new Set<string>(),
  metrics: AncestorMetrics = ANCESTOR_METRICS,
  collapsed: ReadonlySet<string> = new Set<string>()
): AncestorLayout {
  const people = new Map(peopleList.map((person) => [person.id, person]));
  const root = rootId === null ? undefined : people.get(rootId);
  if (!root) return { slots: [], width: 0, height: 0 };

  const parentIds = indexParents(relationships);
  const tree = buildTree(people, parentIds, root, 0, 'self', null, depth, depth, expanded, collapsed, new Set());

  const rowHeight = metrics.cardHeight + metrics.rowGap;
  const columnWidth = metrics.cardWidth + metrics.columnGap;
  const slots: AncestorSlot[] = [];
  let maxGeneration = 0;

  // Блок узла начинается со строки `top` и занимает `rows` строк; сам узел —
  // по центру блока. Отец получает верхнюю часть блока, мать — нижнюю.
  const place = (node: TreeNode, top: number): void => {
    maxGeneration = Math.max(maxGeneration, node.generation);
    const centre = top + node.rows / 2;
    slots.push({
      person: node.person,
      generation: node.generation,
      lineage: node.lineage,
      x: node.generation * columnWidth,
      // Центр блока минус полстроки: узел в одну строку ложится ровно на неё.
      y: Math.round(centre * rowHeight - rowHeight / 2),
      hasHiddenParents: node.hasHiddenParents,
      hasShownParents: node.hasShownParents,
      childId: node.childId
    });
    let cursor = top;
    if (node.father) {
      place(node.father, cursor);
      cursor += node.father.rows;
    }
    if (node.mother) place(node.mother, cursor);
  };
  place(tree, 0);

  return {
    slots,
    width: (maxGeneration + 1) * columnWidth - metrics.columnGap,
    height: tree.rows * rowHeight - metrics.rowGap
  };
}
