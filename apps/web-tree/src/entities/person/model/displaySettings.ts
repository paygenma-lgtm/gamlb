/**
 * Настройки показа карточки: шаблон и переключатели.
 *
 * Хранятся в localStorage под ключом с версией структуры. Версия нужна,
 * чтобы старая сохранённая форма не ломала новую: при несовпадении версии
 * или при повреждённой записи берутся значения по умолчанию, а не кусок
 * чужой структуры.
 *
 * Чтение и запись — чистые функции над переданным хранилищем: в тесте
 * вместо localStorage подставляется обычный объект.
 */

export type CardTemplate = 'compact' | 'standard' | 'detailed' | 'round';

export interface CardDisplaySettings {
  readonly template: CardTemplate;
  /** «Призрачные» кнопки добавления родственника на карточке. */
  readonly showGhostButtons: boolean;
  readonly showEditIcon: boolean;
  readonly showLifeYears: boolean;
  readonly showBirthPlace: boolean;
  readonly showAvatar: boolean;
  /** Умершие приглушаются прозрачностью. */
  readonly dimDeceased: boolean;
  /** Полоса заполненности профиля под именем. */
  readonly showCompleteness: boolean;
}

export const CARD_TEMPLATES: readonly CardTemplate[] = ['compact', 'standard', 'detailed', 'round'];

export const DEFAULT_CARD_DISPLAY: CardDisplaySettings = {
  template: 'standard',
  showGhostButtons: true,
  showEditIcon: true,
  showLifeYears: true,
  showBirthPlace: true,
  showAvatar: true,
  dimDeceased: true,
  showCompleteness: false
};

/** Версия структуры входит в ключ: смена формы — смена ключа. */
export const DISPLAY_SETTINGS_VERSION = 1;
export const DISPLAY_SETTINGS_KEY = `gamlb_tree_display_v${DISPLAY_SETTINGS_VERSION}`;

/** То, что нужно от хранилища: ровно два метода `Storage`. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isTemplate(value: unknown): value is CardTemplate {
  return typeof value === 'string' && (CARD_TEMPLATES as readonly string[]).includes(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Разбирает сохранённую запись. Каждое поле проверяется по отдельности:
 * незнакомое или повреждённое поле заменяется значением по умолчанию,
 * остальные сохраняются — одна испорченная галочка не сбрасывает всё.
 */
export function parseDisplaySettings(raw: unknown): CardDisplaySettings {
  if (raw === null || typeof raw !== 'object') return DEFAULT_CARD_DISPLAY;
  const record = raw as Record<string, unknown>;
  return {
    template: isTemplate(record['template']) ? record['template'] : DEFAULT_CARD_DISPLAY.template,
    showGhostButtons: isBoolean(record['showGhostButtons']) ? record['showGhostButtons'] : DEFAULT_CARD_DISPLAY.showGhostButtons,
    showEditIcon: isBoolean(record['showEditIcon']) ? record['showEditIcon'] : DEFAULT_CARD_DISPLAY.showEditIcon,
    showLifeYears: isBoolean(record['showLifeYears']) ? record['showLifeYears'] : DEFAULT_CARD_DISPLAY.showLifeYears,
    showBirthPlace: isBoolean(record['showBirthPlace']) ? record['showBirthPlace'] : DEFAULT_CARD_DISPLAY.showBirthPlace,
    showAvatar: isBoolean(record['showAvatar']) ? record['showAvatar'] : DEFAULT_CARD_DISPLAY.showAvatar,
    dimDeceased: isBoolean(record['dimDeceased']) ? record['dimDeceased'] : DEFAULT_CARD_DISPLAY.dimDeceased,
    showCompleteness: isBoolean(record['showCompleteness']) ? record['showCompleteness'] : DEFAULT_CARD_DISPLAY.showCompleteness
  };
}

/** Читает настройки; при любой ошибке хранилища — значения по умолчанию. */
export function loadDisplaySettings(storage: SettingsStorage | null): CardDisplaySettings {
  if (!storage) return DEFAULT_CARD_DISPLAY;
  try {
    const raw = storage.getItem(DISPLAY_SETTINGS_KEY);
    if (raw === null) return DEFAULT_CARD_DISPLAY;
    return parseDisplaySettings(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_CARD_DISPLAY;
  }
}

/** Пишет настройки; отказ хранилища (приватный режим) не считается ошибкой. */
export function saveDisplaySettings(storage: SettingsStorage | null, settings: CardDisplaySettings): void {
  if (!storage) return;
  try {
    storage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* хранилище недоступно — настройки проживут до перезагрузки */
  }
}

/** Браузерное хранилище, если оно есть и доступно. */
export function browserStorage(): SettingsStorage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}
