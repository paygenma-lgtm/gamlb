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

import { bloodShape, relationKeyFromPath } from './relationPath.ts';
import type { BloodShape, RelationSide, StepKind } from './relationPath.ts';

export const DIAGRAM = Object.freeze({
  // Компактная карточка (фото и имя, без дат) 120×96: шаг рядов 160, центры колонок на 240. Образец MyHeritage был 142×134.
  cardWidth: 120,
  cardHeight: 96,
  /** Просвет между рядами: в нём стрелка и подпись. */
  rowGap: 64,
  margin: 24,
  /** Просвет между ветвями: в нём стрелка между братьями и подпись «Двоюродные родственники». */
  branchGap: 120,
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
  /** Все такие линии: по одной на отрезок с общим вторым родителем (`couple` — первая). */
  readonly couples: readonly { readonly x1: number; readonly x2: number; readonly y: number }[];
  /** Какой вид выбран: ветви (чистая кровь), отрезки через брак или вертикальная цепочка. */
  readonly shape: 'branches' | 'segments' | 'chain';
}

export interface DiagramInput {
  readonly nodes: readonly string[];
  readonly kinds: readonly StepKind[];
  readonly blood: BloodShape | null;
  readonly otherParentId: string | null;
  /**
   * Второй родитель, общий для двух детей предка, — для каждого отрезка пути с браком.
   * Нет — только у единственного отрезка берётся `otherParentId`.
   */
  readonly otherParentOf?: (ancestorId: string, leftChildId: string, rightChildId: string) => string | null;
  /**
   * Сторона половинного родства двух детей предка (`halfSiblingSide`): `paternal` — единокровные,
   * `maternal` — единоутробные, null — обычные. Нет — подпись между детьми обычная.
   */
  readonly halfSideOf?: (ancestorId: string, leftChildId: string, rightChildId: string) => RelationSide | null;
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
  // Отрезки: путь с браком (до трёх) и чистое кровное родство «вверх, затем вниз» от двух поколений.
  const spouseSteps = kinds.filter((kind) => kind === 'spouse').length;
  if (spouseSteps <= MAX_SPOUSE_STEPS) {
    const segments = splitSegments(nodes, kinds);
    if (segments && (spouseSteps > 0 || (blood !== null && blood.up >= 1 && blood.down >= 1))) {
      return layoutSegments(input, segments);
    }
  }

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
    couples: [],
    shape: 'chain'
  };
}

/** Радиус дуг скобки: больше нельзя, иначе перед стрелкой не остаётся прямого куска (расчёт Расчётчика). */
const ARC = 12;

/** Больше трёх браков в пути схема читается плохо: остаётся вертикальная цепочка. */
const MAX_SPOUSE_STEPS = 3;

/** Зазор между отрезками пути под горизонтальную стрелку «Жена/Муж» и её подпись. */
const SPOUSE_GAP = 110;

/**
 * Кто стоит слева в паре предков: мужчина слева, женщина справа. Если пол
 * одного неизвестен или скрыт, слева остаётся предок (или не-женщина рядом с женщиной).
 */
function ancestorStandsLeft(ancestorSex: string | null, otherSex: string | null): boolean {
  if (ancestorSex === 'female' && otherSex !== 'female') return false;
  if (otherSex === 'male' && ancestorSex !== 'male') return false;
  return true;
}

/** Отрезок пути между браками: `up` шагов вверх, затем `down` вниз. */
interface Segment {
  readonly nodes: readonly string[];
  readonly up: number;
  readonly down: number;
}

/** Режет путь по шагам «супруг»; null, если в каком-то отрезке шаги идут не «вверх, затем вниз». */
function splitSegments(nodes: readonly string[], kinds: readonly StepKind[]): Segment[] | null {
  const segments: Segment[] = [];
  let start = 0;
  for (let i = 0; i <= kinds.length; i++) {
    if (i < kinds.length && kinds[i] !== 'spouse') continue;
    const shape = bloodShape(kinds.slice(start, i));
    if (!shape) return null;
    segments.push({ nodes: nodes.slice(start, i + 1), up: shape.up, down: shape.down });
    start = i + 1;
  }
  return segments;
}

/**
 * Схема по отрезкам. Каждый отрезок — «вверх до общего предка и вниз»: две колонки
 * с предком и его супругом сверху, скобкой без подписей и стрелкой «Брат/Сестра»
 * между детьми предка (или одна колонка вверх либо вниз, или одна карточка). Отрезки
 * стоят слева направо и соединены горизонтальной стрелкой «Жена/Муж»: супруги на
 * одном ряду. Скобка стоит по центру между колонками, поэтому от числа поколений
 * в ветвях не «ползёт», как и родители над детьми в самом древе.
 */
