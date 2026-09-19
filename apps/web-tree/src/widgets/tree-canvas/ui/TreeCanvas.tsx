import { useCallback, useEffect, useMemo, useRef } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler
} from 'reactflow';
import { metricsFor, PersonNode } from '@/entities/person/ui/PersonNode';
import { kindByName } from '@/entities/relationship/model/relativeKinds';
import { UnionNode } from '@/entities/family-graph/ui/UnionNode';
import { TreeSkeleton } from '@/shared/ui/Skeleton';
import { useTreeStore } from '@/shared/model/treeStore';
import { useFamilyTree } from '../model/useFamilyTree';
import { ChildEdge, PartnerEdge } from './edges';

/**
 * Типы узлов создаются один раз: новый объект на каждый рендер заставляет
 * React Flow пересоздавать все узлы, и дерево мигает при любом изменении.
 */
const NODE_TYPES = { person: PersonNode, union: UnionNode };

/** Типы рёбер — по той же причине вынесены за пределы рендера. */
const EDGE_TYPES = { partner: PartnerEdge, child: ChildEdge };

/** Цвет линий один на всё дерево: и партнёрских, и родительских. */
const EDGE_STYLE = { stroke: 'rgba(217,164,65,0.6)', strokeWidth: 2 } as const;

/** Цикл в данных: линия рисуется пунктиром, чтобы это было видно. */
const BACK_EDGE_STYLE = { ...EDGE_STYLE, strokeDasharray: '6 4' } as const;

interface Props {
  treeId: string;
}

function TreeCanvasInner({ treeId }: Props) {
  const query = useTreeStore((state) => state.query);
  const selectedPersonId = useTreeStore((state) => state.selectedPersonId);
  const selectPerson = useTreeStore((state) => state.selectPerson);
  const openAddPerson = useTreeStore((state) => state.openAddPerson);
  const lineFor = useTreeStore((state) => state.lineFor);
  const lineMode = useTreeStore((state) => state.lineMode);
  const genLimit = useTreeStore((state) => state.genLimit);
  const showCousins = useTreeStore((state) => state.showCousins);
  const toggleLine = useTreeStore((state) => state.toggleLine);
  const collapsedIds = useTreeStore((state) => state.collapsedIds);
  const toggleCollapse = useTreeStore((state) => state.toggleCollapse);
  const display = useTreeStore((state) => state.display);
  const openEditPerson = useTreeStore((state) => state.openEditPerson);

  const { fitView, setCenter, getNode } = useReactFlow();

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

  const { nodes, graphEdges, centreX, isLoading, isError, error, refetch, people, matchedIds } = useFamilyTree({
    treeId,
    query,
    selectedPersonId,
    lineFor,
    lineMode,
    genLimit,
    showCousins,
    collapsedIds,
    display,
    onAddRelative: handleAddRelative,
    onToggleCollapse: toggleCollapse,
    onEdit: openEditPerson
  });

  /**
   * Рёбра графа превращаются в рёбра React Flow здесь, а не в загрузке
   * данных: выбор порта зависит от координат, то есть от раскладки.
   *
   *   - партнёрское ребро выходит из нижнего порта карточки `marriage-out`
   *     и входит в союз слева или справа — смотря с какой стороны от кольца
   *     стоит сам человек; иначе линия обходит кольцо и режет соседние карточки;
   *   - детское ребро выходит из `children-out` союза и входит в верхний
   *     порт ребёнка `parent-in`.
   */
  const edges = useMemo<Edge[]>(
    () =>
      graphEdges.map((edge) => {
        const style = edge.isBackEdge ? BACK_EDGE_STYLE : EDGE_STYLE;

        if (edge.kind === 'partner') {
          const personX = centreX.get(edge.source) ?? 0;
          const unionX = centreX.get(edge.target) ?? 0;
          return {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            sourceHandle: 'marriage-out',
            targetHandle: personX <= unionX ? 'partner-left' : 'partner-right',
            type: 'partner',
            style
          };
        }

        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: 'children-out',
          targetHandle: 'parent-in',
          type: 'child',
          style
        };
      }),
    [centreX, graphEdges]
  );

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

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node: Node) => {
      // Клик по кольцу союза ничего не выделяет: это не человек.
      if (node.type === 'union') return;
      // Выбор человека раскрывает его линию: прежняя закрывается сама,
      // повторное нажатие оставляет только семью.
      selectPerson(node.id);
      toggleLine(node.id);
    },
    [selectPerson, toggleLine]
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
        edgeTypes={EDGE_TYPES}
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
