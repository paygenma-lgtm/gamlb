import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import type { Person } from '../model/types';
import { lifeSpan } from '../model/mappers';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';
import type { CardDisplaySettings, CardTemplate } from '../model/displaySettings';
import { DEFAULT_CARD_DISPLAY } from '../model/displaySettings';

export type { CardDisplaySettings, CardTemplate };
export { DEFAULT_CARD_DISPLAY };

export interface PersonNodeData {
  readonly person: Person;
  readonly selected: boolean;
  readonly dimmed: boolean;
  readonly display: CardDisplaySettings;
  /** Есть ли потомки, которых можно свернуть. */
  readonly hasDescendants: boolean;
  readonly collapsed: boolean;
  /** Добавить родственника от этой карточки. */
  readonly onAddRelative?: (personId: string) => void;
  readonly onToggleCollapse?: (personId: string) => void;
  readonly onEdit?: (personId: string) => void;
}

/**
 * Заполненность профиля: доля заполненных полей из тех, что имеют смысл
 * для этого человека. Дата смерти считается только для умерших — у живого
 * её отсутствие не пробел.
 */
export function completenessOf(person: Person): number {
  const fields: boolean[] = [
    Boolean(person.givenName),
    Boolean(person.surname),
    person.sex !== 'unknown',
    Boolean(person.birthDate),
    Boolean(person.birthPlace),
    Boolean(person.avatarDocumentId)
  ];
  if (person.livingStatus === 'deceased') fields.push(Boolean(person.deathDate));
  const filled = fields.filter(Boolean).length;
  return Math.round((filled / fields.length) * 100);
}

/** Запасной знак, когда нет ни фотографии, ни имени: буква пола вместо пустого круга. */
function fallbackMark(person: Person, name: string): string {
  const initials = initialsOf(name);
  if (initials) return initials;
  if (person.sex === 'male') return 'М';
  if (person.sex === 'female') return 'Ж';
  return '?';
}

function Avatar({ person, name, size }: { person: Person; name: string; size: number }) {
  const url = documentFileUrl(person.treeId, person.avatarDocumentId);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-xs"
      style={{ width: size, height: size }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span aria-hidden="true">{fallbackMark(person, name)}</span>
      )}
    </div>
  );
}

/**
 * Карточка человека на холсте. Размер строго 200×96 — те же значения, что
 * и в раскладке (`NODE_WIDTH`, `NODE_HEIGHT`).
 *
 * Точек соединения две, обе заданы графом: сверху `parent-in` — линия из
 * союза родителей; снизу `marriage-out` — линия в союз, где человек партнёр.
 *
 * Шаблон и переключатели приходят из настроек: одна карточка, четыре вида.
 */
function PersonNodeComponent({ data }: { data: PersonNodeData }) {
  const { person, selected, dimmed, display, onAddRelative, hasDescendants, collapsed, onToggleCollapse, onEdit } = data;
  const name = person.fullName || 'Без имени';
  const years = display.showLifeYears ? lifeSpan(person) : '';
  const deceased = person.livingStatus === 'deceased';
  const template: CardTemplate = display.template;
  const completeness = display.showCompleteness ? completenessOf(person) : null;

  const opacity = dimmed ? 'opacity-30' : deceased && display.dimDeceased ? 'opacity-60' : 'opacity-100';

  return (
    <div
      className={[
        'relative flex h-[96px] w-[200px] flex-col justify-center rounded-xl border px-3 py-2',
        'bg-panel text-white shadow-sm transition',
        selected ? 'border-accent ring-2 ring-accent/50' : 'border-white/15',
        opacity
      ].join(' ')}
    >
      <Handle type="target" position={Position.Top} id="parent-in" className="!h-2 !w-2 !bg-accent/70" />
      <Handle type="source" position={Position.Bottom} id="marriage-out" className="!h-2 !w-2 !bg-accent/70" />

      {template === 'round' ? (
        <div className="flex flex-col items-center gap-1">
          {display.showAvatar ? <Avatar person={person} name={name} size={44} /> : null}
          <div className="w-full truncate text-center text-xs font-semibold leading-tight">{name}</div>
          {years ? <div className="truncate text-[11px] text-white/60">{years}</div> : null}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-left">
          {display.showAvatar && template !== 'compact' ? <Avatar person={person} name={name} size={36} /> : null}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold leading-tight">{name}</div>
            {years ? <div className="truncate text-xs text-white/60">{years}</div> : null}
            {template !== 'compact' && display.showBirthPlace && person.birthPlace ? (
              <div className="truncate text-[11px] text-white/45">{person.birthPlace}</div>
            ) : null}
            {template === 'detailed' && completeness !== null ? (
              <div
                className="mt-1 h-1 w-full overflow-hidden rounded bg-white/10"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completeness}
                aria-label="Заполненность профиля"
              >
                <div className="h-full bg-accent" style={{ width: `${completeness}%` }} />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {onToggleCollapse && hasDescendants ? (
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

      {display.showGhostButtons && onAddRelative ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAddRelative(person.id);
          }}
          className="absolute -right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-panel text-sm text-white/70 hover:border-accent hover:text-white"
          aria-label={`Добавить родственника: ${name}`}
          title="Добавить родственника"
        >
          +
        </button>
      ) : null}

      {display.showEditIcon && onEdit ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEdit(person.id);
          }}
          className="absolute right-2 top-1 text-[11px] text-white/50 hover:text-accent"
          aria-label={`Редактировать: ${name}`}
          title="Редактировать"
        >
          ✎
        </button>
      ) : null}
    </div>
  );
}

export const PersonNode = memo(PersonNodeComponent);
