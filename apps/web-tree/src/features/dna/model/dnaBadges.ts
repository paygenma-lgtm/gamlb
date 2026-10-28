// Значки ДНК на карточке человека (слова владельца 17.10.2026).
//
// Модуль чистый: ни сети, ни React. Из ответа сервера берётся только то, что нужно
// значкам, — идентификатор набора, человек и число совпадений. Путь файла теста,
// номер набора лаборатории и заметки в память страницы не попадают.

import { ROUND_AVATAR_SIZE } from '../../../entities/person/model/displaySettings.ts';

/** Набор ДНК в том виде, в каком он нужен значкам. */
export interface DnaProfileLite {
  readonly id: string;
  readonly personId: string | null;
  readonly matchCount: number;
}

/** Что известно о ДНК одного человека. */
export interface PersonDna {
  readonly tests: number;
  readonly matches: number;
  readonly profileIds: readonly string[];
}

/** Совпадение в том виде, в каком его показывает страница. */
export interface DnaMatchLite {
  readonly id: string;
  readonly name: string;
  readonly sharedCm: number | null;
  readonly sharedSegments: number | null;
  readonly estimatedRelationship: string | null;
  readonly relationKey: string | null;
  readonly inMyTree: boolean;
  readonly ageFrom: number | null;
  readonly ageTo: number | null;
  readonly isNew: boolean;
}

/** Сторона квадратной кнопки значка ДНК: меньше остальных, чтобы ряд над карточкой не тесить. */
export const DNA_BADGE_SIZE = 20;

const toCount = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const toStringOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

/** Строка `GET /dna/profiles` → только нужные поля. */
export function toProfileLite(row: Record<string, unknown>): DnaProfileLite {
  const person = row['person_id'];
  return {
    id: String(row['id']),
    personId: typeof person === 'string' && person.length > 0 ? person : null,
    matchCount: toCount(row['match_count'])
  };
}

/**
 * Строка `GET /dna/profiles/:id/matches` → только то, что показывает страница.
 * Имя владельца чужого дерева, название чужого дерева и общие фамилии
 * намеренно не берутся: по ним можно узнать скрытого живого человека.
 */
export function toMatchLite(row: Record<string, unknown>): DnaMatchLite {
  const age = row['age_range'];
  const range = age !== null && typeof age === 'object' ? (age as { from?: unknown; to?: unknown }) : null;
  return {
    id: String(row['id']),
    name: typeof row['matched_name'] === 'string' ? row['matched_name'] : '',
    sharedCm: toNumberOrNull(row['shared_cm']),
    sharedSegments: toNumberOrNull(row['shared_segments']),
    estimatedRelationship: toStringOrNull(row['estimated_relationship']),
    relationKey: toStringOrNull(row['relation_word_key']),
    inMyTree: row['in_my_tree'] === true,
    ageFrom: range ? toNumberOrNull(range.from) : null,
    ageTo: range ? toNumberOrNull(range.to) : null,
    isNew: row['is_new'] === true
  };
}

/**
 * Наборы → сведения по человеку. Набор без человека на карточку не попадает.
 * У человека может быть несколько наборов (разные лаборатории): тесты и
 * совпадения складываются, число совпадений — сумма по наборам.
 */
export function groupDnaByPerson(profiles: readonly DnaProfileLite[]): ReadonlyMap<string, PersonDna> {
  const grouped = new Map<string, { tests: number; matches: number; profileIds: string[] }>();
  for (const profile of profiles) {
    if (!profile.personId) continue;
    const entry = grouped.get(profile.personId) ?? { tests: 0, matches: 0, profileIds: [] };
    entry.tests += 1;
    entry.matches += toCount(profile.matchCount);
    entry.profileIds.push(profile.id);
    grouped.set(profile.personId, entry);
  }
  return grouped;
}

/** Число на значке: ноль — без числа, больше 99 — «99+». */
export function badgeCount(count: number): string {
  if (!(count > 0)) return '';
  return count > 99 ? '99+' : String(Math.floor(count));
}

/**
 * Совпадения нескольких наборов одного человека в один список: запись с одним
 * идентификатором — один раз, сначала самые крупные по сантиморганам, без
 * сантиморганов — в конце.
 */
export function mergeMatches<T extends { id: string; sharedCm: number | null }>(lists: readonly (readonly T[])[]): T[] {
  const seen = new Map<string, T>();
  for (const list of lists) for (const match of list) if (!seen.has(match.id)) seen.set(match.id, match);
  return [...seen.values()].sort((a, b) => {
    if (a.sharedCm === null && b.sharedCm === null) return 0;
    if (a.sharedCm === null) return 1;
    if (b.sharedCm === null) return -1;
    return b.sharedCm - a.sharedCm;
  });
}

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Угол на дуге вокруг фото круглого шаблона: низ круга, ниже линии брака (расчёт 17.10). */
const DNA_ARC_DEGREES = 113;

/**
 * Где стоят значки ДНК круглой карточки: по дуге вокруг фото, внизу с обеих сторон,
 * чтобы не лечь на линию брака и на другие значки. У прямоугольной карточки значки
 * стоят внутри (`dnaCardSpots`); ветка `round = false` — прежний ряд над верхним краем,
 * на карточке не используется.
 */
export function dnaSpots(round: boolean, width: number): { test: Spot; matches: Spot } {
  if (round) {
    const cx = width / 2;
    const cy = ROUND_AVATAR_SIZE / 2;
    const r = ROUND_AVATAR_SIZE / 2 + 11;
    const rad = (DNA_ARC_DEGREES * Math.PI) / 180;
    return {
      test: { x: cx - r * Math.sin(rad), y: cy - r * Math.cos(rad) },
      matches: { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) }
    };
  }
  const y = -13;
  const inset = DNA_BADGE_SIZE / 2 + 1;
  return { test: { x: inset, y }, matches: { x: width - inset, y } };
}

/** Сторона круглого значка ДНК внутри прямоугольной карточки. */
export const DNA_CARD_BADGE_SIZE = 18;

/** Отступ значка от правого и верхнего краёв карточки; радиус скругления угла — 12 px. */
const DNA_CARD_INSET = 4;

/** Просвет между двумя значками в правом верхнем углу карточки. */
const DNA_CARD_GAP = 2;

/**
 * Места значков ДНК внутри прямоугольной карточки (слова владельца 25.10.2026): столбец
 * в правом верхнем углу, «ДНК» сверху, «совпадения» под ним. Нет теста — значок совпадений
 * занимает верхнее место. Центры в px карточки; нет значка — null.
 */
export function dnaCardSpots(
  width: number,
  showTest: boolean,
  showMatches: boolean
): { test: Spot | null; matches: Spot | null } {
  const radius = DNA_CARD_BADGE_SIZE / 2;
  const x = width - DNA_CARD_INSET - radius;
  const at = (slot: number): Spot => ({
    x,
    y: DNA_CARD_INSET + radius + slot * (DNA_CARD_BADGE_SIZE + DNA_CARD_GAP)
  });
  return {
    test: showTest ? at(0) : null,
    matches: showMatches ? at(showTest ? 1 : 0) : null
  };
}
