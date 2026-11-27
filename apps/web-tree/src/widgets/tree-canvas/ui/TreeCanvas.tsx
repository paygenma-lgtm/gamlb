import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, {
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnMove,
  type ReactFlowInstance
} from 'reactflow';
import { metricsFor, PersonNode } from '@/entities/person/ui/PersonNode';
import { ROUND_AVATAR_SIZE } from '@/entities/person/model/displaySettings';
import type { CardTemplate } from '@/entities/person/model/displaySettings';
import { kindByName } from '@/entities/relationship/model/relativeKinds';
import { UnionNode } from '@/entities/family-graph/ui/UnionNode';
import { TreeSkeleton } from '@/shared/ui/Skeleton';
import { useLang } from '@/shared/i18n/useLang';
import { useTreeStore } from '@/shared/model/treeStore';
import { useFamilyTree } from '../model/useFamilyTree';
import { useDnaProfiles } from '@/features/dna/model/useDnaProfiles';
import { filterByName } from '@/features/person-list/model/ordering';
import { MAX_ZOOM, MIN_ZOOM, viewportKeepingAnchor, viewportOnResize } from '../model/keepAnchor';
import type { Point, Size } from '../model/keepAnchor';
import { partnerLineSource } from '../model/sugiyamaLayout';
import { CARD_CLIP_ID, cardRectsOf, clipPathData } from '../model/cardClip';
import { ChildEdge, PartnerEdge } from './edges';

/**
 * Типы узлов создаются один раз: новый объект на каждый рендер заставляет
 * React Flow пересоздавать все узлы, и дерево мигает при любом изменении.
 */
const NODE_TYPES = { person: PersonNode, union: UnionNode };

/** Типы рёбер — по той же причине вынесены за пределы рендера. */
const EDGE_TYPES = { partner: PartnerEdge, child: ChildEdge };

/**
 * Цвет линий один на всё дерево: и партнёрских, и родительских.
 *
 * Цвет сплошной, без прозрачности (замечание владельца 10.10 вечером:
 * «линии … должны быть одного цвета и толщины»): общий ствол от кольца
 * к перекладине каждая детская линия рисует заново, и полупрозрачные
 * наложения складывались — участок выглядел ярче и толще соседних.
 * Значение то же, что у ножек пилюль (`PILL_LINE_COLOR`).
 */
const EDGE_STYLE = {
  stroke: '#d9a441',
  // 1 px, как у MyHeritage (замечание владельца 10.10: «сделай все линии
  // тоньше»; образец — раздел 8 `docs/GAMLB-myheritage-drevo_*.md`).
  strokeWidth: 1,
  // Скруглённые концы и стыки: без них поворот «клюёт» острым углом.
  // Те же значения у `.htl-line` в виджете на главной.
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  // Толщина считается в пикселях экрана, а не холста: при масштабе меньше
  // единицы линия иначе становится тоньше двух пикселей и бледнеет.
  vectorEffect: 'non-scaling-stroke'
} as const;

/**
 * Фон холста — тот же градиент, что у секции древа на главной
 * (`.home-tree` в `apps/web/index.html`).
 *
 * Плоская заливка тут не годится по той же причине, по которой карточка
 * полупрозрачная: весь вид держится на том, что карточка ровно на одну
 * ступень светлее фона за собой, а фон при этом не плоский, а уходит от
 * светлого угла к тёмному.
 */
const CANVAS_BACKGROUND = 'linear-gradient(160deg, #16324a 0%, #0f2436 60%, #0a1c2c 100%)';

/**
 * Масштаб, с которого карточка показывает полные даты вместо одних годов.
 *
 * Ниже него «12.03.1909 – 04.07.1979» в строку карточки уже не помещается и
 * обрезается многоточием; год при этом читается на любом масштабе, пока видна
 * сама подпись. Значение согласовано с владельцем 24.09.
 */
const DATES_FULL_ZOOM = 0.85;

/**
 * Шаг масштаба колесом — 40 % за щелчок. Историю шага задаёт владелец:
 * 19.09 «10 % слишком медленно» → 25 %; 10.10 «скорость прокрутки
 * медленная, увеличь» → 40 %.
 */
const WHEEL_STEP = 1.4;

