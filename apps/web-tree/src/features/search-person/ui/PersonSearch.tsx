import { useId } from 'react';
import { useTreeStore } from '@/shared/model/treeStore';

/** Поиск по имени. Фильтрация идёт на клиенте: список людей уже загружен целиком. */
export function PersonSearch({ resultCount }: { resultCount: number }) {
  const id = useId();
  const query = useTreeStore((s) => s.query);
  const setQuery = useTreeStore((s) => s.setQuery);

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        Поиск по имени
      </label>
      <input
        id={id}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Поиск по имени"
        autoComplete="off"
        aria-describedby={`${id}-count`}
        className="w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-accent"
      />
      <span id={`${id}-count`} className="sr-only" aria-live="polite">
        {query.trim() ? `Найдено: ${resultCount}` : 'Фильтр не задан'}
      </span>
    </div>
  );
}
