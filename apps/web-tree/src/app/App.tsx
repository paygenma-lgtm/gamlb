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
import { EditPersonModal } from '@/features/edit-person/ui/EditPersonModal';
import { TreeToolbar } from '@/widgets/tree-toolbar/ui/TreeToolbar';
import { PersonListPage } from '@/features/person-list/ui/PersonListPage';
import { AncestorChartPage } from '@/features/ancestor-chart/ui/AncestorChartPage';
import { anchorPersonId } from '@/widgets/tree-canvas/model/visibility';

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
    genUp,
    genDown,
    lineFor,
    lineMode,
    view,
    setView,
    chartRootId,
    openAncestors,
    selectPerson,
    openAddPerson,
    openEditPerson,
    closeEditor,
    setTreeId,
    ghostsOpen,
    closeGhosts,
    drawerOpen,
    closeDrawer
  } = useTreeStore();

  useEffect(() => setTreeId(treeId), [treeId, setTreeId]);

  const { people, relationships, matchedIds, visiblePeople } = useFamilyTree({
    treeId,
    query,
    selectedPersonId,
    lineFor,
    lineMode,
    genUp,
    genDown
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

  /**
   * Escape — в два шага: сначала закрывает меню добавления родни, если оно
   * открыто, затем снимает выбор и закрывает панель (замечание владельца
   * 24.09: меню закрывалось плохо). Формы держат Escape сами.
   */
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || mode !== 'idle') return;
      if (drawerOpen) closeDrawer();
      else if (ghostsOpen && selectedPersonId) closeGhosts();
      else selectPerson(null);
    },
    [closeDrawer, closeGhosts, drawerOpen, ghostsOpen, mode, selectPerson, selectedPersonId]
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
        relationships={relationships}
        {...(treeName ? { treeName } : {})}
      />

      {/* Строки «Добавить человека» под панелью нет (владелец 19.09: удалить):
          родню добавляют кнопки вокруг выбранной карточки. Кнопка остаётся
          только для пустого дерева — иначе первого человека внести нечем. */}
      {people.length === 0 ? (
        <div className="flex shrink-0 items-center justify-end px-4 py-1">
          <button
            type="button"
            onClick={() => openAddPerson(null)}
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-ink"
          >
            Добавить человека
          </button>
        </div>
      ) : null}

      <main id="tree-canvas" className="relative min-h-0 flex-1">
        <ErrorBoundary>
          {view === 'persons' ? (
            <PersonListPage
              people={people}
              relationships={relationships}
              onSelect={handleSelectFromList}
              onClose={() => setView('canvas')}
            />
          ) : view === 'ancestors' ? (
            <AncestorChartPage
              people={people}
              relationships={relationships}
              // Без явного корня — главное лицо дерева, как и у холста.
              rootId={chartRootId ?? anchorPersonId(people, rootPersonId)}
              selectedPersonId={selectedPersonId}
              onSelect={selectPerson}
              onReroot={openAncestors}
              onClose={() => setView('canvas')}
            />
          ) : (
            <TreeCanvas treeId={treeId} rootPersonId={rootPersonId} />
          )}
        </ErrorBoundary>

        {/* Панель персоны живёт внутри области холста, а не поверх всего
            экрана: так её верх лежит под строкой инструментов дерева, а не
            под шапкой сайта (замечание владельца 20.09, повторено 24.09). */}
        {drawerOpen && selected ? (
          <ErrorBoundary>
            <PersonDrawer
              person={selected}
              people={people}
              relationships={relationships}
              // Закрытие убирает панель, но выбор с человека не снимает:
              // карточка остаётся выделенной, дерево не перестраивается.
              onClose={closeDrawer}
              onSelectPerson={selectPerson}
              onEdit={openEditPerson}
            />
          </ErrorBoundary>
        ) : null}
      </main>

      <SiteFooter />

      {mode === 'edit-person' && selected ? (
        <EditPersonModal person={selected} onClose={closeEditor} />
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
