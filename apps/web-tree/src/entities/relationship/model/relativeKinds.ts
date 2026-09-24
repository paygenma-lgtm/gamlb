/**
 * Виды родства для кнопок «добавить родственника» вокруг карточки.
 *
 * Правила перенесены из виджета на главной (`HOME_UI_KINDS` и соседние функции
 * в `apps/web/index.html`), чтобы экран вёл себя так же, как привычное дерево:
 * те же виды, те же условия показа, тот же пол по умолчанию и тот же набор
 * связей, которые заводятся после создания карточки.
 *
 * Модуль ничего не знает про сеть и React: это чистые функции над списком
 * связей. Их можно проверить тестом без браузера, и они дают один и тот же
 * ответ на одних и тех же данных.
 */

import type { Person, Sex } from '@/entities/person/model/types';
import type { Relationship, RelationshipInput } from './types';

/** Вид родства, который предлагает кнопка. */
export type RelativeKind =
  | 'father'
  | 'mother'
  | 'son'
  | 'daughter'
  | 'brother'
  | 'sister'
  | 'spouse'
  | 'partner2';

/** Сторона карточки, у которой стоит кнопка. */
export type GhostGroup = 'top' | 'bottom' | 'left' | 'right';

/** Роль нового человека по отношению к выбранному. */
export type RelativeRole = 'parent' | 'child' | 'sibling' | 'spouse';

export interface RelativeKindDefinition {
  readonly kind: RelativeKind;
  readonly role: RelativeRole;
  /** Пол новой карточки, если он следует из самого вида; иначе `null`. */
  readonly sex: Sex | null;
  /** Ключ подписи в словаре: сам текст зависит от выбранного языка. */
  readonly labelKey: string;
  /** Пояснение под названием — только там, где без него непонятно. */
  readonly hintKey: string;
  readonly group: GhostGroup;
  /**
   * Вид появляется только после того, как первая связь этой роли уже есть.
   * Так устроен повторный брак: до первого супруга его не предлагают.
   */
  readonly afterFirst: boolean;
}

/**
 * Полный список видов. Порядок внутри стороны — порядок кнопок.
 *
 * Пол у «супруга» не задан: он зависит от пола выбранного человека,
 * см. `defaultSexFor`.
 */
export const RELATIVE_KINDS: readonly RelativeKindDefinition[] = [
  { kind: 'father', role: 'parent', sex: 'male', labelKey: 'relative.father', hintKey: '', group: 'top', afterFirst: false },
  { kind: 'mother', role: 'parent', sex: 'female', labelKey: 'relative.mother', hintKey: '', group: 'top', afterFirst: false },
  { kind: 'son', role: 'child', sex: 'male', labelKey: 'relative.son', hintKey: '', group: 'bottom', afterFirst: false },
  { kind: 'daughter', role: 'child', sex: 'female', labelKey: 'relative.daughter', hintKey: '', group: 'bottom', afterFirst: false },
  { kind: 'brother', role: 'sibling', sex: 'male', labelKey: 'relative.brother', hintKey: '', group: 'left', afterFirst: false },
  { kind: 'sister', role: 'sibling', sex: 'female', labelKey: 'relative.sister', hintKey: '', group: 'left', afterFirst: false },
  { kind: 'spouse', role: 'spouse', sex: null, labelKey: 'relative.spouse', hintKey: '', group: 'right', afterFirst: false },
  {
    kind: 'partner2',
    role: 'spouse',
    sex: null,
    labelKey: 'relative.partner',
    hintKey: 'relative.partnerHint',
    group: 'right',
    afterFirst: true
  }
];

/** Порядок сторон при отрисовке: сверху, снизу, слева, справа. */
export const GHOST_GROUP_ORDER: readonly GhostGroup[] = ['top', 'bottom', 'left', 'right'];

/** Вид по имени. Возвращает `undefined`, если имени нет в списке. */
export function kindByName(kind: string): RelativeKindDefinition | undefined {
  return RELATIVE_KINDS.find((definition) => definition.kind === kind);
}

/**
 * Уже заведённая родня выбранного человека в этой роли.
 *
 * Обход линейный по числу связей: на дереве в тысячи человек кнопки считаются
 * только для одной выбранной карточки, поэтому этого достаточно.
 */
