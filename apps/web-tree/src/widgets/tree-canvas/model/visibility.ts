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
 * Что показывает экран: линию человека, только его семью, род — предка
 * и всех его потомков (режим ползунка) — или семью с потомками: человека,
 * детей и внуков с супругами (кнопка панели). Оба — решения владельца 03.10.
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
 * вверх и одно вниз» от 20.09): ползунок на положении 1 — прадед главного
 * лица и все его потомки. `DEFAULT_GEN_UP/DOWN` ниже остаются для пилюль и
 * поиска.
 */
export const OPEN_STATE: { readonly lineMode: LineMode; readonly genUp: number; readonly genDown: number } = {
  lineMode: 'clan',
  genUp: 1,
  genDown: 1
};

/**
 * Глубина при открытии дерева (решение владельца 20.09.2026): от главного
 * человека три поколения вверх целиком и одно вниз.
 */
export const DEFAULT_GEN_UP = 3;
export const DEFAULT_GEN_DOWN = 1;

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
 * Отец человека: родитель-мужчина; если пол не указан — первый родитель не
 * женщина. `undefined` — отца в базе нет.
 */
function fatherOf(id: string, parentsUp: ReadonlyMap<string, string[]>, sexById: ReadonlyMap<string, string>): string | undefined {
  const parents = parentsUp.get(id) ?? [];
  return parents.find((parentId) => sexById.get(parentId) === 'male') ?? parents.find((parentId) => sexById.get(parentId) !== 'female');
}

/**
 * Линия по фамилии для ползунка (решение владельца 03.10, образец MyHeritage).
 *
 * Положение — сколько поколений вверх по мужской линии и столько же вниз
 * от выбранного («и так наверх и вниз»):
 *   1 — семья отца: выбранный с супругом, родители, братья и сёстры, дети;
 *       дети братьев не показываются;
 *   2 — линия деда и внуки, 3 — прадеда и правнуки, 4 — прапрадеда:
 *       предок по отцу и все его потомки до поколения выбранного
 *       (двоюродные — да, их дети — нет), плюс свои потомки на столько же
 *       поколений вниз;
 *   5 — вся мужская линия: все потомки самого дальнего предка по отцу без
 *       ограничения вниз.
 *
 * Подъём строго по отцам: род матери, жены и бабушки на дерево сам не
 * попадает — «другое направление только при выборе другой карточки». Если
 * отцов меньше, чем просит положение, линия начинается с самого дальнего;
 * нет и отца — с самого выбранного. Супруги всех показанных — рядом с ними.
 */
function clanPersonIds(
  rootId: string,
  position: number,
  people: readonly Person[],
  links: Links
): Set<string> {
  const { parentsUp, childrenDown, spouses } = links;
  const slot = Math.min(MAX_GEN_LIMIT, Math.max(MIN_GEN_LIMIT, Math.round(position)));
  const up = slot >= MAX_GEN_LIMIT ? people.length : slot;

  const sexById = new Map(people.map((person) => [person.id, person.sex]));
  let topId = rootId;
  let climbed = 0;
  const seen = new Set<string>([rootId]);
  while (climbed < up) {
    const father = fatherOf(topId, parentsUp, sexById);
    if (father === undefined || seen.has(father)) break;
    seen.add(father);
    topId = father;
    climbed += 1;
  }

  // Спуск от верха линии: до поколения выбранного (`climbed` шагов), на
  // пятом положении — без ограничения. Отдельный обход, а не `walk`: тот
  // пропускает уже видимых и остановился бы на предках прямой линии.
  const depth = slot >= MAX_GEN_LIMIT ? people.length : climbed;
  const clan = new Set<string>([topId]);
  let level = [topId];
  for (let step = 0; step < depth && level.length > 0; step += 1) {
    const next: string[] = [];
    level.forEach((id) => {
      (childrenDown.get(id) ?? []).forEach((childId) => {
        if (clan.has(childId)) return;
        clan.add(childId);
        next.push(childId);
      });
    });
    level = next;
  }

  // Свои потомки выбранного — на столько же поколений вниз, сколько вверх
  // (на пятом все они уже попали в линию выше).
  clan.add(rootId);
  let own = [rootId];
  for (let step = 0; step < up && own.length > 0; step += 1) {
    const next: string[] = [];
    own.forEach((id) => (childrenDown.get(id) ?? []).forEach((childId) => {
      if (clan.has(childId)) return;
      clan.add(childId);
      next.push(childId);
    }));
    own = next;
  }

  // Супруги всех, кто на экране: линия показывается семьями.
  [...clan].forEach((id) => {
    (spouses.get(id) ?? new Set<string>()).forEach((spouseId) => clan.add(spouseId));
  });
  return clan;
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
    return clanPersonIds(lineRootId, options.genUp ?? options.genLimit, people, { parentsUp, childrenDown, spouses });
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

/** Где человек относительно корня линии: над ним, под ним или сбоку. */
export type LineRelation = 'ancestor' | 'descendant' | 'other';

/**
 * Определяет, предок ли человек корню линии, потомок, или ни то ни другое
 * (брат, супруг, двоюродный). По нему пилюля решает, в какую сторону
 * раскрывать дерево.
 */
export function relationToLineRoot(
  relationships: readonly Relationship[],
  rootId: string | null,
  personId: string
): LineRelation {
  if (rootId === null || rootId === personId) return 'other';
  const { parentsUp, childrenDown } = buildLinks(relationships);
  const reaches = (from: string, step: ReadonlyMap<string, string[]>): boolean => {
    const stack = [from];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const current = stack.pop();
      if (current === undefined) break;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const next of step.get(current) ?? []) {
        if (next === personId) return true;
        stack.push(next);
      }
    }
    return false;
  };
  if (reaches(rootId, parentsUp)) return 'ancestor';
  if (reaches(rootId, childrenDown)) return 'descendant';
  return 'other';
}

