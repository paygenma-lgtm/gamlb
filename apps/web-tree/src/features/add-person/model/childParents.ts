/**
 * Второй родитель и фамилия отца при добавлении сына или дочери.
 *
 * Решения владельца 04.10.2026:
 * - у человека один брак — его супруг сразу подставлен вторым родителем
 *   (можно сменить); два брака и больше — поле пустое, в списке супруги по
 *   дате брака и «+ Добавить нового»;
 * - «+ Добавить нового» — ребёнок сохраняется, затем открывается форма
 *   второго родителя: он станет супругом первого и родителем ребёнка;
 * - фамилия отца подставляется сыну и дочери, дочери — и как девичья.
 *
 * До этого форма давала два общих списка «Мать» и «Отец» на всё дерево
 * (тысячи человек), никого не подставляла, а второй родитель на схеме
 * только угадывался по браку — при втором и третьем браке мимо.
 *
 * Функции чистые: тесты зовут их без браузера.
 */

/** Что нужно о человеке. */
export interface ParentCandidate {
  readonly id: string;
  readonly fullName: string;
  readonly surname: string;
  readonly sex: 'male' | 'female' | 'unknown';
}

/** Что нужно о связи. */
export interface SpouseLink {
  readonly id: string;
  readonly type: string;
  readonly fromPersonId: string;
  readonly toPersonId: string;
  readonly marriageDate?: string | undefined;
}

/** Значение пункта «+ Добавить нового» в списке второго родителя. */
export const NEW_PARENT = '__new__';

/**
 * Год из записанной даты брака: последнее четырёхзначное число
 * («12.05.1939», «25 AUG 1939», «1939»), как `yearOf` в `buildTreeGraph`.
 */
function marriageYear(date: string | undefined): number | null {
  if (!date) return null;
  const years = date.match(/\d{4}/g);
  const last = years?.[years.length - 1];
  return last === undefined ? null : Number(last);
}

/**
 * Супруги человека по дате брака: сначала ранний брак, браки без года —
 * в конце; при равенстве — по имени, чтобы порядок не прыгал.
 */
export function spousesByMarriage<P extends ParentCandidate>(
  people: readonly P[],
  relationships: readonly SpouseLink[],
  personId: string
): P[] {
  const byId = new Map(people.map((person) => [person.id, person]));
  const found = new Map<string, { person: P; year: number | null }>();
  for (const link of relationships) {
    if (link.type !== 'spouse') continue;
    const otherId =
      link.fromPersonId === personId ? link.toPersonId : link.toPersonId === personId ? link.fromPersonId : null;
    if (otherId === null || otherId === personId || found.has(otherId)) continue;
    const person = byId.get(otherId);
    if (person) found.set(otherId, { person, year: marriageYear(link.marriageDate) });
  }
  return [...found.values()]
    .sort((left, right) => {
      if (left.year !== right.year) {
        if (left.year === null) return 1;
        if (right.year === null) return -1;
        return left.year - right.year;
      }
      return left.person.fullName.localeCompare(right.person.fullName) || left.person.id.localeCompare(right.person.id);
    })
    .map((entry) => entry.person);
}

/** Кто подставлен вторым родителем сразу: единственный супруг, иначе никто. */
export function defaultSecondParent(spouses: readonly ParentCandidate[]): string {
  return spouses.length === 1 ? (spouses[0] as ParentCandidate).id : '';
}

/** Как назвать поле второго родителя: по полу того, у кого нажали «+». */
export function secondParentRole(anchor: ParentCandidate | undefined): 'mother' | 'father' | 'parent' {
  if (anchor?.sex === 'male') return 'mother';
  if (anchor?.sex === 'female') return 'father';
  return 'parent';
}

/**
 * Фамилия отца для ребёнка: у кого нажали «+», если это мужчина, иначе
 * выбранный второй родитель, если мужчина.
 *
 * Пол в базе почти ни у кого не указан (04.10: у 2759 человек из 2785),
 * и по одному полу отца почти никогда не найти. Решение владельца 04.10:
 * если пол того, у кого нажали «+», не указан, а мужчина вторым родителем
 * не выбран, — его фамилия: древо ведётся по фамилии. У женщины без
 * выбранного отца — пусто, а не её фамилия.
 */
export function fatherSurname(anchor: ParentCandidate | undefined, second: ParentCandidate | undefined): string {
  if (anchor?.sex === 'male') return anchor.surname.trim();
  if (second?.sex === 'male') return second.surname.trim();
  if (anchor && anchor.sex !== 'female') return anchor.surname.trim();
  return '';
}
