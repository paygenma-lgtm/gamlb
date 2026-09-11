import { create } from 'zustand';

/** Что именно открыто в модальном окне добавления. */
export type EditorMode = 'idle' | 'add-person' | 'edit-person';

interface TreeState {
  /** Дерево, с которым работает кабинет. */
  treeId: string | null;
  /** Человек, выбранный кликом по ноде: под него открывается боковая панель. */
  selectedPersonId: string | null;
  /** Режим редактирования — модалка добавления/правки. */
  mode: EditorMode;
  /** Человек, к которому привязывается создаваемая карточка (мать/отец/супруг/ребёнок). */
  relativeAnchorId: string | null;
  /** Строка поиска по имени. */
  query: string;

  setTreeId: (id: string | null) => void;
  selectPerson: (id: string | null) => void;
  openAddPerson: (anchorId?: string | null) => void;
  openEditPerson: (id: string) => void;
  closeEditor: () => void;
  setQuery: (value: string) => void;
}

/** Глобальное состояние кабинета: выбранный человек, режим редактирования, поиск. */
export const useTreeStore = create<TreeState>((set) => ({
  treeId: null,
  selectedPersonId: null,
  mode: 'idle',
  relativeAnchorId: null,
  query: '',

  setTreeId: (id) => set({ treeId: id, selectedPersonId: null }),
  selectPerson: (id) => set({ selectedPersonId: id }),
  openAddPerson: (anchorId = null) => set({ mode: 'add-person', relativeAnchorId: anchorId }),
  openEditPerson: (id) => set({ mode: 'edit-person', selectedPersonId: id }),
  closeEditor: () => set({ mode: 'idle', relativeAnchorId: null }),
  setQuery: (value) => set({ query: value })
}));