/** Состояние линии, которым управляют пилюли. */
export interface PillState {
  readonly lineFor: string | null;
  readonly lineMode: LineMode;
  readonly genUp: number;
  readonly genDown: number;
}

/**
 * Линия человека, выбранного в поиске: он корень, глубина — как при
 * открытии дерева. Выбор из поиска не чередует режимы, как пилюля корня:
 * повторный выбор того же человека снова показывает его линию.
 */
export function focusState(personId: string): PillState {
  return { lineFor: personId, lineMode: 'line', genUp: DEFAULT_GEN_UP, genDown: DEFAULT_GEN_DOWN };
}

/** Сколько поколений открывает пилюля в выбранную сторону. */
export const PILL_REACH = 3;

/**
 * Следующее состояние после клика по пилюле (правила владельца 20.09.2026).
 *
 *   - пилюля человека выше корня линии: он становится корнем, показываются
 *     три поколения вверх от него, вниз — ничего;
 *   - пилюля человека ниже корня: он становится корнем, три поколения вниз,
 *     вверх — ничего;
 *   - пилюля человека сбоку (брат, супруг) или без корня: его линия
 *     с глубиной по умолчанию, как при открытии дерева;
 *   - пилюля самого корня: чередование. Первый клик оставляет только семью,
 *     каждый следующий раскрывает на одно поколение вверх и вниз, после
 *     пятого деления — снова только семья.
 *
 * `anchorId` — главное лицо дерева. Пока корень линии не выбран
 * (`lineFor = null`), корнем считается он: иначе первый клик по его пилюле
 * давал ту же линию, что уже на экране, и ничего не менял (замечание
 * владельца 03.10).
 */
export function nextPillState(
  current: PillState,
  personId: string,
  relation: LineRelation,
  anchorId: string | null = null
): PillState {
  const lineRoot = current.lineFor ?? anchorId;
  if (lineRoot !== personId) {
    if (relation === 'ancestor') return { lineFor: personId, lineMode: 'line', genUp: PILL_REACH, genDown: 0 };
    if (relation === 'descendant') return { lineFor: personId, lineMode: 'line', genUp: 0, genDown: PILL_REACH };
    return { lineFor: personId, lineMode: 'line', genUp: DEFAULT_GEN_UP, genDown: DEFAULT_GEN_DOWN };
  }
  if (current.lineMode === 'family') return { lineFor: personId, lineMode: 'line', genUp: 1, genDown: 1 };
  // Симметричная глубина — мы внутри цикла раскрытия: ещё по поколению.
  // Режим ползунка «род» в цикл не входит: его положение лежит в genUp/genDown
  // симметрично, но первый щелчок по пилюле корня — только семья (03.10).
  if (current.lineMode !== 'clan' && current.genUp === current.genDown && current.genUp < MAX_GEN_LIMIT) {
    return { lineFor: personId, lineMode: 'line', genUp: current.genUp + 1, genDown: current.genDown + 1 };
  }
  // Несимметричная (после открытия или чужой пилюли) либо предельная — только семья.
  return { lineFor: personId, lineMode: 'family', genUp: 0, genDown: 0 };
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