/**
 * Щелчки колеса быстрее этого промежутка считаются одной цепочкой: шаг
 * берётся от цели прошлого щелчка, а не от текущего кадра анимации —
 * иначе быстрое вращение теряло щелчки (см. `wheelTarget`).
 */
const WHEEL_CHAIN_MS = 300;

/**
 * Прежний брак: линия к кольцу — черточками, к последнему браку — сплошная.
 * Решение 09.10 по образцу MyHeritage; утром 10.10 владелец велел убрать
 * линии к кольцу совсем, вечером, увидев несколько браков, вернул:
 * «нет пунктиров к бывшим женам и прямой к настоящей». Шаг крупнее,
 * чем у цикла в данных, чтобы их не путать.
 */
const FORMER_MARRIAGE_STYLE = { ...EDGE_STYLE, strokeDasharray: '8 6' } as const;

/** Цикл в данных: линия рисуется пунктиром, чтобы это было видно. */
const BACK_EDGE_STYLE = { ...EDGE_STYLE, strokeDasharray: '6 4' } as const;

interface Props {
  treeId: string;
  /** Главное лицо дерева; null — первый внесённый человек, как в виджете. */
  rootPersonId?: string | null;
  /** Владелец дерева: только ему доступны данные ДНК и их значки. */
  isOwner?: boolean;
}

/**
 * Сколько от начала линии к детям (низ кольца, 12 px от его центра: точка
 * выхода с 10.10 нулевого размера и стоит на самом крае) до низа родителей
 * вместе с подписью. По этому числу
 * перекладина встаёт посередине свободного места между рядами, а не
 * посередине между кольцом и ребёнком (замечания владельца 04.10: «линии
 * слились с карточками», перекладина шла по подписям).
 *
 * Прямоугольная карточка: кольцо — на середине высоты, низ — край карточки.
 * Круглая: кольцо — на середине фото, низ — конец узла (имя в одну-две
 * строки помещается в него); в «Альбоме» под именем ещё строка годов —
 * она выходит за узел примерно на 14 px.
 */
function busDrop(template: CardTemplate, album: boolean): number {
  const OUT = 12;
  const height = metricsFor(template).height;
  if (template === 'round') return height - ROUND_AVATAR_SIZE / 2 - OUT + (album ? 14 : 0);
  return height / 2 - OUT;
}

