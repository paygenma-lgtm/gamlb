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
 *
 * С 10.10 — 60, как у MyHeritage (замечание владельца со снимком: «слишком
 * большое расстояние»): карточка стала их размера, 154 × 71, и у них между
 * рядами при такой карточке 60 px. Над карточкой по-прежнему ряд значков
 * (24 px), под перекладину остаётся 36 px.
 */
export const LAYER_SPACING_WITH_ICONS = 60;

/** Узел-союз крошечный: это кольцо между супругами, а не карточка. */
export const UNION_SIZE = 24;

/**
 * Просвет между соседями в ряду — один на всех, 40 px, как у MyHeritage
 * (их 57 единиц × 0,7 на карточку 154 × 71; план древа, этап 2; решение
 * владельца 10.10 «40 px как у MyHeritage» и замечание «слишком большое
 * расстояние»). Прежние два просвета — 24 между братьями и 48 между
 * чужими семьями (снимок владельца 19.09) — заменены этим решением.
 */
const GAP = 40;

/**
 * Просвет между супругами — под кольцо и ничего больше: у MyHeritage 34
 * единицы × 0,7 = 24, ровно ширина кольца (план древа, этап 2.1).
 * В круглом шаблоне узел (108 px) шире фотографии (60 px),
 * и просвет считается между узлами: 4 px — это 52 px между фотографиями,
 * кольцо помещается с запасом, а подписи шириной в узел ещё не соприкасаются.
 */
const PARTNER_GAP = 24;
const PARTNER_GAP_ROUND = 4;

/**
 * Просвет внутри одной семьи — 24, как у MyHeritage (их 34 × 0,7; план
 * древа, этап 2.3): единокровные дети разных браков одного человека стоят
 * теснее общего просвета, иначе блок браков расползается (Johann Johann
 * с тремя жёнами). Пары предков через тот же просвет — этап 3.
 */
const IN_FAMILY_GAP = 24;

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
  /**
   * Поздние браки человека с несколькими браками: союз → супруг, из-под
   * карточки которого идёт линия к детям этого брака (образец MyHeritage:
   * Valeria — прямо под матерью Natalia). Кольцо такого союза стоит в
   * просвете перед супругом, а не над детьми.
   */
  readonly childAnchors: ReadonlyMap<string, string>;
  /**
   * Поздний брак: хозяин блока браков и сосед позднего супруга по блоку
   * (предыдущая жена или муж). Линия хозяина к кольцу позднего брака
   * рисуется от соседа — иначе она шла бы сквозь его карточку (замечание
   * владельца 10.10; у MyHeritage она начинается у дальнего края прежней
   * жены). См. `partnerLineSource`.
   */
  readonly lateUnionRoutes: ReadonlyMap<string, LateUnionRoute>;
  /** Рёбра, временно вывернутые ради расчёта слоёв: данные содержат цикл. */
  readonly invertedEdges: readonly string[];
  readonly width: number;
  readonly height: number;
}

export interface LateUnionRoute {
  readonly owner: string;
  readonly from: string;
}

/**
 * От кого рисовать линию супруга к кольцу: у хозяина блока браков к
 * позднему браку — от соседа позднего супруга по блоку, в остальных
 * случаях — от самого человека.
 */
