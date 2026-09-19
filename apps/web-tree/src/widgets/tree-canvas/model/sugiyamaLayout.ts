/**
 * Раскладка древа по методу Сугиямы поверх графа с узлами-союзами.
 *
 * Работает не с людьми и связями напрямую, а с графом из `entities/family-graph`:
 * партнёры соединены со своим союзом, дети выходят из союза. Благодаря этому
 * уровни считаются один раз для всех, супруги получают общий уровень
 * автоматически, а дети разных браков не смешиваются.
 *
 * Четыре прохода, как и положено в этом методе:
 *   1. слои — продольный порядок поколений;
 *   2. начальный порядок внутри слоя — обходом по семьям;
 *   3. уменьшение пересечений — медианная эвристика и перестановка соседей;
 *   4. координаты X — притягивание к родителям и детям с разведением наложений.
 *
 * Функция чистая: зависит только от аргументов, ничего не мутирует снаружи,
 * не обращается ко времени и случайным числам. На одних и тех же данных даёт
 * один и тот же результат, включая порядок узлов в возвращаемом массиве.
 */

import type { GraphNode, RelationshipEdge } from '@/entities/family-graph/model/types';
import type { CardMetrics } from '@/entities/person/model/displaySettings';
import { CARD_METRICS } from '@/entities/person/model/displaySettings';

/**
 * Размер карточки по умолчанию — стандартный шаблон.
 *
 * Раскладка не знает про шаблоны: ей передают готовые размеры. Эти константы
 * нужны тем, кто зовёт её без выбора шаблона, и тестам раскладки.
 */
export const DEFAULT_CARD_METRICS: CardMetrics = CARD_METRICS.standard;
export const NODE_WIDTH = DEFAULT_CARD_METRICS.width;
export const NODE_HEIGHT = DEFAULT_CARD_METRICS.height;

/** Расстояние между слоями по вертикали. */
export const LAYER_SPACING = 150;

/** Узел-союз крошечный: это кольцо между супругами, а не карточка. */
export const UNION_SIZE = 24;

/** Просвет между соседними узлами сверх их полуширин. */
const GAP = 24;

/** Союз с одним родителем сдвигается вбок, чтобы линия к детям не шла сквозь карточку. */
function singleParentOffset(metrics: CardMetrics): number {
  return metrics.width / 2 + UNION_SIZE;
}

/** Сколько раз притягивать узлы к родителям и детям. Дальше картина не меняется. */
const REFINEMENT_PASSES = 8;

/** Сколько проходов медианной эвристики делать в каждую сторону. */
const ORDERING_SWEEPS = 4;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface PositionedGraphNode {
  readonly id: string;
  readonly node: GraphNode;
  readonly layer: number;
  readonly position: Point;
}

export interface LayoutResult {
  /** Узлы с рассчитанными координатами, в устойчивом порядке: слой, затем X. */
  readonly nodes: readonly PositionedGraphNode[];
  /** Рёбра, временно вывернутые ради расчёта слоёв: данные содержат цикл. */
  readonly invertedEdges: readonly string[];
  readonly width: number;
  readonly height: number;
}

/** Ширина узла: карточка человека или маленькое кольцо союза. */
function widthOf(node: GraphNode, metrics: CardMetrics): number {
  return node.kind === 'person' ? metrics.width : UNION_SIZE;
}

/** Минимальное расстояние между центрами двух соседних узлов. */
function minGap(left: GraphNode, right: GraphNode, metrics: CardMetrics): number {
  return widthOf(left, metrics) / 2 + widthOf(right, metrics) / 2 + GAP;
}

/** Направленное ребро расчёта: `delta` — на сколько слоёв ниже приёмник. */
interface LayerEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly delta: number;
}

interface Indexed {
  readonly byId: Map<string, GraphNode>;
  /** Партнёры союза. */
  readonly partnersOf: Map<string, string[]>;
  /** Дети союза. */
  readonly childrenOf: Map<string, string[]>;
  /** Союз, из которого человек происходит. */
  readonly originOf: Map<string, string>;
  /** Союзы, где человек — партнёр, в порядке заключения. */
  readonly unionsOf: Map<string, string[]>;
}