function layoutSegments(input: DiagramInput, segments: readonly Segment[]): DiagramLayout {
  const { nodes: pathNodes, sexOf } = input;
  const used = new Set(pathNodes);

  // Ряды: у первого человека 0, предок отрезка выше него на `up` рядов, конец отрезка — ряд предка плюс `down`.
  const rows: { from: number; anc: number; end: number }[] = [];
  let from = 0;
  for (const seg of segments) {
    const anc = from - seg.up;
    const end = anc + seg.down;
    rows.push({ from, anc, end });
    from = end;
  }
  const minRow = Math.min(...rows.map((r) => r.anc));
  const maxRow = Math.max(...rows.map((r) => Math.max(r.from, r.end)));
  const rowTop = (row: number): number => M + (row - minRow) * (H + GAP);
  const rowCount = maxRow - minRow + 1;

  const placed: DiagramNode[] = [];
  const links: DiagramLink[] = [];
  const joins: string[] = [];
  const peers: DiagramPeers[] = [];
  const couples: { x1: number; x2: number; y: number }[] = [];
  const lastSegment = segments.length - 1;
  const lastNodeId = pathNodes[pathNodes.length - 1] as string;
  const roleOf = (id: string, index: number, segIndex: number): DiagramRole =>
    segIndex === 0 && index === 0 ? 'from' : segIndex === lastSegment && id === lastNodeId ? 'to' : 'between';

  const widthOf = (seg: Segment): number => (seg.up >= 1 && seg.down >= 1 ? 2 * W + BG : W);
  const xs: number[] = [];
  let cursor = M;
  for (const seg of segments) {
    xs.push(cursor);
    cursor += widthOf(seg) + SPOUSE_GAP;
  }

  segments.forEach((seg, segIndex) => {
    const x0 = xs[segIndex] as number;
    const { from: fromRow, anc } = rows[segIndex] as { from: number; anc: number };
    const { up, down } = seg;

    if (up >= 1 && down >= 1) {
      const leftX = x0;
      const rightX = x0 + W + BG;
      const leftCx = leftX + W / 2;
      const rightCx = rightX + W / 2;
      const mid = (leftCx + rightCx) / 2;
      const ancestorId = seg.nodes[up] as string;
      const leftChild = seg.nodes[up - 1] as string;
      const rightChild = seg.nodes[up + 1] as string;

      // Ряд предка: он и, если есть, второй родитель; линия брака между ними.
      const candidate = input.otherParentOf
        ? input.otherParentOf(ancestorId, leftChild, rightChild)
        : segments.length === 1
          ? input.otherParentId
          : null;
      const otherParentId = candidate && !used.has(candidate) ? candidate : null;
      if (otherParentId) used.add(otherParentId);
      let stemFrom: number;
      if (otherParentId) {
        const ancestorLeft = ancestorStandsLeft(sexOf(ancestorId), sexOf(otherParentId));
        const leftId = ancestorLeft ? ancestorId : otherParentId;
        const rightId = ancestorLeft ? otherParentId : ancestorId;
        const pairLeft = mid - PG / 2 - W;
        const pairRight = mid + PG / 2;
        placed.push(
          { id: leftId, x: pairLeft, y: rowTop(anc), role: leftId === ancestorId ? 'ancestor' : 'other-parent' },
          { id: rightId, x: pairRight, y: rowTop(anc), role: rightId === ancestorId ? 'ancestor' : 'other-parent' }
        );
        const couple = { x1: pairLeft + W, x2: pairRight, y: rowTop(anc) + H / 2 };
        couples.push(couple);
        stemFrom = couple.y;
      } else {
        placed.push({ id: ancestorId, x: mid - W / 2, y: rowTop(anc), role: 'ancestor' });
        stemFrom = rowTop(anc) + H;
      }

      // Скобка: вертикаль от пары (или от одинокого предка), горизонталь посередине
      // просвета до первого ряда детей, дуги и спуск к верху каждой карточки.
      const barY = rowTop(anc + 1) - GAP / 2;
      joins.push(
        `M${mid} ${stemFrom} V${barY}`,
        `M${mid} ${barY} H${leftCx + ARC} Q${leftCx} ${barY} ${leftCx} ${barY + ARC} V${rowTop(anc + 1)}`,
        `M${mid} ${barY} H${rightCx - ARC} Q${rightCx} ${barY} ${rightCx} ${barY + ARC} V${rowTop(anc + 1)}`
      );

      // Левая колонка: от первого человека отрезка вверх; правая: от потомка предка вниз.
      for (let k = 1; k <= up; k++) {
        const id = seg.nodes[up - k] as string;
        placed.push({ id, x: leftX, y: rowTop(anc + k), role: roleOf(id, up - k, segIndex) });
      }
      for (let k = 1; k <= down; k++) {
        const id = seg.nodes[up + k] as string;
        placed.push({ id, x: rightX, y: rowTop(anc + k), role: roleOf(id, up + k, segIndex) });
      }

      // Первый ряд: дети предка — братья и сёстры (или единокровные): стрелка между ними.
      const siblingY = rowTop(anc + 1) + H / 2;
      links.push({
        d: `M${leftX + W} ${siblingY} H${rightX}`,
        arrow: { x: rightX, y: siblingY, dir: 'right' },
        labelKey:
          relationKeyFromPath(
            ['up', 'down'],
            [sexOf(leftChild), sexOf(ancestorId), sexOf(rightChild)],
            input.halfSideOf ? input.halfSideOf(ancestorId, leftChild, rightChild) : null
          ) ?? 'rel-sibling',
        labelX: mid,
        labelY: siblingY - 10,
        labelAnchor: 'middle'
      });
      // Ниже первого ряда: вертикальные стрелки по колонкам, подпись по центру линии.
      for (let k = 2; k <= up; k++) {
        const childId = seg.nodes[up - k] as string;
        const parentId = seg.nodes[up - k + 1] as string;
        const yTop = rowTop(anc + k - 1) + H;
        const yBottom = rowTop(anc + k);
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
        const parentId = seg.nodes[up + k - 1] as string;
        const childId = seg.nodes[up + k] as string;
        const yTop = rowTop(anc + k - 1) + H;
        const yBottom = rowTop(anc + k);
        links.push({
          d: `M${rightCx} ${yTop} V${yBottom}`,
          arrow: { x: rightCx, y: yBottom, dir: 'down' },
          labelKey: stepKey('down', sexOf(parentId), sexOf(childId)),
          labelX: rightCx,
          labelY: (yTop + yBottom) / 2 + 4,
          labelAnchor: 'middle'
        });
      }
      // Между колонками — как приходятся друг другу люди одного колена.
      for (let k = 2; k <= Math.min(up, down); k++) {
        peers.push({ degree: k - 1, x: mid, y: rowTop(anc + k) + H / 2 });
      }
      return;
    }

    // Одна колонка: вверх к предку (предок сверху), вниз к потомкам или одна карточка.
    const cx = x0 + W / 2;
    if (up >= 1) {
      for (let k = 0; k <= up; k++) {
        const id = seg.nodes[k] as string;
        placed.push({ id, x: x0, y: rowTop(fromRow - k), role: roleOf(id, k, segIndex) });
      }
      for (let k = 1; k <= up; k++) {
        const yTop = rowTop(fromRow - k) + H;
        const yBottom = rowTop(fromRow - k + 1);
        links.push({
          d: `M${cx} ${yBottom} V${yTop}`,
          arrow: { x: cx, y: yTop, dir: 'up' },
          labelKey: stepKey('up', sexOf(seg.nodes[k - 1] as string), sexOf(seg.nodes[k] as string)),
          labelX: cx,
          labelY: (yTop + yBottom) / 2 + 4,
          labelAnchor: 'middle'
        });
      }
    } else {
      for (let k = 0; k <= down; k++) {
        const id = seg.nodes[k] as string;
        placed.push({ id, x: x0, y: rowTop(fromRow + k), role: roleOf(id, k, segIndex) });
      }
      for (let k = 1; k <= down; k++) {
        const yTop = rowTop(fromRow + k - 1) + H;
        const yBottom = rowTop(fromRow + k);
        links.push({
          d: `M${cx} ${yTop} V${yBottom}`,
          arrow: { x: cx, y: yBottom, dir: 'down' },
          labelKey: stepKey('down', sexOf(seg.nodes[k - 1] as string), sexOf(seg.nodes[k] as string)),
          labelX: cx,
          labelY: (yTop + yBottom) / 2 + 4,
          labelAnchor: 'middle'
        });
      }
    }
  });

  // Брак: горизонтальная стрелка от последнего человека отрезка к первому человеку следующего, на одном ряду.
  for (let i = 0; i + 1 < segments.length; i++) {
    const prev = segments[i] as Segment;
    const next = segments[i + 1] as Segment;
    const y = rowTop((rows[i + 1] as { from: number }).from) + H / 2;
    const x1 = (xs[i] as number) + widthOf(prev);
    const x2 = xs[i + 1] as number;
    links.push({
      d: `M${x1} ${y} H${x2}`,
      arrow: { x: x2, y, dir: 'right' },
      labelKey:
        relationKeyFromPath(['spouse'], [sexOf(prev.nodes[prev.nodes.length - 1] as string), sexOf(next.nodes[0] as string)]) ?? 'rel-spouse',
      labelX: (x1 + x2) / 2,
      labelY: y - 10,
      labelAnchor: 'middle'
    });
  }

  const only = segments.length === 1;
  return {
    width: cursor - SPOUSE_GAP + M,
    height: 2 * M + rowCount * H + (rowCount - 1) * GAP,
    nodes: placed,
    links,
    joins,
    peers,
    couple: couples[0] ?? null,
    couples,
    shape: only ? 'branches' : 'segments'
  };
}
