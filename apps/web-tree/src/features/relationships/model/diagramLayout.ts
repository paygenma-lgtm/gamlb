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
 * Чистые вычисления, без React: схему рисует `RelationDiagram`, а тест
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
  /** Просвет между ветвями. */
  branchGap: 96,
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
  readonly arrow: { readonly x: number; readonly y: number; readonly dir: 'up' | 'down' };
  /** Ключ слова на стрелке (`rel-*`). */
  readonly labelKey: string;
  readonly labelX: number;
  readonly labelY: number;
}

export interface DiagramLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly DiagramNode[];
  readonly links: readonly DiagramLink[];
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
      labelY: (yTop + yBottom) / 2 + 4
    });
  }
  return {
    width: 2 * M + W,
    height: M * 2 + count * H + (count - 1) * GAP,
    nodes: placed,
    links,
    couple: null,
    shape: 'chain'
  };
}

function layoutBranches(input: DiagramInput, blood: BloodShape): DiagramLayout {
  const { nodes, otherParentId, sexOf } = input;
  const { up, down } = blood;
  const levels = Math.max(up, down);
  const leftX = M;
  const rightX = M + W + BG;
  const centre = M + (2 * W + BG) / 2;
  const ancestorId = nodes[up] as string;
  const pairLeft = otherParentId ? centre - (2 * W + PG) / 2 : centre - W / 2;
  const ancestorCentre = pairLeft + W / 2;
  const placed: DiagramNode[] = [{ id: ancestorId, x: pairLeft, y: rowTop(0), role: 'ancestor' }];
  if (otherParentId) placed.push({ id: otherParentId, x: pairLeft + W + PG, y: rowTop(0), role: 'other-parent' });

  const links: DiagramLink[] = [];
  const elbow = (fromX: number, fromY: number, toX: number, toY: number): string => {
    if (fromX === toX) return `M${fromX} ${fromY} V${toY}`;
    const mid = (fromY + toY) / 2;
    return `M${fromX} ${fromY} V${mid} H${toX} V${toY}`;
  };

  // Левая ветвь: от первого человека вверх к предку. Пути идут вверх, стрелка у родителя.
  for (let k = 1; k <= up; k++) {
    const childId = nodes[up - k] as string;
    const parentId = nodes[up - k + 1] as string;
    const childX = leftX + W / 2;
    const childTop = rowTop(k);
    const parentBottom = rowTop(k - 1) + H;
    const parentX = k === 1 ? ancestorCentre : childX;
    placed.push({ id: childId, x: leftX, y: childTop, role: k === up ? 'from' : 'between' });
    links.push({
      d: elbow(childX, childTop, parentX, parentBottom),
      arrow: { x: parentX, y: parentBottom, dir: 'up' },
      labelKey: stepKey('up', sexOf(childId), sexOf(parentId)),
      labelX: childX + 10,
      labelY: childTop - 10
    });
  }
  // Правая ветвь: от предка вниз ко второму человеку. Стрелка у ребёнка.
  for (let k = 1; k <= down; k++) {
    const childId = nodes[up + k] as string;
    const parentId = nodes[up + k - 1] as string;
    const childX = rightX + W / 2;
    const childTop = rowTop(k);
    const parentBottom = rowTop(k - 1) + H;
    const parentX = k === 1 ? ancestorCentre : childX;
    placed.push({ id: childId, x: rightX, y: childTop, role: k === down ? 'to' : 'between' });
    links.push({
      d: elbow(parentX, parentBottom, childX, childTop),
      arrow: { x: childX, y: childTop, dir: 'down' },
      labelKey: stepKey('down', sexOf(parentId), sexOf(childId)),
      labelX: childX + 10,
      labelY: childTop - 10
    });
  }
  return {
    width: 2 * M + 2 * W + BG,
    height: M * 2 + (levels + 1) * H + levels * GAP,
    nodes: placed,
    links,
    couple: otherParentId ? { x1: pairLeft + W, x2: pairLeft + W + PG, y: rowTop(0) + H / 2 } : null,
    shape: 'branches'
  };
}
