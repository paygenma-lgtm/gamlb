/**
 * Видимость древа: раскрытая линия и её глубина.
 *
 * Поведение перенесено из виджета на главной странице (`apps/web/index.html`,
 * блок «Видимость древа») слово в слово по смыслу, но не по коду: там расчёт
 * идёт по плоским массивам, здесь — по тем же входным данным, но с явными
 * типами и без обращения к состоянию страницы.
 *
 * Правила:
 *   - выбор человека раскрывает его линию: родители, он сам с супругом и
 *     дети; прежняя раскрытая линия закрывается сама;
 *   - повторный выбор того же человека оставляет только семью — его,
 *     супруга и детей;
 *   - ползунок задаёт глубину относительно раскрытой линии, а не главного
 *     лица дерева: положение 1 — родители и дети, каждое следующее деление
 *     добавляет по уровню вверх и вниз, 5+ снимает ограничение;
 *   - родные братья и сёстры входят в линию, их потомство — нет: иначе
 *     раскрытие линии тянуло бы за собой семьи всех братьев целиком;
 *   - двоюродная родня по умолчанию не показывается; галочка в панели
 *     добавляет её, см. `showCousins`;
 *   - супруг показывается у корня линии и у его прямых предков (с 03.10:
 *     жена предка видна, даже если не записана матерью детей). У боковых
 *     супругов нет: раньше супруг добавлялся к каждому видимому человеку,
 *     и жена всплывала там, где муж попал в кадр лишь как чей-то брат.
 *
 * Функция чистая: те же аргументы дают тот же результат, входные массивы
 * не изменяются.
 */

import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';

/**
 * Что показывает экран: линию человека, только его семью, положение
 * ползунка (`clan`: 1 — семья, 2–5 — поколения по обеим линиям, решение
 * владельца 10.10) — или семью с потомками: человека, детей и внуков с
 * супругами (кнопка панели, решение 03.10).
 */
export type LineMode = 'line' | 'family' | 'clan' | 'descendants';

/**
 * Сколько поколений вниз показывает «Показать семью» в боковой панели: дети
 * и внуки (решение владельца 03.10, №9).
 */
export const FAMILY_DEPTH = 2;

/** Положения ползунка. Пятое снимает ограничение глубины. */
export const MIN_GEN_LIMIT = 1;
export const MAX_GEN_LIMIT = 5;

/**
 * На сколько поколений вверх от корня стоит предок рода в первом положении
 * ползунка: три — прадед (решение владельца 03.10). Каждое следующее
 * положение поднимает его ещё на одно поколение.
 */
export const CLAN_FIRST_UP = 3;

/**
 * Что видно при открытии дерева (решение владельца 03.10, отменяет «три
 * вверх и одно вниз» от 20.09): ползунок на положении 1 — семья главного
 * лица (`familyPersonIds`).
 */
export const OPEN_STATE: { readonly lineMode: LineMode; readonly genUp: number; readonly genDown: number } = {
  lineMode: 'clan',
  genUp: 1,
  genDown: 1
};

export interface VisibilityOptions {
  /** Человек, чья линия раскрыта. Пусто — берётся главное лицо дерева. */
  readonly lineFor: string | null;
  readonly lineMode: LineMode;
  /** Деление ползунка, 1…5. Пятое означает «без ограничения». */
  readonly genLimit: number;
  /**
   * Раздельная глубина вверх и вниз. Если задана, имеет приоритет над
   * `genLimit`: пилюли раскрывают дерево несимметрично — три поколения
   * только вверх от предка или только вниз от потомка.
   */
  readonly genUp?: number;
  readonly genDown?: number;
  /** Главное лицо дерева: корень, если линия не выбрана. */
  readonly anchorId: string | null;
  /**
   * Показывать ли двоюродную родню. По умолчанию нет.
   *
   * Двоюродной здесь считается боковая ветвь: братья и сёстры предков
   * (дяди, тёти, двоюродные деды) и их потомки — ровно настолько вниз,
   * насколько сам предок отстоит вверх. То есть от дяди на первом уровне
   * показываются его дети, двоюродные брату корня, но не их внуки.
   *
   * Правило описано здесь, а не перенесено из виджета: в виджете галочка
   * сохраняется в настройках, но при отрисовке не читается, поэтому образца
   * поведения не существует.
   */
  readonly showCousins?: boolean;
}

