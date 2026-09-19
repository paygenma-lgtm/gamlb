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
import { ExportButtons } from '@/features/export-gedcom/ui/ExportButtons';
import { TreeToolbar } from '@/widgets/tree-toolbar/ui/TreeToolbar';
import { PersonListPage } from '@/features/person-list/ui/PersonListPage';

interface Props {
  /** Дерево берётся из адреса или из списка деревьев пользователя. */
  treeId: string;
  treeName?: string;
  /** Главное лицо дерева, назначенное владельцем; null — первый внесённый. */
  rootPersonId?: string | null;
  /** Пользователь для шапки: имя, аватар, признак администратора. */
  user?: SiteHeaderUser | null;
  /** Роль в дереве: владельцу доступна панель доступов. */
  role?: string;
}

/**
 * Экран семейного древа как страница сайта: общая шапка, панель инструментов,
 * холст, подвал. Отдельным приложением во весь экран он быть не должен —
 * человек переходит сюда из того же меню, что и в остальные разделы.
 */
export function App({ treeId, treeName, rootPersonId = null, user = null, role = 'viewer' }: Props) {
  const {
    selectedPersonId,
    mode,
    relativeAnchorId,
    relativeKind,
    query,
    genLimit,
    lineFor,
    lineMode,
    view,
    setView,
    selectPerson,
    openAddPerson,
    openEditPerson,
    closeEditor,
    setTreeId
  } = useTreeStore();

  useEffect(() => setTreeId(treeId), [treeId, setTreeId]);

  const { people, relationships, matchedIds, visiblePeople } = useFamilyTree({
    treeId,
    query,
    selectedPersonId,
    lineFor,
    lineMode,
    genLimit
  });
  const selected = people.find((person) => person.id === selectedPersonId) ?? null;

  /**
   * Выбор человека в списке: список закрывается, человек выделяется. Камера
   * ведёт к его карточке сама — за это отвечает холст, он следит за выбором.
   */
  const handleSelectFromList = useCallback(
    (personId: string) => {
      setView('canvas');
      selectPerson(personId);
    },
    [selectPerson, setView]
  );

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

      <TreeToolbar
        treeId={treeId}
        people={people}
        visibleCount={visiblePeople.length}
        matchedCount={matchedIds.size}
        role={role}
      />

      {/* Добавление и экспорт — действия над всем деревом, держатся под панелью. */}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 px-4 py-1">
        <button
          type="button"
          onClick={() => openAddPerson(selectedPersonId)}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-ink"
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
          {view === 'persons' ? (
            <PersonListPage
              people={people}
              relationships={relationships}
              onSelect={handleSelectFromList}
              onClose={() => setView('canvas')}
            />
          ) : (
            <TreeCanvas treeId={treeId} rootPersonId={rootPersonId} />
          )}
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
          relationships={relationships}
          anchorId={relativeAnchorId}
          kind={relativeKind}
          onClose={closeEditor}
          onCreated={selectPerson}
        />
      ) : null}
    </div>
  );
}
