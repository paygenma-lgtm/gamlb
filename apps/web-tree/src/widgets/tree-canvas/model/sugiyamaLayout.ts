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

/**
 * Расстояние между слоями по вертикали.
 *
 * Значение взято из виджета на главной: там между рядами лежит `.ht-gap`
 * высотой 44px плюс `margin-bottom: 12px` у самого ряда — ровно те 56px,
 * в которых проходит шина связей. Прежние 150px растягивали дерево втрое,
 * и оно выглядело разреженным рядом с образцом.
 *
 * Кнопки меню добавления родни при этом заходят на соседние ряды — так же,
 * как в виджете (`.hti-ghost-group` с `z-index: 8`): пока меню открыто,
 * остальное дерево приглушается и размывается, и наложение не мешает.
 */
export const LAYER_SPACING = 56;

/**
 * Просвет между поколениями в «Древе» (решение владельца 04.10, вариант «а»):
 * над каждой карточкой теперь ряд значков ⚙ ✎ + ▭▭ высотой около 24 px, и в
 * прежних 56 px перекладина к детям ложилась на нижний край родителей
 * («линии слились с карточками»). 56 + 24 = 80. В «Альбоме» значков нет —
 * там остаётся `LAYER_SPACING`.
 */
export const LAYER_SPACING_WITH_ICONS = LAYER_SPACING + 24;

/** Узел-союз крошечный: это кольцо между супругами, а не карточка. */
export const UNION_SIZE = 24;

/** Просвет между братьями и сёстрами — соседями из одной семьи. */
const GAP = 24;

/**
 * Просвет между чужими семьями — вдвое больше, чем между братьями.
 *
 * В виджете между блоками ряда лежит `.ht-gen { gap: 46px }`. Одинаковый
 * просвет сливал детей трёх братьев в одну шеренгу, и не было видно, где
 * кончается одна семья и начинается другая (снимок владельца 19.09).
 */
const FAMILY_GAP = 48;

/**
 * Просвет между супругами — под кольцо и ничего больше.
 *
 * В виджете между супругами лежит `.ht-spouse-link` шириной 26 px, и кольцо
 * (r = 13) занимает его целиком. Здесь так же: кольцо 24 px плюс по пикселю
 * зазора. Замечание владельца 19.09: «уменьши расстояние между супругами
 * до возможной». В круглом шаблоне узел (108 px) шире фотографии (60 px),
 * и просвет считается между узлами: 4 px — это 52 px между фотографиями,
 * кольцо помещается с запасом, а подписи шириной в узел ещё не соприкасаются.
 */
const PARTNER_GAP = 26;
const PARTNER_GAP_ROUND = 4;

/**
 * Союз неполной семьи стоит ровно под своим единственным родителем.
 *
 * Раньше он смещался вбок, чтобы линия к детям не шла сквозь карточку. Теперь
 * такой союз не рисуется вовсе, а его точка выхода опущена к нижнему краю
 * карточки — линия уходит вниз прямо из-под неё, как в виджете на главной,
 * где у одинокого родителя значка нет и линия идёт от нижнего края.
 */
