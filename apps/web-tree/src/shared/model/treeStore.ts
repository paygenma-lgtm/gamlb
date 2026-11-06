import { create } from 'zustand';
import type { LineMode } from '@/widgets/tree-canvas/model/visibility';
import {
  MAX_GEN_LIMIT,
  MIN_GEN_LIMIT,
  FAMILY_DEPTH,
  OPEN_STATE,
  nextPillState
} from '@/widgets/tree-canvas/model/visibility';
import type { CardDisplaySettings } from '@/entities/person/model/displaySettings';
import type { RelativeKind } from '@/entities/relationship/model/relativeKinds';
import { browserStorage, loadDisplaySettings, saveDisplaySettings } from '@/entities/person/model/displaySettings';
import type { SavedView, SavedViewport } from './viewMemory';

/** Что именно открыто в модальном окне добавления. */
export type EditorMode = 'idle' | 'add-person' | 'edit-person';

/** Страница экрана: холст с деревом, список персон, схема предков, совпадения ДНК или родство двух людей. */
export type TreeView = 'canvas' | 'persons' | 'ancestors' | 'dna' | 'relationships';

/** Вид до нажатия стрелки «Альбома» — его возвращает повторное нажатие. */
export interface AlbumArrowUndo {
  readonly personId: string;
  readonly direction: 'up' | 'down';
  readonly before: {
    readonly lineFor: string | null;
    readonly lineMode: LineMode;
    readonly genUp: number;
    readonly genDown: number;
    readonly selectedPersonId: string | null;
  };
}

/** Команда масштаба: ближе, дальше, вписать целиком. */
export type ZoomKind = 'in' | 'out' | 'fit';

interface TreeState {
  /** Дерево, с которым работает кабинет. */
  treeId: string | null;
  /**
   * Команда масштаба с панели инструментов: холст живёт внутри React Flow,
   * а панель — снаружи, и вызвать его API напрямую не может. Номер растёт
   * с каждой командой, чтобы одинаковые подряд («+», «+») не слипались.
   */
  zoomRequest: { kind: ZoomKind; seq: number };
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
  /**
   * Кто станет супругом добавляемого человека: так форма второго родителя
   * («+ Добавить нового» при добавлении ребёнка, решение владельца 04.10)
   * сразу связывает его браком с первым родителем.
   */
  relativeSpouseId: string | null;
  /** Строка поиска по имени. */
  query: string;
  /** Человек, чья линия раскрыта; null — линия главного лица дерева. */
  lineFor: string | null;
  /** Линия целиком или только своя семья. */
  lineMode: LineMode;
  /**
   * Глубина линии вверх и вниз, 0…5; пятое снимает ограничение. Ползунок
   * ставит обе стороны разом, пилюли — по отдельности.
   */
  genUp: number;
  genDown: number;
  /** Показывать ли боковые ветви: дядей, тёть и двоюродных. */
  showCousins: boolean;
  /** Открытая страница: дерево, список персон или схема предков. */
  view: TreeView;
  /**
   * Вид «Альбом» на странице дерева (решение владельца 04.10): круглые фото
   * без значков, щелчок открывает панель человека, раскрытие — стрелками.
   */
  album: boolean;
  /**
   * Последняя нажатая стрелка «Альбома» и вид до неё: повторное нажатие той
   * же стрелки возвращает этот вид.
   */
  albumArrow: AlbumArrowUndo | null;
  /**
   * Чьи предки показаны на схеме. Задаётся при открытии схемы и кнопкой
   * «Предки выбранного»; выбор человека на самой схеме корень не меняет —
   * иначе клик по карточке ради панели перестраивал бы всю схему.
   */
  chartRootId: string | null;
  /** Чьи ДНК-совпадения показаны на странице совпадений (значок на карточке). */
  dnaPersonId: string | null;
  /**
   * Открыто ли меню добавления родни у выбранного человека.
   *
   * Выбор человека открывает его заново; кнопка «Закрыть» гасит меню, но
   * оставляет человека выбранным — панель с его данными не должна пропадать.
   */
  ghostsOpen: boolean;
  /**
   * Открыта ли боковая панель с данными человека.
   *
   * Отдельно от выбора: до 25.09.2026 панель появлялась от простого клика по
   * карточке и висела рядом с меню добавления родни и с формой правки сразу
   * (замечание владельца со снимками). Теперь клик выбирает человека и
   * показывает меню родни, а панель открывает шестерёнка в углу карточки.
   */
  drawerOpen: boolean;
  /** Люди, чьи потомки свёрнуты. Новое множество на каждое изменение. */
  collapsedIds: ReadonlySet<string>;
  /** Настройки показа карточек; читаются из localStorage при старте. */
  display: CardDisplaySettings;
  /**
   * Где сейчас камера холста — для памяти вида после обновления страницы
   * (`viewMemory.ts`). Пишется по окончании сдвига или масштаба.
   */
  viewport: SavedViewport | null;
  /**
   * Камера, которую холст должен поставить при запуске вместо вписывания
   * дерева в экран: её вернуло восстановление вида после обновления
   * страницы. Холст забирает её один раз.
   */
  pendingViewport: SavedViewport | null;

