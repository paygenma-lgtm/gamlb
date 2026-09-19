import { useCallback, useEffect } from 'react';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { SiteHeader } from '@/shared/ui/SiteHeader';
import { SiteFooter } from '@/shared/ui/SiteFooter';
import type { SiteHeaderUser } from '@/shared/lib/siteHeader';
import { useTreeStore } from '@/shared/model/treeStore';
import { TreeCanvas } from '@/widgets/tree-canvas/ui/TreeCanvas';
import { useFamilyTree } from '@/widgets/tree-canvas/model/useFamilyTree';
import { PersonDrawer } from '@/widgets/person-drawer/ui/PersonDrawer';
import { AddPersonModal } from '@/features/add-person/ui/AddPersonModal';
import { PersonSearch } from '@/features/search-person/ui/PersonSearch';
import { ExportButtons } from '@/features/export-gedcom/ui/ExportButtons';

interface Props {
  /** Дерево берётся из адреса или из списка деревьев пользователя. */
  treeId: string;
  treeName?: string;
  /** Пользователь для шапки: имя, аватар, признак администратора. */
  user?: SiteHeaderUser | null;
}

/**
 * Экран семейного древа как страница сайта: общая шапка, панель инструментов,
 * холст, подвал. Отдельным приложением во весь экран он быть не должен —
 * человек переходит сюда из того же меню, что и в остальные разделы.
 */
export function App({ treeId, treeName, user = null }: Props) {
  const {
    selectedPersonId,
    mode,
    relativeAnchorId,
    query,
    selectPerson,
    openAddPerson,
    openEditPerson,
    closeEditor,
    setTreeId
  } = useTreeStore();

  useEffect(() => setTreeId(treeId), [treeId, setTreeId]);

  const { people, relationships, matchedIds } = useFamilyTree({ treeId, query, selectedPersonId });
  const selected = people.find((person) => person.id === selectedPersonId) ?? null;

  /** Escape закрывает панель — привычное поведение для боковых панелей. */
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') selectPerson(null);
    },
    [selectPerson]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  return (
    <div className="flex h-dvh flex-col bg-ink text-white">
      <SiteHeader user={user} />

      <a
        href="#tree-canvas"
        className="sr-only focus:not-sr-only focus:absolute focus:m-2 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-ink"
      >
        Перейти к древу
      </a>

      {/* Панель инструментов древа: счётчик, поиск и действия над деревом. */}
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-b border-white/10 px-4 py-3">
        <span className="text-sm text-white/70">
          <strong className="text-accent">{people.length}</strong> человек в дереве
        </span>

        <div className="w-full max-w-xs">
          <PersonSearch resultCount={matchedIds.size} />
        </div>

        <button
          type="button"
          onClick={() => openAddPerson(selectedPersonId)}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ink"
        >
          Добавить человека
        </button>

        <ExportButtons
          people={people}
          relationships={relationships}
          treeId={treeId}
          {...(treeName ? { treeName } : {})}
        />
      </div>

      <main id="tree-canvas" className="relative min-h-0 flex-1">
        <ErrorBoundary>
          <TreeCanvas treeId={treeId} />
        </ErrorBoundary>
      </main>

      <SiteFooter />

      {selected ? (
        <ErrorBoundary>
          <PersonDrawer
            person={selected}
            people={people}
            relationships={relationships}
            onClose={() => selectPerson(null)}
            onSelectPerson={selectPerson}
            onEdit={openEditPerson}
          />
        </ErrorBoundary>
      ) : null}

      {mode === 'add-person' ? (
        <AddPersonModal
          treeId={treeId}
          people={people}
          anchorId={relativeAnchorId}
          onClose={closeEditor}
          onCreated={selectPerson}
        />
      ) : null}
    </div>
  );
}