/**
 * Разбирает рёбра в удобные для обхода словари.
 *
 * Источник истины — именно рёбра, а не поля узлов: раскладка обязана давать
 * тот же результат, что и картинка, а рисуется она по рёбрам.
 */
function indexGraph(nodes: readonly GraphNode[], edges: readonly RelationshipEdge[]): Indexed {
  const byId = new Map<string, GraphNode>();
  nodes.forEach((node) => byId.set(node.id, node));

  const partnersOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const originOf = new Map<string, string>();
  const unionsOf = new Map<string, string[]>();

  nodes.forEach((node) => {
    if (node.kind === 'union') {
      partnersOf.set(node.id, []);
      childrenOf.set(node.id, []);
    } else {
      unionsOf.set(node.id, []);
    }
  });

  [...edges]
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((edge) => {
      if (!byId.has(edge.source) || !byId.has(edge.target)) return;

      if (edge.kind === 'partner') {
        partnersOf.get(edge.target)?.push(edge.source);
        unionsOf.get(edge.source)?.push(edge.target);
        return;
      }

      childrenOf.get(edge.source)?.push(edge.target);
      // Ребро, вывернутое ранее из-за цикла, всё равно задаёт происхождение:
      // иначе человек потеряет родителей на картинке.
      if (!originOf.has(edge.target)) originOf.set(edge.target, edge.source);
    });

  // Браки человека выстраиваются хронологически: последовательные браки должны
  // расходиться от него влево и вправо в понятном порядке, а не как придётся.
  unionsOf.forEach((unionIds, personId) => {
    unionsOf.set(
      personId,
      [...unionIds].sort((left, right) => compareUnionsChronologically(byId, left, right))
    );
  });

  return { byId, partnersOf, childrenOf, originOf, unionsOf };
}

/** Порядок браков: по дате, затем по идентификатору — результат устойчив всегда. */
function compareUnionsChronologically(byId: Map<string, GraphNode>, left: string, right: string): number {
  const leftNode = byId.get(left);
  const rightNode = byId.get(right);
  const leftDate = leftNode && leftNode.kind === 'union' ? (leftNode.marriage?.date ?? '') : '';
  const rightDate = rightNode && rightNode.kind === 'union' ? (rightNode.marriage?.date ?? '') : '';
  if (leftDate !== rightDate) {
    if (leftDate === '') return 1;
    if (rightDate === '') return -1;
    return leftDate.localeCompare(rightDate);
  }
  return left.localeCompare(right);
}

/** Ключ сортировки людей: год рождения, затем имя, затем идентификатор. */
function personSortKey(node: GraphNode): string {
  if (node.kind !== 'person') return `~${node.id}`;
  const birth = node.person.birthDate ?? '';
  const year = birth.match(/(\d{4})/);
  return `${year && year[1] ? year[1] : '9999'}|${node.person.fullName}|${node.id}`;
}

/**
 * Шаг 1. Распределение по слоям.
 *
 * Алгоритм Кана по направленным рёбрам: партнёр → союз с нулевым сдвигом
 * (супруги и их союз лежат в одном слое), союз → ребёнок со сдвигом на один
 * слой вниз. Слой узла — самый длинный путь до него, поэтому ребёнок всегда
 * ниже обоих родителей, даже если одна из ветвей короче.
 *
 * Циклы (человек оказался собственным предком — ошибка ввода или инбридинг)
 * не дают обходу завершиться. Тогда берётся оставшийся узел с наименьшим
 * идентификатором, его входящие рёбра временно выворачиваются — то есть
 * исключаются из расчёта слоёв и возвращаются в отчёте, — и обход
 * продолжается. Бесконечной рекурсии здесь быть не может: каждый такой шаг
 * уменьшает число необработанных узлов.
 */