export function partnerLineSource(personId: string, unionId: string, routes: ReadonlyMap<string, LateUnionRoute>): string {
  const route = routes.get(unionId);
  return route && route.owner === personId ? route.from : personId;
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

/**
 * Одна семья, но разные союзы: единокровные дети из разных браков одного
 * человека. Родные братья из одного союза сюда не попадают — они стоят
 * через общий просвет, как у MyHeritage.
 */
function sameFamilyBlock(index: Indexed, left: GraphNode, right: GraphNode): boolean {
  const origin = index.originOf.get(left.id);
  const other = index.originOf.get(right.id);
  if (origin === undefined || other === undefined || origin === other) return false;
  const block = blockOfUnion(index, origin);
  return block !== undefined && block === blockOfUnion(index, other);
}

function minGap(index: Indexed, left: GraphNode, right: GraphNode, metrics: CardMetrics): number {
  const halves = widthOf(left, metrics) / 2 + widthOf(right, metrics) / 2;
  const block = index.blockOf.get(left.id);
  if (arePartners(index, left, right) || (block !== undefined && block === index.blockOf.get(right.id))) {
    return halves + (metrics === CARD_METRICS.round ? PARTNER_GAP_ROUND : PARTNER_GAP);
  }
  // С 10.10 просвет один на всех соседей (GAP 40), сосед из той же семьи
  // (дети разных браков) — теснее (этап 2.3).
  return halves + (sameFamilyBlock(index, left, right) ? IN_FAMILY_GAP : GAP);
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
  /** Блок браков, в который входит человек (сам или как супруг). */
  readonly blockOf: Map<string, MarriageBlock>;
}

/**
 * Человек с несколькими браками и его супруги — один жёсткий ряд
 * (решение владельца 09.10, снимки MyHeritage): у мужчины жёны подряд
 * справа, у женщины мужья подряд слева; первый супруг — вплотную, следующие
 * дальше наружу. Кольцо первого брака — между человеком и первым супругом,
 * кольцо каждого следующего — в просвете перед его супругом.
 */
interface MarriageBlock {
  readonly owner: string;
  /** Супруги в порядке браков. */
  readonly spouses: readonly string[];
  /** Союзы в том же порядке: `unions[k]` — брак с `spouses[k]`. */
  readonly unions: readonly string[];
  readonly side: 'left' | 'right';
}

/** Порядок узлов блока в ряду слева направо. */
function blockSequence(block: MarriageBlock): string[] {
  const sequence: string[] = [];
  if (block.side === 'right') {
    sequence.push(block.owner);
    block.spouses.forEach((spouseId, k) => sequence.push(block.unions[k] as string, spouseId));
  } else {
    for (let k = block.spouses.length - 1; k >= 0; k -= 1) {
      sequence.push(block.spouses[k] as string, block.unions[k] as string);
    }
    sequence.push(block.owner);
  }
  return sequence;
}

/**
 * Находит блоки браков. Человек — хозяин блока, если у него два и больше
 * союза с двумя партнёрами в его же поколении. Если супруг сам хозяин
 * блока или уже входит в другой блок (браки переплетены), блок не строится —
 * такой человек раскладывается по-прежнему.
 */
function findMarriageBlocks(index: Indexed, layers: Map<string, number>): Map<string, MarriageBlock> {
  const blockOf = new Map<string, MarriageBlock>();
  const candidates = [...index.unionsOf.keys()].sort();
  const owners = new Set<string>();
  candidates.forEach((personId) => {
    const unions = (index.unionsOf.get(personId) ?? []).filter((unionId) => (index.partnersOf.get(unionId) ?? []).length === 2);
    if (unions.length >= 2) owners.add(personId);
  });
  owners.forEach((ownerId) => {
    const unions = (index.unionsOf.get(ownerId) ?? []).filter((unionId) => (index.partnersOf.get(unionId) ?? []).length === 2);
    const spouses = unions.map((unionId) => (index.partnersOf.get(unionId) ?? []).find((id) => id !== ownerId) as string);
    const layer = layers.get(ownerId);
    const clash = spouses.some(
      (spouseId) => owners.has(spouseId) || blockOf.has(spouseId) || layers.get(spouseId) !== layer
    );
    if (clash || blockOf.has(ownerId)) return;
    const owner = index.byId.get(ownerId);
    const side = owner?.kind === 'person' && owner.person.sex === 'female' ? 'left' : 'right';
    const block: MarriageBlock = { owner: ownerId, spouses, unions, side };
    [ownerId, ...spouses].forEach((id) => blockOf.set(id, block));
  });
  return blockOf;
}

/** Блок, к которому относится союз (через любого его партнёра). */
function blockOfUnion(index: Indexed, unionId: string): MarriageBlock | undefined {
  for (const partnerId of index.partnersOf.get(unionId) ?? []) {
    const block = index.blockOf.get(partnerId);
    if (block && block.unions.includes(unionId)) return block;
  }
  return undefined;
}

/**
 * Поздний брак в блоке: второй и следующие. Его кольцо — в просвете перед
 * супругом, дети — под супругом. `undefined` — союз не поздний.
 */
function lateSpouseOf(index: Indexed, unionId: string): string | undefined {
  const block = blockOfUnion(index, unionId);
  if (!block) return undefined;
  const k = block.unions.indexOf(unionId);
  return k >= 1 ? block.spouses[k] : undefined;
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

  // Блоки браков заполняются после расчёта слоёв: супруги должны лежать в
  // одном поколении с хозяином блока.
  return { byId, partnersOf, childrenOf, originOf, unionsOf, blockOf: new Map() };
}

/**
 * Порядок браков — по ключу, который считает граф (`orderKey`: год свадьбы,
 * без него — год старшего общего ребёнка, бездетный — последним), затем по
 * идентификатору. Результат устойчив всегда.
 */
function compareUnionsChronologically(byId: Map<string, GraphNode>, left: string, right: string): number {
  const leftNode = byId.get(left);
  const rightNode = byId.get(right);
  const leftKey = leftNode && leftNode.kind === 'union' ? leftNode.orderKey : '';
  const rightKey = rightNode && rightNode.kind === 'union' ? rightNode.orderKey : '';
  if (leftKey !== rightKey) return leftKey.localeCompare(rightKey);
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
 * Ряды по поколениям от выбранного человека (замечание владельца 10.10 со
 * снимком положения 5): родители — ровно на ряд выше ребёнка, супруги и их
 * кольцо — в одном ряду. Общий расчёт (`assignLayers`) ставит верх каждой
 * линии в самый верхний ряд, и короткая линия предков (род Manachos) висела
 * на 5–6 рядов выше своих детей с длинными линиями через всё древо.
 *
 * Обход в ширину от выбранного. Если данные противоречат (человек — свой же
 * предок, брак между поколениями) или кто-то не связан с выбранным,
 * возвращается `null`, и раскладка берёт общий расчёт.
 */
function generationLayers(index: Indexed, nodes: readonly GraphNode[], centreId: string | null): Map<string, number> | null {
  if (centreId === null || !index.byId.has(centreId)) return null;
  const generation = new Map<string, number>([[centreId, 0]]);
  const queue: string[] = [centreId];
  let conflict = false;
  const visit = (id: string, value: number): void => {
    const known = generation.get(id);
    if (known === undefined) {
      generation.set(id, value);
      queue.push(id);
    } else if (known !== value) {
      conflict = true;
    }
  };
  while (queue.length > 0 && !conflict) {
    const id = queue.shift() as string;
    const value = generation.get(id) as number;
    const node = index.byId.get(id);
    if (!node) continue;
    if (node.kind === 'union') {
      (index.partnersOf.get(id) ?? []).forEach((partnerId) => visit(partnerId, value));
      (index.childrenOf.get(id) ?? []).forEach((childId) => visit(childId, value + 1));
    } else {
      const origin = index.originOf.get(id);
      if (origin !== undefined) visit(origin, value - 1);
      (index.unionsOf.get(id) ?? []).forEach((unionId) => visit(unionId, value));
    }
  }
  if (conflict || nodes.some((node) => !generation.has(node.id))) return null;
  const lowest = Math.min(...generation.values());
  const layers = new Map<string, number>();
  generation.forEach((value, id) => layers.set(id, value - lowest));
  return layers;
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

  const placeOne = (id: string): void => {
    if (placed.has(id)) return;
    placed.add(id);
    const layer = layers.get(id) ?? 0;
    order[layer]?.push(id);
  };

  // Любой участник блока браков ставит в ряд весь блок сразу, в его порядке:
  // иначе обход от родителей жены вставил бы её отдельно от остальных.
  const place = (id: string): void => {
    if (placed.has(id)) return;
    const block = index.byId.get(id)?.kind === 'union' ? blockOfUnion(index, id) : index.blockOf.get(id);
    if (block) {
      blockSequence(block).forEach(placeOne);
      return;
    }
    placeOne(id);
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
 * Муж слева, жена справа — всегда (владелец 19.09, повторено 10.10).
 * Минимизация пересечений свободно переставляет партнёров, и жена могла
 * оказаться слева. После неё каждая пара, где пол известен хотя бы у одного,
 * приводится к порядку «мужчина — кольцо — женщина»: меняются местами только
 * двое партнёров, остальные не трогаются. Пара совсем без пола или
 * однополая остаётся как есть.
 */
function enforceHusbandLeft(order: string[][], index: Indexed): void {
  order.forEach((layer) => {
    layer.forEach((id) => {
      const node = index.byId.get(id);
      if (!node || node.kind !== 'union') return;
      // Блок браков расставляет своих сам (`enforceMarriageBlocks`).
      if (blockOfUnion(index, id)) return;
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
      // «Жена в любом варианте справа» (владелец 10.10): достаточно, чтобы
      // пол был известен хотя бы у одного — у импорта 17.09 пол часто пуст.
      const wrongSide =
        (right.person.sex === 'male' && left.person.sex !== 'male') ||
        (left.person.sex === 'female' && right.person.sex !== 'female');
      if (wrongSide) {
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
/**
 * Возвращает блокам браков их порядок после уменьшения пересечений: та
 * эвристика переставляет узлы по одному и могла разнести жён по ряду.
 * Блок собирается заново на месте самого левого своего участника.
 */
function enforceMarriageBlocks(order: string[][], index: Indexed): void {
  const blocks = new Set(index.blockOf.values());
  blocks.forEach((block) => {
    const sequence = blockSequence(block);
    const members = new Set(sequence);
    order.forEach((layer, layerNumber) => {
      if (!layer.includes(block.owner)) return;
      const start = layer.findIndex((id) => members.has(id));
      const rest = layer.filter((id) => !members.has(id));
      const before = layer.slice(0, start).filter((id) => !members.has(id)).length;
      order[layerNumber] = [...rest.slice(0, before), ...sequence.filter((id) => layer.includes(id)), ...rest.slice(before)];
    });
  });
}

/**
 * Ряды линии выбранного — как у MyHeritage (снимки владельца 13–15, решения
 * 10.10 «1б» и «2б»): уменьшение пересечений этого не гарантирует, а
 * раскладка сдвигает только вправо и неверный порядок не исправит.
 *
 * Снизу вверх по слоям:
 *   - пары, из которых вышел кто-то из линии, стоят в порядке своих детей
 *     в ряду ниже: родители мужа — над мужем, родители жены — над женой;
 *   - у пары предков братья и сёстры мужа — слева от него, жены — справа от
 *     неё, а не между супругами.
 * Остальные узлы ряда сохраняют свой порядок.
 */
function enforceCentreLine(order: string[][], index: Indexed, centreLine: CentreLine): void {
  if (centreLine.members.size === 0) return;
  const groupOf = (unionId: string, layer: readonly string[]): string[] => {
    const block = blockOfUnion(index, unionId);
    const members = block ? blockSequence(block) : [...(index.partnersOf.get(unionId) ?? []), unionId];
    return layer.filter((id) => members.includes(id));
  };
  const rebuild = (layer: readonly string[], sequence: readonly string[]): string[] => {
    const moving = new Set(sequence);
    const start = layer.findIndex((id) => moving.has(id));
    if (start === -1) return [...layer];
    const rest = layer.filter((id) => !moving.has(id));
    const before = layer.slice(0, start).filter((id) => !moving.has(id)).length;
    return [...rest.slice(0, before), ...sequence, ...rest.slice(before)];
  };

  for (let layerNumber = order.length - 2; layerNumber >= 0; layerNumber -= 1) {
    const below = order[layerNumber + 1] ?? [];
    let layer = order[layerNumber] ?? [];

    const lineUnions = layer
      .filter((id) => index.byId.get(id)?.kind === 'union')
      .map((unionId) => {
        const lineChildren = (index.childrenOf.get(unionId) ?? []).filter((childId) => centreLine.members.has(childId));
        const position = Math.min(...lineChildren.map((childId) => below.indexOf(childId)).filter((value) => value >= 0));
        return { unionId, position };
      })
      .filter((entry) => Number.isFinite(entry.position))
      .sort((left, right) => left.position - right.position);
    if (lineUnions.length > 1) {
      const sequence: string[] = [];
      lineUnions.forEach(({ unionId }) => groupOf(unionId, layer).forEach((id) => {
        if (!sequence.includes(id)) sequence.push(id);
      }));
      layer = rebuild(layer, sequence);
    }

    layer
      .filter((id) => index.byId.get(id)?.kind === 'union' && !blockOfUnion(index, id))
      .forEach((unionId) => {
        const partners = (index.partnersOf.get(unionId) ?? []).filter((id) => layer.includes(id));
        if (partners.length !== 2 || !partners.every((id) => centreLine.ancestors.has(id))) return;
        const [leftId, rightId] = [...partners].sort((a, b) => layer.indexOf(a) - layer.indexOf(b)) as [string, string];
        const siblingsOf = (personId: string): string[] => {
          const origin = index.originOf.get(personId);
          if (origin === undefined) return [];
          return layer.filter((id) => id !== personId && index.originOf.get(id) === origin && !partners.includes(id));
        };
        layer = rebuild(layer, [...siblingsOf(leftId), leftId, unionId, rightId, ...siblingsOf(rightId)]);
      });

    order[layerNumber] = layer;
  }
}

/**
 * Супруг, вошедший в семью, — вплотную к мужу или жене.
 *
 * У него нет родителей на экране, и уменьшение пересечений его не двигает:
 * супруг уезжал к своим родителям, а он оставался на месте (проверка на
 * домашней копии 10.10 по снимку владельца: от Peter 1961 Евгений Денисов
 * стоял в 1000 px от жены Natalia, Мадина — от Anastas). Поэтому он
 * переставляется рядом с супругом вместе с кольцом пары; сторону потом
 * выставляет `enforceHusbandLeft`. Блоки браков расставляются отдельно.
 */
function enforceCoupleAdjacency(order: string[][], index: Indexed): void {
  order.forEach((layer, layerNumber) => {
    let current = layer;
    current
      .filter((id) => index.byId.get(id)?.kind === 'union' && !blockOfUnion(index, id))
      .forEach((unionId) => {
        const partners = (index.partnersOf.get(unionId) ?? []).filter((id) => current.includes(id));
        if (partners.length !== 2) return;
        const [first, second] = partners as [string, string];
        const hasOrigin = (id: string): boolean => {
          const origin = index.originOf.get(id);
          return origin !== undefined && order.some((row) => row.includes(origin));
        };
        // Двигается тот, кто вошёл в семью; если родители видны у обоих или
        // ни у кого — пару не трогаем.
        if (hasOrigin(first) === hasOrigin(second)) return;
        const [anchor, married] = hasOrigin(first) ? [first, second] : [second, first];
        if (index.blockOf.has(married) || index.blockOf.has(anchor)) return;
        const rest = current.filter((id) => id !== married && id !== unionId);
        const at = rest.indexOf(anchor);
        current = [...rest.slice(0, at + 1), unionId, married, ...rest.slice(at + 1)];
      });
    order[layerNumber] = current;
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
      // Блок браков — жёсткий ряд: двигать его партнёров по одному нельзя.
      if (blockOfUnion(index, id)) return;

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

      // Поздний брак: кольцо — посередине просвета между этим супругом и
      // соседом по блоку со стороны хозяина (образец владельца 09.10).
      const late = lateSpouseOf(index, id);
      const block = late === undefined ? undefined : blockOfUnion(index, id);
      if (late !== undefined && block) {
        const k = block.spouses.indexOf(late);
        const neighbour = x.get(block.spouses[k - 1] as string);
        const own = x.get(late);
        if (neighbour !== undefined && own !== undefined) {
          x.set(id, (neighbour + own) / 2);
          return;
        }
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
 * Люди ветви: сам человек, его супруги по всем бракам и все потомки с их
 * супругами. Родители супругов не входят: они в чужой ветви.
 */
function branchPeopleOf(index: Indexed, rootId: string): string[] {
  const people: string[] = [];
  const seen = new Set<string>();
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.pop();
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    const node = index.byId.get(id);
    if (node?.kind === 'person') {
      people.push(id);
      (index.unionsOf.get(id) ?? []).forEach((unionId) => queue.push(unionId));
    } else if (node?.kind === 'union') {
      (index.partnersOf.get(id) ?? []).forEach((partnerId) => queue.push(partnerId));
      (index.childrenOf.get(id) ?? []).forEach((childId) => queue.push(childId));
    }
  }
  return people;
}

/**
 * Блоки братьев и сестёр стоят каждый в своей полосе, как у образца
 * MyHeritage (замер владельца 31.10.2026): левый край блока следующего
 * брата — не ближе ширины карточки и просвета GAP к правому краю блока
 * предыдущего. Блок брата — он сам, его супруги и все потомки. Без этого
 * дети брата подползали под соседних братьев, ствол родителей стоял рядом
 * с ним, и у ребёнка не было ни перекладины, ни дуги.
 *
 * Сдвиг — только вправо, как у остальных шагов выравнивания. Возвращает
 * `true`, если что-то сдвинуто.
 */
function packSiblingBranches(
  children: readonly string[],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics
): boolean {
  if (children.length < 2) return false;
  const step = metrics.width + GAP;
  const ordered = [...children].sort((a, b) => (x.get(a) ?? 0) - (x.get(b) ?? 0));
  const branches = new Map(ordered.map((childId) => [childId, branchPeopleOf(index, childId)] as const));
  // Браки между родственниками: один человек в ветвях двух братьев. Сдвиг
  // одной ветви уводит его от другой, и шаги гонятся друг за другом сотни
  // пикселей; такие семьи остаются по прежнему правилу.
  const owner = new Map<string, string>();
  for (const [childId, people] of branches) {
    for (const personId of people) {
      const other = owner.get(personId);
      if (other !== undefined && other !== childId) return false;
      owner.set(personId, childId);
    }
  }
  // Ветвь, растянутая шире, чем нужно её людям (их кольца и ряды выше тянут
  // в разные стороны), уже не блок: упаковка только раздувает ряд.
  for (const people of branches.values()) {
    const values = people.map((id) => x.get(id)).filter((value): value is number => value !== undefined);
    if (values.length > 0 && Math.max(...values) - Math.min(...values) > people.length * step) return false;
  }
  let moved = false;
  let rightEdge = Number.NEGATIVE_INFINITY;
  ordered.forEach((childId, position) => {
    let xs = (branches.get(childId) ?? [])
      .map((id) => x.get(id))
      .filter((value): value is number => value !== undefined);
    if (xs.length === 0) return;
    if (position > 0) {
      const deficit = rightEdge + step - Math.min(...xs);
      if (deficit > 0.5) {
        shiftBranches([childId], deficit, x, index);
        xs = xs.map((value) => value + deficit);
        moved = true;
      }
    }
    rightEdge = Math.max(rightEdge, ...xs);
  });
  return moved;
}

/**
 * Сколько раз повторять выравнивание: разведение наложений сдвигает соседей,
 * и их кольца тоже надо выровнять. Обычно хватает нескольких проходов;
 * предел — защита от бесконечного цикла на испорченных данных.
 */
const ALIGN_PASSES = 40;

/** Сколько раз за расчёт разводить блоки братьев одного союза (`packSiblingBranches`). */
const PACK_LIMIT = 3;

/**
 * Линия выбранного человека: его предки по всем линиям (`ancestors`, без
 * него самого) и они же вместе с ним (`members`). От неё зависит, где стоят
 * пары над родителями выбранного (`targetOfUnion`).
 */
interface CentreLine {
  readonly ancestors: ReadonlySet<string>;
  readonly members: ReadonlySet<string>;
}

function centreLineOf(index: Indexed, centreId: string | null): CentreLine {
  const ancestors = ancestorsOf(index, centreId);
  const members = new Set(ancestors);
  if (centreId !== null) members.add(centreId);
  return { ancestors, members };
}

function ancestorsOf(index: Indexed, centreId: string | null): Set<string> {
  const ancestors = new Set<string>();
  if (centreId === null || !index.byId.has(centreId)) return ancestors;
  const queue = [centreId];
  while (queue.length > 0) {
    const id = queue.pop() as string;
    const origin = index.originOf.get(id);
    if (origin === undefined) continue;
    (index.partnersOf.get(origin) ?? []).forEach((parentId) => {
      if (ancestors.has(parentId) || parentId === centreId) return;
      ancestors.add(parentId);
      queue.push(parentId);
    });
  }
  return ancestors;
}

/**
 * Середина блока потомков союза: от самой левой до самой правой карточки
 * среди всех видимых потомков вместе с их супругами (замер владельца на
 * пяти парах MyHeritage, снимки 1, 2, 3, 12). У всех карточек одна ширина,
 * поэтому середина краёв равна середине центров крайних.
 */
function blockMiddleOf(index: Indexed, unionId: string, x: ReadonlyMap<string, number>): number | null {
  const people = new Set<string>();
  const seenUnions = new Set<string>([unionId]);
  const queue = [...(index.childrenOf.get(unionId) ?? [])];
  while (queue.length > 0) {
    const personId = queue.pop() as string;
    if (people.has(personId)) continue;
    people.add(personId);
    (index.unionsOf.get(personId) ?? []).forEach((ownUnionId) => {
      if (seenUnions.has(ownUnionId)) return;
      seenUnions.add(ownUnionId);
      (index.partnersOf.get(ownUnionId) ?? []).forEach((partnerId) => people.add(partnerId));
      (index.childrenOf.get(ownUnionId) ?? []).forEach((childId) => queue.push(childId));
    });
  }
  const xs = [...people].map((id) => x.get(id)).filter((value): value is number => value !== undefined);
  if (xs.length === 0) return null;
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}

/**
 * Куда должно встать кольцо союза (решение владельца 10.10, вариант «2б»,
 * образец — снимки MyHeritage 04.10, `docs/GAMLB-myheritage-drevo_*.md`,
 * раздел 12а):
 *   - обычно — над серединой всего блока потомков с супругами
 *     (`blockMiddleOf`), а не над средним ребёнком;
 *   - пара выше родителей выбранного — её ребёнок сам предок выбранного:
 *     если родители есть и у его супруга, обе пары стоят вплотную рядом
 *     (родители мужа — со стороны мужа), и четвёрка — над серединой пары
 *     детей (снимок 13); если только у него — пара прямо над ним (снимок 15).
 *     Одинокий родитель — прямо над ребёнком.
 *   - у самого выбранного (он не в `ancestors`) правило обычное — над
 *     серединой блока; ствол родителей выбранного уходит от него вбок за
 *     счёт отдельных полос братьев (`packSiblingBranches`, D91).
 */
function targetOfUnion(
  index: Indexed,
  unionId: string,
  x: ReadonlyMap<string, number>,
  centreLine: CentreLine,
  metrics: CardMetrics
): number | null {
  const { ancestors, members: line } = centreLine;
  const children = (index.childrenOf.get(unionId) ?? []).filter((childId) => x.has(childId));
  if (children.length === 0) return null;

  const ancestorChild = children.find((childId) => ancestors.has(childId));
  if (ancestorChild !== undefined) {
    const childX = x.get(ancestorChild) as number;
    // Брак предка, через который идёт линия к выбранному: из него вышел
    // следующий предок или сам выбранный.
    const lineUnion = (index.unionsOf.get(ancestorChild) ?? []).find((ownUnionId) =>
      (index.childrenOf.get(ownUnionId) ?? []).some((childId) => line.has(childId))
    );
    const spouseId =
      lineUnion === undefined ? undefined : (index.partnersOf.get(lineUnion) ?? []).find((partnerId) => partnerId !== ancestorChild);
    const spouseX = spouseId === undefined ? undefined : x.get(spouseId);
    const inLaws = spouseId === undefined ? undefined : index.originOf.get(spouseId);
    if (spouseX === undefined || inLaws === undefined || inLaws === unionId || !x.has(inLaws)) return childX;

    // Четвёрка над парой детей: внутренние края двух семей — на просвет
    // между семьями по обе стороны от середины пары детей. Край считается
    // по всему ряду семьи: у предка с несколькими браками он шире пары
    // (прадед Heinrich с двумя жёнами, проверка на домашней копии 10.10).
    const block = blockOfUnion(index, unionId);
    const members = (block ? blockSequence(block) : index.partnersOf.get(unionId) ?? []).filter(
      (id) => index.byId.get(id)?.kind === 'person' && x.has(id)
    );
    const ringX = x.get(lateSpouseOf(index, unionId) ?? unionId);
    if (members.length === 0 || ringX === undefined) return childX;
    const side = childX <= spouseX ? -1 : 1;
    const memberXs = members.map((id) => x.get(id) as number);
    const innerX = side === -1 ? Math.max(...memberXs) : Math.min(...memberXs);
    // С 10.10 просвет между семьями тот же общий GAP (40).
    const familyHalf = (metrics.width + GAP) / 2;
    const coupleMiddle = (childX + spouseX) / 2;
    return coupleMiddle + side * familyHalf - (innerX - ringX);
  }

  return blockMiddleOf(index, unionId, x);
}

/**
 * Последний шаг: кольцо над своим блоком (`targetOfUnion`).
 *
 * Притягивание в `assignPositions` ставит пару над детьми «почти»: после
 * разведения наложений пара оказывается в стороне. Здесь она встаёт точно.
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
  metrics: CardMetrics,
  centreLine: CentreLine
): void {
  const packCount = new Map<string, number>();
  for (let pass = 0; pass < ALIGN_PASSES; pass += 1) {
    let moved = false;
    order.forEach((layer) => {
      layer.forEach((id) => {
        const node = index.byId.get(id);
        if (!node || node.kind !== 'union') return;
        // Дети позднего брака стоят под своим вторым родителем, а не под
        // кольцом: кольцо этого брака — в просвете перед ним.
        const late = lateSpouseOf(index, id);
        const children = (index.childrenOf.get(id) ?? []).filter((childId) => x.has(childId));
        if (children.length === 0) return;
        // Блоки братьев не заходят друг под друга: сначала разводим их, потом
        // считаем, где стоять паре над ними (D91).
        // Каждый союз — не более PACK_LIMIT раз: сдвиг ветви тянет за собой кольца
        // выше, те — соседние блоки, и без предела шаги гонятся друг за другом.
        const packed = packCount.get(id) ?? 0;
        if (packed < PACK_LIMIT && packSiblingBranches(children, x, index, metrics)) {
          packCount.set(id, packed + 1);
          moved = true;
        }
        const unionX = x.get(late ?? id);
        if (unionX === undefined) return;
        const target = targetOfUnion(index, id, x, centreLine, metrics);
        if (target === null) return;
        const delta = unionX - target;
        if (Math.abs(delta) < 0.5) return;
        if (delta > 0) {
          shiftBranches(children, delta, x, index);
        } else {
          // Блок браков едет вправо целиком: по одному его партнёров двигать
          // нельзя, иначе жёны разойдутся. Исключение — поздний брак в блоке
          // со стороны «вправо»: его ребёнку тесно под матерью, и расступаются
          // она и супруги дальше неё, а первый брак остаётся на месте.
          const block = blockOfUnion(index, id);
          const k = block ? block.unions.indexOf(id) : -1;
          const moving = !block
            ? [...(index.partnersOf.get(id) ?? []), id]
            : block.side === 'right' && k >= 1
              ? [...block.spouses.slice(k), ...block.unions.slice(k)]
              : blockSequence(block);
          moving.forEach((movingId) => {
            const value = x.get(movingId);
            if (value !== undefined) x.set(movingId, value - delta);
          });
        }
        moved = true;
      });
    });
    order.forEach((layer) => resolveOverlaps(layer, x, index, metrics));
    placeUnions(order, x, index);
    if (!moved) break;
  }
  packAncestorSiblings(order, x, index, metrics, centreLine);
  placeUnions(order, x, index);
}

/**
 * Братья и сёстры предка — вплотную к нему (снимок владельца 13: братья мужа
 * слева от него, брат жены — справа от неё). Раскладка двигает только
 * вправо, и братья, которых ничто не тянет к брату, оставались далеко слева
 * (проверка на домашней копии 10.10: 2000 px до Johann 1939).
 *
 * Двигаются только братья без своих семей на экране (у предков они так и
 * показываются — решение «1б»); по порядку ряда они уже стоят рядом с
 * предком (`enforceCentreLine`), поэтому ни на кого не наезжают.
 */
function packAncestorSiblings(
  order: readonly string[][],
  x: Map<string, number>,
  index: Indexed,
  metrics: CardMetrics,
  centreLine: CentreLine
): void {
  const step = metrics.width + GAP;
  order.forEach((layer) => {
    layer.forEach((ancestorId) => {
      if (!centreLine.ancestors.has(ancestorId)) return;
      const origin = index.originOf.get(ancestorId);
      const ancestorX = x.get(ancestorId);
      if (origin === undefined || ancestorX === undefined) return;
      const position = layer.indexOf(ancestorId);
      const siblings = layer.filter(
        (id) =>
          id !== ancestorId &&
          index.originOf.get(id) === origin &&
          !centreLine.members.has(id) &&
          (index.unionsOf.get(id) ?? []).every((unionId) => !layer.includes(unionId))
      );
      const left = siblings.filter((id) => layer.indexOf(id) < position).sort((a, b) => layer.indexOf(b) - layer.indexOf(a));
      const right = siblings.filter((id) => layer.indexOf(id) > position).sort((a, b) => layer.indexOf(a) - layer.indexOf(b));
      // Справа от предка может стоять его супруг: братья идут за ним.
      const partnerRight = layer
        .slice(position + 1)
        .filter((id) => index.byId.get(id)?.kind === 'person' && arePartners(index, index.byId.get(ancestorId) as GraphNode, index.byId.get(id) as GraphNode));
      const rightStart = partnerRight.reduce((max, id) => Math.max(max, x.get(id) ?? max), ancestorX);
      left.forEach((id, k) => x.set(id, ancestorX - (k + 1) * step));
      right.forEach((id, k) => x.set(id, rightStart + (k + 1) * step));
    });
  });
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

        // Хозяин блока браков (человек с двумя и более браками), у которого есть родители в раскладке, на
        // проходе вверх остаётся на месте, заданном проходом вниз (братская полоса под кольцом родителей).
        // Иначе на последнем проходе его тянет к середине колец собственных браков, он уезжает вправо, а
        // левый брат остаётся далеко слева: пустота до 366 единиц при просвете 40 справа (владелец 05.11.2026,
        // Peter и Johann с тремя жёнами). Жён и кольца блока ставит сам блок (ниже). Корни без родителей
        // (предок с двумя жёнами) идут по прежнему правилу: их тянет к детям.
        if (!downwards && node.kind === 'person' && index.blockOf.get(id)?.owner === id) {
          const origin = index.originOf.get(id);
          if (origin !== undefined && x.has(origin)) return;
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
        if (blockOfUnion(index, id)) return;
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

      // Блок браков — жёсткий ряд от хозяина: супруги подряд, вплотную. Кольцо
      // первого брака — между хозяином и первым супругом; кольцо позднего на
      // проходе сверху вниз встаёт над его супругом, чтобы дети этого брака
      // тянулись под него (под мать, как Valeria под Natalia).
      new Set(layer.map((id) => index.blockOf.get(id)).filter((block): block is MarriageBlock => block !== undefined)).forEach(
        (block) => {
          const ownerX = x.get(block.owner);
          const owner = index.byId.get(block.owner);
          if (ownerX === undefined || !owner) return;
          const sign = block.side === 'right' ? 1 : -1;
          let previous: GraphNode = owner;
          let previousX = ownerX;
          block.spouses.forEach((spouseId, k) => {
            const spouse = index.byId.get(spouseId);
            if (!spouse) return;
            const spouseX = previousX + sign * minGap(index, previous, spouse, metrics);
            x.set(spouseId, spouseX);
            const unionId = block.unions[k] as string;
            x.set(unionId, k === 0 ? (ownerX + spouseX) / 2 : downwards ? spouseX : (previousX + spouseX) / 2);
            previous = spouse;
            previousX = spouseX;
          });
        }
      );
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
 * @param centreId выбранный человек в центре древа: пары над его родителями
 *        стоят по своему правилу (`targetOfUnion`); `null` — правило блока
 *        для всех пар
 */
export function calculateLayout(
  nodes: readonly GraphNode[],
  edges: readonly RelationshipEdge[],
  metrics: CardMetrics = DEFAULT_CARD_METRICS,
  layerSpacing: number = LAYER_SPACING,
  centreId: string | null = null
): LayoutResult {
  if (nodes.length === 0) {
    return { nodes: [], childAnchors: new Map(), lateUnionRoutes: new Map(), invertedEdges: [], width: 0, height: 0 };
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

  // Есть выбранный и данные без противоречий — ряды по поколениям от него;
  // иначе общий расчёт, как прежде.
  const general = assignLayers(nodes, layerEdges);
  const byGeneration = generationLayers(index, nodes, centreId);
  const layers = byGeneration ?? general.layers;
  const inverted = byGeneration ? [] : general.inverted;
  findMarriageBlocks(index, layers).forEach((block, personId) => index.blockOf.set(personId, block));
  const initialOrder = buildInitialOrder(index, layers, nodes);
  const order = minimiseCrossings(initialOrder, index);
  enforceCoupleAdjacency(order, index);
  enforceHusbandLeft(order, index);
  enforceMarriageBlocks(order, index);
  const centreLine = centreLineOf(index, centreId);
  enforceCentreLine(order, index, centreLine);
  const x = assignPositions(order, index, metrics);
  centreCouplesOnUnions(order, x, index, metrics);
  placeUnions(order, x, index);
  alignChildrenUnderUnions(order, x, index, metrics, centreLine);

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

  const childAnchors = new Map<string, string>();
  const lateUnionRoutes = new Map<string, LateUnionRoute>();
  new Set(index.blockOf.values()).forEach((block) =>
    block.unions.forEach((unionId, k) => {
      if (k >= 1) {
        childAnchors.set(unionId, block.spouses[k] as string);
        lateUnionRoutes.set(unionId, { owner: block.owner, from: block.spouses[k - 1] as string });
      }
    })
  );

  return {
    nodes: positioned,
    childAnchors,
    lateUnionRoutes,
    invertedEdges: inverted,
    width: maxX,
    height: maxLayer * (metrics.height + layerSpacing) + metrics.height
  };
}
