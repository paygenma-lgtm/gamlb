import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Node } from 'reactflow';
import { fetchPeople, personKeys } from '@/entities/person/api/personApi';
import { fetchRelationships, relationshipKeys } from '@/entities/relationship/api/relationshipApi';
import { fetchTreeGraphWindow, treeGraphKeys } from '@/entities/family-graph/api/treeGraphApi';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import type { CardDisplaySettings, CardGhostButton, PersonNodeData } from '@/entities/person/ui/PersonNode';
import { DEFAULT_CARD_DISPLAY, metricsFor } from '@/entities/person/ui/PersonNode';
import { ROUND_AVATAR_SIZE } from '@/entities/person/model/displaySettings';
import type { UnionNodeData } from '@/entities/family-graph/ui/UnionNode';
import { buildTreeGraph } from '@/entities/family-graph/model/buildTreeGraph';
import type { GraphNode, RelationshipEdge } from '@/entities/family-graph/model/types';
import { asPersonId } from '@/entities/family-graph/model/types';
import { offeredKinds } from '@/entities/relationship/model/relativeKinds';
import { calculateLayout, LAYER_SPACING, LAYER_SPACING_WITH_ICONS, UNION_SIZE } from './sugiyamaLayout';
import type { LateUnionRoute } from './sugiyamaLayout';
import {
  anchorPersonId,
  keepVisible,
  MAX_GEN_LIMIT,
  pillPersonIds,
  visiblePersonIds,
  withoutCollapsedBranches
} from './visibility';
import type { LineMode } from './visibility';
import type { PersonDna } from '@/features/dna/model/dnaBadges';

/**
 * Пустой список кнопок — один на всё приложение.
 *
 * Узлы React Flow сравниваются по ссылке на `data`: если каждой карточке
 * выдавать свежий пустой массив, обновится вся тысяча вместо одной выбранной.
 */
const EMPTY_GHOSTS: readonly never[] = [];

export interface UseFamilyTreeResult {
  /** Все люди дерева: список нужен модалкам и экспорту целиком. */
  people: Person[];
  relationships: Relationship[];
  /** Люди, оставшиеся на экране после отсечения ветвей. */
  visiblePeople: Person[];
  nodes: Node<PersonNodeData | UnionNodeData>[];
  /** Рёбра графа как есть: в рёбра React Flow их превращает холст. */
  graphEdges: readonly RelationshipEdge[];
  /** Союзы неполных семей: у них нет второго партнёра и нет видимого кольца. */
  singleParentUnions: ReadonlySet<string>;
  /** Кольца прежних браков: линия к ним — пунктиром, к последнему — сплошная (09.10). */
  formerMarriageUnions: ReadonlySet<string>;
  /**
   * Поздние браки: союз → точка под карточкой супруга, откуда идёт линия к
   * детям этого брака (Valeria — из-под карточки Natalia, решение 09.10).
   */
  childAnchors: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
  /** Поздние браки: от кого рисовать линию хозяина блока к кольцу (`partnerLineSource`). */
  lateUnionRoutes: ReadonlyMap<string, LateUnionRoute>;
  /** Координата центра каждого узла — по ней холст выбирает порт союза. */
  centreX: ReadonlyMap<string, number>;
  /** Данные, которые граф пережил, но которые стоит показать человеку. */
  anomalies: number;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
}