function singleParentOffset(): number {
  return 0;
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

/**
 * Минимальное расстояние между центрами двух соседних карточек.
 *
 * Кольца союзов в этом расчёте не участвуют вовсе: в виджете на главной
 * кольцо — значок поверх линии между соседними карточками, а не отдельное
 * место в ряду. Когда оно резервировало себе место, пара супругов
 * расходилась на 180 px вместо 132, и дерево выглядело разреженным.
 */
/** Стоят ли двое в одном союзе. */
function arePartners(index: Indexed, left: GraphNode, right: GraphNode): boolean {
  const unions = index.unionsOf.get(left.id) ?? [];
  const other = index.unionsOf.get(right.id) ?? [];
  return unions.some((id) => other.includes(id));
}

/** Родные братья и сёстры: вышли из одного союза. */
function areSiblings(index: Indexed, left: GraphNode, right: GraphNode): boolean {
  const origin = index.originOf.get(left.id);
  return origin !== undefined && origin === index.originOf.get(right.id);
}

function minGap(index: Indexed, left: GraphNode, right: GraphNode, metrics: CardMetrics): number {
  const halves = widthOf(left, metrics) / 2 + widthOf(right, metrics) / 2;
  if (arePartners(index, left, right)) {
    return halves + (metrics === CARD_METRICS.round ? PARTNER_GAP_ROUND : PARTNER_GAP);
  }
  return halves + (areSiblings(index, left, right) ? GAP : FAMILY_GAP);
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

  /**
   * Супруги подтягиваются к слою своего кольца.
   *
   * Обход выше опускает только тех, к кому ведут рёбра, а партнёр без
   * родителей в дереве входящих рёбер не имеет и остаётся в нулевом слое:
   * жена оказывалась в самом верхнем ряду, а к мужу через все поколения шла
   * длинная вертикаль (снимок владельца 19.09). Виджет на главной решает это
   * так же — «супруги приравниваются по уровню друг к другу».
   *
   * Опущенный партнёр тянет за собой свои прочие браки и детей, поэтому
   * ограничения перепроверяются до неподвижной точки. Число проходов
   * ограничено числом узлов: если данные содержат цикл с положительным весом
   * (человек женат на собственной правнучке), расчёт остановится, а не
   * зависнет.
   */
  const partnerEdges = layerEdges.filter((edge) => edge.delta === 0 && active.has(edge.id));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false;
    partnerEdges.forEach((edge) => {
      const unionLayer = layers.get(edge.to) ?? 0;
      if ((layers.get(edge.from) ?? 0) < unionLayer) {
        layers.set(edge.from, unionLayer);
        changed = true;
      }
    });
    layerEdges.forEach((edge) => {
      if (!active.has(edge.id)) return;
      const want = (layers.get(edge.from) ?? 0) + edge.delta;
      if (want > (layers.get(edge.to) ?? 0)) {
        layers.set(edge.to, want);
        changed = true;
      }
    });
    if (!changed) break;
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
  // «Размещён в ряду» и «пройден обходом» — разные вещи. Супруг ставится в ряд
  // как партнёр (placePartners), но его собственные браки и дети при этом
  // не обходятся. Если потом до него доходит обход от его же родителей,
  // заходить в него всё равно нужно — иначе вся его ветвь выпадает в
  // резервную сортировку по году рождения и теряет группировку по семьям.
  // Так было у семьи Martens 20.09.2026: супруга без родителей стояла в
  // корнях раньше прадеда без даты, и дети двух братьев перемешались.
  const visited = new Set<string>();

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
    if (visited.has(personId)) return;
    visited.add(personId);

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
  // Человека тянут вниз только союзы с детьми. Бездетное кольцо (жена
  // записана супругой, но не матерью) иначе держало бы его вдали от детей —
  // Peter в левом краю над сыновьями справа (замечание владельца 03.10).
  // Если детей нет ни в одном союзе, остаются все: человеку нужна опора.
  const unions = index.unionsOf.get(id) ?? [];
  const withChildren = unions.filter((unionId) => hasChildren(index, unionId));
  return withChildren.length > 0 ? withChildren : unions;
}

/** Есть ли у союза дети на картинке. */
function hasChildren(index: Indexed, unionId: string): boolean {
  return (index.childrenOf.get(unionId) ?? []).length > 0;
}

/**
 * Партнёр бездетного союза, у которого есть дети в другом союзе: по нему
 * выравнивается пара (решение владельца 03.10, образец MyHeritage —
 * родитель по центру над детьми). `undefined` — такого партнёра нет.
 */
function parentPartnerOf(index: Indexed, unionId: string, partners: readonly string[]): string | undefined {
  if (hasChildren(index, unionId)) return undefined;
  return partners.find((partnerId) =>
    (index.unionsOf.get(partnerId) ?? []).some((other) => other !== unionId && hasChildren(index, other))
  );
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

/**
 * Муж слева, жена справа — всегда (владелец 19.09). Минимизация пересечений
 * свободно переставляет партнёров, и жена могла оказаться слева. После неё
 * каждая пара с известным полом приводится к порядку «мужчина — кольцо —
 * женщина»: меняются местами только двое партнёров, остальные не трогаются.
 * Пара без пола или однополая остаётся как есть.
 */
function enforceHusbandLeft(order: string[][], index: Indexed): void {
  order.forEach((layer) => {
    layer.forEach((id) => {
      const node = index.byId.get(id);
      if (!node || node.kind !== 'union') return;
      const partners = index.partnersOf.get(id) ?? [];
      if (partners.length !== 2) return;
      const [first, second] = partners;
      if (first === undefined || second === undefined) return;
      const positions = [layer.indexOf(first), layer.indexOf(second)];
      if (positions.includes(-1)) return;
      const leftIndex = Math.min(...positions);
      const rightIndex = Math.max(...positions);
      const left = index.byId.get(layer[leftIndex] ?? '');
      const right = index.byId.get(layer[rightIndex] ?? '');
      if (!left || !right || left.kind !== 'person' || right.kind !== 'person') return;
      if (left.person.sex === 'female' && right.person.sex === 'male') {
        const leftId = layer[leftIndex];
        const rightId = layer[rightIndex];
        if (leftId !== undefined && rightId !== undefined) {
          layer[leftIndex] = rightId;
          layer[rightIndex] = leftId;
        }
      }
    });
  });
}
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

/**
 * Разводит наложения внутри слоя, сохраняя порядок: слева направо.
 *
 * Считаются только карточки: кольца места в ряду не занимают и на просвет
 * между соседями не влияют. Поэтому сравнивается каждая карточка с
 * предыдущей карточкой, а не с предыдущим узлом — между ними может стоять
 * кольцо, и оно не должно их раздвигать.
 */
function resolveOverlaps(
  layer: readonly string[],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics
): void {
  let previousId: string | undefined;
  for (let i = 0; i < layer.length; i += 1) {
    const currentId = layer[i];
    if (currentId === undefined) continue;
    const current = index.byId.get(currentId);
    if (!current || current.kind !== 'person') continue;

    if (previousId !== undefined) {
      const previous = index.byId.get(previousId);
      if (previous) {
        const required = (x.get(previousId) ?? 0) + minGap(index, previous, current, metrics);
        if ((x.get(currentId) ?? 0) < required) x.set(currentId, required);
      }
    }
    previousId = currentId;
  }
}

/**
 * Подтягивает пару супругов к месту, куда раскладка привела их кольцо.
 *
 * Кольцо во время уточнения координат тянется к середине своих детей — это
 * и делает родителей стоящими над детьми. Но само место в ряду оно больше не
 * занимает, поэтому пару надо сдвинуть к нему целиком, сохранив просвет между
 * супругами. После сдвига наложения разводятся заново: пара могла наехать на
 * соседей слева.
 */
function centreCouplesOnUnions(
  order: readonly string[][],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics
): void {
  order.forEach((layer) => {
    layer.forEach((id) => {
      const node = index.byId.get(id);
      if (!node || node.kind !== 'union' || node.isSingleParent) return;

      const anchor = x.get(id);
      if (anchor === undefined) return;

      const partners = index.partnersOf.get(id) ?? [];
      const positions: number[] = [];
      partners.forEach((partnerId) => {
        const value = x.get(partnerId);
        if (value !== undefined) positions.push(value);
      });
      if (positions.length < 2) return;

      const middle = positions.reduce((total, value) => total + value, 0) / positions.length;
      const shift = anchor - middle;
      if (shift === 0) return;

      partners.forEach((partnerId) => {
        const value = x.get(partnerId);
        if (value !== undefined) x.set(partnerId, value + shift);
      });
    });

    resolveOverlaps(layer, x, index, metrics);
  });
}

/**
 * Ставит кольца по местам: между партнёрами, а у неполной семьи — ровно под
 * единственным родителем.
 *
 * Делается после расстановки карточек: кольцо следует за людьми, а не люди
 * за кольцом.
 */
function placeUnions(order: readonly string[][], x: Map<string, number>, index: Indexed): void {
  order.forEach((layer) => {
    layer.forEach((id) => {
      const node = index.byId.get(id);
      if (!node || node.kind !== 'union') return;

      const partners = index.partnersOf.get(id) ?? [];
      const positions: number[] = [];
      partners.forEach((partnerId) => {
        const value = x.get(partnerId);
        if (value !== undefined) positions.push(value);
      });
      if (positions.length === 0) return;

      if (positions.length === 1) {
        const only = positions[0];
        if (only !== undefined) x.set(id, only + singleParentOffset());
        return;
      }

      const sum = positions.reduce((total, value) => total + value, 0);
      x.set(id, sum / positions.length);
    });
  });
}

/**
 * Сдвигает ветви людей целиком: самого человека, его браки, супругов и всех
 * потомков. Каждый узел — один раз.
 */
function shiftBranches(roots: readonly string[], delta: number, x: Map<string, number>, index: Indexed): void {
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const id = queue.pop();
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    const value = x.get(id);
    if (value !== undefined) x.set(id, value + delta);
    const node = index.byId.get(id);
    if (node?.kind === 'person') {
      (index.unionsOf.get(id) ?? []).forEach((unionId) => queue.push(unionId));
    } else if (node?.kind === 'union') {
      (index.partnersOf.get(id) ?? []).forEach((partnerId) => queue.push(partnerId));
      (index.childrenOf.get(id) ?? []).forEach((childId) => queue.push(childId));
    }
  }
}

/**
 * Сколько раз повторять выравнивание: разведение наложений сдвигает соседей,
 * и их кольца тоже надо выровнять. Обычно хватает нескольких проходов;
 * предел — защита от бесконечного цикла на испорченных данных.
 */
const ALIGN_PASSES = 40;

/**
 * Последний шаг: кольцо ровно над детьми (правило владельца 03.10
 * «родитель по центру над детьми»; замечание 04.10 со снимками — линия от
 * кольца к среднему ребёнку уходила вбок на 16–30 px).
 *
 * Притягивание в `assignPositions` ставит пару над детьми «почти»: после
 * разведения наложений пара оказывается в стороне. Здесь под кольцом
 * должен стоять средний ребёнок (при нечётном числе детей) или середина
 * между крайними (при чётном).
 *
 * Сдвиг — только вправо: разведение наложений тоже толкает только вправо,
 * и сдвиг влево оно возвращало бы назад. Если кольцо правее цели — вправо
 * едут ветви детей целиком, со своими семьями и потомками. Если левее —
 * вправо едет пара родителей; их собственные родители выравниваются на
 * следующем проходе. Потом наложения разводятся заново, и шаг повторяется,
 * пока сдвигать нечего.
 */
function alignChildrenUnderUnions(
  order: readonly string[][],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics
): void {
  for (let pass = 0; pass < ALIGN_PASSES; pass += 1) {
    let moved = false;
    order.forEach((layer) => {
      layer.forEach((id) => {
        const node = index.byId.get(id);
        if (!node || node.kind !== 'union') return;
        const unionX = x.get(id);
        if (unionX === undefined) return;
        const children = (index.childrenOf.get(id) ?? []).filter((childId) => x.has(childId));
        if (children.length === 0) return;
        const xs = children.map((childId) => x.get(childId) as number).sort((a, b) => a - b);
        const first = xs[0] as number;
        const last = xs[xs.length - 1] as number;
        const target = xs.length % 2 === 1 ? (xs[(xs.length - 1) / 2] as number) : (first + last) / 2;
        const delta = unionX - target;
        if (Math.abs(delta) < 0.5) return;
        if (delta > 0) {
          shiftBranches(children, delta, x, index);
        } else {
          (index.partnersOf.get(id) ?? []).forEach((partnerId) => {
            const value = x.get(partnerId);
            if (value !== undefined) x.set(partnerId, value - delta);
          });
          x.set(id, unionX - delta);
        }
        moved = true;
      });
    });
    order.forEach((layer) => resolveOverlaps(layer, x, index, metrics));
    placeUnions(order, x, index);
    if (!moved) return;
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

  // Стартовая расстановка: равномерно, в порядке слоя. Кольцо садится туда
  // же, где стоит курсор, и не сдвигает его — место в ряду занимают только
  // карточки.
  order.forEach((layer) => {
    let cursor = 0;
    let previousPersonId: string | undefined;
    layer.forEach((id) => {
      const node = index.byId.get(id);
      if (node && node.kind === 'person') {
        const previous = previousPersonId === undefined ? undefined : index.byId.get(previousPersonId);
        if (previous) cursor += minGap(index, previous, node, metrics);
        previousPersonId = id;
      }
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

      // Порядковый номер каждого ребёнка среди детей своего союза в этом
      // слое: по нему блок братьев ставится симметрично под кольцом.
      const siblingIndex = new Map<string, { position: number; count: number }>();
      if (downwards) {
        const seen = new Map<string, string[]>();
        layer.forEach((id) => {
          const origin = index.originOf.get(id);
          if (origin === undefined) return;
          const list = seen.get(origin) ?? [];
          list.push(id);
          seen.set(origin, list);
        });
        seen.forEach((ids) =>
          ids.forEach((id, position) => siblingIndex.set(id, { position, count: ids.length }))
        );
      }

      // Кольцо и его партнёры лежат в одном слое, и порядок обработки важен:
      // снизу вверх сначала кольца (к середине детей), потом люди (к своим
      // кольцам); сверху вниз — сначала люди (к кольцу родителей), потом
      // кольца (между партнёрами). Иначе человек берёт координату кольца
      // с прошлого прохода и вечно отстаёт от своих детей на шаг.
      const unionsLast = layer.filter((id) => index.byId.get(id)?.kind !== 'union');
      const unionsOnly = layer.filter((id) => index.byId.get(id)?.kind === 'union');
      const sequenceInLayer = downwards ? [...unionsLast, ...unionsOnly] : [...unionsOnly, ...unionsLast];

      sequenceInLayer.forEach((id) => {
        const node = index.byId.get(id);
        if (!node) return;

        // Союз с одним родителем: сверху вниз следует за родителем, снизу
        // вверх — как любой союз — тянется к середине детей. Раньше он шёл за
        // родителем в обоих направлениях, и единственный родитель никогда не
        // вставал над своими детьми (снимок владельца 19.09: дед в углу).
        if (downwards && node.kind === 'union' && node.isSingleParent) {
          const parentId = (index.partnersOf.get(id) ?? [])[0];
          const parentX = parentId === undefined ? null : x.get(parentId);
          if (parentX !== undefined && parentX !== null) {
            x.set(id, parentX + singleParentOffset());
            return;
          }
        }

        const target = downwards
          ? desiredFrom(neighboursAbove(index, id))
          : desiredFrom(neighboursBelow(index, id));
        if (target === null) return;

        // Блок братьев центрируется под кольцом: k-й из n получает смещение
        // от середины. Если всем дать координату кольца, разведение наложений
        // (оно двигает только вправо) прижмёт блок к родителю левым краем,
        // и семьи соседних братьев наедут друг на друга.
        const sibling = siblingIndex.get(id);
        if (sibling && node.kind === 'person') {
          const step = metrics.width + GAP;
          x.set(id, target + (sibling.position - (sibling.count - 1) / 2) * step);
          return;
        }
        x.set(id, target);
      });

      // Пара — жёсткий блок вокруг кольца. Мужа тянет к родителям, жену —
      // к своим, и порознь они разъезжаются на полэкрана, а кольцо повисает
      // между ними (снимок владельца 19.09). Поэтому после расчёта целей
      // партнёры ставятся по обе стороны от цели кольца на просвет пары.
      layer.forEach((id) => {
        const node = index.byId.get(id);
        if (!node || node.kind !== 'union' || node.isSingleParent) return;
        const partners = (index.partnersOf.get(id) ?? []).filter((partnerId) => layer.includes(partnerId));
        if (partners.length !== 2) return;
        const ordered = [...partners].sort((a, b) => layer.indexOf(a) - layer.indexOf(b));
        const [leftId, rightId] = ordered;
        const left = leftId === undefined ? undefined : index.byId.get(leftId);
        const right = rightId === undefined ? undefined : index.byId.get(rightId);
        if (!left || !right || leftId === undefined || rightId === undefined) return;
        const half = minGap(index, left, right, metrics) / 2;
        // Бездетная пара, где у одного из супругов дети в другом союзе: этот
        // супруг стоит над своими детьми, второй — вплотную к нему, кольцо —
        // между ними. Иначе бездетное кольцо уводило бы родителя от детей.
        const parentId = parentPartnerOf(index, id, partners);
        const parentX = parentId === undefined ? undefined : x.get(parentId);
        if (parentX !== undefined) {
          const centre = parentId === leftId ? parentX + half : parentX - half;
          x.set(leftId, centre - half);
          x.set(rightId, centre + half);
          x.set(id, centre);
          return;
        }
        const centre = x.get(id);
        if (centre === undefined) return;
        x.set(leftId, centre - half);
        x.set(rightId, centre + half);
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
  metrics: CardMetrics = DEFAULT_CARD_METRICS,
  layerSpacing: number = LAYER_SPACING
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
  enforceHusbandLeft(order, index);
  const x = assignPositions(order, index, metrics);
  centreCouplesOnUnions(order, x, index, metrics);
  placeUnions(order, x, index);
  alignChildrenUnderUnions(order, x, index, metrics);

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
        y: layer * (metrics.height + layerSpacing)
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
    height: maxLayer * (metrics.height + layerSpacing) + metrics.height
  };
}
