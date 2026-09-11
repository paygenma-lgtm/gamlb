import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import type { Person } from '../model/types';
import { lifeSpan } from '../model/mappers';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';

export interface PersonNodeData {
  person: Person;
  selected: boolean;
  dimmed: boolean;
}

/**
 * Карточка человека на канвасе.
 *
 * Точки соединения разнесены по назначению: сверху и снизу — родительские связи,
 * слева и справа — супружеские, иначе React Flow сводит линию брака в ту же точку,
 * что и линию к детям, и они накладываются.
 *
 * Вся текстовая подстановка идёт через JSX, то есть экранируется React;
 * единственный внешний адрес — аватар — проверяется на формат UUID.
 */
function PersonNodeComponent({ data }: { data: PersonNodeData }) {
  const { person, selected, dimmed } = data;
  const years = lifeSpan(person);
  const avatarUrl = documentFileUrl(person.treeId, person.avatarDocumentId);
  const name = person.fullName || 'Без имени';

  return (
    <div
      className={[
        'w-[200px] rounded-xl border px-3 py-2 text-center transition',
        'bg-panel text-white shadow-sm',
        selected ? 'border-accent ring-2 ring-accent/50' : 'border-white/15',
        dimmed ? 'opacity-30' : 'opacity-100',
        person.livingStatus === 'deceased' ? 'saturate-50' : ''
      ].join(' ')}
    >
      <Handle type="target" position={Position.Top} id="parent-top" className="!bg-accent/70" />
      <Handle type="source" position={Position.Bottom} id="child-bottom" className="!bg-accent/70" />
      <Handle type="source" position={Position.Right} id="spouse-right" className="!bg-accent/70" />
      <Handle type="target" position={Position.Left} id="spouse-left" className="!bg-accent/70" />

      <div className="mx-auto mb-1 flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-sm">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span aria-hidden="true">{initialsOf(name)}</span>
        )}
      </div>
      <div className="truncate text-sm font-semibold">{name}</div>
      {years ? <div className="text-xs text-white/60">{years}</div> : null}
      {person.birthPlace ? <div className="truncate text-[11px] text-white/45">{person.birthPlace}</div> : null}
    </div>
  );
}

/** Нод перерисовывается на каждое изменение графа, поэтому мемоизируем. */
export const PersonNode = memo(PersonNodeComponent);
