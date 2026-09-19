import { memo } from 'react';
import { BaseEdge, type EdgeProps } from 'reactflow';

/**
 * Ортогональные линии родословной.
 *
 * Стандартные рёбра React Flow скруглены (Безье) либо, в случае `step`,
 * строят обход по своим правилам. Для генеалогии нужны прямые углы
 * и предсказуемая точка схождения: линии обоих супругов должны входить
 * в кольцо союза ровно на его высоте, без крюка вниз и обратно вверх.
 *
 * Путь строится вручную, поэтому форма линии не зависит от версии
 * библиотеки, а повороты получаются такими же, как в виджете на главной
 * (`homeElbowPath` в `apps/web/index.html`): ломаная со скруглёнными углами.
 */

/**
 * Радиус скругления углов, как в виджете. На коротких отрезках ужимается,
 * чтобы дуги соседних поворотов не наехали друг на друга.
 */
const CORNER = 12;

/**
 * Координата, посаженная на пиксельную сетку.
 *
 * Куда садиться, решает чётность толщины. Линия шириной 2 px, проведённая
 * через целую координату, закрывает ровно два пикселя и выходит чёткой;
 * через половинную — задевает по половине с каждой стороны, и браузер
 * растушёвывает её в четыре бледные полосы. Для линии в один пиксель всё
 * наоборот, и потому в виджете стоит `Math.round(v) + 0.5`.
 *
 * Работает это только вместе с целым сдвигом холста и масштабом ровно 1 —
 * иначе умножение снова уводит координату между пикселями. За то и за
 * другое отвечает `TreeCanvas`.
 */
function snap(value: number): number {
  return Math.round(value);
}

/** Точка ломаной. */
type Point = readonly [number, number];

/** Короткая запись числа в пути: лишние знаки после запятой не нужны. */
function n(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Собирает ломаную со скруглёнными углами.
 *
 * Каждый внутренний угол заменяется дугой: отрезок укорачивается на радиус
 * с обеих сторон, а сам угол становится опорной точкой квадратичной кривой.
 * Радиус берётся не больше половины каждого из смежных отрезков — иначе на
 * близко стоящих карточках дуги перекрыли бы друг друга.
 *
 * Функция чистая: одни и те же точки дают один и тот же путь.
 */
export function roundedPolyline(points: readonly Point[], radius: number): string {
  const snapped: Point[] = points.map(([x, y]) => [snap(x), snap(y)] as const);

  const first = snapped[0];
  if (first === undefined) return '';
  if (snapped.length === 1) return `M ${n(first[0])} ${n(first[1])}`;

  const parts: string[] = [`M ${n(first[0])} ${n(first[1])}`];

  for (let i = 1; i < snapped.length - 1; i += 1) {
    const previous = snapped[i - 1];
    const corner = snapped[i];
    const next = snapped[i + 1];
    if (previous === undefined || corner === undefined || next === undefined) continue;

    const inLength = Math.hypot(corner[0] - previous[0], corner[1] - previous[1]);
    const outLength = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
    const r = Math.min(radius, inLength / 2, outLength / 2);

    // Слишком короткий отрезок скруглять нечем: остаётся прямой угол.
    if (r < 1 || inLength === 0 || outLength === 0) {
      parts.push(`L ${n(corner[0])} ${n(corner[1])}`);
      continue;
    }

    const startX = corner[0] + ((previous[0] - corner[0]) * r) / inLength;
    const startY = corner[1] + ((previous[1] - corner[1]) * r) / inLength;
    const endX = corner[0] + ((next[0] - corner[0]) * r) / outLength;
    const endY = corner[1] + ((next[1] - corner[1]) * r) / outLength;

    parts.push(`L ${n(startX)} ${n(startY)}`);
    parts.push(`Q ${n(corner[0])} ${n(corner[1])} ${n(endX)} ${n(endY)}`);
  }

  const last = snapped[snapped.length - 1];
  if (last !== undefined) parts.push(`L ${n(last[0])} ${n(last[1])}`);

  return parts.join(' ');
}

/**
 * Ребро «партнёр → союз».
 *
 * Кольцо союза стоит на высоте середины карточек, и линия выходит из боковой
 * стороны карточки — то есть с той же высоты. Поэтому обычно это просто
 * прямая горизонтальная черта, как в виджете на главной.
 *
 * Разная высота возможна только на испорченных данных (супруги оказались в
 * разных поколениях). Тогда рисуется ступенька через середину промежутка,
 * а не крюк вниз и обратно вверх.
 */
function PartnerEdgeComponent({ id, sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const sameRow = Math.abs(sourceY - targetY) < 1;
  const middleX = (sourceX + targetX) / 2;
  const path = sameRow
    ? roundedPolyline(
        [
          [sourceX, sourceY],
          [targetX, targetY]
        ],
        CORNER
      )
    : roundedPolyline(
        [
          [sourceX, sourceY],
          [middleX, sourceY],
          [middleX, targetY],
          [targetX, targetY]
        ],
        CORNER
      );
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={12} />;
}

/**
 * Ребро «союз → ребёнок»: Т-образное разветвление.
 *
 * Линия опускается от кольца до середины между слоями, идёт по горизонтали
 * до колонки ребёнка и опускается в его верхний порт. Все дети одной пары
 * делят общую горизонталь, поэтому получается привычная «расчёска».
 */
function ChildEdgeComponent({ id, sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const middle = sourceY + (targetY - sourceY) / 2;
  const path = roundedPolyline(
    [
      [sourceX, sourceY],
      [sourceX, middle],
      [targetX, middle],
      [targetX, targetY]
    ],
    CORNER
  );
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={12} />;
}

export const PartnerEdge = memo(PartnerEdgeComponent);
export const ChildEdge = memo(ChildEdgeComponent);

/** Значение вынесено, чтобы радиус скругления можно было менять одной правкой. */
export const EDGE_CORNER_RADIUS = CORNER;
