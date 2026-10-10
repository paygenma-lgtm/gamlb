import { useId, useMemo, useState } from 'react';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { lifeSpan } from '@/entities/person/model/mappers';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import type { PersonSortMode } from '../model/ordering';
import { displayName, orderedPeople } from '../model/ordering';

interface Props {
  readonly people: readonly Person[];
  readonly relationships: readonly Relationship[];
  /** Выбор человека: список закрывается, и камера ведёт к его карточке. */
  readonly onSelect: (personId: string) => void;
  readonly onClose: () => void;
}

/**
 * Список персон дерева — вторая страница экрана древа.
 *
 * Тот же набор возможностей, что и в виджете на главной: два порядка (по
 * родству и по алфавиту) и переход к карточке на холсте. Добавлен поиск —
 * на дереве в тысячи человек листать список целиком бессмысленно.
 *
 * Список не виртуализируется: он показывает строки текста, а не холст, и
 * открывается по требованию. Если дерево вырастет настолько, что это станет
 * заметно, виртуализация добавится здесь, не трогая порядок сортировки.
 */
export function PersonListPage({ people, relationships, onSelect, onClose }: Props) {
  const [mode, setMode] = useState<PersonSortMode>('kinship');
  const [query, setQuery] = useState('');
  const searchId = useId();
  const titleId = useId();

  const items = useMemo(
    () => orderedPeople(people, relationships, mode, query),
    [mode, people, query, relationships]
  );

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-0 flex-col bg-ink text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-1.5 text-sm"
        >
          ← Назад к древу
        </button>

        <h2 id={titleId} className="text-lg font-semibold">
          Список персон
        </h2>

        <div className="flex rounded-lg border border-white/15" role="group" aria-label="Порядок списка">
          <SortButton active={mode === 'kinship'} onClick={() => setMode('kinship')}>
            По родству
          </SortButton>
          <SortButton active={mode === 'alpha'} onClick={() => setMode('alpha')}>
            По алфавиту
          </SortButton>
        </div>

        <label className="ml-auto text-sm" htmlFor={searchId}>
          <span className="sr-only">Поиск по имени</span>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по имени"
            className="w-56 rounded-lg border border-white/15 bg-black/20 px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </label>

        <span className="text-sm text-white/60">
          {items.length} из {people.length}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {items.length === 0 ? (
          <p className="py-8 text-center text-white/60">
            {people.length === 0 ? 'В дереве пока никого нет.' : 'Никто не найден по этому запросу.'}
          </p>
        ) : (
          <ul className="mx-auto grid max-w-4xl gap-1">
            {items.map((person) => (
              <li key={person.id}>
                <PersonRow person={person} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function SortButton({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'px-3 py-1.5 text-sm first:rounded-l-lg last:rounded-r-lg',
        active ? 'bg-accent/15 text-accent' : 'text-white/70 hover:text-white'
      ].join(' ')}
    >
      {children}
    </button>
  );
}

/** Строка списка: фотография, имя, годы жизни и сквозной номер. */
function PersonRow({ person, onSelect }: { person: Person; onSelect: (personId: string) => void }) {
  const name = displayName(person);
  const years = lifeSpan(person);
  const avatar = documentThumbnailUrl(person.treeId, person.avatarDocumentId);

  return (
    <button
      type="button"
      onClick={() => onSelect(person.id)}
      className="flex w-full items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-left hover:border-white/15 hover:bg-white/5"
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-xs"
      >
        {avatar ? (
          <img
            src={avatar}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            style={{
              objectPosition: `${person.avatar.offsetX}% ${person.avatar.offsetY}%`,
              transform: `scale(${person.avatar.scale / 100})`
            }}
          />
        ) : person.privacyMasked ? (
          // Скрытый живой — силуэт без пола, как на карточке.
          <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="opacity-50">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
          </svg>
        ) : (
          initialsOf(name) || '?'
        )}
      </span>

      <span className="min-w-0 flex-1 truncate">{name}</span>
      {years ? <span className="shrink-0 text-sm text-white/60">{years}</span> : null}
      <span className="shrink-0 text-xs text-white/35">№ {person.number}</span>
    </button>
  );
}
