import { useCallback, useEffect } from 'react';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { useTreeStore } from '@/shared/model/treeStore';
import { TreeCanvas } from '@/widgets/tree-canvas/ui/TreeCanvas';
import { useFamilyTree } from '@/widgets/tree-canvas/model/useFamilyTree';
import { PersonDrawer } from '@/widgets/person-drawer/ui/PersonDrawer';
import { AddPersonModal } from '@/features/add-person/ui/AddPersonModal';
import { PersonSearch } from '@/features/search-person/ui/PersonSearch';
import { ExportButtons } from '@/features/export-gedcom/ui/ExportButtons';

interface Props {
  /** Дерево берётся из адреса или из настроек кабинета — сюда приходит уже готовым. */
  treeId: string;
  treeName?: string;
}

/** Экран семейного древа: панель инструментов, канвас, боковая панель, модалка. */
export function App({ treeId, treeName }: Props) {
  const { selectedPersonId, mode, relativeAnchorId, query, selectPerson, openAddPerson, openEditPerson, closeEditor, setTreeId } =
    useTreeStore();

  useEffect(() => setTreeId(treeId), [treeId, setTreeId]);

  const { people, relationships, matchedIds } = useFamilyTree({ treeId, query, selectedPersonId });
  const selected = people.find((p) => p.id === selectedPersonId) ?? null;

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
      <a href="#tree-canvas" className="sr-only focus:not-sr-only focus:absolute focus:m-2 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-ink">
        Перейти к древу
      </a>

      <header className="flex flex-col gap-2 border-b border-white/10 p-3 md:flex-row md:items-center md:justify-between">
        <div className="w-full md:max-w-xs">
          <PersonSearch resultCount={matchedIds.size} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddPerson(selectedPersonId)}
            className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-ink"
          >
            Добавить человека
          </button>
          <ExportButtons people={people} relationships={relationships} treeId={treeId} {...(treeName ? { treeName } : {})} />
        </div>
      </header>

      <main id="tree-canvas" className="relative min-h-0 flex-1">
        <ErrorBoundary>
          <TreeCanvas treeId={treeId} />
        </ErrorBoundary>
      </main>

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
