// Личные предпочтения пользователя и правила показа профиля участника (миграция 033, слова владельца
// 18.10.2026). Чистые функции без базы и без часов: «сегодня» передаётся строкой YYYY-MM-DD (UTC), поэтому
// границы возраста проверяются тестом.
//
// Правила:
//  - дата рождения — календарная дата без зоны; возраст считается по паре (месяц, день), не по 365 дням;
//  - несовершеннолетним (< 18) профиль, возраст и комментарии не показываются никому; без даты рождения
//    публичный профиль включить нельзя (иначе проверка «не моложе 18» была бы пустой);
//  - показывается диапазон возраста (по 10 лет, 18–19 отдельно), сама дата рождения никому, кроме владельца;
//  - не члену семьи (нет общего дерева): display_name при show_real_name, иначе инициалы; семье — полное имя;
//  - настройки только фильтруют показ: users.name не переписывается (AGENTS §6).

import { z } from 'zod';

export const COMMENT_MAX = 1000;
export const DISPLAY_NAME_MAX = 100;
export const ADULT_AGE = 18;
export const MAX_AGE_YEARS = 120;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 60;
export const SEARCH_LIMIT = 20;

/** Сегодняшняя дата в UTC строкой YYYY-MM-DD. */
export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Строгий разбор даты: только YYYY-MM-DD, существующий день календаря. Возвращает {y, m, d} или null. */
export function parseDateParts(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(5, 7));
  const d = Number(value.slice(8, 10));
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** Возраст в целых годах на дату today (обе — YYYY-MM-DD) или null при неверной дате. */
export function ageYears(birth, today) {
  const b = parseDateParts(birth);
  const t = parseDateParts(today);
  if (!b || !t) return null;
  const beforeBirthday = t.m < b.m || (t.m === b.m && t.d < b.d);
  return t.y - b.y - (beforeBirthday ? 1 : 0);
}

/** Дата рождения для сохранения: не в будущем и не старше 120 лет. Возвращает {ok} или {ok:false, error}. */
export function validateBirthDate(value, today) {
  if (!parseDateParts(value)) return { ok: false, error: 'INVALID_BIRTH_DATE' };
  if (value > today) return { ok: false, error: 'INVALID_BIRTH_DATE' };
  const age = ageYears(value, today);
  if (age === null || age > MAX_AGE_YEARS) return { ok: false, error: 'INVALID_BIRTH_DATE' };
  return { ok: true };
}

export function isAdult(birth, today) {
  const age = birth ? ageYears(birth, today) : null;
  return age !== null && age >= ADULT_AGE;
}

/** Диапазон возраста для показа: «18–19», «20–29», «30–39»… Для неизвестного или < 18 — null. */
export function ageRange(birth, today) {
  const age = birth ? ageYears(birth, today) : null;
  if (age === null || age < ADULT_AGE) return null;
  if (age < 20) return '18–19';
  const lo = Math.floor(age / 10) * 10;
  return `${lo}–${lo + 9}`;
}

/** Инициалы «М. К.»: первые буквы имени и фамилии (Array.from — кириллица и суррогатные пары не режутся). */
export function initials(firstName, lastName) {
  const first = (s) => Array.from(String(s || '').trim())[0];
  const letters = [first(firstName), first(lastName)].filter(Boolean).map((c) => c.toLocaleUpperCase('ru'));
  return letters.length ? letters.map((c) => c + '.').join(' ') : '?';
}

/**
 * Имя, которое увидит зритель. Семье (общее дерево) и самому себе — полное имя аккаунта;
 * остальным — display_name при show_real_name, иначе инициалы.
 */
export function visibleName(user, { isFamily = false, isSelf = false } = {}) {
  if (isSelf || isFamily) return user.name;
  if (user.showRealName && user.displayName && user.displayName.trim()) return user.displayName.trim();
  return initials(user.firstName, user.lastName);
}