export function relativesOf(
  relationships: readonly Relationship[],
  personId: string,
  role: RelativeRole
): readonly string[] {
  const found: string[] = [];
  for (const relationship of relationships) {
    if (role === 'parent') {
      if (relationship.type === 'parent' && relationship.toPersonId === personId) {
        found.push(relationship.fromPersonId);
      }
      continue;
    }
    if (role === 'child') {
      if (relationship.type === 'parent' && relationship.fromPersonId === personId) {
        found.push(relationship.toPersonId);
      }
      continue;
    }
    const type = role === 'spouse' ? 'spouse' : 'sibling';
    if (relationship.type !== type) continue;
    if (relationship.fromPersonId === personId) found.push(relationship.toPersonId);
    else if (relationship.toPersonId === personId) found.push(relationship.fromPersonId);
  }
  return found;
}

/**
 * Сколько родни этого вида уже есть.
 *
 * Если у вида задан пол, считается только родня этого пола: отец и мать —
 * один тип связи `parent`, различает их только пол родителя.
 */
export function filledCount(
  relationships: readonly Relationship[],
  people: ReadonlyMap<string, Person>,
  personId: string,
  definition: RelativeKindDefinition
): number {
  const ids = relativesOf(relationships, personId, definition.role);
  if (definition.sex === null) return ids.length;
  let count = 0;
  for (const id of ids) {
    if (people.get(id)?.sex === definition.sex) count += 1;
  }
  return count;
}

/**
 * Показывать ли этот вид у выбранного человека.
 *
 * Брат, сестра, сын и дочь предлагаются всегда: их может быть сколько угодно,
 * и скрывать кнопку после первого — значит запретить добавить второго.
 * Отец, мать и первый супруг исчезают, когда уже заполнены.
 * «Другой партнёр» — наоборот: до первого брака его нет, после появляется.
 */
export function isOffered(
  relationships: readonly Relationship[],
  people: ReadonlyMap<string, Person>,
  personId: string,
  definition: RelativeKindDefinition
): boolean {
  const filled = filledCount(relationships, people, personId, definition);
  if (definition.afterFirst) return filled > 0;
  if (definition.role === 'sibling' || definition.role === 'child') return true;
  return filled === 0;
}

/** Виды, которые показываются у выбранного человека, в порядке сторон. */
export function offeredKinds(
  relationships: readonly Relationship[],
  people: ReadonlyMap<string, Person>,
  personId: string
): readonly RelativeKindDefinition[] {
  const result: RelativeKindDefinition[] = [];
  for (const group of GHOST_GROUP_ORDER) {
    for (const definition of RELATIVE_KINDS) {
      if (definition.group !== group) continue;
      if (!isOffered(relationships, people, personId, definition)) continue;
      result.push(definition);
    }
  }
  return result;
}

/**
 * Пол новой карточки по умолчанию.
 *
 * Для супруга — противоположный полу выбранного человека; если его пол не
 * указан, форма попросит выбрать вручную.
 */
export function defaultSexFor(definition: RelativeKindDefinition, anchor: Person | undefined): Sex {
  if (definition.sex !== null) return definition.sex;
  if (anchor?.sex === 'male') return 'female';
  if (anchor?.sex === 'female') return 'male';
  return 'unknown';
}

/**
 * Связи, которые нужно завести после создания карточки.
 *
 * Отдельного внимания требует брат и сестра: это не только связь между двумя
 * людьми, но и общие родители. Без родительских связей новый человек окажется
 * в верхнем ряду сам по себе — поколение считается по родителям, а не по
 * связи `sibling`.
 *
 * Функция чистая: она только описывает, что создать, а запросы делает
 * вызывающий код.
 */
export function linksForNewRelative(
  relationships: readonly Relationship[],
  anchorId: string,
  newPersonId: string,
  definition: RelativeKindDefinition
): readonly RelationshipInput[] {
  if (definition.role === 'parent') {
    return [{ fromPersonId: newPersonId, toPersonId: anchorId, relationType: 'parent' }];
  }
  if (definition.role === 'child') {
    return [{ fromPersonId: anchorId, toPersonId: newPersonId, relationType: 'parent' }];
  }
  if (definition.role === 'spouse') {
    return [{ fromPersonId: anchorId, toPersonId: newPersonId, relationType: 'spouse' }];
  }

  const links: RelationshipInput[] = [
    { fromPersonId: anchorId, toPersonId: newPersonId, relationType: 'sibling' }
  ];
  for (const parentId of relativesOf(relationships, anchorId, 'parent')) {
    links.push({ fromPersonId: parentId, toPersonId: newPersonId, relationType: 'parent' });
  }
  return links;
}