interface Links {
  readonly parentsUp: Map<string, string[]>;
  readonly childrenDown: Map<string, string[]>;
  readonly spouses: Map<string, Set<string>>;
}

/** Разбирает связи в три словаря обхода. */
function buildLinks(relationships: readonly Relationship[]): Links {
  const parentsUp = new Map<string, string[]>();
  const childrenDown = new Map<string, string[]>();
  const spouses = new Map<string, Set<string>>();

  relationships.forEach((relationship) => {
    const { fromPersonId, toPersonId, type } = relationship;
    if (fromPersonId === toPersonId) return;

    if (type === 'parent') {
      const parents = parentsUp.get(toPersonId);
      if (parents) parents.push(fromPersonId);
      else parentsUp.set(toPersonId, [fromPersonId]);

      const children = childrenDown.get(fromPersonId);
      if (children) children.push(toPersonId);
      else childrenDown.set(fromPersonId, [toPersonId]);
      return;
    }

    if (type === 'spouse') {
      if (!spouses.has(fromPersonId)) spouses.set(fromPersonId, new Set());
      if (!spouses.has(toPersonId)) spouses.set(toPersonId, new Set());
      spouses.get(fromPersonId)?.add(toPersonId);
      spouses.get(toPersonId)?.add(fromPersonId);
    }
  });

  return { parentsUp, childrenDown, spouses };
}

/**
 * Обход по уровням в одну сторону, не глубже `limit` шагов.
 *
 * Возвращает людей по уровням: первый элемент — соседи на расстоянии одного
 * шага, второй — на расстоянии двух. Уже видимые пропускаются, поэтому один
 * и тот же человек не попадёт на два уровня сразу.
 */
function walk(
  startId: string,
  limit: number,
  step: ReadonlyMap<string, string[]>,
  visible: Set<string>
): string[][] {
  const levels: string[][] = [];
  let level: string[] = [startId];
  let made = 0;
  while (level.length > 0 && made < limit) {
    const next: string[] = [];
    level.forEach((id) => {
      (step.get(id) ?? []).forEach((neighbourId) => {
        if (visible.has(neighbourId)) return;
        visible.add(neighbourId);
        next.push(neighbourId);
      });
    });
    levels.push(next);
    level = next;
    made += 1;
  }
  return levels;
}

/**
 * Добавляет боковые ветви: братьев и сестёр предков и их потомков.
 *
 * Предок первого уровня — родитель; его брат это дядя, а дети дяди —
 * двоюродные брату и сестре корня. Поэтому от каждой боковой ветви вниз
 * делается ровно столько шагов, на сколько уровней её начало отстоит вверх:
 * ветвь доходит до поколения корня и на нём останавливается.
 */
function addCousinBranches(
  ancestorLevels: readonly string[][],
  parentsUp: ReadonlyMap<string, string[]>,
  childrenDown: ReadonlyMap<string, string[]>,
  visible: Set<string>
): void {
  ancestorLevels.forEach((ancestors, index) => {
    const stepsDown = index + 1;
    ancestors.forEach((ancestorId) => {
      (parentsUp.get(ancestorId) ?? []).forEach((grandParentId) => {
        (childrenDown.get(grandParentId) ?? []).forEach((siblingId) => {
          if (visible.has(siblingId)) return;
          visible.add(siblingId);
          walk(siblingId, stepsDown, childrenDown, visible);
        });
      });
    });
  });
}

/**
 * Положения ползунка 2–5 (решение владельца 10.10, вариант «1б»: как у
 * MyHeritage, снимки владельца 04.10 — `docs/GAMLB-myheritage-drevo_*.md`,
 * раздел 12а; отменяет «подъём только по отцам» от 03.10).
 *
 * Положение N — N поколений вверх и N вниз от выбранного, 5 — без предела:
 *   - предки по **всем** линиям — отца и матери — до N поколений, каждый со
 *     своим супругом (пара предков стоит вместе);
 *   - братья и сёстры родителей с обеих сторон — без супругов и детей
 *     (двоюродной родни нет: галочки нет, решение «4б»); братья и сёстры
 *     дедов не показываются;
 *   - выбранный с супругом; его братья и сёстры — со своими семьями;
 *     потомки выбранного и его братьев — до N поколений вниз. Супруг есть у
 *     каждого, кроме самого нижнего показанного поколения (на положении 2
 *     дети — с супругами, внуки — без, как Ilja + Taisia на снимке 4);
 *   - родители и прочие предки супруга выбранного не показываются
 *     (снимок 16: «предков Alexandra нет»).
 */