function assignLayers(
  nodes: readonly GraphNode[],
  layerEdges: readonly LayerEdge[]
): { layers: Map<string, number>; inverted: string[] } {
  const outgoing = new Map<string, LayerEdge[]>();
  const indegree = new Map<string, number>();
  const layers = new Map<string, number>();
  const inverted: string[] = [];

  nodes.forEach((node) => {
    outgoing.set(node.id, []);
    indegree.set(node.id, 0);
    layers.set(node.id, 0);
  });

  const active = new Map<string, LayerEdge>();
  layerEdges.forEach((edge) => {
    outgoing.get(edge.from)?.push(edge);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
    active.set(edge.id, edge);
  });

  const processed = new Set<string>();
  const ready: string[] = [...nodes]
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id)
    .sort((left, right) => left.localeCompare(right));

  const take = (): string | undefined => {
    // Очередь держится отсортированной: порядок обработки не должен зависеть
    // от порядка вставки, иначе слои «плавают» между запусками.
    ready.sort((left, right) => left.localeCompare(right));
    return ready.shift();
  };

  while (processed.size < nodes.length) {
    let current = take();

    if (current === undefined) {
      // Остались только узлы в цикле: разрываем его в одном месте.
      const stuck = [...nodes]
        .map((node) => node.id)
        .filter((id) => !processed.has(id))
        .sort((left, right) => left.localeCompare(right))[0];
      if (stuck === undefined) break;

      active.forEach((edge, edgeId) => {
        if (edge.to !== stuck) return;
        if (processed.has(edge.from)) return;
        active.delete(edgeId);
        inverted.push(edgeId);
        indegree.set(stuck, Math.max(0, (indegree.get(stuck) ?? 0) - 1));
      });

      current = stuck;
    }

    if (processed.has(current)) continue;
    processed.add(current);

    (outgoing.get(current) ?? []).forEach((edge) => {
      if (!active.has(edge.id)) return;
      const want = (layers.get(current) ?? 0) + edge.delta;
      if (want > (layers.get(edge.to) ?? 0)) layers.set(edge.to, want);
      const left = (indegree.get(edge.to) ?? 0) - 1;
      indegree.set(edge.to, left);
      if (left <= 0 && !processed.has(edge.to)) ready.push(edge.to);
    });
  }

  return { layers, inverted };
}

/**
 * Шаг 2. Начальный порядок внутри слоёв.
 *
 * Обход в глубину по семьям: человек, затем его браки в хронологическом
 * порядке, в каждом — союз, второй партнёр и дети. Такой порядок уже почти
 * свободен от пересечений, и медианной эвристике остаётся немного работы.
 */
function buildInitialOrder(index: Indexed, layers: Map<string, number>, nodes: readonly GraphNode[]): string[][] {
  const maxLayer = [...layers.values()].reduce((max, value) => Math.max(max, value), 0);
  const order: string[][] = [];
  for (let i = 0; i <= maxLayer; i += 1) order.push([]);

  const placed = new Set<string>();

  const place = (id: string): void => {
    if (placed.has(id)) return;
    placed.add(id);
    const layer = layers.get(id) ?? 0;
    order[layer]?.push(id);
  };

  const placePartners = (unionId: string, exceptId: string): void => {
    (index.partnersOf.get(unionId) ?? [])
      .filter((partnerId) => partnerId !== exceptId)
      .sort((left, right) => comparePersons(index, left, right))
      .forEach(place);
  };

  const visitPerson = (personId: string): void => {
    if (placed.has(personId)) return;

    // При нескольких браках человек остаётся в середине: ранние союзы вместе
    // со своими супругами уходят влево, поздние — вправо. Иначе он оказывается
    // с краю, а линии к детям от разных браков пересекаются.
    const unions = index.unionsOf.get(personId) ?? [];
    const leftCount = Math.floor(unions.length / 2);
    const toTheLeft = unions.slice(0, leftCount);
    const toTheRight = unions.slice(leftCount);

    toTheLeft.forEach((unionId) => {
      placePartners(unionId, personId);
      place(unionId);
    });

    place(personId);

    toTheRight.forEach((unionId) => {
      place(unionId);
      placePartners(unionId, personId);
    });

    // Дети идут после того, как весь ряд этого человека выстроен: порядок
    // союзов слева направо задаёт и порядок их детей в нижнем слое.
    unions.forEach((unionId) => {
      (index.childrenOf.get(unionId) ?? [])
        .slice()
        .sort((left, right) => comparePersons(index, left, right))
        .forEach(visitPerson);
    });
  };

  const roots = nodes
    .filter((node) => node.kind === 'person' && !index.originOf.has(node.id))
    .map((node) => node.id)
    .sort((left, right) => comparePersons(index, left, right));

  roots.forEach(visitPerson);

  // Узлы, до которых обход не дошёл (замкнутые компоненты, одиночки).
  [...nodes]
    .map((node) => node.id)
    .sort((left, right) => comparePersons(index, left, right))
    .forEach(place);

  return order;
}

