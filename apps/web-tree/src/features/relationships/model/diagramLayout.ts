/**
 * Раскладка схемы «Отношения»: где стоят карточки людей и какие подписи на стрелках.
 *
 * Два вида:
 *  - кровное родство по общему предку (оба шага вверх и вниз не пусты): две
 *    вертикальные ветви, общий предок сверху (с другим родителем, если он
 *    общий для обеих ветвей);
 *  - всё остальное (предок, потомок, брак, свойство): одна вертикальная цепочка.
 *    Для прямого предка цепочка перевёрнута — предок стоит сверху.
 *
 * Подпись на стрелке — слово родства следующего человека по ходу пути от
 * первого ко второму: «Мать», «Дочь», «Муж» (по полу этого человека; у
 * скрытого пол неизвестен — «Родитель», «Ребёнок», «Супруг»).
 *
 * Чистые вычисления, без React: схему собирает `buildDiagramSvg`, а тест
 * проверяет координаты.
 */

import { relationKeyFromPath } from './relationPath.ts';
import type { BloodShape, StepKind } from './relationPath.ts';

export const DIAGRAM = Object.freeze({
  cardWidth: 210,
  cardHeight: 72,
  /** Просвет между рядами: в нём стрелка и подпись. */
  rowGap: 56,
  margin: 24,
  /** Просвет между ветвями: в нём стрелка между братьями и подпись «Двоюродные родственники». */
  branchGap: 150,
  /** Просвет между общим предком и его супругом или вторым родителем. */
  pairGap: 36
});

export type DiagramRole = 'from' | 'to' | 'between' | 'ancestor' | 'other-parent';

export interface DiagramNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly role: DiagramRole;
}

export interface DiagramLink {
  /** Контур линии, SVG-путь. */
  readonly d: string;
  /** Острие стрелки: точка и направление. */
  readonly arrow: { readonly x: number; readonly y: number; readonly dir: 'up' | 'down' | 'right' };
  /** Ключ слова на стрелке (`rel-*`). */
  readonly labelKey: string;
  readonly labelX: number;
  readonly labelY: number;
  /** `start` — подпись сбоку от линии (цепочка); `middle` — по центру линии на её разрыве. */
  readonly labelAnchor: 'start' | 'middle';
}

/** Подпись между колонками на строке, где слева и справа стоят люди одного колена. */
export interface DiagramPeers {
  /** Степень двоюродности: 1 — двоюродные, 2 — троюродные. */
  readonly degree: number;
  readonly x: number;
  readonly y: number;
}

export interface DiagramLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly DiagramNode[];
  readonly links: readonly DiagramLink[];
  /** Скобка от родителей к двум ветвям: линии без стрелок и без подписей. */
  readonly joins: readonly string[];
  readonly peers: readonly DiagramPeers[];
  /** Линия между общим предком и вторым родителем; null, если его нет. */
  readonly couple: { readonly x1: number; readonly x2: number; readonly y: number } | null;
  /** Какой вид выбран. */
  readonly shape: 'branches' | 'chain';
}

export interface DiagramInput {
  readonly nodes: readonly string[];
  readonly kinds: readonly StepKind[];
  readonly blood: BloodShape | null;
  readonly otherParentId: string | null;
  /** Пол человека по id: 'male', 'female' или другое (скрыт, неизвестен). */
  readonly sexOf: (id: string) => string | null;
}

const { cardWidth: W, cardHeight: H, rowGap: GAP, margin: M, branchGap: BG, pairGap: PG } = DIAGRAM;

/** Верх ряда `level` (счёт сверху вниз с нуля). */
const rowTop = (level: number): number => M + level * (H + GAP);

/** Слово на одной стрелке: кем `later` приходится `earlier` по шагу `kind`. */
function stepKey(kind: StepKind, earlierSex: string | null, laterSex: string | null): string {
  return relationKeyFromPath([kind], [earlierSex, laterSex]) ?? 'rel-relative';
}