function generationsPersonIds(rootId: string, position: number, people: readonly Person[], links: Links): Set<string> {
  const { parentsUp, childrenDown, spouses } = links;
  const slot = Math.min(MAX_GEN_LIMIT, Math.max(MIN_GEN_LIMIT, Math.round(position)));
  const depth = slot >= MAX_GEN_LIMIT ? people.length : slot;
  const spousesOf = (id: string): Set<string> => spouses.get(id) ?? new Set<string>();

  const shown = new Set<string>([rootId]);
  spousesOf(rootId).forEach((spouseId) => shown.add(spouseId));

  // Предки по всем линиям — с супругами: у кого записан один родитель,
  // вторым встаёт его супруг (решение 03.10 «муж и жена — родители»).
  const ancestors = new Set<string>();
  let level = [rootId];
  for (let step = 0; step < depth && level.length > 0; step += 1) {
    const next: string[] = [];
    level.forEach((id) => (parentsUp.get(id) ?? []).forEach((parentId) => {
      if (ancestors.has(parentId) || parentId === rootId) return;
      ancestors.add(parentId);
      next.push(parentId);
    }));
    level = next;
  }
  ancestors.forEach((id) => {
    shown.add(id);
    spousesOf(id).forEach((spouseId) => shown.add(spouseId));
  });

  // Братья и сёстры родителей — дети дедов, без своих семей.
  (parentsUp.get(rootId) ?? []).forEach((parentId) => {
    (parentsUp.get(parentId) ?? []).forEach((grandParentId) => {
      (childrenDown.get(grandParentId) ?? []).forEach((uncleId) => shown.add(uncleId));
    });
  });

  // Ветви поколения выбранного: он сам и его братья и сёстры. Вниз — до N
  // поколений; супруг — у всех, кроме самого нижнего поколения.
  const branchRoots = new Set<string>([rootId]);
  (parentsUp.get(rootId) ?? []).forEach((parentId) => {
    (childrenDown.get(parentId) ?? []).forEach((siblingId) => branchRoots.add(siblingId));
  });
  const seen = new Set<string>(branchRoots);
  let generation = [...branchRoots];
  for (let below = 0; generation.length > 0; below += 1) {
    const next: string[] = [];
    generation.forEach((id) => {
      shown.add(id);
      if (below < depth) spousesOf(id).forEach((spouseId) => shown.add(spouseId));
      if (below >= depth) return;
      (childrenDown.get(id) ?? []).forEach((childId) => {
        if (seen.has(childId)) return;
        seen.add(childId);
        next.push(childId);
      });
    });
    generation = next;
  }
  return shown;
}

/**
 * Семья человека — положение 1 ползунка (решение владельца 09.10, снимки
 * MyHeritage): его родители, братья и сёстры без их супругов и детей, он сам
 * с супругом, его дети без их супругов.
 *
 * Если записан один родитель, рядом с ним показывается его супруг (решение
 * 03.10 «муж и жена — родители детей»; раскладка ставит его вторым
 * родителем). Братья и сёстры — дети любого из записанных родителей.
 */
function familyPersonIds(rootId: string, links: Links): Set<string> {
  const { parentsUp, childrenDown, spouses } = links;
  const family = new Set<string>([rootId]);
  const parents = parentsUp.get(rootId) ?? [];
  parents.forEach((parentId) => {
    family.add(parentId);
    (childrenDown.get(parentId) ?? []).forEach((siblingId) => family.add(siblingId));
  });
  const onlyParent = parents.length === 1 ? parents[0] : undefined;
  if (onlyParent !== undefined) {
    (spouses.get(onlyParent) ?? new Set<string>()).forEach((spouseId) => family.add(spouseId));
  }
  (spouses.get(rootId) ?? new Set<string>()).forEach((spouseId) => family.add(spouseId));
  (childrenDown.get(rootId) ?? []).forEach((childId) => family.add(childId));
  return family;
}

/**
 * Возвращает идентификаторы людей, которые должны остаться на экране.
 *
 * Если ни линия, ни главное лицо не заданы, ограничивать нечего — видно всех.
 */
