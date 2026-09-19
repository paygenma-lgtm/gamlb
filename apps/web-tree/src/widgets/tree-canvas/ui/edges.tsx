import { memo } from 'react';
import { BaseEdge, type EdgeProps } from 'reactflow';

/**
 * Ортогональные линии родословной.
 *
 * Стандартные рёбра React Flow скруглены (Безье) либо, в случае `step`,
 * строят обход по своим правилам. Для генеалогии нужны строгие прямые углы
 * и предсказуемая точка схождения: линии обоих супругов должны входить
 * в кольцо союза ровно на его высоте, без крюка вниз и обратно вверх.
 *
 * Путь строится вручную, поэтому углы получаются ровными при любых
 * координатах, а форма линии не зависит от версии библиотеки.
 */

/** Отступ вниз от карточки, прежде чем линия уходит вбок. */
const DROP = 18;

/** Радиус скругления углов. Ноль — строгий прямой угол. */
const CORNER = 0;

/** Собирает ломаную по точкам. Скругление добавляется только при CORNER > 0. */
function polyline(points: ReadonlyArray<readonly [number, number]>): string {
  if (points.length === 0) return '';
  const first = points[0];
  if (!first) return '';
  const parts = [`M ${first[0]} ${first[1]}`];
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];
    if (!point) continue;
    parts.push(`L ${point[0]} ${point[1]}`);
  }
  return parts.join(' ');
}

/**
 * Ребро «партнёр → союз».
 *
 * Линия выходит из нижнего порта карточки, отступает вниз, идёт по
 * горизонтали до X союза и поднимается в его боковой порт. Схождение обоих
 * супругов происходит на одной высоте — высоте кольца.
 */
function PartnerEdgeComponent({ id, sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const turn = sourceY + DROP;
  const path = polyline([
    [sourceX, sourceY],
    [sourceX, turn],
    [targetX, turn],
    [targetX, targetY]
  ]);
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
  const path = polyline([
    [sourceX, sourceY],
    [sourceX, middle],
    [targetX, middle],
    [targetX, targetY]
  ]);
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={12} />;
}

export const PartnerEdge = memo(PartnerEdgeComponent);
export const ChildEdge = memo(ChildEdgeComponent);

/** Значение вынесено, чтобы скругление можно было включить одной правкой. */
export const EDGE_CORNER_RADIUS = CORNER;