function comparePersons(index: Indexed, left: string, right: string): number {
  const leftNode = index.byId.get(left);
  const rightNode = index.byId.get(right);
  if (!leftNode || !rightNode) return left.localeCompare(right);
  return personSortKey(leftNode).localeCompare(personSortKey(rightNode));
}

/** Соседи узла в соседнем слое: выше — родители и партнёры, ниже — дети. */
function neighboursAbove(index: Indexed, id: string): string[] {
  const node = index.byId.get(id);
  if (!node) return [];
  if (node.kind === 'union') return index.partnersOf.get(id) ?? [];
  const origin = index.originOf.get(id);
  return origin === undefined ? [] : [origin];
}

function neighboursBelow(index: Indexed, id: string): string[] {
  const node = index.byId.get(id);
  if (!node) return [];
  if (node.kind === 'union') return index.childrenOf.get(id) ?? [];
  return index.unionsOf.get(id) ?? [];
}

/** Медиана позиций соседей; -1, если соседей нет — такой узел остаётся на месте. */
function medianOf(positions: readonly number[]): number {
  if (positions.length === 0) return -1;
  const sorted = [...positions].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? -1;
  const low = sorted[middle - 1] ?? 0;
  const high = sorted[middle] ?? 0;
  return (low + high) / 2;
}

/** Число пересечений между двумя соседними слоями — по парам рёбер. */
function countCrossings(upper: readonly string[], lower: readonly string[], index: Indexed): number {
  const positionInLower = new Map<string, number>();
  lower.forEach((id, position) => positionInLower.set(id, position));

  const links: Array<{ from: number; to: number }> = [];
  upper.forEach((id, from) => {
    neighboursBelow(index, id).forEach((childId) => {
      const to = positionInLower.get(childId);
      if (to !== undefined) links.push({ from, to });
    });
  });

  let crossings = 0;
  for (let i = 0; i < links.length; i += 1) {
    for (let j = i + 1; j < links.length; j += 1) {
      const a = links[i];
      const b = links[j];
      if (!a || !b) continue;
      if ((a.from - b.from) * (a.to - b.to) < 0) crossings += 1;
    }
  }
  return crossings;
}

function totalCrossings(order: readonly string[][], index: Indexed): number {
  let sum = 0;
  for (let layer = 0; layer + 1 < order.length; layer += 1) {
    sum += countCrossings(order[layer] ?? [], order[layer + 1] ?? [], index);
  }
  return sum;
}

/**
 * Шаг 3. Уменьшение пересечений.
 *
 * Медианная эвристика в обе стороны, затем перестановка соседей, пока она
 * уменьшает число пересечений. Лучший из встреченных вариантов запоминается:
 * эвристика не монотонна и может ухудшить картину на отдельном проходе.
 */