interface Options {
  treeId: string | null;
  /** Использовать серверное окно вокруг focus вместо полного дерева. */
  windowed?: boolean;
  selectedPersonId?: string | null;
  /** Человек, чья линия раскрыта. */
  lineFor?: string | null;
  lineMode?: LineMode;
  /** Глубина линии вверх и вниз; без них — без ограничения. */
  genUp?: number;
  genDown?: number;
  /** Показывать ли боковые ветви: дядей, тёть и двоюродных. */
  showCousins?: boolean;
  /** Открыто ли меню добавления родни у выбранного человека. */
  ghostsOpen?: boolean;
  onCloseGhosts?: () => void;
  /** Главное лицо дерева. Не задано — первый внесённый человек, как в старом виджете. */
  anchorId?: string | null;
  /** Люди, чьи потомки свёрнуты. */
  collapsedIds?: ReadonlySet<string>;
  display?: CardDisplaySettings;
  onAddRelative?: (personId: string, ghostId: string) => void;
  /** Пилюли над карточкой: раскрыть линию человека, повторно — только семью. */
  onToggleLine?: (personId: string) => void;
  /** «+» над карточкой: открыть меню добавления родни (№14, 03.10). */
  onOpenMenu?: (personId: string) => void;
  onEdit?: (personId: string) => void;
  /** Шестерёнка на карточке: открыть боковую панель человека. */
  onOpenCard?: (personId: string) => void;
  /** ДНК по людям дерева (только владельцу) и открытие страницы совпадений. */
  dna?: ReadonlyMap<string, PersonDna>;
  onOpenDna?: (personId: string) => void;
  /**
   * Вид «Альбом» (решение владельца 04.10): у крайних рядов — стрелки ⌃ ⌄
   * там, где родня скрыта; `pressedArrow` — нажатая, она остаётся видна,
   * чтобы повторным нажатием вернуть прежний вид.
   */
  album?: boolean;
  pressedArrow?: { readonly personId: string; readonly direction: 'up' | 'down' } | null;
  onAlbumArrow?: (personId: string, direction: 'up' | 'down') => void;
}

const EMPTY_SET: ReadonlySet<string> = new Set<string>();

/**
 * Загружает людей и связи дерева, прогоняет их через ядро графа и отдаёт
 * готовые узлы и рёбра для React Flow.
 *
 * Оба запроса идут параллельно: связи не зависят от людей. Тяжёлая часть —
 * построение графа и раскладка — пересчитывается только при изменении самих
 * данных; выделение приклеивается отдельным проходом, чтобы оно не
 * запускало пересчёт координат. Поиск древо не приглушает (решение
 * владельца 04.10): он — список под полем, `PersonSearch`.
 */
