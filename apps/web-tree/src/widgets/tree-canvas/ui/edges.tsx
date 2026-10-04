import { memo } from 'react';
import { BaseEdge, type EdgeProps } from 'reactflow';
import { childEdgePath, CORNER, partnerEdgePath, roundedPolyline } from '../model/edgePaths';

/**
 * Ортогональные линии родословной.
 *
 * Здесь только связывание с React Flow: сама геометрия живёт в
 * `model/edgePaths.ts` чистыми функциями, чтобы её можно было проверить
 * тестом без браузера и без компиляции на лету.
 */

/** Ребро «партнёр → союз»: прямая черта на высоте кольца. */
function PartnerEdgeComponent({ id, sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const path = partnerEdgePath(sourceX, sourceY, targetX, targetY);
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={12} />;
}

/**
 * Ребро «союз → ребёнок»: Т-образное разветвление.
 *
 * Линия опускается от кольца до середины между слоями, идёт по горизонтали
 * до колонки ребёнка и опускается в его верхний порт. Все дети одной пары
 * делят общую горизонталь, поэтому получается привычная «расчёска».
 * Дугой загибается только крайний ребёнок (`data.outer`, см. TreeCanvas).
 */
function ChildEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  markerEnd,
  data
}: EdgeProps<{ outer?: boolean; drop?: number }>) {
  const path = childEdgePath(sourceX, sourceY, targetX, targetY, data?.outer ?? true, data?.drop ?? 0);
  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} interactionWidth={12} />;
}

export const PartnerEdge = memo(PartnerEdgeComponent);
export const ChildEdge = memo(ChildEdgeComponent);

/** Значение вынесено, чтобы радиус скругления можно было менять одной правкой. */
export const EDGE_CORNER_RADIUS = CORNER;

export { roundedPolyline };