export function visiblePersonIds(
  people: readonly Person[],
  relationships: readonly Relationship[],
  options: VisibilityOptions
): Set<string> {
  const all = new Set(people.map((person) => person.id));

  const lineRootId =
    options.lineFor !== null && all.has(options.lineFor) ? options.lineFor : options.anchorId;
  if (lineRootId === null || !all.has(lineRootId)) return all;

  const { parentsUp, childrenDown, spouses } = buildLinks(relationships);
  const visible = new Set<string>([lineRootId]);

  // Пятое деление снимает ограничение: глубже, чем число людей, обход
  // всё равно не уйдёт. Ноль — в эту сторону не ходить вовсе.
  const toDepth = (value: number): number =>
    value >= MAX_GEN_LIMIT ? people.length : Math.max(0, Math.round(value));
  const depthUp = toDepth(options.genUp ?? Math.max(1, options.genLimit));
  const depthDown = toDepth(options.genDown ?? Math.max(1, options.genLimit));

  if (options.lineMode === 'clan') {
    const position = options.genUp ?? options.genLimit;
    if (Math.round(position) <= MIN_GEN_LIMIT) return familyPersonIds(lineRootId, { parentsUp, childrenDown, spouses });
    return generationsPersonIds(lineRootId, position, people, { parentsUp, childrenDown, spouses });
  }

  if (options.lineMode === 'descendants') {
    // Человек, дети и внуки; у каждого — супруг: «с их семьями» (№9, 03.10).
    walk(lineRootId, FAMILY_DEPTH, childrenDown, visible);
    [...visible].forEach((id) => {
      (spouses.get(id) ?? new Set<string>()).forEach((spouseId) => visible.add(spouseId));
    });
    return visible;
  }

  if (options.lineMode === 'family') {
    // Только своя семья: человек, супруг и дети. Родители не показываются.
    walk(lineRootId, 1, childrenDown, visible);
  } else {
    const ancestorLevels = walk(lineRootId, depthUp, parentsUp, visible);
    walk(lineRootId, depthDown, childrenDown, visible);
    // Родные братья и сёстры — дети тех же родителей.
    (parentsUp.get(lineRootId) ?? []).forEach((parentId) => {
      (childrenDown.get(parentId) ?? []).forEach((siblingId) => visible.add(siblingId));
    });
    if (options.showCousins === true) {
      addCousinBranches(ancestorLevels, parentsUp, childrenDown, visible);
    }
    // Супруг прямого предка — рядом с ним, даже если он не записан
    // родителем детей (замечание владельца 03.10: жёны Peter и Heinrich
    // Martens пропадали). У боковых — братьев, дядей — супругов нет: иначе
    // жена всплывала бы там, где муж попал в кадр лишь как чей-то брат.
    ancestorLevels.flat().forEach((ancestorId) => {
      (spouses.get(ancestorId) ?? new Set<string>()).forEach((spouseId) => visible.add(spouseId));
    });
  }

  (spouses.get(lineRootId) ?? new Set<string>()).forEach((spouseId) => visible.add(spouseId));

  return visible;
}

/**
 * Главное лицо дерева, как его понимает старый виджет: назначенный владельцем
 * корень, а пока не назначен — первый внесённый человек. Ограничение
 * по поколениям считается от него, а не от того, кто выделен нажатием.
 */
export function anchorPersonId(people: readonly Person[], rootPersonId: string | null): string | null {
  if (people.length === 0) return null;
  if (rootPersonId !== null && people.some((person) => person.id === rootPersonId)) return rootPersonId;
  const earliest = [...people].sort((left, right) => {
    const byDate = left.createdAt.localeCompare(right.createdAt);
    return byDate !== 0 ? byDate : left.id.localeCompare(right.id);
  })[0];
  return earliest ? earliest.id : null;
}

/** Оставляет только связи между видимыми людьми: раскладке лишние ни к чему. */
export function keepVisible(
  people: readonly Person[],
  relationships: readonly Relationship[],
  visible: ReadonlySet<string>
): { people: Person[]; relationships: Relationship[] } {
  return {
    people: people.filter((person) => visible.has(person.id)),
    relationships: relationships.filter(
      (relationship) =>
        visible.has(relationship.fromPersonId) && visible.has(relationship.toPersonId)
    )
  };
}

/**
 * Следующее состояние при выборе человека.
 *
 * Нажатие на другого человека раскрывает его линию. Повторное нажатие на
 * того же оставляет только семью, следующее — снова линию, и так по кругу.
 */
