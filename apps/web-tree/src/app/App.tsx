import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { SiteHeader } from '@/shared/ui/SiteHeader';
import { SiteFooter } from '@/shared/ui/SiteFooter';
import type { SiteHeaderUser } from '@/shared/lib/siteHeader';
import { useTreeStore } from '@/shared/model/treeStore';
import {
  clearView,
  loadView,
  pageWasReloaded,
  saveView,
  sessionViewStorage,
  viewFitsPeople
} from '@/shared/model/viewMemory';
import type { SavedView } from '@/shared/model/viewMemory';
import { TreeCanvas } from '@/widgets/tree-canvas/ui/TreeCanvas';
import { useFamilyTree } from '@/widgets/tree-canvas/model/useFamilyTree';
import { PersonDrawer } from '@/widgets/person-drawer/ui/PersonDrawer';
import { AddPersonModal } from '@/features/add-person/ui/AddPersonModal';
import { EditPersonModal } from '@/features/edit-person/ui/EditPersonModal';
import { TreeToolbar } from '@/widgets/tree-toolbar/ui/TreeToolbar';
import { PersonListPage } from '@/features/person-list/ui/PersonListPage';
import { AncestorChartPage } from '@/features/ancestor-chart/ui/AncestorChartPage';
import { DnaMatchesPage } from '@/features/dna/ui/DnaMatchesPage';
import { RelationshipsPage } from '@/features/relationships/ui/RelationshipsPage';
import { searchWithoutView } from '@/shared/api/locationParams';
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
  /** Человек из ссылки `?person=` (раздел ДНК): дерево открывается на нём. */
  focusPersonId?: string | null;
  /** Вид из ссылки `?view=relationships` (пункт «Отношения» в меню): дерево открывается сразу на нём. */
  startView?: 'relationships' | null;
}

/**
 * Экран семейного древа как страница сайта: общая шапка, панель инструментов,
 * холст, подвал. Отдельным приложением во весь экран он быть не должен —
 * человек переходит сюда из того же меню, что и в остальные разделы.
 */
