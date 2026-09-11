import { useCallback, useMemo } from 'react';
import ReactFlow, { Background, Controls, MiniMap, type Node, type NodeMouseHandler } from 'reactflow';
import { PersonNode } from '@/entities/person/ui/PersonNode';
import { TreeSkeleton } from '@/shared/ui/Skeleton';
import { useTreeStore } from '@/shared/model/treeStore';
import { useFamilyTree } from '../model/useFamilyTree';

/** Типы нод регистрируются один раз: новый объект на каждый рендер заставляет React Flow пересоздавать ноды. */
const NODE_TYPES = { person: PersonNode };

interface Props {
  treeId: string;
}

/**
 * Канвас древа: загрузка данных, раскладка, панорамирование и зум.
 *
 * Доступность: канвас — список карточек для скринридера. Сами ноды помечены
 * ролью `button` средствами React Flow (`nodesFocusable`), перемещение по ним
 * идёт табом, выбор — Enter или пробел, что даёт тот же результат, что и клик.
 */
export function TreeCanvas({ treeId }: Props) {
  const query = useTreeStore((s) => s.query);
  const selectedPersonId = useTreeStore((s) => s.selectedPersonId);
  const selectPerson = useTreeStore((s) => s.selectPerson);

  const { nodes, edges, isLoading, isError, error, refetch, people, matchedIds } = useFamilyTree({
    treeId,
    query,
    selectedPersonId
  });

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node: Node) => selectPerson(node.id),
    [selectPerson]
  );

  /** Клик по пустому месту снимает выделение — так же, как Escape. */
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
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.2}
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