export function nextLineState(
  current: { lineFor: string | null; lineMode: LineMode },
  personId: string
): { lineFor: string; lineMode: LineMode } {
  if (current.lineFor !== personId) return { lineFor: personId, lineMode: 'line' };
  return { lineFor: personId, lineMode: current.lineMode === 'line' ? 'family' : 'line' };
}

/** Состояние линии, которым управляют пилюли. */
export interface PillState {
  readonly lineFor: string | null;
  readonly lineMode: LineMode;
  readonly genUp: number;
  readonly genDown: number;
}

/**
 * Следующее состояние после щелчка по пилюле (решение владельца 09.10.2026,
 * снимки MyHeritage; отменяет правила 20.09 «3 вверх / 3 вниз» и круг
 * режимов у корня).
 *
 * Человек встаёт в центр, ползунок не двигается: на экране текущее
 * положение вокруг него, на положении 1 — его семья. Тем же правилом
 * пользуются поиск и стрелка ⌃ «Альбома». После «Показать семью» и других
 * режимов вне ползунка — положение 1.
 */
export function nextPillState(current: PillState, personId: string): PillState {
  const position =
    current.lineMode === 'clan'
      ? Math.min(MAX_GEN_LIMIT, Math.max(MIN_GEN_LIMIT, Math.round(Math.max(current.genUp, current.genDown))))
      : MIN_GEN_LIMIT;
  return { lineFor: personId, lineMode: 'clan', genUp: position, genDown: position };
}

/**
 * У кого на карточке пилюля (решение владельца 09.10): только у людей
 * с супругом — у мужа и у жены. У неженатых и незамужних её нет, она
 * появляется с записью брака. У центра пилюли нет: его семья уже на экране.
 */
export function pillPersonIds(relationships: readonly Relationship[], centerId: string | null): Set<string> {
  const married = new Set<string>();
  relationships.forEach((relationship) => {
    if (relationship.type !== 'spouse' || relationship.fromPersonId === relationship.toPersonId) return;
    married.add(relationship.fromPersonId);
    married.add(relationship.toPersonId);
  });
  if (centerId !== null) married.delete(centerId);
  return married;
}

// ── Сворачивание ветвей ────────────────────────────────────────────────────

/**
 * Скрывает потомков свёрнутых людей.
 *
 * Правило одно: потомок скрыт, только если скрыт или свёрнут каждый его
 * видимый родитель. Ребёнок от второго, не свёрнутого родителя остаётся
 * на экране — сворачивание отца не должно прятать детей его жены, если
 * она сама раскрыта.
 *
 * Считается до устойчивого состояния сверху вниз: скрытый ребёнок сам
 * становится «свёрнутым родителем» для своих детей.
 */
export function withoutCollapsedBranches(
  relationships: readonly Relationship[],
  visible: ReadonlySet<string>,
  collapsedIds: ReadonlySet<string>
): Set<string> {
  if (collapsedIds.size === 0) return new Set(visible);

  const { parentsUp, childrenDown } = buildLinks(relationships);
  const result = new Set(visible);

  const isBlocked = (parentId: string): boolean =>
    !result.has(parentId) || collapsedIds.has(parentId);

  const queue: string[] = [...collapsedIds].filter((id) => result.has(id)).sort();
  const seen = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    if (seen.has(current)) continue;
    seen.add(current);

    (childrenDown.get(current) ?? []).forEach((childId) => {
      if (!result.has(childId)) return;
      const parents = (parentsUp.get(childId) ?? []).filter((parentId) => visible.has(parentId));
      if (parents.every(isBlocked)) {
        result.delete(childId);
        queue.push(childId);
      }
    });
  }

  return result;
}

/**
 * Проверяет, замкнёт ли новая связь «родитель → ребёнок» цикл.
 *
 * Цикл возникает, если ребёнок уже является предком родителя — тогда после
 * связи человек оказался бы собственным предком. Связь на самого себя
 * тоже цикл, самый короткий.
 */
export function wouldCreateCycle(
  relationships: readonly Relationship[],
  parentId: string,
  childId: string
): boolean {
  if (parentId === childId) return true;

  const { parentsUp } = buildLinks(relationships);
  const stack: string[] = [parentId];
  const seen = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) break;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const ancestorId of parentsUp.get(current) ?? []) {
      if (ancestorId === childId) return true;
      stack.push(ancestorId);
    }
  }
  return false;
}