function minimiseCrossings(initial: string[][], index: Indexed): string[][] {
  let current = initial.map((layer) => [...layer]);
  let best = current.map((layer) => [...layer]);
  let bestScore = totalCrossings(best, index);

  const sweep = (downwards: boolean): void => {
    const layerNumbers = current.map((_layer, number) => number);
    const sequence = downwards ? layerNumbers.slice(1) : layerNumbers.slice(0, -1).reverse();

    sequence.forEach((layerNumber) => {
      const fixedLayer = current[downwards ? layerNumber - 1 : layerNumber + 1] ?? [];
      const positions = new Map<string, number>();
      fixedLayer.forEach((id, position) => positions.set(id, position));

      const movable = current[layerNumber] ?? [];
      const keys = new Map<string, number>();
      movable.forEach((id, position) => {
        const neighbours = downwards ? neighboursAbove(index, id) : neighboursBelow(index, id);
        const known = neighbours
          .map((neighbourId) => positions.get(neighbourId))
          .filter((value): value is number => value !== undefined);
        const median = medianOf(known);
        keys.set(id, median === -1 ? position : median);
      });

      current[layerNumber] = [...movable].sort((left, right) => {
        const difference = (keys.get(left) ?? 0) - (keys.get(right) ?? 0);
        if (difference !== 0) return difference;
        return movable.indexOf(left) - movable.indexOf(right);
      });
    });
  };

  const transpose = (): void => {
    let improved = true;
    let guard = 0;
    while (improved && guard < 8) {
      improved = false;
      guard += 1;
      for (let layerNumber = 0; layerNumber + 1 < current.length; layerNumber += 1) {
        const layer = current[layerNumber];
        if (!layer) continue;
        for (let i = 0; i + 1 < layer.length; i += 1) {
          const before = countCrossings(layer, current[layerNumber + 1] ?? [], index);
          const swapped = [...layer];
          const left = swapped[i];
          const right = swapped[i + 1];
          if (left === undefined || right === undefined) continue;
          swapped[i] = right;
          swapped[i + 1] = left;
          const after = countCrossings(swapped, current[layerNumber + 1] ?? [], index);
          if (after < before) {
            current[layerNumber] = swapped;
            improved = true;
          }
        }
      }
    }
  };

  for (let pass = 0; pass < ORDERING_SWEEPS; pass += 1) {
    sweep(true);
    sweep(false);
    transpose();
    const score = totalCrossings(current, index);
    if (score < bestScore) {
      bestScore = score;
      best = current.map((layer) => [...layer]);
    }
    current = current.map((layer) => [...layer]);
  }

  return best;
}

/** Разводит наложения внутри слоя, сохраняя порядок: слева направо, затем обратно. */
function resolveOverlaps(
  layer: readonly string[],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics
): void {
  for (let i = 1; i < layer.length; i += 1) {
    const previousId = layer[i - 1];
    const currentId = layer[i];
    if (previousId === undefined || currentId === undefined) continue;
    const previous = index.byId.get(previousId);
    const current = index.byId.get(currentId);
    if (!previous || !current) continue;
    const required = (x.get(previousId) ?? 0) + minGap(previous, current, metrics);
    if ((x.get(currentId) ?? 0) < required) x.set(currentId, required);
  }
}

/**
 * Шаг 4. Координаты X.
 *
 * Несколько проходов притягивания: сверху вниз узел тянется к середине своих
 * родителей и партнёров, снизу вверх — к середине детей. После каждого прохода
 * наложения разводятся с сохранением порядка. Так союз оказывается между
 * супругами, а родительская пара — над своими детьми.
 */
