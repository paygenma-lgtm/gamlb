import type { LivingStatus, Person, PersonDto, PrivacyStatus, Sex } from './types';

const SEXES: readonly Sex[] = ['male', 'female', 'unknown'];
const LIVING: readonly LivingStatus[] = ['living', 'deceased', 'unknown'];
const PRIVACY: readonly PrivacyStatus[] = ['private', 'tree_members', 'public'];

/**
 * Сужает произвольную строку из базы до значения объединённого типа.
 * В таблицах эти колонки — обычный text без ограничения, поэтому доверять им нельзя:
 * старые строки и импорт GEDCOM могли записать что угодно.
 */
function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/**
 * Номер персоны к числу. Драйвер pg отдаёт bigint строкой, а старые ответы
 * (например, из кеша браузера до обновления сервера) могут номера не нести
 * вовсе — тогда это 0, что в интерфейсе читается как «номер не присвоен».
 */
export function toPersonNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Строка для показа. Пустая, если у человека нет ни имени, ни фамилии. */
function toFullName(given: string | null, surname: string | null): string {
  return [given, surname].filter(Boolean).join(' ').trim();
}

/** Преобразует строку API в доменную модель. */
export function toPerson(dto: PersonDto): Person {
  return {
    id: dto.id,
    number: toPersonNumber(dto.number),
    treeId: dto.tree_id,
    givenName: dto.given_name ?? '',
    surname: dto.surname ?? '',
    ...(dto.maiden_name ? { maidenName: dto.maiden_name } : {}),
    fullName: toFullName(dto.given_name, dto.surname),
    sex: oneOf(dto.sex, SEXES, 'unknown'),
    livingStatus: oneOf(dto.living_status, LIVING, 'unknown'),
    privacyStatus: oneOf(dto.privacy_status, PRIVACY, 'tree_members'),
    ...(dto.grandma_number ? { grandmaNumber: dto.grandma_number } : {}),
    ...(dto.birth_date ? { birthDate: dto.birth_date } : {}),
    ...(dto.birth_date_precision ? { birthDatePrecision: dto.birth_date_precision } : {}),
    ...(dto.birth_place ? { birthPlace: dto.birth_place } : {}),
    ...(dto.death_date ? { deathDate: dto.death_date } : {}),
    ...(dto.death_place ? { deathPlace: dto.death_place } : {}),
    ...(dto.death_date_precision ? { deathDatePrecision: dto.death_date_precision } : {}),
    ...(dto.patronymic ? { patronymic: dto.patronymic } : {}),
    ...(dto.burial_place ? { burialPlace: dto.burial_place } : {}),
    ...(dto.avatar_document_id ? { avatarDocumentId: dto.avatar_document_id } : {}),
    // Значения по умолчанию те же, что у колонок в базе: середина кадра и
    // масштаб без увеличения. Прежние 0/0/1 означали бы левый верхний угол и
    // стократное уменьшение, если бы сервер когда-нибудь прислал null.
    avatar: {
      offsetX: dto.avatar_offset_x ?? 50,
      offsetY: dto.avatar_offset_y ?? 50,
      scale: dto.avatar_scale ?? 100
    },
    createdAt: dto.created_at,
    ...(dto.privacyMasked ? { privacyMasked: true } : {})
  };
}

/** Подписи, которые зависят от языка: передаёт тот, кто показывает имя. */
export interface NameLabels {
  /** Человек без имени и фамилии. */
  readonly noName: string;
  /** Метка вместо имени скрытого человека: «<Скрыто>». */
  readonly hidden: string;
}

/**
 * Имя для показа.
 *
 * Скрытый от этого пользователя живой человек — «<Скрыто> Фамилия
 * (девичья)», как у Ancestry (образец владельца 02.10). Остальные — полное
 * имя, а если его нет — «Без имени».
 */
export function shownName(person: Person, labels: NameLabels): string {
  if (person.privacyMasked) {
    const base = [labels.hidden, person.surname].filter(Boolean).join(' ');
    return person.maidenName ? `${base} (${person.maidenName})` : base;
  }
  return person.fullName.trim() || labels.noName;
}

/** Имя для прямоугольной карточки: две строки — имя и под ним фамилия. */
export interface CardName {
  readonly first: string;
  readonly last: string;
}

/**
 * Имя и фамилия для прямоугольной карточки (замечание владельца 11.10.2026,
 * образец MyHeritage): имя первой строкой, фамилия — под ним. Скрытый живой
 * остаётся одной подписью «<Скрыто> Фамилия (девичья)»; у человека с одной
 * только фамилией она сама становится первой строкой.
 */
export function cardNameParts(person: Person, labels: NameLabels): CardName {
  if (person.privacyMasked) return { first: shownName(person, labels), last: '' };
  const first = person.givenName.trim();
  const last = person.surname.trim();
  if (!first && !last) return { first: labels.noName, last: '' };
  return first ? { first, last } : { first: last, last: '' };
}

/** Годы жизни одной строкой: «1939 – 2024», «1966», либо пусто. */
export function lifeSpan(person: Person): string {
  return [person.birthDate, person.deathDate].filter(Boolean).join(' – ');
}

/**
 * Год из даты в том виде, в каком её ввёл человек.
 *
 * В базе лежит `date_original` — не разобранная дата, а исходный текст:
 * «12.03.1909», «1909-03-12», «около 1864», «между 1880 и 1885». Разбирать
 * его тут нечем и незачем: для подписи на карточке достаточно первого
 * четырёхзначного числа, похожего на год. Если такого нет — строка остаётся
 * как есть, лучше показать введённое, чем пустоту.
 */
export function yearOf(date: string | undefined): string {
  if (!date) return '';
  const match = date.match(/\b(\d{4})\b/);
  return match ? match[1]! : date;
}

/**
 * Годы жизни без чисел месяца и дня: «1909 – 1979», «1966», либо пусто.
 *
 * Нужны карточке на мелком масштабе: полная дата в неё не помещается и
 * обрезается многоточием (решение владельца 24.09). Панель человека и список
 * персон показывают дату целиком — там места хватает.
 */
export function lifeYears(person: Person): string {
  return [yearOf(person.birthDate), yearOf(person.deathDate)].filter(Boolean).join(' – ');
}

/**
 * Подписи уровня приватности для показа человеку.
 *
 * Слова взяты из кабинета (`f-private`, `f-tree-members`, `f-public` в
 * `apps/web/src/i18n.jsx`): значения в базе одни и те же, и называть их в
 * двух местах по-разному нельзя. Без этого словаря в панели человека стояло
 * техническое `tree_members`.
 */
export const PRIVACY_LABELS: Record<PrivacyStatus, string> = {
  private: 'Приватная (только я)',
  tree_members: 'Участники дерева',
  public: 'Публичная'
};

/** Подпись приватности; незнакомое значение показывается как есть. */
export function privacyLabel(status: PrivacyStatus): string {
  return PRIVACY_LABELS[status] ?? status;
}