export function layoutRelationDiagram(input: DiagramInput): DiagramLayout {
  const { nodes, kinds, blood, sexOf } = input;
  if (blood && blood.up >= 1 && blood.down >= 1) return layoutBranches(input, blood);

  // Цепочка: у прямого предка (только шаги вверх) он стоит сверху.
  const count = nodes.length;
  const reversed = blood !== null && blood.down === 0 && blood.up >= 1;
  const pathIndexAt = (row: number): number => (reversed ? count - 1 - row : row);
  const placed: DiagramNode[] = nodes.map((_, row) => {
    const index = pathIndexAt(row);
    const role: DiagramRole = index === 0 ? 'from' : index === count - 1 ? 'to' : 'between';
    return { id: nodes[index] as string, x: M, y: rowTop(row), role };
  });
  const cx = M + W / 2;
  const links: DiagramLink[] = [];
  for (let row = 1; row < count; row++) {
    const a = pathIndexAt(row - 1);
    const b = pathIndexAt(row);
    const earlier = Math.min(a, b);
    const later = Math.max(a, b);
    const arrowAtLower = later === b;
    const yTop = rowTop(row - 1) + H;
    const yBottom = rowTop(row);
    links.push({
      d: `M${cx} ${yTop} V${yBottom}`,
      arrow: { x: cx, y: arrowAtLower ? yBottom : yTop, dir: arrowAtLower ? 'down' : 'up' },
      labelKey: stepKey(kinds[earlier] as StepKind, sexOf(nodes[earlier] as string), sexOf(nodes[later] as string)),
      labelX: cx + 12,
      labelY: (yTop + yBottom) / 2 + 4,
      labelAnchor: 'start'
    });
  }
  return {
    width: 2 * M + W,
    height: M * 2 + count * H + (count - 1) * GAP,
    nodes: placed,
    links,
    joins: [],
    peers: [],
    couple: null,
    shape: 'chain'
  };
}

/** Радиус дуг скобки: больше нельзя, иначе перед стрелкой не остаётся прямого куска (расчёт Расчётчика). */
const ARC = 12;

/**
 * Кто стоит слева в паре предков: мужчина слева, женщина справа. Если пол
 * одного неизвестен или скрыт, слева остаётся предок (или не-женщина рядом с женщиной).
 */
function ancestorStandsLeft(ancestorSex: string | null, otherSex: string | null): boolean {
  if (ancestorSex === 'female' && otherSex !== 'female') return false;
  if (otherSex === 'male' && ancestorSex !== 'male') return false;
  return true;
}

/**
 * Ветви: сверху общий предок (с супругом, если он общий родитель обеих ветвей),
 * от середины между ними скобка без подписей к двум колонкам; в первом ряду
 * между детьми предка — стрелка «Брат/Сестра»; ниже стрелки с подписями по
 * колонкам, а между колонками — как приходятся друг другу люди одного колена.
 * Скобка стоит по центру между колонками, поэтому от числа поколений в ветвях
 * не «ползёт», как и родители над детьми в самом древе.
 */
