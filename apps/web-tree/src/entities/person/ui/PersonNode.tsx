import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import type { Person } from '../model/types';
import { lifeSpan } from '../model/mappers';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';

/**
 * Настройки показа карточки. Приходят из стора, а не из самой карточки:
 * одно и то же дерево может показываться по-разному (плотный режим для
 * большого дерева, подробный — для работы с одной ветвью).
 */
export interface CardDisplaySettings {
  readonly showLifeYears: boolean;
  readonly showBirthPlace: boolean;
  readonly showAvatar: boolean;
  readonly showActions: boolean;
}

/** Значения по умолчанию: подробная карточка. */
export const DEFAULT_CARD_DISPLAY: CardDisplaySettings = {
  showLifeYears: true,
  showBirthPlace: true,
  showAvatar: true,
  showActions: true
};

export interface PersonNodeData {
  readonly person: Person;
  readonly selected: boolean;
  readonly dimmed: boolean;
  readonly display: CardDisplaySettings;
  /** Добавить родственника от этой карточки. Кнопка скрыта, если действий нет. */
  readonly onAddRelative?: (personId: string) => void;
  /** Есть ли потомки, которых можно свернуть. */
  readonly hasDescendants: boolean;
  readonly collapsed: boolean;
  readonly onToggleCollapse?: (personId: string) => void;
}

/**
 * Карточка человека на холсте. Размер строго 200×96 — те же значения, что
 * и в раскладке (`NODE_WIDTH`, `NODE_HEIGHT`); иначе расчёт координат и
 * картинка разойдутся.
 *
 * Точек соединения ровно две, и обе заданы графом:
 *   - сверху `parent-in` — сюда приходит линия из союза родителей;
 *   - снизу `marriage-out` — отсюда линия идёт в союз, где человек партнёр.
 * Больше точек не нужно: к детям линия идёт не от человека, а от союза.
 */
function PersonNodeComponent({ data }: { data: PersonNodeData }) {
  const { person, selected, dimmed, display, onAddRelative, hasDescendants, collapsed, onToggleCollapse } = data;
  const name = person.fullName || 'Без имени';
  const years = display.showLifeYears ? lifeSpan(person) : '';
  const avatarUrl = display.showAvatar ? documentFileUrl(person.treeId, person.avatarDocumentId) : undefined;

  return (
    <div
      className={[
        'relative flex h-[96px] w-[200px] flex-col justify-center rounded-xl border px-3 py-2 text-center',
        'bg-panel text-white shadow-sm transition',
        selected ? 'border-accent ring-2 ring-accent/50' : 'border-white/15',
        dimmed ? 'opacity-30' : 'opacity-100',
        person.livingStatus === 'deceased' ? 'saturate-50' : ''
      ].join(' ')}
    >
      <Handle type="target" position={Position.Top} id="parent-in" className="!h-2 !w-2 !bg-accent/70" />
      <Handle type="source" position={Position.Bottom} id="marriage-out" className="!h-2 !w-2 !bg-accent/70" />

      <div className="flex items-center gap-2 text-left">
        {display.showAvatar ? (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-xs">
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
            ) : (
              <span aria-hidden="true">{initialsOf(name)}</span>
            )}
          </div>
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold leading-tight">{name}</div>
          {years ? <div className="truncate text-xs text-white/60">{years}</div> : null}
          {display.showBirthPlace && person.birthPlace ? (
            <div className="truncate text-[11px] text-white/45">{person.birthPlace}</div>
          ) : null}
        </div>
      </div>

      {display.showActions && onToggleCollapse && hasDescendants ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleCollapse(person.id);
          }}
          className="absolute -bottom-3 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-accent/60 bg-panel text-xs text-accent"
          aria-label={collapsed ? `Показать потомков: ${name}` : `Скрыть потомков: ${name}`}
          aria-pressed={collapsed}
          title={collapsed ? 'Показать потомков' : 'Скрыть потомков'}
        >
          {collapsed ? '+' : '−'}
        </button>
      ) : null}

      {display.showActions && onAddRelative ? (
        <button
          type="button"
          // Нажатие не должно доходить до холста: иначе клик и выделение
          // карточки сработают одновременно.
          onClick={(event) => {
            event.stopPropagation();
            onAddRelative(person.id);
          }}
          className="absolute bottom-1 right-2 rounded-md border border-white/20 px-2 py-0.5 text-[11px] text-white/70 hover:border-accent hover:text-white"
          aria-label={`Добавить родственника: ${name}`}
        >
          + родня
        </button>
      ) : null}
    </div>
  );
}

/** Карточек на большом дереве сотни, перерисовка идёт на каждое изменение графа. */
export const PersonNode = memo(PersonNodeComponent);