export function App({ treeId, treeName, rootPersonId: serverRootId = null, user = null, role = 'viewer', focusPersonId = null, startView = null }: Props) {
  // Главное лицо: стартует с сервера и меняется, когда владелец назначил другого.
  const [rootPersonId, setRootPersonId] = useState<string | null>(serverRootId);
  useEffect(() => setRootPersonId(serverRootId), [serverRootId, treeId]);
  const {
    selectedPersonId,
    mode,
    relativeAnchorId,
    relativeKind,
    relativeSpouseId,
    genUp,
    genDown,
    lineFor,
    lineMode,
    view,
    setView,
    chartRootId,
    dnaPersonId,
    openAncestors,
    openRelationships,
    selectPerson,
    focusPerson,
    openDrawer,
    openAddPerson,
    openEditPerson,
    showFamily,
    closeEditor,
    setTreeId,
    ghostsOpen,
    closeGhosts,
    drawerOpen,
    closeDrawer,
    restoreView,
    requestZoom,
    album,
    setAlbum
  } = useTreeStore();

  /**
   * Открытие дерева — стартовый вид; после обновления страницы — тот вид,
   * на котором человек был (решение владельца 04.10, `viewMemory.ts`).
   * Восстановленный вид ждёт проверки: все ли его люди ещё в дереве.
   */
  const restoredView = useRef<SavedView | null>(null);
  useEffect(() => {
    setTreeId(treeId);
    // Ссылка из меню на «Отношения» главнее памяти вкладки: адрес сам называет вид.
    const saved = !startView && pageWasReloaded() ? loadView(sessionViewStorage(), treeId) : null;
    restoredView.current = saved;
    if (startView === 'relationships') openRelationships(null);
    else if (saved) restoreView(saved);
    // Ссылка из раздела ДНК: после установки дерева (она сбрасывает выбор) открыть его на нужном человеке;
    // восстановленный вид после обновления страницы главнее ссылки.
    else if (focusPersonId) focusPerson(focusPersonId);
  }, [treeId, setTreeId, restoreView, focusPersonId, focusPerson, startView, openRelationships]);

  // Из вида «Отношения» вышли — параметр `view` убирается из адреса, иначе обновление страницы вернуло бы в него.
  const sawRelationships = useRef(false);
  useEffect(() => {
    if (view === 'relationships') {
      sawRelationships.current = true;
      return;
    }
    if (!sawRelationships.current) return;
    sawRelationships.current = false;
    const next = searchWithoutView(window.location.search);
    if (next !== window.location.search) {
      window.history.replaceState(null, '', `${window.location.pathname}${next}${window.location.hash}`);
    }
  }, [view]);

  // Каждое изменение вида записывается в память вкладки.
  useEffect(
    () =>
      useTreeStore.subscribe((state) => {
        if (state.treeId !== treeId) return;
        saveView(sessionViewStorage(), treeId, {
          lineFor: state.lineFor,
          lineMode: state.lineMode,
          genUp: state.genUp,
          genDown: state.genDown,
          showCousins: state.showCousins,
          selectedPersonId: state.selectedPersonId,
          // Страница ДНК после обновления не восстанавливается: данные чужих людей
          // в памяти вкладки не держим, вид возвращается на холст.
          view: state.view === 'dna' ? 'canvas' : state.view === 'relationships' ? 'canvas' : state.view,
          chartRootId: state.chartRootId,
          collapsedIds: [...state.collapsedIds],
          viewport: state.viewport,
          album: state.album
        });
      }),
    [treeId]
  );

  const { people, relationships, isLoading, isError } = useFamilyTree({
    treeId,
    windowed: view === 'canvas',
    selectedPersonId,
    lineFor,
    lineMode,
    genUp,
    genDown,
    anchorId: rootPersonId
  });
  const selected = people.find((person) => person.id === selectedPersonId) ?? null;

  // Человека из восстановленного вида больше нет (удалён, сменился доступ) —
  // стартовый вид, без ошибки (мини-ТЗ 04.10, п. 3).
  useEffect(() => {
    const saved = restoredView.current;
    if (!saved || isLoading || isError) return;
    restoredView.current = null;
    if (viewFitsPeople(saved, new Set(people.map((person) => person.id)))) return;
    clearView(sessionViewStorage(), treeId);
    setTreeId(treeId);
    setView('canvas');
    requestZoom('fit');
  }, [isError, isLoading, people, requestZoom, setTreeId, setView, treeId]);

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
            className="rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-1.5 text-sm font-semibold"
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
          ) : view === 'relationships' ? (
            <RelationshipsPage
              people={people}
              relationships={relationships}
              rootId={anchorPersonId(people, rootPersonId)}
              selectedPersonId={selectedPersonId}
              onOpenPerson={handleSelectFromList}
              // Меню карточки: холст с человеком в центре и панель человека (в схеме остаёмся).
              onOpenTree={(id) => {
                setView('canvas');
                focusPerson(id);
              }}
              onOpenProfile={openDrawer}
              onClose={() => setView('canvas')}
            />
          ) : view === 'dna' && role === 'owner' ? (
            <DnaMatchesPage
              treeId={treeId}
              person={people.find((person) => person.id === dnaPersonId) ?? null}
              onClose={() => setView('canvas')}
            />
          ) : (
            <TreeCanvas treeId={treeId} rootPersonId={rootPersonId} isOwner={role === 'owner'} />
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
              onShowFamily={showFamily}
              album={album && view === 'canvas'}
              readOnly={role !== 'owner'}
              rootPersonId={rootPersonId}
              {...(role === 'owner' ? { onRootChanged: setRootPersonId } : {})}
              // «Открыть в древе»: обратно в «Древо», человек выбран, камера
              // едет к нему.
              onOpenInTree={(id) => {
                setAlbum(false);
                selectPerson(id);
              }}
            />
          </ErrorBoundary>
        ) : null}
      </main>

      <SiteFooter />

      {mode === 'edit-person' && selected ? (
        <EditPersonModal person={selected} relationships={relationships} people={people} onClose={closeEditor} />
      ) : null}

      {mode === 'add-person' ? (
        <AddPersonModal
          // Ключ пересоздаёт форму, когда за ребёнком сразу открывается форма
          // его второго родителя: иначе остались бы поля ребёнка.
          key={`${relativeAnchorId ?? ''}:${relativeKind ?? ''}`}
          treeId={treeId}
          people={people}
          relationships={relationships}
          anchorId={relativeAnchorId}
          kind={relativeKind}
          spouseOfId={relativeSpouseId}
          onClose={closeEditor}
          onCreated={selectPerson}
          onAddSecondParent={(childId, parentOf, parentKind) => openAddPerson(childId, parentKind, parentOf)}
        />
      ) : null}
    </div>
  );
}