export function useFamilyTree({
  treeId,
  windowed = false,
  selectedPersonId = null,
  lineFor = null,
  lineMode = 'line',
  genUp = MAX_GEN_LIMIT,
  genDown = MAX_GEN_LIMIT,
  showCousins = false,
  ghostsOpen = true,
  onCloseGhosts,
  anchorId = null,
  collapsedIds = EMPTY_SET,
  display = DEFAULT_CARD_DISPLAY,
  onAddRelative,
  onToggleLine,
  onOpenMenu,
  onEdit,
  onOpenCard,
  dna,
  onOpenDna,
  album = false,
  pressedArrow = null,
  onAlbumArrow
}: Options): UseFamilyTreeResult {
  const graphFocus = lineFor ?? selectedPersonId ?? anchorId;
  const graphDepth = Math.min(4, Math.max(1, Math.round(Math.max(genUp, genDown))));
  const useWindow = Boolean(windowed && treeId);
  const results = useQueries({
    queries: [
      {
        queryKey: treeId ? personKeys.all(treeId) : ['people', 'none'],
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchPeople(treeId as string, signal),
        enabled: Boolean(treeId && !useWindow),
        staleTime: 30_000
      },
      {
        queryKey: treeId ? relationshipKeys.all(treeId) : ['relationships', 'none'],
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchRelationships(treeId as string, signal),
        enabled: Boolean(treeId && !useWindow),
        staleTime: 30_000
      },
      {
        queryKey: useWindow
          ? treeGraphKeys.window(treeId as string, graphFocus, graphDepth)
          : ['tree-graph', 'none'],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchTreeGraphWindow(treeId as string, graphFocus, graphDepth, signal),
        enabled: useWindow,
        staleTime: 30_000
      }
    ]
  });

  const peopleQuery = results[0];
  const relationshipsQuery = results[1];
  const graphQuery = results[2];

  const people = useMemo(() => graphQuery.data?.people ?? peopleQuery.data ?? [], [graphQuery.data, peopleQuery.data]);
  const relationships = useMemo(
    () => graphQuery.data?.relationships ?? relationshipsQuery.data ?? [],
    [graphQuery.data, relationshipsQuery.data]
  );

  /**
   * Отсечение скрытых ветвей идёт до построения графа: раскладка должна
   * видеть ровно то, что окажется на экране, иначе в ней остаются пустые
   * места от невидимых узлов.
   */
  const shown = useMemo(() => {
    const visible = visiblePersonIds(people, relationships, {
      lineFor,
      lineMode,
      genLimit: MAX_GEN_LIMIT,
      genUp,
      genDown,
      showCousins,
      // Назначенный корень сверяется с загруженными людьми: если его уже
      // удалили, `anchorPersonId` вернёт первого внесённого, а не пустоту.
      anchorId: anchorPersonId(people, anchorId)
    });
    // Свёрнутые ветви снимаются уже с видимого набора: свернуть можно только
    // того, кто на экране, и прятать он может только тех, кто на экране.
    const afterCollapse = withoutCollapsedBranches(relationships, visible, collapsedIds);
    return keepVisible(people, relationships, afterCollapse);
  }, [anchorId, collapsedIds, genDown, genUp, lineFor, lineMode, people, relationships, showCousins]);

  /** Граф с узлами-союзами: партнёры → союз → дети. */
  const graph = useMemo(() => buildTreeGraph(shown.people, shown.relationships), [shown]);

  /**
   * Размеры карточки выбранного шаблона. Один и тот же словарь используют
   * раскладка и разметка карточки — иначе координаты разойдутся с тем, что
   * видно на экране.
   */
  const metrics = useMemo(() => metricsFor(display.template), [display.template]);

  /** Координаты. Считаются от графа, а не от людей: см. `sugiyamaLayout`. */
  const layout = useMemo(() => {
    const graphNodes: GraphNode[] = [...graph.persons.values(), ...graph.unions.values()];
    // Человек в центре — тот же, от кого считается видимость: пары над его
    // родителями стоят по правилу MyHeritage (решение владельца 10.10, «2б»).
    const centreId = lineFor !== null && graph.persons.has(asPersonId(lineFor)) ? lineFor : anchorPersonId(people, anchorId);
    // Просвет между поколениями: в «Древе» над карточкой ряд значков —
    // он шире (решение владельца 04.10), в «Альбоме» значков нет.
    return calculateLayout(graphNodes, graph.edges, metrics, album ? LAYER_SPACING : LAYER_SPACING_WITH_ICONS, centreId);
  }, [album, anchorId, graph, lineFor, metrics, people]);

  /** Центр каждого узла — по нему выбирается сторона подключения партнёра. */
  const centreX = useMemo(() => {
    const map = new Map<string, number>();
    layout.nodes.forEach((entry) => map.set(entry.id, entry.position.x));
    return map;
  }, [layout]);


  /** Люди по идентификатору — нужны правилам показа кнопок: они смотрят пол. */
  const peopleById = useMemo(() => {
    const map = new Map<string, Person>();
    people.forEach((person) => map.set(person.id, person));
    return map;
  }, [people]);

  /**
   * Кнопки добавления родни считаются только для выбранной карточки.
   *
   * Так же ведёт себя виджет на главной: подсказки висят у одного человека.
   * Считать их для всех было бы работой по всему дереву на каждый кадр, а
   * видно всё равно одну карточку.
   */
  const ghosts = useMemo<readonly CardGhostButton[]>(() => {
    if (!selectedPersonId || !display.showGhostButtons || !ghostsOpen) return [];
    return offeredKinds(relationships, peopleById, selectedPersonId).map((definition) => ({
      id: definition.kind,
      labelKey: definition.labelKey,
      hintKey: definition.hintKey,
      side: definition.group
    }));
  }, [display.showGhostButtons, ghostsOpen, peopleById, relationships, selectedPersonId]);

  /**
   * Союзы неполных семей. Холст пропускает их партнёрские линии: рисовать
   * нечего — кольца не видно, и линия вышла бы коротким штрихом в пустоту.
   */
  const formerMarriageUnions = useMemo(() => {
    const set = new Set<string>();
    graph.unions.forEach((union) => {
      if (union.isFormerMarriage) set.add(union.id);
    });
    return set;
  }, [graph]);

  /** Нижний край карточки супруга — там начинается линия к детям позднего брака. */
  const childAnchors = useMemo(() => {
    const top = new Map<string, number>();
    layout.nodes.forEach((entry) => top.set(entry.id, entry.position.y));
    const map = new Map<string, { x: number; y: number }>();
    layout.childAnchors.forEach((spouseId, unionId) => {
      const x = centreX.get(spouseId);
      const y = top.get(spouseId);
      if (x !== undefined && y !== undefined) map.set(unionId, { x, y: y + metrics.height });
    });
    return map;
  }, [centreX, layout, metrics]);

  const singleParentUnions = useMemo(() => {
    const set = new Set<string>();
    graph.unions.forEach((union) => {
      if (union.isSingleParent) set.add(union.id);
    });
    return set;
  }, [graph]);

  /** Центр древа: пока пилюлей никого не выбрали, это главное лицо дерева. */
  const lineRoot = useMemo(() => lineFor ?? anchorPersonId(people, anchorId), [anchorId, lineFor, people]);

  /**
   * У кого пилюля — по полным данным, а не по видимым: у людей с супругом,
   * кроме центра (решение владельца 09.10, `pillPersonIds`).
   */
  const withPill = useMemo(() => pillPersonIds(relationships, lineRoot), [lineRoot, relationships]);

  /**
   * Стрелки «Альбома»: ⌃ — у людей верхнего ряда, у кого есть родители вне
   * экрана; ⌄ — у людей нижнего ряда, у кого есть дети вне экрана. У
   * остальных стрелок нет. Ряд — одна высота в раскладке.
   */
  const albumArrows = useMemo(() => {
    const up = new Set<string>();
    const down = new Set<string>();
    if (!album) return { up, down };
    const personRows = layout.nodes.filter((entry) => entry.node.kind === 'person');
    if (personRows.length === 0) return { up, down };
    const top = Math.min(...personRows.map((entry) => entry.position.y));
    const bottom = Math.max(...personRows.map((entry) => entry.position.y));
    const onScreen = new Set(shown.people.map((person) => person.id));
    personRows.forEach((entry) => {
      if (entry.node.kind !== 'person') return;
      const id = entry.node.person.id;
      if (
        entry.position.y === top &&
        relationships.some((link) => link.type === 'parent' && link.toPersonId === id && !onScreen.has(link.fromPersonId))
      ) {
        up.add(id);
      }
      if (
        entry.position.y === bottom &&
        relationships.some((link) => link.type === 'parent' && link.fromPersonId === id && !onScreen.has(link.toPersonId))
      ) {
        down.add(id);
      }
    });
    if (pressedArrow) (pressedArrow.direction === 'up' ? up : down).add(pressedArrow.personId);
    return { up, down };
  }, [album, layout, pressedArrow, relationships, shown.people]);

  const nodes = useMemo<Node<PersonNodeData | UnionNodeData>[]>(() => {
    const collapsed = new Set(
      graph.anomalies
        .filter((anomaly) => anomaly.type === 'pedigree-collapse')
        .map((anomaly) => (anomaly.type === 'pedigree-collapse' ? String(anomaly.unionId) : ''))
    );

    return layout.nodes.map((entry) => {
      // Раскладка выдаёт координату центра узла, React Flow ждёт левый
      // верхний угол — иначе карточки съедут на полширины.
      if (entry.node.kind === 'person') {
        const data: PersonNodeData = {
          person: entry.node.person,
          selected: entry.node.person.id === selectedPersonId,
          display,
          hasPills: withPill.has(entry.node.person.id),
          isLineRoot: entry.node.person.id === lineRoot,
          ghosts: entry.node.person.id === selectedPersonId ? ghosts : EMPTY_GHOSTS,
          ...(onAddRelative ? { onAddRelative } : {}),
          ...(onCloseGhosts ? { onCloseGhosts } : {}),
          ...(onToggleLine ? { onToggleLine } : {}),
          ...(onOpenMenu ? { onOpenMenu } : {}),
          ...(onEdit ? { onEdit } : {}),
          ...(onOpenCard ? { onOpenCard } : {}),
          ...(dna?.has(entry.node.person.id) ? { dna: dna.get(entry.node.person.id) as PersonDna } : {}),
          ...(onOpenDna ? { onOpenDna } : {}),
          ...(album
            ? {
                album: true,
                arrowUp: albumArrows.up.has(entry.node.person.id),
                arrowDown: albumArrows.down.has(entry.node.person.id),
                ...(onAlbumArrow ? { onAlbumArrow } : {})
              }
            : {})
        };
        return {
          id: entry.id,
          type: 'person',
          position: { x: entry.position.x - metrics.width / 2, y: entry.position.y },
          width: metrics.width,
          height: metrics.height,
          data,
          draggable: false
        };
      }

      const data: UnionNodeData = {
        isSingleParent: entry.node.isSingleParent,
        marriageHint: entry.node.marriage?.date ?? '',
        pedigreeCollapse: collapsed.has(entry.id)
      };
      return {
        id: entry.id,
        type: 'union',
        // Кольцо выравнивается по середине карточек своего слоя. У неполной
        // семьи оно невидимо и опущено к нижнему краю карточки: линия к детям
        // должна выходить из-под карточки, а не начинаться внутри неё.
        position: {
          x: entry.position.x - UNION_SIZE / 2,
          y: entry.node.isSingleParent
            ? entry.position.y + metrics.height - UNION_SIZE
            : display.template === 'round'
              // В круглом шаблоне кольцо стоит по центру фото, а не узла: под
              // фото ещё подпись, и середина узла приходится ниже фото.
              ? entry.position.y + (ROUND_AVATAR_SIZE - UNION_SIZE) / 2
              : entry.position.y + (metrics.height - UNION_SIZE) / 2
        },
        width: UNION_SIZE,
        height: UNION_SIZE,
        data,
        draggable: false,
        selectable: false
      };
    });
  }, [album, albumArrows, display, dna, ghosts, graph.anomalies, layout, lineRoot, metrics, onAddRelative, onAlbumArrow, onCloseGhosts, onEdit, onOpenCard, onOpenDna, onOpenMenu, onToggleLine, selectedPersonId, withPill]);

  const error = (graphQuery.error ?? peopleQuery.error ?? relationshipsQuery.error ?? null) as Error | null;

  return {
    people,
    relationships,
    visiblePeople: shown.people,
    nodes,
    graphEdges: graph.edges,
    singleParentUnions,
    formerMarriageUnions,
    childAnchors,
    lateUnionRoutes: layout.lateUnionRoutes,
    centreX,
    anomalies: graph.anomalies.length,
    isLoading: graphQuery.isLoading || peopleQuery.isLoading || relationshipsQuery.isLoading,
    isError: graphQuery.isError || peopleQuery.isError || relationshipsQuery.isError,
    error,
    refetch: () => {
      if (useWindow) {
        void graphQuery.refetch();
        return;
      }
      void peopleQuery.refetch();
      void relationshipsQuery.refetch();
    }
  };
}