function assignPositions(
  order: readonly string[][],
  index: Indexed,
  metrics: CardMetrics
): Map<string, number> {
  const x = new Map<string, number>();

  // Стартовая расстановка: равномерно, в порядке слоя.
  order.forEach((layer) => {
    let cursor = 0;
    layer.forEach((id, position) => {
      const node = index.byId.get(id);
      const previousId = layer[position - 1];
      const previous = previousId === undefined ? undefined : index.byId.get(previousId);
      if (node && previous) cursor += minGap(previous, node, metrics);
      else if (position > 0) cursor += metrics.width;
      x.set(id, cursor);
    });
  });

  const desiredFrom = (ids: readonly string[]): number | null => {
    const values = ids
      .map((id) => x.get(id))
      .filter((value): value is number => value !== undefined);
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  for (let pass = 0; pass < REFINEMENT_PASSES; pass += 1) {
    const downwards = pass % 2 === 0;
    const sequence = downwards
      ? order.map((_layer, number) => number)
      : order.map((_layer, number) => number).reverse();

    sequence.forEach((layerNumber) => {
      const layer = order[layerNumber] ?? [];
      layer.forEach((id) => {
        const node = index.byId.get(id);
        if (!node) return;

        // Союз с одним родителем отходит вбок: иначе линия к детям пойдёт
        // прямо сквозь карточку единственного родителя.
        if (node.kind === 'union' && node.isSingleParent) {
          const parentId = (index.partnersOf.get(id) ?? [])[0];
          const parentX = parentId === undefined ? null : x.get(parentId);
          if (parentX !== undefined && parentX !== null) {
            x.set(id, parentX + singleParentOffset(metrics));
            return;
          }
        }

        const target = downwards
          ? desiredFrom(neighboursAbove(index, id))
          : desiredFrom(neighboursBelow(index, id));
        if (target !== null) x.set(id, target);
      });

      resolveOverlaps(layer, x, index, metrics);
    });
  }

  return x;
}

/**
 * Полная раскладка графа.
 *
 * @param nodes узлы-персоны и узлы-союзы из маппера
 * @param edges рёбра «партнёр → союз» и «союз → ребёнок»
 * @param metrics размеры карточки выбранного шаблона; от них зависит и шаг
 *        по горизонтали, и высота слоя — круглая карточка вдвое уже
 *        стандартной, и дерево из неё должно быть вдвое плотнее
 */
export function calculateLayout(
  nodes: readonly GraphNode[],
  edges: readonly RelationshipEdge[],
  metrics: CardMetrics = DEFAULT_CARD_METRICS
): LayoutResult {
  if (nodes.length === 0) {
    return { nodes: [], invertedEdges: [], width: 0, height: 0 };
  }

  const index = indexGraph(nodes, edges);

  const layerEdges: LayerEdge[] = [];
  [...edges]
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((edge) => {
      if (!index.byId.has(edge.source) || !index.byId.has(edge.target)) return;
      // Ребро, уже помеченное маппером как обратное, в расчёте слоёв не
      // участвует — оно только рисуется.
      if (edge.isBackEdge) return;
      layerEdges.push({
        id: edge.id,
        from: edge.source,
        to: edge.target,
        delta: edge.kind === 'partner' ? 0 : 1
      });
    });

  const { layers, inverted } = assignLayers(nodes, layerEdges);
  const initialOrder = buildInitialOrder(index, layers, nodes);
  const order = minimiseCrossings(initialOrder, index);
  const x = assignPositions(order, index, metrics);

  // Левый край приводится к нулю: холст не должен начинаться с отрицательных
  // координат, иначе React Flow покажет дерево со сдвигом.
  const values = [...x.values()];
  const shift = values.length === 0 ? 0 : Math.min(...values);

  const positioned: PositionedGraphNode[] = nodes.map((node) => {
    const layer = layers.get(node.id) ?? 0;
    return {
      id: node.id,
      node,
      layer,
      position: {
        x: (x.get(node.id) ?? 0) - shift,
        y: layer * (metrics.height + LAYER_SPACING)
      }
    };
  });

  positioned.sort((left, right) => {
    if (left.layer !== right.layer) return left.layer - right.layer;
    if (left.position.x !== right.position.x) return left.position.x - right.position.x;
    return left.id.localeCompare(right.id);
  });

  const maxX = positioned.reduce(
    (max, entry) => Math.max(max, entry.position.x + widthOf(entry.node, metrics) / 2),
    0
  );
  const maxLayer = positioned.reduce((max, entry) => Math.max(max, entry.layer), 0);

  return {
    nodes: positioned,
    invertedEdges: inverted,
    width: maxX,
    height: maxLayer * (metrics.height + LAYER_SPACING) + metrics.height
  };
}
