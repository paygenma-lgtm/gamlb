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
 *   - супруг показывается только у корня линии. Раньше супруг добавлялся
 *     к каждому видимому человеку, и жена всплывала там, где муж попал
 *     в кадр лишь как чей-то брат.
 *
 * Функция чистая: те же аргументы дают тот же результат, входные массивы
 * не изменяются.
 */

import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';

/** Что показывает экран: линию человека или только его семью. */
export type LineMode = 'line' | 'family';

/** Положения ползунка. Пятое снимает ограничение глубины. */
export const MIN_GEN_LIMIT = 1;
export const MAX_GEN_LIMIT = 5;

export interface VisibilityOptions {
  /** Человек, чья линия раскрыта. Пусто — берётся главное лицо дерева. */
  readonly lineFor: string | null;
  readonly lineMode: LineMode;
  /** Деление ползунка, 1…5. Пятое означает «без ограничения». */
  readonly genLimit: number;
  /** Главное лицо дерева: корень, если линия не выбрана. */
  readonly anchorId: string | null;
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

/** Обход по уровням в одну сторону, не глубже `limit` шагов. */
function walk(
  startId: string,
  limit: number,
  step: ReadonlyMap<string, string[]>,
  visible: Set<string>
): void {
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
    level = next;
    made += 1;
  }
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
  // всё равно не уйдёт.
  const depth = options.genLimit >= MAX_GEN_LIMIT ? people.length : Math.max(1, options.genLimit);

  if (options.lineMode === 'family') {
    // Только своя семья: человек, супруг и дети. Родители не показываются.
    walk(lineRootId, 1, childrenDown, visible);
  } else {
    walk(lineRootId, depth, parentsUp, visible);
    walk(lineRootId, depth, childrenDown, visible);
    // Родные братья и сёстры — дети тех же родителей.
    (parentsUp.get(lineRootId) ?? []).forEach((parentId) => {
      (childrenDown.get(parentId) ?? []).forEach((siblingId) => visible.add(siblingId));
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
