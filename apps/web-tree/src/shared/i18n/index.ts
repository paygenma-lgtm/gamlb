import { de } from './de.ts';
import { en } from './en.ts';
import { ru } from './ru.ts';
import { isLang, LANG_STORAGE_KEY, REFERENCE_LANG, SUPPORTED_LANGS } from './types.ts';
import type { Dictionary, Lang } from './types.ts';

export type { Dictionary, Lang };
export { isLang, LANG_STORAGE_KEY, REFERENCE_LANG, SUPPORTED_LANGS };

/**
 * Все словари в одном месте.
 *
 * Добавить язык — добавить файл, импорт и строку здесь. Ни один компонент
 * при этом не меняется: они знают только ключи.
 */
export const DICTIONARIES: Readonly<Record<Lang, Dictionary>> = { de, en, ru };

/**
 * Перевод по ключу.
 *
 * Откат — в два шага: выбранный язык, затем немецкий как основной язык
 * сайта. На русский не откатываемся намеренно: немец, увидевший русскую
 * строку, решит, что сломался сайт, а не что забыли перевод.
 *
 * Если ключа нет нигде, возвращается сам ключ. Это тоже намеренно: пустая
 * строка спрячет пропуск, а `card.openCard` посреди интерфейса виден сразу
 * и ведёт прямо к месту, которое надо дописать.
 */
export function translate(lang: Lang, key: string): string {
  const chosen = DICTIONARIES[lang]?.[key];
  if (chosen !== undefined) return chosen;
  const fallback = DICTIONARIES[REFERENCE_LANG]?.[key];
  if (fallback !== undefined) return fallback;
  return key;
}

/**
 * Язык, выбранный на сайте.
 *
 * Хранилище общее с главной страницей и кабинетом, поэтому переключение в
 * любом из трёх мест действует на все. Недоступное хранилище (приватное
 * окно, запрет на данные сайта) не должно ронять экран — отсюда `try`.
 */
export function readStoredLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* хранилище недоступно — берём язык по умолчанию */
  }
  return REFERENCE_LANG;
}

/** Сохраняет выбор и сообщает о нём этой же вкладке. */
export function storeLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* не сохранилось — язык всё равно применится до перезагрузки */
  }
  // `storage` приходит только в другие вкладки, поэтому своей вкладке
  // сообщаем отдельным событием. Так все части экрана узнают о смене языка
  // из одного места, без проброса колбэка через половину дерева компонентов.
  window.dispatchEvent(new CustomEvent(LANG_CHANGE_EVENT, { detail: lang }));
}

/** Событие смены языка внутри вкладки. */
export const LANG_CHANGE_EVENT = 'gamlb:lang';
