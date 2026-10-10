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
/**
 * Точка соединения. Невидима: в виджете на главной никаких точек вокруг
 * кольца нет, а линию к ней ведёт React Flow.
 *
 * Размер — 2 × 2, точка прижата изнутри к краю кольца: React Flow ведёт
 * линию к дальнему краю точки, а свою ставит на 4 px за край, и с точкой
 * 8 × 8 линия супруга выходила на 4 px за кольцо — на карточку рядом
 * (замечание владельца 10.10: «линии от колец залазиют на карточки»).
 * Подробно — `HANDLE_CLASS` в `PersonNode.tsx`.
 */
const HANDLE_CLASS = '!h-0.5 !w-0.5 !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0';

/**
 * Два кольца с дужкой сверху — тот же значок, что рисует виджет на главной
 * (`homeMarriageBadge`). Символом это не набирается: знак ⚭ есть далеко не
 * в каждом шрифте, и вместо него браузер показывает точку или пустой квадрат.
 */
function MarriageRings() {
  return (
    <svg width="18" height="18" viewBox="-9 -9 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="-3" cy="1" r="4" />
      <circle cx="3" cy="1" r="4" />
      <path d="M-5 -5 L-2 -8 L2 -8 L5 -5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function UnionNodeComponent({ data }: { data: UnionNodeData }) {
  const title = data.isSingleParent
    ? 'Родитель один'
    : data.marriageHint
      ? `Брак: ${data.marriageHint}`
      : 'Союз';

  return (
    <div
      className={[
        'flex h-[24px] w-[24px] items-center justify-center rounded-full text-[11px] leading-none',
        // У неполной семьи значка нет вовсе: в виджете на главной линия к
        // детям идёт прямо от нижнего края карточки одинокого родителя.
        // Узел остаётся — он нужен раскладке и линиям, — но ничего не рисует.
        // Непрозрачная заливка у кольца обязательна: под ним проходит линия
        // брака, и без заливки она просвечивает сквозь значок.
        data.isSingleParent ? '' : 'border border-accent/60 bg-ink',
        data.pedigreeCollapse ? 'ring-2 ring-amber-400/60' : ''
      ].join(' ')}
      title={title}
      aria-label={title}
    >
      <Handle type="target" position={Position.Left} id="partner-left" className={`${HANDLE_CLASS} !left-0`} />
      <Handle type="target" position={Position.Right} id="partner-right" className={`${HANDLE_CLASS} !right-0`} />
      <Handle type="source" position={Position.Bottom} id="children-out" className={`${HANDLE_CLASS} !bottom-0`} />
      {data.isSingleParent ? null : (
        <span aria-hidden="true" className="text-accent">
          <MarriageRings />
        </span>
      )}
    </div>
  );
}

/** Союзов столько же, сколько пар: мемоизация обязательна. */
export const UnionNode = memo(UnionNodeComponent);
