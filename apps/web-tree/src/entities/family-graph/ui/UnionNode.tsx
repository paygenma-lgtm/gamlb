import { memo } from 'react';
import { Handle, Position } from 'reactflow';

export interface UnionNodeData {
  /** Родитель один: вместо кольца брака — простая точка ветвления. */
  readonly isSingleParent: boolean;
  /** Дата брака для подсказки; пусто — записи о браке нет. */
  readonly marriageHint: string;
  /** Ветви супругов пересекаются (брак родственников). */
  readonly pedigreeCollapse: boolean;
}

/**
 * Узел-союз: маленький круг между супругами, из которого выходят линии
 * к детям. Размер 24×24 — то же значение, что `UNION_SIZE` в раскладке.
 *
 * Точки соединения разнесены по назначению, и это не украшательство:
 * React Flow тянет линию именно к координате точки, поэтому при одной общей
 * точке линии супругов и линии к детям вышли бы из одного места и легли бы
 * друг на друга.
 *
 *   - `partner-left` и `partner-right` (`target`) — приём линий от супругов;
 *     какая сторона какому супругу достанется, решает раскладка по координатам;
 *   - `children-out` (`source`) — выход к детям.
 *
 * Неполная семья работает по той же схеме: узел просто смещён вбок от
 * единственного родителя — это делает раскладка, а не карточка.
 */
function UnionNodeComponent({ data }: { data: UnionNodeData }) {
  const title = data.isSingleParent
    ? 'Родитель один'
    : data.marriageHint
      ? `Брак: ${data.marriageHint}`
      : 'Союз';

  return (
    <div
      className={[
        'flex h-[24px] w-[24px] items-center justify-center rounded-full border text-[11px] leading-none',
        data.isSingleParent ? 'border-white/25 bg-panel' : 'border-accent/60 bg-panel',
        data.pedigreeCollapse ? 'ring-2 ring-amber-400/60' : ''
      ].join(' ')}
      title={title}
      aria-label={title}
    >
      <Handle type="target" position={Position.Left} id="partner-left" className="!h-2 !w-2 !bg-accent/70" />
      <Handle type="target" position={Position.Right} id="partner-right" className="!h-2 !w-2 !bg-accent/70" />
      <Handle type="source" position={Position.Bottom} id="children-out" className="!h-2 !w-2 !bg-accent/70" />
      <span aria-hidden="true" className="text-accent">
        {data.isSingleParent ? '·' : '⚭'}
      </span>
    </div>
  );
}

/** Союзов столько же, сколько пар: мемоизация обязательна. */
export const UnionNode = memo(UnionNodeComponent);
