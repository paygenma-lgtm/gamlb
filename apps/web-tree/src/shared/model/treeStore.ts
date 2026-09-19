import { create } from 'zustand';
import type { LineMode } from '@/widgets/tree-canvas/model/visibility';
import { MAX_GEN_LIMIT, MIN_GEN_LIMIT, nextLineState } from '@/widgets/tree-canvas/model/visibility';
import type { CardDisplaySettings } from '@/entities/person/model/displaySettings';
import type { RelativeKind } from '@/entities/relationship/model/relativeKinds';
import { browserStorage, loadDisplaySettings, saveDisplaySettings } from '@/entities/person/model/displaySettings';

/** Что именно открыто в модальном окне добавления. */
export type EditorMode = 'idle' | 'add-person' | 'edit-person';

/** Страница экрана: холст с деревом или список персон. */
export type TreeView = 'canvas' | 'persons';

interface TreeState {
  /** Дерево, с которым работает кабинет. */
  treeId: string | null;
  /** Человек, выбранный кликом по ноде: под него открывается боковая панель. */
  selectedPersonId: string | null;
  /** Режим редактирования — модалка добавления/правки. */
  mode: EditorMode;
  /** Человек, к которому привязывается создаваемая карточка (мать/отец/супруг/ребёнок). */
  relativeAnchorId: string | null;
  /**
   * Вид родства с нажатой кнопки: отец, мать, сын, дочь, брат, сестра, супруг.
   * `null` — карточку добавляют без связи, из панели инструментов.
   */
  relativeKind: RelativeKind | null;
  /** Строка поиска по имени. */
  query: string;
  /** Человек, чья линия раскрыта; null — линия главного лица дерева. */
  lineFor: string | null;
  /** Линия целиком или только своя семья. */
  lineMode: LineMode;
  /** Деление ползунка поколений, 1…5; пятое снимает ограничение. */
  genLimit: number;
  /** Показывать ли боковые ветви: дядей, тёть и двоюродных. */
  showCousins: boolean;
  /** Открытая страница: дерево или список персон. */
  view: TreeView;
  /**
   * Открыто ли меню добавления родни у выбранного человека.
   *
   * Выбор человека открывает его заново; кнопка «Закрыть» гасит меню, но
   * оставляет человека выбранным — панель с его данными не должна пропадать.
   */
  ghostsOpen: boolean;
  /** Люди, чьи потомки свёрнуты. Новое множество на каждое изменение. */
  collapsedIds: ReadonlySet<string>;
  /** Настройки показа карточек; читаются из localStorage при старте. */
  display: CardDisplaySettings;

  setTreeId: (id: string | null) => void;
  selectPerson: (id: string | null) => void;
  openAddPerson: (anchorId?: string | null, kind?: RelativeKind | null) => void;
  openEditPerson: (id: string) => void;
  closeEditor: () => void;
  setQuery: (value: string) => void;
  /** Раскрывает линию человека; повторный вызов оставляет только семью. */
  toggleLine: (personId: string) => void;
  setGenLimit: (value: number) => void;
  setShowCousins: (value: boolean) => void;
  setView: (value: TreeView) => void;
  closeGhosts: () => void;
  /** Сворачивает или раскрывает потомков человека. */
  toggleCollapse: (personId: string) => void;
  /** Забывает человека во всех местах состояния: после удаления на сервере. */
  forgetPerson: (personId: string) => void;
  /** Меняет часть настроек показа и сразу сохраняет их. */
  setDisplay: (patch: Partial<CardDisplaySettings>) => void;
}

/** Глобальное состояние кабинета: выбранный человек, режим редактирования, поиск. */
export const useTreeStore = create<TreeState>((set) => ({
  treeId: null,
  selectedPersonId: null,
  mode: 'idle',
  relativeAnchorId: null,
  relativeKind: null,
  query: '',
  lineFor: null,
  lineMode: 'line',
  genLimit: 2,
  showCousins: false,
  view: 'canvas',
  ghostsOpen: true,
  collapsedIds: new Set<string>(),
  display: loadDisplaySettings(browserStorage()),

  setTreeId: (id) =>
    set({ treeId: id, selectedPersonId: null, lineFor: null, lineMode: 'line', collapsedIds: new Set<string>() }),
  selectPerson: (id) => set({ selectedPersonId: id, ghostsOpen: true }),
  openAddPerson: (anchorId = null, kind = null) =>
    set({ mode: 'add-person', relativeAnchorId: anchorId, relativeKind: kind }),
  openEditPerson: (id) => set({ mode: 'edit-person', selectedPersonId: id }),
  closeEditor: () => set({ mode: 'idle', relativeAnchorId: null, relativeKind: null }),
  setQuery: (value) => set({ query: value }),
  toggleLine: (personId) =>
    set((state) => nextLineState({ lineFor: state.lineFor, lineMode: state.lineMode }, personId)),
  // Значение ползунка держим в границах: выше пятого деления смысла нет,
  // ниже первого линия схлопнулась бы в одного человека.
  setGenLimit: (value) =>
    set({ genLimit: Math.min(MAX_GEN_LIMIT, Math.max(MIN_GEN_LIMIT, Math.round(value))) }),
  setShowCousins: (value) => set({ showCousins: value }),
  setView: (value) => set({ view: value }),
  closeGhosts: () => set({ ghostsOpen: false }),
  toggleCollapse: (personId) =>
    set((state) => {
      // Множество копируется: хуки замечают изменение только по новой ссылке.
      const next = new Set(state.collapsedIds);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return { collapsedIds: next };
    }),
  setDisplay: (patch) =>
    set((state) => {
      const display = { ...state.display, ...patch };
      saveDisplaySettings(browserStorage(), display);
      return { display };
    }),
  forgetPerson: (personId) =>
    set((state) => {
      const collapsed = new Set(state.collapsedIds);
      collapsed.delete(personId);
      return {
        collapsedIds: collapsed,
        selectedPersonId: state.selectedPersonId === personId ? null : state.selectedPersonId,
        lineFor: state.lineFor === personId ? null : state.lineFor,
        relativeAnchorId: state.relativeAnchorId === personId ? null : state.relativeAnchorId
      };
    })
}));
