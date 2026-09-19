import { useCallback, useEffect, useMemo, useRef } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeMouseHandler
} from 'reactflow';
import { DEFAULT_CARD_DISPLAY, PersonNode } from '@/entities/person/ui/PersonNode';
import type { CardDisplaySettings } from '@/entities/person/ui/PersonNode';
import { UnionNode } from '@/entities/family-graph/ui/UnionNode';
import { TreeSkeleton } from '@/shared/ui/Skeleton';
import { useTreeStore } from '@/shared/model/treeStore';
import { useFamilyTree } from '../model/useFamilyTree';
import { NODE_HEIGHT, NODE_WIDTH } from '../model/sugiyamaLayout';

/**
 * Типы узлов создаются один раз: новый объект на каждый рендер заставляет
 * React Flow пересоздавать все узлы, и дерево мигает при любом изменении.
 */
const NODE_TYPES = { person: PersonNode, union: UnionNode };

interface Props {
  treeId: string;
  display?: CardDisplaySettings;
}

function TreeCanvasInner({ treeId, display = DEFAULT_CARD_DISPLAY }: Props) {
  const query = useTreeStore((state) => state.query);
  const selectedPersonId = useTreeStore((state) => state.selectedPersonId);
  const selectPerson = useTreeStore((state) => state.selectPerson);
  const openAddPerson = useTreeStore((state) => state.openAddPerson);

  const { fitView, setCenter, getNode } = useReactFlow();

  const handleAddRelative = useCallback((personId: string) => openAddPerson(personId), [openAddPerson]);

  const { nodes, edges, isLoading, isError, error, refetch, people, matchedIds } = useFamilyTree({
    treeId,
    query,
    selectedPersonId,
    display,
    onAddRelative: handleAddRelative
  });

  /** Вписывание в экран — один раз на дерево, а не на каждое изменение данных. */
  const fittedTreeId = useRef<string | null>(null);
  useEffect(() => {
    if (nodes.length === 0) return;
    if (fittedTreeId.current === treeId) return;
    fittedTreeId.current = treeId;
    // Кадр задержки: узлы должны попасть в React Flow до расчёта границ.
    const frame = window.requestAnimationFrame(() => fitView({ padding: 0.2, duration: 300 }));
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, nodes.length, treeId]);

  /** Смена выбранного человека плавно ведёт камеру к его карточке. */
  useEffect(() => {
    if (!selectedPersonId) return;
    const node = getNode(selectedPersonId);
    if (!node) return;
    setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + NODE_HEIGHT / 2, {
      duration: 400,
      zoom: 1
    });
  }, [getNode, selectedPersonId, setCenter]);

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node: Node) => {
      // Клик по кольцу союза ничего не выделяет: это не человек.
      if (node.type === 'union') return;
      selectPerson(node.id);
    },
    [selectPerson]
  );

  const handlePaneClick = useCallback(() => selectPerson(null), [selectPerson]);

  const status = useMemo(() => {
    if (!query.trim()) return `${people.length} человек в дереве`;
    return `Найдено ${matchedIds.size} из ${people.length}`;
  }, [matchedIds.size, people.length, query]);

  if (isLoading) return <TreeSkeleton />;

  if (isError) {
    return (
      <div role="alert" className="m-4 rounded-lg border border-red-400/40 bg-red-500/10 p-4 text-sm text-red-100">
        <p className="mb-2 font-semibold">Не удалось загрузить древо.</p>
        <p className="mb-3 text-red-100/80">{error?.message ?? 'Неизвестная ошибка'}</p>
        <button type="button" onClick={refetch} className="rounded-md border border-red-300/50 px-3 py-1.5">
          Повторить
        </button>
      </div>
    );
  }

  if (!people.length) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-white/70">
        В дереве пока никого нет. Добавьте первого человека — с него начнётся построение.
      </div>
    );
  }

  return (
    <div className="h-full w-full">
      <p className="sr-only" aria-live="polite">
        {status}
      </p>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable
        edgesFocusable={false}
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: false }}
        aria-label="Схема семейного древа"
      >
        <Background gap={24} color="rgba(255,255,255,0.06)" />
        <Controls showInteractive={false} aria-label="Управление масштабом" />
        {/* Мини-карта только на широких экранах: на телефоне она съедает половину площади. */}
        <MiniMap className="hidden md:block" pannable zoomable />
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
