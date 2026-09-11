import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Edge, Node } from 'reactflow';
import { fetchPeople, personKeys } from '@/entities/person/api/personApi';
import { fetchRelationships, relationshipKeys } from '@/entities/relationship/api/relationshipApi';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { computeLayout, NODE_HEIGHT, NODE_WIDTH } from './layout';
import type { PersonNodeData } from '@/entities/person/ui/PersonNode';

export interface UseFamilyTreeResult {
  people: Person[];
  relationships: Relationship[];
  nodes: Node<PersonNodeData>[];
  edges: Edge[];
  /** Люди, прошедшие фильтр поиска; подсвечиваются, остальные приглушаются. */
  matchedIds: Set<string>;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
}

interface Options {
  treeId: string | null;
  /** Строка поиска по имени; пустая означает «показать всех обычным образом». */
  query?: string;
  selectedPersonId?: string | null;
}

/**
 * Загружает людей и связи дерева и строит из них граф для React Flow.
 *
 * Оба запроса идут параллельно через `useQueries`: связи не зависят от людей,
 * ждать один ради другого незачем. Тяжёлая часть — раскладка — пересчитывается
 * только при изменении самих данных, а подсветка поиска и выделение
 * приклеиваются отдельным проходом, чтобы набор текста в поиске не запускал
 * пересчёт координат.
 */
export function useFamilyTree({ treeId, query = '', selectedPersonId = null }: Options): UseFamilyTreeResult {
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

  const layout = useMemo(() => computeLayout(people, relationships), [people, relationships]);

  const matchedIds = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return new Set(people.map((p) => p.id));
    return new Set(
      people
        .filter((p) => `${p.fullName} ${p.maidenName ?? ''}`.toLowerCase().includes(trimmed))
        .map((p) => p.id)
    );
  }, [people, query]);

  const nodes = useMemo<Node<PersonNodeData>[]>(() => {
    const isFiltering = query.trim().length > 0;
    return [...layout.positions.values()].map(({ person, x, y }) => ({
      id: person.id,
      type: 'person',
      position: { x, y },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      data: {
        person,
        selected: person.id === selectedPersonId,
        dimmed: isFiltering && !matchedIds.has(person.id)
      },
      // Перетаскивание отключено: положение задаёт раскладка, а не мышь.
      draggable: false
    }));
  }, [layout, matchedIds, query, selectedPersonId]);

  const edges = useMemo<Edge[]>(() => {
    const parentEdges: Edge[] = layout.parentLinks.map(({ parentId, childId }) => ({
      id: `parent:${parentId}:${childId}`,
      source: parentId,
      target: childId,
      type: 'smoothstep',
      style: { stroke: 'rgba(217,164,65,0.55)', strokeWidth: 2 }
    }));

    const spouseEdges: Edge[] = layout.spousePairs.map(([a, b]) => ({
      id: `spouse:${a}:${b}`,
      source: a,
      target: b,
      sourceHandle: 'spouse-right',
      targetHandle: 'spouse-left',
      type: 'straight',
      style: { stroke: 'rgba(217,164,65,0.75)', strokeWidth: 2 },
      // Подпись-значок брака: у React Flow это обычная метка на ребре.
      label: '⚭',
      labelStyle: { fill: '#b07a3c', fontSize: 16 },
      labelBgStyle: { fill: '#f5e3d3' },
      labelBgPadding: [6, 4] as [number, number],
      labelBgBorderRadius: 12
    }));

    return [...parentEdges, ...spouseEdges];
  }, [layout]);

  const error = (peopleQuery.error ?? relationshipsQuery.error ?? null) as Error | null;

  return {
    people,
    relationships,
    nodes,
    edges,
    matchedIds,
    isLoading: peopleQuery.isLoading || relationshipsQuery.isLoading,
    isError: peopleQuery.isError || relationshipsQuery.isError,
    error,
    refetch: () => {
      void peopleQuery.refetch();
      void relationshipsQuery.refetch();
    }
  };
}
