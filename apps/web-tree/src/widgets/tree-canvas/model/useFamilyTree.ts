import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Edge, Node } from 'reactflow';
import { fetchPeople, personKeys } from '@/entities/person/api/personApi';
import { fetchRelationships, relationshipKeys } from '@/entities/relationship/api/relationshipApi';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import type { CardDisplaySettings, PersonNodeData } from '@/entities/person/ui/PersonNode';
import { DEFAULT_CARD_DISPLAY } from '@/entities/person/ui/PersonNode';
import type { UnionNodeData } from '@/entities/family-graph/ui/UnionNode';
import { buildTreeGraph } from '@/entities/family-graph/model/buildTreeGraph';
import type { GraphNode } from '@/entities/family-graph/model/types';
import { calculateLayout, NODE_HEIGHT, NODE_WIDTH, UNION_SIZE } from './sugiyamaLayout';

export interface UseFamilyTreeResult {
  people: Person[];
  relationships: Relationship[];
  nodes: Node<PersonNodeData | UnionNodeData>[];
  edges: Edge[];
  /** Люди, прошедшие фильтр поиска; подсвечиваются, остальные приглушаются. */
  matchedIds: Set<string>;
  /** Данные, которые граф пережил, но которые стоит показать человеку. */
  anomalies: number;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
}

interface Options {
  treeId: string | null;
  query?: string;
  selectedPersonId?: string | null;
  display?: CardDisplaySettings;
  onAddRelative?: (personId: string) => void;
}

/** Цвет линий один на всё дерево: и партнёрских, и родительских. */
const EDGE_STYLE = { stroke: 'rgba(217,164,65,0.6)', strokeWidth: 2 } as const;

/**
 * Загружает людей и связи дерева, прогоняет их через ядро графа и отдаёт
 * готовые узлы и рёбра для React Flow.
 *
 * Оба запроса идут параллельно: связи не зависят от людей. Тяжёлая часть —
 * построение графа и раскладка — пересчитывается только при изменении самих
 * данных; подсветка поиска и выделение приклеиваются отдельным проходом,
 * чтобы набор текста в поиске не запускал пересчёт координат.
 */
export function useFamilyTree({
  treeId,
  query = '',
  selectedPersonId = null,
  display = DEFAULT_CARD_DISPLAY,
  onAddRelative
}: Options): UseFamilyTreeResult {
  const results = useQueries({
    queries: [
      {
        queryKey: treeId ? personKeys.all(treeId) : ['people', 'none'],
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchPeople(treeId as string, signal),
        enabled: Boolean(treeId),
        staleTime: 30_000
      },
      {
        queryKey: treeId ? relationshipKeys.all(treeId) : ['relationships', 'none'],
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchRelationships(treeId as string, signal),
        enabled: Boolean(treeId),
        staleTime: 30_000
      }
    ]
  });

  const peopleQuery = results[0];
  const relationshipsQuery = results[1];

  const people = useMemo(() => peopleQuery.data ?? [], [peopleQuery.data]);
  const relationships = useMemo(() => relationshipsQuery.data ?? [], [relationshipsQuery.data]);

  /** Граф с узлами-союзами: партнёры → союз → дети. */
  const graph = useMemo(() => buildTreeGraph(people, relationships), [people, relationships]);

  /** Координаты. Считаются от графа, а не от людей: см. `sugiyamaLayout`. */
  const layout = useMemo(() => {
    const graphNodes: GraphNode[] = [...graph.persons.values(), ...graph.unions.values()];
    return calculateLayout(graphNodes, graph.edges);
  }, [graph]);

  /** Центр каждого узла — по нему выбирается сторона подключения партнёра. */
  const centreX = useMemo(() => {
    const map = new Map<string, number>();
    layout.nodes.forEach((entry) => map.set(entry.id, entry.position.x));
    return map;
  }, [layout]);

  const matchedIds = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return new Set(people.map((person) => person.id));
    return new Set(
      people
        .filter((person) => `${person.fullName} ${person.maidenName ?? ''}`.toLowerCase().includes(trimmed))
        .map((person) => person.id)
    );
  }, [people, query]);

  const nodes = useMemo<Node<PersonNodeData | UnionNodeData>[]>(() => {
    const isFiltering = query.trim().length > 0;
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
          dimmed: isFiltering && !matchedIds.has(entry.node.person.id),
          display,
          ...(onAddRelative ? { onAddRelative } : {})
        };
        return {
          id: entry.id,
          type: 'person',
          position: { x: entry.position.x - NODE_WIDTH / 2, y: entry.position.y },
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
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
        // Кольцо выравнивается по середине карточек своего слоя.
        position: {
          x: entry.position.x - UNION_SIZE / 2,
          y: entry.position.y + (NODE_HEIGHT - UNION_SIZE) / 2
        },
        width: UNION_SIZE,
        height: UNION_SIZE,
        data,
        draggable: false,
        selectable: false
      };
    });
  }, [display, graph.anomalies, layout, matchedIds, onAddRelative, query, selectedPersonId]);

  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((edge) => {
        if (edge.kind === 'partner') {
          // Сторона подключения выбирается по координатам: супруг слева от
          // союза входит в левую точку, справа — в правую. Иначе линия
          // обходит кольцо и пересекает соседние карточки.
          const partnerX = centreX.get(edge.source) ?? 0;
          const unionX = centreX.get(edge.target) ?? 0;
          return {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            sourceHandle: 'marriage-out',
            targetHandle: partnerX <= unionX ? 'partner-left' : 'partner-right',
            type: 'step',
            style: EDGE_STYLE,
            // Обратное ребро означает цикл в данных: рисуем пунктиром,
            // чтобы это было видно, а не молча искажало картину.
            animated: false,
            ...(edge.isBackEdge ? { style: { ...EDGE_STYLE, strokeDasharray: '6 4' } } : {})
          };
        }

        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: 'children-out',
          targetHandle: 'parent-in',
          type: 'step',
          style: EDGE_STYLE,
          ...(edge.isBackEdge ? { style: { ...EDGE_STYLE, strokeDasharray: '6 4' } } : {})
        };
      }),
    [centreX, graph.edges]
  );

  const error = (peopleQuery.error ?? relationshipsQuery.error ?? null) as Error | null;

  return {
    people,
    relationships,
    nodes,
    edges,
    matchedIds,
    anomalies: graph.anomalies.length,
    isLoading: peopleQuery.isLoading || relationshipsQuery.isLoading,
    isError: peopleQuery.isError || relationshipsQuery.isError,
    error,
    refetch: () => {
      void peopleQuery.refetch();
      void relationshipsQuery.refetch();
    }
  };
}