/**
 * Фото участника зрителю: себе — да; семье — да, если аккаунт активен (заблокированный не показывается);
 * остальным — только при открытом имени И публичном взрослом
 * профиле (профиль публичный, аккаунт активен, дата рождения есть и 18+ — то же правило, что isProfileVisible).
 * Решение владельца 18.10.2026. `today` — YYYY-MM-DD (UTC), как у остальных правил возраста.
 */
export function canShowPhoto(user, { isFamily = false, isSelf = false } = {}, today = todayUtc()) {
  if (isSelf) return true;
  // Фото заблокированного аккаунта не показывается никому, кроме него самого, в том числе и семье.
  if (!user || (user.status || 'active') !== 'active') return false;
  if (isFamily) return true;
  const nameOpen = Boolean(user && user.showRealName && user.displayName && user.displayName.trim());
  return nameOpen && isProfileVisible(user, today);
}

/** Комментировать могут только участники с датой рождения и 18+. */
export function canAuthorComment(author, today) {
  return Boolean(author) && isAdult(author.birthDate, today);
}

/** Профиль могут найти и открыть другие: включён, дата рождения есть, не моложе 18, аккаунт активен. */
export function isProfileVisible(user, today) {
  return Boolean(user && user.profilePublic && (user.status || 'active') === 'active' && isAdult(user.birthDate, today));
}

export function canComment(user, today) {
  return isProfileVisible(user, today) && Boolean(user.allowComments);
}

export function shouldNotify(user, today) {
  return canComment(user, today) && Boolean(user.notifyComments);
}

const flag = z.boolean();
export const preferencesSchema = z.object({
  profilePublic: flag,
  showRealName: flag,
  displayName: z.string().trim().max(DISPLAY_NAME_MAX).nullable(),
  showAgeRange: flag,
  birthDate: z.string().nullable(),
  allowComments: flag,
  notifyComments: flag
}).partial().strict();

/**
 * Проверка изменения настроек. Предпосылка проверяется только для того, что патч ВКЛЮЧАЕТ или меняет
 * (выключение никогда не блокируется). Возвращает {ok:true, merged} или {ok:false, error}.
 */
export function applyPreferences(current, patch, today) {
  const merged = { ...current, ...patch };
  if (patch.displayName !== undefined) merged.displayName = patch.displayName && patch.displayName.trim() ? patch.displayName.trim() : null;
  if (patch.birthDate !== undefined && patch.birthDate !== null) {
    const check = validateBirthDate(patch.birthDate, today);
    if (!check.ok) return check;
  }
  const touchesBirth = patch.birthDate !== undefined;
  if (merged.profilePublic && (patch.profilePublic === true || touchesBirth)) {
    if (!merged.birthDate) return { ok: false, error: 'BIRTH_DATE_REQUIRED' };
    if (!isAdult(merged.birthDate, today)) return { ok: false, error: 'UNDERAGE_PROFILE' };
  }
  if (merged.showAgeRange && (patch.showAgeRange === true || touchesBirth) && !merged.birthDate) {
    return { ok: false, error: 'BIRTH_DATE_REQUIRED' };
  }
  if (patch.allowComments === true && !merged.profilePublic) return { ok: false, error: 'PROFILE_NOT_PUBLIC' };
  if (patch.notifyComments === true && !merged.allowComments) return { ok: false, error: 'COMMENTS_NOT_ALLOWED' };
  return { ok: true, merged };
}

/** Текст комментария: обрезка пробелов, 1..1000 символов (считаются символы, а не UTF-16). */
export function normalizeComment(body) {
  if (typeof body !== 'string') return null;
  const text = body.trim();
  const length = Array.from(text).length;
  return length >= 1 && length <= COMMENT_MAX ? text : null;
}

/** Запрос поиска участников: обрезка пробелов, 2..60 символов. */
export function normalizeSearch(q) {
  if (typeof q !== 'string') return null;
  const text = q.trim();
  const length = Array.from(text).length;
  return length >= SEARCH_MIN && length <= SEARCH_MAX ? text : null;
}