function TreeCanvasInner({ treeId, rootPersonId = null, isOwner = false }: Props) {
  const query = useTreeStore((state) => state.query);
  const openDna = useTreeStore((state) => state.openDna);
  const dna = useDnaProfiles(treeId, isOwner);
  const selectedPersonId = useTreeStore((state) => state.selectedPersonId);
  const selectPerson = useTreeStore((state) => state.selectPerson);
  const openAddPerson = useTreeStore((state) => state.openAddPerson);
  const openEditPerson = useTreeStore((state) => state.openEditPerson);
  const openDrawer = useTreeStore((state) => state.openDrawer);
  const lineFor = useTreeStore((state) => state.lineFor);
  const lineMode = useTreeStore((state) => state.lineMode);
  const genUp = useTreeStore((state) => state.genUp);
  const genDown = useTreeStore((state) => state.genDown);
  const showCousins = useTreeStore((state) => state.showCousins);
  const ghostsOpen = useTreeStore((state) => state.ghostsOpen);
  const closeGhosts = useTreeStore((state) => state.closeGhosts);
  const applyPill = useTreeStore((state) => state.applyPill);
  const { t } = useLang();
  const storedDisplay = useTreeStore((state) => state.display);
  const album = useTreeStore((state) => state.album);
  const albumArrow = useTreeStore((state) => state.albumArrow);
  const pressAlbumArrow = useTreeStore((state) => state.pressAlbumArrow);
  /**
   * Вид «Альбом» (решение владельца 04.10): тот же холст — те же люди,
   * линии и кольца брака, — но карточки круглые, с годами, без значков и
   * без меню родни. Настройки человека при этом не меняются.
   */
  const display = useMemo(
    () =>
      album
        ? { ...storedDisplay, template: 'round' as const, showGhostButtons: false, showEditIcon: false, showLifeYears: true }
        : storedDisplay,
    [album, storedDisplay]
  );

  const { fitView, setCenter, getNode, getZoom, getViewport, setViewport, zoomTo, zoomIn, zoomOut } = useReactFlow();

  /** Кнопки масштаба стоят в панели инструментов; сюда доходит команда через стор. */
  const zoomRequest = useTreeStore((state) => state.zoomRequest);
  useEffect(() => {
    if (zoomRequest.seq === 0) return;
    if (zoomRequest.kind === 'in') void zoomIn({ duration: 150 });
    else if (zoomRequest.kind === 'out') void zoomOut({ duration: 150 });
    else void fitView({ padding: 0.2, maxZoom: 1, duration: 300 });
  }, [fitView, zoomIn, zoomOut, zoomRequest]);

  /**
   * Масштаб колесом — вокруг центра экрана, как `setHomeZoom` в виджете.
   * Встроенный `zoomOnScroll` React Flow масштабирует вокруг
   * курсора, и дерево «убегает» в сторону, куда указывает мышь (замечание
   * владельца 19.09). Слушатель навешивается вручную: React ставит `wheel`
   * пассивным, и `preventDefault` из него не работает — страница прокручивалась
   * бы вместе с масштабом.
   */
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  /**
   * Цель последнего щелчка колеса и его время. Каждый щелчок анимируется
   * 80 мс, и пока анимация шла, следующий щелчок считался от промежуточного
   * масштаба — при быстром вращении часть щелчков пропадала, масштаб полз
   * (замечание владельца 10.10: «скорость прокрутки медленная»). Пока щелчки
   * идут подряд, базой шага служит цель прошлого щелчка, а не текущий кадр.
   */
  const wheelTarget = useRef<{ zoom: number; at: number } | null>(null);
  /**
   * Та же обёртка, но как состояние: пока дерево грузится, её нет, и эффект,
   * запущенный при монтировании, увидел бы пустую ссылку. Наблюдатель за
   * размером подключается, когда обёртка появилась.
   */
  const [wrapperEl, setWrapperEl] = useState<HTMLDivElement | null>(null);
  const attachWrapper = useCallback((element: HTMLDivElement | null) => {
    wrapperRef.current = element;
    setWrapperEl(element);
  }, []);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // щипок на тачпаде остаётся за React Flow
      event.preventDefault();
      const step = event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
      const recent = wheelTarget.current;
      const base = recent !== null && performance.now() - recent.at < WHEEL_CHAIN_MS ? recent.zoom : getZoom();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, base * step));
      wheelTarget.current = { zoom, at: performance.now() };
      zoomTo(zoom, { duration: 80 });
    };
    wrapper.addEventListener('wheel', handleWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', handleWheel);
  }, [getZoom, zoomTo]);

  /**
   * Окно браузера меняет размер — дерево масштабируется вместе с ним
   * (замечание владельца 03.10, №1, вариант А): середина экрана остаётся
   * серединой, масштаб — пропорционально ширине. Первое измерение только
   * запоминается: вписывание при открытии делает `onInit`.
   */
  const sizeRef = useRef<Size | null>(null);
  useEffect(() => {
    const wrapper = wrapperEl;
    if (!wrapper || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (!box) return;
      const next: Size = { width: box.width, height: box.height };
      const before = sizeRef.current;
      sizeRef.current = next;
      if (!before || (before.width === next.width && before.height === next.height)) return;
      const viewport = viewportOnResize(getViewport(), before, next);
      if (viewport) setViewport(viewport);
    });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [getViewport, setViewport, wrapperEl]);

  /**
   * Масштаб на карточках: крупно — полные даты, мелко — одни годы (решение
   * владельца 24.09).
   *
   * Текущий масштаб кладётся классом прямо на обёртку, а какую подпись
   * показать, решает `index.css`. Через состояние React это делать нельзя:
   * каждый щелчок колеса перерисовывал бы все карточки дерева — на 2700
   * персонах это заметная задержка. Тут же меняется один класс на одном
   * узле, и браузер перерисовывает только текст.
   */
  const applyZoomClass = useCallback((zoom: number) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    wrapper.classList.toggle('tree-zoom-near', zoom >= DATES_FULL_ZOOM);
  }, []);

  const handleMove = useCallback<OnMove>(
    (_event, viewport) => applyZoomClass(viewport.zoom),
    [applyZoomClass]
  );

  // Где остановилась камера — для памяти вида после обновления страницы.
  const rememberViewport = useTreeStore((state) => state.rememberViewport);
  const handleMoveEnd = useCallback<OnMove>(
    (_event, viewport) => rememberViewport({ x: viewport.x, y: viewport.y, zoom: viewport.zoom }),
    [rememberViewport]
  );

  /**
   * Нажатие кнопки вокруг карточки. Идентификатор кнопки — это вид родства;
   * проверяем его по списку видов, а не доверяем строке из разметки.
   */
  const handleAddRelative = useCallback(
    (personId: string, ghostId: string) => {
      const definition = kindByName(ghostId);
      if (!definition) return;
      openAddPerson(personId, definition.kind);
    },
    [openAddPerson]
  );

  /**
   * «+» над карточкой: открыть меню добавления родни — прежнее, вокруг
   * карточки (№14, 03.10). Повторный «+» у того же человека меню закрывает.
   */
  const handleOpenMenu = useCallback(
    (personId: string) => {
      if (personId === selectedPersonId && ghostsOpen) {
        closeGhosts();
        return;
      }
      selectPerson(personId, true);
    },
    [closeGhosts, ghostsOpen, selectPerson, selectedPersonId]
  );

  /** Пилюля ставит человека в центр (решение владельца 09.10). */
  const handlePill = useCallback((personId: string) => applyPill(personId), [applyPill]);

  const {
    nodes,
    graphEdges,
    centreX,
    singleParentUnions,
    formerMarriageUnions,
    childAnchors,
    lateUnionRoutes,
    isLoading,
    isError,
    error,
    refetch,
    people
  } = useFamilyTree({
    treeId,
    windowed: true,
    selectedPersonId,
    lineFor,
    lineMode,
    genUp,
    genDown,
    showCousins,
    ghostsOpen,
    onCloseGhosts: closeGhosts,
    anchorId: rootPersonId,
    display,
    // В «Альбоме» значков нет — и обработчики им не передаются.
    ...(album
      ? { album: true, pressedArrow: albumArrow, onAlbumArrow: pressAlbumArrow }
      : {
          dna,
          onAddRelative: handleAddRelative,
          onToggleLine: handlePill,
          // «+» над карточкой открывает меню родни (№14, 03.10).
          onOpenMenu: handleOpenMenu,
          // Карандаш на карточке сразу открывает форму редактирования этого
          // человека, без промежуточной панели (решение владельца 24.09; с 20.09
          // карандаш открывал панель, а редактор — кнопка «Редактировать» в ней).
          onEdit: openEditPerson,
          // Шестерёнка в углу карточки открывает боковую панель человека.
          // Значок совпадений ДНК (рядом, ниже) открывает страницу со всеми совпадениями.
          onOpenCard: openDrawer,
          onOpenDna: openDna
        })
  });


  /**
   * Рёбра графа превращаются в рёбра React Flow здесь, а не в загрузке
   * данных: выбор порта зависит от координат, то есть от раскладки.
   *
   *   - партнёрское ребро идёт от боковой стороны карточки к боковой стороне
   *     кольца, обе на одной высоте: получается прямая горизонтальная линия,
   *     как в виджете. Сторона выбирается по координатам — человек слева от
   *     кольца отдаёт линию справа, и наоборот;
   *   - детское ребро выходит из `children-out` союза и входит в верхний
   *     порт ребёнка `parent-in`. Крайний ребёнок с каждой стороны от кольца
   *     получает `outer`: только его линия загибается дугой, средние отходят
   *     от перекладины прямым «Т» (образец владельца 02.10).
   */
  const edges = useMemo<Edge[]>(() => {
    // Самый левый и самый правый ребёнок каждого союза.
    const childSpan = new Map<string, { min: number; max: number }>();
    graphEdges.forEach((edge) => {
      if (edge.kind !== 'child') return;
      const x = centreX.get(edge.target) ?? 0;
      const span = childSpan.get(edge.source);
      if (!span) childSpan.set(edge.source, { min: x, max: x });
      else childSpan.set(edge.source, { min: Math.min(span.min, x), max: Math.max(span.max, x) });
    });

    return graphEdges.flatMap((edge) => {
        const style = edge.isBackEdge ? BACK_EDGE_STYLE : EDGE_STYLE;

        if (edge.kind === 'partner') {
          // У неполной семьи кольца не видно, и линия к нему была бы коротким
          // штрихом от карточки в пустоту. Дети такого родителя получают
          // линию сверху вниз прямо из-под карточки.
          if (singleParentUnions.has(edge.target)) return [];
          const partnerStyle = formerMarriageUnions.has(edge.target) && !edge.isBackEdge ? FORMER_MARRIAGE_STYLE : style;

          // Линия хозяина блока к позднему браку — от соседа позднего супруга,
          // а не сквозь карточку прежней жены (замечание владельца 10.10).
          const from = partnerLineSource(edge.source, edge.target, lateUnionRoutes);
          const personX = centreX.get(from) ?? 0;
          const unionX = centreX.get(edge.target) ?? 0;
          return [
            {
              id: edge.id,
              source: from,
              target: edge.target,
              sourceHandle: personX <= unionX ? 'marriage-right' : 'marriage-left',
              targetHandle: personX <= unionX ? 'partner-left' : 'partner-right',
              type: 'partner',
              style: partnerStyle
            }
          ];
        }

        const childX = centreX.get(edge.target) ?? 0;
        // Поздний брак: линия к детям — из-под карточки матери, а не от
        // кольца в просвете (решение владельца 09.10, Valeria под Natalia).
        const anchor = childAnchors.get(edge.source);
        const unionX = anchor?.x ?? centreX.get(edge.source) ?? 0;
        const span = childSpan.get(edge.source);
        const outer =
          !span || (childX < unionX ? childX === span.min : childX > unionX ? childX === span.max : true);
        return [
          {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            sourceHandle: 'children-out',
            targetHandle: 'parent-in',
            type: 'child',
            style,
            // Перекладина — посередине между низом родителей (с подписью)
            // и рядом значков ребёнка, см. `busDrop`.
            // От карточки матери линия начинается уже у её нижнего края:
            // спускаться до низа родителей не нужно, кроме строки годов под
            // круглым фото в «Альбоме» (она выходит за узел, см. `busDrop`).
            data: anchor
              ? { outer, from: anchor, drop: display.template === 'round' && album ? 14 : 0 }
              : { outer, drop: busDrop(display.template, album) }
          }
        ];
      });
  }, [album, centreX, childAnchors, display.template, graphEdges, formerMarriageUnions, lateUnionRoutes, singleParentUnions]);


  /**
   * Опорная карточка не прыгает при пересчёте раскладки: см. keepAnchor.ts.
   * Эффект — layout, а не обычный: окно сдвигается до отрисовки кадра,
   * иначе дерево мигнёт на старом месте. Координаты берутся из узлов
   * React Flow: у карточки это её левый верхний угол, но для разницы
   * «до и после» это неважно.
   */
  const previousPositions = useRef<Map<string, Point>>(new Map());
  useLayoutEffect(() => {
    const current = new Map<string, Point>();
    nodes.forEach((node) => current.set(node.id, node.position));
    const before = previousPositions.current;
    previousPositions.current = current;
    const next = viewportKeepingAnchor(before, current, [lineFor, selectedPersonId], getViewport());
    if (next) setViewport(next);
    // Опора — только по смене набора карточек; смена выделения без
    // пересчёта раскладки координат не меняет и сюда не попадает.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, getViewport, setViewport]);

  /**
   * Вписывание в экран — один раз на дерево, а не на каждое изменение данных.
   *
   * Момент важен: пока React Flow не измерил карточки, границы дерева он
   * считает по нулевым размерам, и `fitView` оставляет дерево обрезанным
   * краем экрана. Поэтому первое вписывание делается в `onInit` — там узлы
   * уже измерены, — а этот эффект нужен только для смены дерева.
   */
  const fittedTreeId = useRef<string | null>(null);
  useEffect(() => {
    if (nodes.length === 0) return;
    if (fittedTreeId.current === null || fittedTreeId.current === treeId) return;
    fittedTreeId.current = treeId;
    const frame = window.requestAnimationFrame(() => fitView({ padding: 0.2, maxZoom: 1, duration: 300 }));
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, nodes.length, treeId]);

  /**
   * Смена шаблона карточки меняет её размеры, а с ними и ширину всего дерева:
   * без повторного вписывания оно уезжает за край экрана.
   */
  const firstTemplate = useRef(display.template);
  useEffect(() => {
    if (firstTemplate.current === display.template) return;
    firstTemplate.current = display.template;
    if (nodes.length === 0) return;
    const frame = window.requestAnimationFrame(() => fitView({ padding: 0.2, maxZoom: 1, duration: 300 }));
    return () => window.cancelAnimationFrame(frame);
  }, [display.template, fitView, nodes.length]);

  /**
   * Первое вписывание: узлы измерены, границы дерева известны.
   *
   * Сразу после вписывания сдвиг холста округляется до целых пикселей.
   * `fitView` считает его дробным (например, 59.5), и тогда все линии
   * съезжают на полпикселя и размазываются, сколько их ни сажай на сетку.
   */
  const handleInit = useCallback(
    (instance: ReactFlowInstance) => {
      fittedTreeId.current = treeId;
      // После обновления страницы камера встаёт туда, где была, а не
      // вписывает дерево в экран (решение владельца 04.10, `viewMemory.ts`).
      const restored = useTreeStore.getState().pendingViewport;
      if (restored) {
        instance.setViewport(restored);
        useTreeStore.getState().clearPendingViewport();
        applyZoomClass(restored.zoom);
        return;
      }
      instance.fitView({ padding: 0.2, maxZoom: 1 });
      const viewport = instance.getViewport();
      instance.setViewport({
        x: Math.round(viewport.x),
        y: Math.round(viewport.y),
        zoom: viewport.zoom
      });
      // Первое вписывание меняет масштаб до того, как пойдут события движения:
      // класс дат ставится сразу, иначе до первого колеса карточки показывали
      // бы подпись не по масштабу.
      applyZoomClass(viewport.zoom);
    },
    [applyZoomClass, treeId]
  );

  /** Смена выбранного человека плавно ведёт камеру к его карточке. */
  useEffect(() => {
    if (!selectedPersonId) return;
    // Восстановленную камеру ставит `handleInit`: перелёт к выбранному её бы сбил.
    if (useTreeStore.getState().pendingViewport) return;
    const node = getNode(selectedPersonId);
    if (!node) return;
    // Размер берётся у самого узла: его задала раскладка по выбранному
    // шаблону, и камера обязана целиться в ту же точку, что видит человек.
    const metrics = metricsFor(display.template);
    const width = node.width ?? metrics.width;
    const height = node.height ?? metrics.height;
    setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      duration: 400,
      zoom: 1
    });
  }, [display.template, getNode, selectedPersonId, setCenter]);

  /**
   * Клик по карточке только выбирает человека (решение владельца 03.10, №14:
   * открывать меню щелчком по карточке неудобно). Меню родни открывает «+»
   * над карточкой, см. `handleOpenMenu`.
   *
   * Двойного клика на карточке нет намеренно (решение владельца 25.09):
   * панель открывает шестерёнка в углу карточки.
   */
  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node: Node) => {
      // Клик по кольцу союза ничего не выделяет: это не человек. Но открытое
      // меню он закрывает, как клик по пустому месту (замечание владельца 24.09).
      if (node.type === 'union') {
        closeGhosts();
        return;
      }
      // В «Альбоме» щелчок по фото открывает панель человека (решение
      // владельца 04.10); в «Древе» — только выбирает (№14, 03.10).
      if (album) openDrawer(node.id);
      else selectPerson(node.id);
    },
    [album, closeGhosts, openDrawer, selectPerson]
  );


  /**
   * Сдвиг холста рукой закрывает меню родни (№5, 03.10). Только рукой: у
   * программного движения (камера плывёт к выбранной карточке) события нет,
   * и иначе меню гасло бы сразу после открытия.
   */
  const handleMoveStart = useCallback<OnMove>(
    (event) => {
      if (event) closeGhosts();
    },
    [closeGhosts]
  );

  const handlePaneClick = useCallback(() => selectPerson(null), [selectPerson]);

  // «Найдено N из M» — по всему дереву, по тому же правилу, что список под
  // полем поиска (до 04.10 считались только карточки на экране).
  const status = useMemo(() => {
    if (!query.trim()) return `${people.length} ${t('canvas.peopleCount')}`;
    return `${t('canvas.found')} ${filterByName(people, query).length} ${t('canvas.of')} ${people.length}`;
  }, [people, query, t]);

  // Вырез слоя линий по карточкам (замечание владельца 11.10): линия перед
  // любой карточкой обрезается всегда. Контур в координатах холста, как и узлы.
  const cardClip = useMemo(
    () => clipPathData(cardRectsOf(nodes, metricsFor(display.template), display.template === 'round' ? ROUND_AVATAR_SIZE : null)),
    [nodes, display.template]
  );

  if (isLoading) return <TreeSkeleton />;

  if (isError) {
    return (
      <div role="alert" className="m-4 rounded-lg border border-red-400/40 bg-red-500/10 p-4 text-sm text-red-100">
        <p className="mb-2 font-semibold">{t('canvas.loadFailed')}</p>
        <p className="mb-3 text-red-100/80">{error?.message ?? t('canvas.unknownError')}</p>
        <button type="button" onClick={refetch} className="rounded-md border border-red-300/50 px-3 py-1.5">
          {t('canvas.retry')}
        </button>
      </div>
    );
  }

  if (!people.length) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-white/70">
        {t('canvas.empty')}
      </div>
    );
  }

  return (
    // Фон холста — тот же градиент, что у секции древа на главной
    // (`.home-tree` в `apps/web/index.html`). Он не едет вместе с холстом,
    // поэтому висит на обёртке, а не на полотне React Flow.
    <div ref={attachWrapper} className="h-full w-full" style={{ background: CANVAS_BACKGROUND }}>
      <p className="sr-only" aria-live="polite">
        {status}
      </p>
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <defs>
          <clipPath id={CARD_CLIP_ID} clipPathUnits="userSpaceOnUse">
            <path d={cardClip} clipRule="evenodd" />
          </clipPath>
        </defs>
      </svg>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onlyRenderVisibleElements
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onInit={handleInit}
        // Масштаб решает, что стоит в подписи карточки: полные даты или годы.
        onMove={handleMove}
        onMoveEnd={handleMoveEnd}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        // Щелчок по линии и сдвиг рукой закрывают меню родни: щелчок мимо
        // карточки по линии или с лёгким сдвигом мыши раньше его не закрывал.
        onEdgeClick={closeGhosts}
        onMoveStart={handleMoveStart}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable
        edgesFocusable={false}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        // Колесо обрабатывает обёртка (см. `wrapperRef`): масштаб вокруг центра.
        zoomOnScroll={false}
        // Двойной клик открывает панель человека (решение владельца 25.09), и
        // встроенное масштабирование по нему только мешает: дерево прыгало
        // ближе при каждом открытии карточки. Масштаб меняют колесо и кнопки
        // в панели инструментов.
        zoomOnDoubleClick={false}
        // Плашка «React Flow» в углу — белый квадрат поверх тёмного холста;
        // в виджете на главной её нет (замечание владельца 19.09).
        proOptions={{ hideAttribution: true }}
        aria-label={t('canvas.label')}
      >
        {/* Точечной сетки нет намеренно: в виджете на главной фон ровный,
            без единой точки (сверено пиксельным срезом снимка владельца от
            19.09). Сетка спорила с линиями родословной и делала фон рябым. */}
        {/* Кнопок масштаба на холсте нет: они в панели инструментов, где и
            остальные, — белый блок React Flow в углу спорил с тёмным холстом
            (замечание владельца 19.09). */}
        {/* Мини-карты нет намеренно (решение владельца 19.09). Экран
            показывает линию одного человека на несколько поколений — она
            помещается в окно целиком, и теряться на холсте негде. Карта
            при этом перекрывала правый нижний угол с карточками. В виджете
            на главной её тоже нет. */}
      </ReactFlow>
    </div>
  );
}

/**
 * Холст древа.
 *
 * `ReactFlowProvider` нужен снаружи: внутренний компонент пользуется
 * `useReactFlow` для вписывания в экран и перемещения камеры, а этот хук
 * работает только внутри провайдера.
 */
export function TreeCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <TreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