  setTreeId: (id: string | null) => void;
  requestZoom: (kind: ZoomKind) => void;
  /** `withMenu` — открыть меню родни; так делает только щелчок по карточке. */
  selectPerson: (id: string | null, withMenu?: boolean) => void;
  openAddPerson: (anchorId?: string | null, kind?: RelativeKind | null, spouseId?: string | null) => void;
  openEditPerson: (id: string) => void;
  closeEditor: () => void;
  setQuery: (value: string) => void;
  /**
   * Клик по пилюле: человек становится выбранным и встаёт в центр, ползунок
   * не двигается — правило `nextPillState` (решение владельца 09.10).
   */
  applyPill: (personId: string) => void;
  /**
   * Выбор человека в поиске: он встаёт в центр по правилу пилюли, чтобы его
   * карточка гарантированно оказалась на экране, где бы он ни был.
   */
  focusPerson: (personId: string) => void;
  /**
   * Кнопка «Показать семью» в боковой панели: человек, его дети и внуки
   * с супругами (решение владельца 03.10, №9). Панель остаётся открытой.
   */
  showFamily: (id: string) => void;
  setGenLimit: (value: number) => void;
  setShowCousins: (value: boolean) => void;
  setView: (value: TreeView) => void;
  /** Открыть схему предков для человека. */
  openAncestors: (personId: string | null) => void;
  /** Открыть страницу со всеми ДНК-совпадениями человека. */
  openDna: (personId: string) => void;
  /** Открыть «Отношения»; панель человека и меню родни закрываются, чтобы не лечь поверх страницы. */
  openRelationships: (personId: string | null) => void;
  closeGhosts: () => void;
  /** Шестерёнка на карточке: показать панель человека и убрать меню родни. */
  openDrawer: (id: string) => void;
  /** Закрыть панель, не снимая выбор с человека. */
  closeDrawer: () => void;
  /** Сворачивает или раскрывает потомков человека. */
  toggleCollapse: (personId: string) => void;
  /** Забывает человека во всех местах состояния: после удаления на сервере. */
  forgetPerson: (personId: string) => void;
  /** Меняет часть настроек показа и сразу сохраняет их. */
  setDisplay: (patch: Partial<CardDisplaySettings>) => void;
  /** Холст закончил сдвиг или масштаб: запомнить, где камера. */
  rememberViewport: (viewport: SavedViewport) => void;
  /** Холст поставил восстановленную камеру — больше она не нужна. */
  clearPendingViewport: () => void;
  /** Переключить «Древо» / «Альбом». */
  setAlbum: (value: boolean) => void;
  /**
   * Стрелка «Альбома»: ⌃ (`up`) ставит человека в центр, как пилюля
   * (решение владельца 09.10); ⌄ (`down`) — его детей и внуков, как «Показать семью». Повторное
   * нажатие той же стрелки возвращает прежний вид.
   */
  pressAlbumArrow: (personId: string, direction: 'up' | 'down') => void;
  /**
   * Вернуть вид после обновления страницы (решение владельца 04.10).
   * Окна правки, меню «+» и панель человека остаются закрытыми.
   */
  restoreView: (view: SavedView) => void;
}