function layoutBranches(input: DiagramInput, blood: BloodShape): DiagramLayout {
  const { nodes, otherParentId, sexOf } = input;
  const { up, down } = blood;
  const levels = Math.max(up, down);
  const leftX = M;
  const rightX = M + W + BG;
  const leftCx = leftX + W / 2;
  const rightCx = rightX + W / 2;
  const mid = (leftCx + rightCx) / 2;
  const ancestorId = nodes[up] as string;
  const placed: DiagramNode[] = [];

  // Ряд 0: предок и, если есть, второй родитель; линия брака между ними.
  let couple: DiagramLayout['couple'] = null;
  let stemFrom: number;
  if (otherParentId) {
    const ancestorLeft = ancestorStandsLeft(sexOf(ancestorId), sexOf(otherParentId));
    const leftId = ancestorLeft ? ancestorId : otherParentId;
    const rightId = ancestorLeft ? otherParentId : ancestorId;
    const pairLeft = mid - PG / 2 - W;
    const pairRight = mid + PG / 2;
    placed.push(
      { id: leftId, x: pairLeft, y: rowTop(0), role: leftId === ancestorId ? 'ancestor' : 'other-parent' },
      { id: rightId, x: pairRight, y: rowTop(0), role: rightId === ancestorId ? 'ancestor' : 'other-parent' }
    );
    couple = { x1: pairLeft + W, x2: pairRight, y: rowTop(0) + H / 2 };
    stemFrom = couple.y;
  } else {
    placed.push({ id: ancestorId, x: mid - W / 2, y: rowTop(0), role: 'ancestor' });
    stemFrom = rowTop(0) + H;
  }

  // Скобка: вертикаль от пары (или от одинокого предка), горизонталь посередине
  // просвета до ряда 1, дуги и спуск к верху каждой карточки ряда 1.
  const barY = rowTop(1) - GAP / 2;
  const joins = [
    `M${mid} ${stemFrom} V${barY}`,
    `M${mid} ${barY} H${leftCx + ARC} Q${leftCx} ${barY} ${leftCx} ${barY + ARC} V${rowTop(1)}`,
    `M${mid} ${barY} H${rightCx - ARC} Q${rightCx} ${barY} ${rightCx} ${barY + ARC} V${rowTop(1)}`
  ];

  const links: DiagramLink[] = [];

  // Левая колонка: от первого человека вверх. Люди в ряду k — шаги вверх.
  for (let k = 1; k <= up; k++) {
    placed.push({ id: nodes[up - k] as string, x: leftX, y: rowTop(k), role: k === up ? 'from' : 'between' });
  }
  // Правая колонка: от потомка предка вниз ко второму человеку.
  for (let k = 1; k <= down; k++) {
    placed.push({ id: nodes[up + k] as string, x: rightX, y: rowTop(k), role: k === down ? 'to' : 'between' });
  }

  // Ряд 1: дети предка — всегда братья и сёстры (или единокровные): стрелка между ними.
  const leftChild = nodes[up - 1] as string;
  const rightChild = nodes[up + 1] as string;
  const siblingY = rowTop(1) + H / 2;
  links.push({
    d: `M${leftX + W} ${siblingY} H${rightX}`,
    arrow: { x: rightX, y: siblingY, dir: 'right' },
    labelKey: relationKeyFromPath(['up', 'down'], [sexOf(leftChild), sexOf(ancestorId), sexOf(rightChild)]) ?? 'rel-sibling',
    labelX: mid,
    labelY: siblingY - 10,
    labelAnchor: 'middle'
  });

  // Ряды ниже первого: вертикальные стрелки по колонкам, подпись по центру линии.
  for (let k = 2; k <= up; k++) {
    const childId = nodes[up - k] as string;
    const parentId = nodes[up - k + 1] as string;
    const yTop = rowTop(k - 1) + H;
    const yBottom = rowTop(k);
    links.push({
      d: `M${leftCx} ${yBottom} V${yTop}`,
      arrow: { x: leftCx, y: yTop, dir: 'up' },
      labelKey: stepKey('up', sexOf(childId), sexOf(parentId)),
      labelX: leftCx,
      labelY: (yTop + yBottom) / 2 + 4,
      labelAnchor: 'middle'
    });
  }
  for (let k = 2; k <= down; k++) {
    const parentId = nodes[up + k - 1] as string;
    const childId = nodes[up + k] as string;
    const yTop = rowTop(k - 1) + H;
    const yBottom = rowTop(k);
    links.push({
      d: `M${rightCx} ${yTop} V${yBottom}`,
      arrow: { x: rightCx, y: yBottom, dir: 'down' },
      labelKey: stepKey('down', sexOf(parentId), sexOf(childId)),
      labelX: rightCx,
      labelY: (yTop + yBottom) / 2 + 4,
      labelAnchor: 'middle'
    });
  }

  // Подпись между колонками там, где слева и справа стоят люди одного колена.
  const peers: DiagramPeers[] = [];
  for (let k = 2; k <= Math.min(up, down); k++) {
    peers.push({ degree: k - 1, x: mid, y: rowTop(k) + H / 2 });
  }

  return {
    width: 2 * M + 2 * W + BG,
    height: M * 2 + (levels + 1) * H + levels * GAP,
    nodes: placed,
    links,
    joins,
    peers,
    couple,
    shape: 'branches'
  };
}
