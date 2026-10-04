import { useEffect, useId, useMemo, useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { useTreeStore } from '@/shared/model/treeStore';
import { useLang } from '@/shared/i18n/useLang';
import type { Person } from '@/entities/person/model/types';
import { lifeYears, shownName } from '@/entities/person/model/mappers';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import { matchRanges, searchPeople } from '../model/searchPeople';

/**
 * Поиск по имени во всём дереве — как «Найти в дереве» у MyHeritage и Ancestry.
 *
 * До 02.10.2026 поле только приглушало несовпавшие карточки на экране, а
 * человек из свёрнутого поколения не находился вовсе: владелец вводил
 * фамилию, и «ничего не происходило». Теперь под полем — список найденных с
 * фото, годами жизни и местом рождения; стрелки листают его, Enter выбирает.
 * Выбор делает человека корнем линии и ведёт к нему камеру.
 *
 * С 04.10.2026 (замечание владельца) поиск древо не приглушает: раньше,
 * пока в поле оставался текст, все несовпавшие карточки гасли, а при «ничего
 * не найдено» мутнело всё древо. Теперь поиск — только список; после выбора
 * поле очищается, а найденный выделен рамкой, как после щелчка. Список
 * показывает всех найденных и прокручивается. Esc закрывает список, второй
 * Esc очищает поле.
 *
 * Список прижат к правому краю поля: поле стоит последним в панели, и
 * длинный список тянется вниз по правой стороне экрана, а не по середине
 * дерева (решение владельца 02.10). Высота — до низа экрана.
 *
 * Даты и места в списке — те, что пришли с сервера: у живых для чужих глаз
 * они уже скрыты там, здесь ничего не добавляется. Текст выводится через
 * JSX, без `innerHTML`, — имена из базы экранирует React.
 */
export function PersonSearch({ people }: { people: readonly Person[] }) {
  const id = useId();
  const { t } = useLang();
  const query = useTreeStore((s) => s.query);
  const setQuery = useTreeStore((s) => s.setQuery);
  const focusPerson = useTreeStore((s) => s.focusPerson);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const result = useMemo(() => searchPeople(people, query), [people, query]);
  const hasQuery = query.trim().length > 0;
  const expanded = open && hasQuery;
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;

  // Новый запрос — подсветка снова на первой строке.
  useEffect(() => setActive(0), [query]);

  const pick = (personId: string) => {
    focusPerson(personId);
    setQuery('');
    setOpen(false);
  };

  // Список закрывается, только когда фокус ушёл за пределы поля и списка.
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = result.people.length;
    if (event.key === 'Escape') {
      // Первый Esc закрывает список, второй — очищает поле. Своё стирание
      // поля `type="search"` у браузера отключено, иначе первый же Esc
      // стирал бы текст.
      event.preventDefault();
      if (expanded) setOpen(false);
      else setQuery('');
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (count === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + count) % count);
      return;
    }
    if (event.key === 'Enter' && expanded && count > 0) {
      event.preventDefault();
      const chosen = result.people[Math.min(active, count - 1)];
      if (chosen) pick(chosen.id);
    }
  };

  const summary = !hasQuery
    ? ''
    : result.total === 0
      ? t('toolbar.searchNone')
      : `${t('toolbar.searchFound')}: ${result.total}`;

  return (
    <div className="relative" onBlur={handleBlur}>
      <label htmlFor={id} className="sr-only">
        {t('toolbar.search')}
      </label>
      <input
        id={id}
        type="search"
        role="combobox"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={t('toolbar.searchPlaceholder')}
        autoComplete="off"
        aria-autocomplete="list"
        aria-describedby={`${id}-count`}
        aria-controls={listId}
        aria-expanded={expanded}
        {...(expanded && result.people.length > 0 ? { 'aria-activedescendant': optionId(active) } : {})}
        className="w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-accent"
      />
      <span id={`${id}-count`} className="sr-only" aria-live="polite">
        {summary}
      </span>

      {expanded && (
        <div className="absolute right-0 top-full z-30 mt-2 w-full sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-white/15 bg-panel p-2 text-sm text-white shadow-xl">
          <p className="px-2 py-1 text-xs text-white/60">{summary}</p>
          {result.people.length > 0 && (
            <ul id={listId} role="listbox" aria-label={t('toolbar.search')} className="thin-scroll max-h-[calc(100dvh-12rem)] overflow-y-auto">
              {result.people.map((person, index) => (
                <li
                  key={person.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  // Фокус остаётся в поле: иначе клик по строке сначала
                  // закрыл бы список через blur и до выбора не дошёл бы.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(person.id)}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 ${
                    index === active ? 'bg-white/10' : ''
                  }`}
                >
                  <SearchAvatar person={person} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      <Highlighted text={shownName(person, { noName: t('card.noName'), hidden: t('card.hidden') })} query={query} />
                      {person.maidenName && !person.privacyMasked && (
                        <span className="text-white/60">
                          {' ('}
                          <Highlighted text={person.maidenName} query={query} />
                          {')'}
                        </span>
                      )}
                    </span>
                    <SearchDetails person={person} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Совпавшие части имени — жирным, как в подсказках MyHeritage. */
function Highlighted({ text, query }: { text: string; query: string }) {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let from = 0;
  ranges.forEach(([start, end]) => {
    parts.push(text.slice(from, start));
    parts.push(
      <mark key={start} className="bg-transparent font-semibold text-accent">
        {text.slice(start, end)}
      </mark>
    );
    from = end;
  });
  parts.push(text.slice(from));
  return <>{parts}</>;
}

/** Годы жизни и место рождения второй строкой; пусто — строки нет. */
function SearchDetails({ person }: { person: Person }) {
  const details = [lifeYears(person), person.birthPlace].filter(Boolean).join(' · ');
  if (!details) return null;
  return <span className="block truncate text-xs text-white/60">{details}</span>;
}

/** Миниатюра фото, а без него или при битом файле — инициалы, как на карточке. */
function SearchAvatar({ person }: { person: Person }) {
  const url = documentThumbnailUrl(person.treeId, person.avatarDocumentId);
  const [broken, setBroken] = useState(false);
  const initials = initialsOf(person.fullName) || '?';
  if (person.privacyMasked) {
    // Скрытый живой — силуэт без пола, как на карточке.
    return (
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10">
        <svg width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="text-white/40">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
        </svg>
      </span>
    );
  }
  if (url && !broken) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="h-8 w-8 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white/80"
    >
      {initials}
    </span>
  );
}