/** Глобальное состояние кабинета: выбранный человек, режим редактирования, поиск. */
export const useTreeStore = create<TreeState>((set) => ({
  treeId: null,
  selectedPersonId: null,
  mode: 'idle',
  relativeAnchorId: null,
  relativeKind: null,
  relativeSpouseId: null,
  query: '',
  lineFor: null,
  // Открытие — род от прадеда, ползунок на 1 (решение владельца 03.10).
  ...OPEN_STATE,
  showCousins: false,
  view: 'canvas',
  album: false,
  albumArrow: null,
  chartRootId: null,
  dnaPersonId: null,
  zoomRequest: { kind: 'fit', seq: 0 },
  ghostsOpen: true,
  drawerOpen: false,
  collapsedIds: new Set<string>(),
  display: loadDisplaySettings(browserStorage()),
  viewport: null,
  pendingViewport: null,

  setTreeId: (id) =>
    set({
      treeId: id,
      selectedPersonId: null,
      chartRootId: null,
      dnaPersonId: null,
      lineFor: null,
      ...OPEN_STATE,
      collapsedIds: new Set<string>(),
      viewport: null,
      pendingViewport: null
    }),
  // Клик по карточке выбирает человека и сразу открывает меню добавления родни.
  // Выбор из списка, схемы предков и панели меню не открывает — только
  // показывает человека (замечание владельца 03.10, №5). Панель при этом
  // закрывается: её открывает шестерёнка в углу карточки (решение 25.09).
  selectPerson: (id, withMenu = false) => set({ selectedPersonId: id, ghostsOpen: withMenu, drawerOpen: false }),
  // Открытая форма убирает меню: иначе оно висело под ней (№5, 03.10).
  openAddPerson: (anchorId = null, kind = null, spouseId = null) =>
    set({ mode: 'add-person', relativeAnchorId: anchorId, relativeKind: kind, relativeSpouseId: spouseId, ghostsOpen: false }),
  openEditPerson: (id) => set({ mode: 'edit-person', selectedPersonId: id, ghostsOpen: false }),
  // Закрытие формы (сохранение или отмена) убирает и кнопки родни: иначе
  // после отмены меню оставалось висеть на карточке (замечание владельца 24.09).
  closeEditor: () => set({ mode: 'idle', relativeAnchorId: null, relativeKind: null, relativeSpouseId: null, ghostsOpen: false }),
  setQuery: (value) => set({ query: value }),
  applyPill: (personId) =>
    set((state) => ({
      ...nextPillState(
        { lineFor: state.lineFor, lineMode: state.lineMode, genUp: state.genUp, genDown: state.genDown },
        personId
      ),
      selectedPersonId: personId,
      // Пилюля выделяет человека и перестраивает линию, но меню добавления
      // родни не открывает (решение владельца 24.09): его открывает только
      // клик по карточке.
      ghostsOpen: false
    })),
  // Свёрнутые ветви раскрываются: человек мог быть потомком свёрнутого, и
  // тогда его карточка осталась бы скрытой. Меню родни не открывается — как
  // у пилюли, выбор из списка только показывает человека.
  focusPerson: (personId) =>
    set((state) => ({
      ...nextPillState(
        { lineFor: state.lineFor, lineMode: state.lineMode, genUp: state.genUp, genDown: state.genDown },
        personId
      ),
      selectedPersonId: personId,
      collapsedIds: new Set<string>(),
      ghostsOpen: false,
      drawerOpen: false
    })),
  showFamily: (id) =>
    set({
      lineFor: id,
      lineMode: 'descendants',
      genUp: 0,
      genDown: FAMILY_DEPTH,
      selectedPersonId: id,
      ghostsOpen: false,
      collapsedIds: new Set<string>()
    }),
  // Значение ползунка держим в границах 1…5. Ползунок показывает род: 1 —
  // прадед корня линии и все его потомки, каждое деление — на поколение
  // выше (решение владельца 03.10). Положение лежит в genUp и genDown.
  setGenLimit: (value) => {
    const limit = Math.min(MAX_GEN_LIMIT, Math.max(MIN_GEN_LIMIT, Math.round(value)));
    set({ lineMode: 'clan', genUp: limit, genDown: limit });
  },
  setShowCousins: (value) => set({ showCousins: value }),
  setView: (value) => set({ view: value }),
  setAlbum: (value) => set({ album: value, albumArrow: null, ghostsOpen: false, mode: 'idle' }),
  pressAlbumArrow: (personId, direction) =>
    set((state) => {
      const pressed = state.albumArrow;
      if (pressed && pressed.personId === personId && pressed.direction === direction) {
        return { ...pressed.before, albumArrow: null };
      }
      const before = {
        lineFor: state.lineFor,
        lineMode: state.lineMode,
        genUp: state.genUp,
        genDown: state.genDown,
        selectedPersonId: state.selectedPersonId
      };
      const next =
        direction === 'up'
          ? nextPillState(before, personId)
          : { lineFor: personId, lineMode: 'descendants' as const, genUp: 0, genDown: FAMILY_DEPTH };
      return {
        ...next,
        selectedPersonId: personId,
        collapsedIds: new Set<string>(),
        albumArrow: { personId, direction, before }
      };
    }),
  openAncestors: (personId) => set({ view: 'ancestors', chartRootId: personId }),
  openDna: (personId) => set({ view: 'dna', dnaPersonId: personId, selectedPersonId: personId, ghostsOpen: false, drawerOpen: false }),
  openRelationships: (personId) =>
    set((state) => ({
      view: 'relationships',
      selectedPersonId: personId ?? state.selectedPersonId,
      ghostsOpen: false,
      drawerOpen: false
    })),
  requestZoom: (kind) => set((state) => ({ zoomRequest: { kind, seq: state.zoomRequest.seq + 1 } })),
  closeGhosts: () => set({ ghostsOpen: false }),

  // Панель и меню родни не показываются вместе: двойной клик гасит меню,
  // иначе кнопки добавления оставались бы под открытой панелью.
  openDrawer: (id) => set({ selectedPersonId: id, ghostsOpen: false, drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),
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
  rememberViewport: (viewport) => set({ viewport }),
  clearPendingViewport: () => set({ pendingViewport: null }),
  restoreView: (saved) =>
    set({
      lineFor: saved.lineFor,
      lineMode: saved.lineMode,
      genUp: saved.genUp,
      genDown: saved.genDown,
      showCousins: saved.showCousins,
      selectedPersonId: saved.selectedPersonId,
      view: saved.view,
      chartRootId: saved.chartRootId,
      collapsedIds: new Set<string>(saved.collapsedIds),
      album: saved.album,
      albumArrow: null,
      viewport: saved.viewport,
      pendingViewport: saved.viewport,
      mode: 'idle',
      ghostsOpen: false,
      drawerOpen: false,
      query: ''
    }),
  forgetPerson: (personId) =>
    set((state) => {
      const collapsed = new Set(state.collapsedIds);
      collapsed.delete(personId);
      return {
        collapsedIds: collapsed,
        selectedPersonId: state.selectedPersonId === personId ? null : state.selectedPersonId,
        lineFor: state.lineFor === personId ? null : state.lineFor,
        chartRootId: state.chartRootId === personId ? null : state.chartRootId,
        dnaPersonId: state.dnaPersonId === personId ? null : state.dnaPersonId,
        relativeAnchorId: state.relativeAnchorId === personId ? null : state.relativeAnchorId
      };
    })
}));
