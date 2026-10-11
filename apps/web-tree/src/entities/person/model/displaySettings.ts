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
  readonly showAvatar: boolean;
  /** Умершие приглушаются прозрачностью. */
  readonly dimDeceased: boolean;
  /** Полоса заполненности профиля под именем. */
  readonly showCompleteness: boolean;
}

/**
 * Размер карточки на холсте.
 *
 * Одно значение служит и раскладке, и разметке: если они разойдутся, карточки
 * наедут друг на друга или разъедутся, а линии придут мимо края.
 */
export interface CardMetrics {
  readonly width: number;
  readonly height: number;
}

/**
 * Размеры по шаблонам.
 *
 * Ширины взяты из виджета на главной (`.ht-person` в `apps/web/index.html`),
 * чтобы экран читался так же, как привычное дерево:
 *   - `compact`  — 196 px, как `.ht-person.tpl-compact`;
 *   - `standard` — 200 px: ширина `.ht-person` (196) плюс запас, потому что на
 *     холсте карточка не сжимается под соседей, как в потоке виджета;
 *   - `detailed` — 224 px, как первая декларация `.ht-person.tpl-detailed`
 *     (в виджете она объявлена дважды, 224 и 190; берём широкую — шаблон
 *     показывает больше полей);
 *   - `round`    — 108 px, как `.ht-person.tpl-round`: круг 60 px, отступ 6 px
 *     и две строки имени под ним.
 *
 * Высота задаётся здесь же: в потоке виджета её добирает содержимое, а на
 * холсте координата каждого узла считается заранее.
 */
/**
 * Размеры карточек по шаблонам.
 *
 * Ширина прямоугольных шаблонов считается от самой длинной строки, а не взята
 * на глаз. В карточке помещаются имя, годы и место рождения; слева стоит
 * фотография, по краям отступы. Свободного места под текст остаётся
 * `width − 24 (отступы) − размер фото − 8 (просвет)`.
 *
 * Длинные примеры из дерева владельца: «Alexandra Manachos» при 14 px около
 * 130 px, полная дата «25.08.1939 – 05.03.2017» при 12 px около 138 px,
 * «Krymskoe, Krasnodar, UdSSR» при 11 px около 143 px. На прежних 196 и
 * 200 px под текст оставалось 132 и 118 px, и всё это обрезалось многоточием
 * (замечание владельца 25.09 со снимками). При 228 px остаётся 150 и 156 px —
 * помещается с запасом.
 *
 * Виджет на главной держит 196 px, но там имя мельче и без утолщения, а полных
 * дат он не показывает вовсе. Это сознательное расхождение с образцом.
 */
/**
 * Прямоугольные карточки. 10.10.2026 владелец просил размер как у MyHeritage —
 * 154 × 71 px (`docs/GAMLB-myheritage-drevo_*.md`, разделы 7 и 12а). 11.10.2026,
 * со снимком и стрелками, он попросил убрать лишнее место над текстом, под ним
 * и справа от него: теперь обычная карточка 128 × 61. Решение 11.10 новее.
 *
 * Содержимое раскладывается во внутренней ширине 176 px (компактный шаблон —
 * 186: фото у него 46 px; под текст остаётся 108 у обоих) и выводится на экран уменьшенным в `RECT_CARD_SCALE` раз вместе со
 * шрифтом и фото — масштаб и размер шрифта остались прежними, изменилась только
 * рамка карточки. Ширину подбирали по всему дереву владельца (2556 человек):
 * строки дат помещаются у всех, имя с фамилией в три строки — у всех, кроме
 * трёх записей с мусором в имени. Высота обычной карточки внутри 86 px: три
 * строки имени и два ряда дат помещаются (компактная — тоже 86: имя до трёх строк).
 */
export const RECT_CARD_SCALE = 154 / 228;

export const RECT_CARD_DESIGN: Record<Exclude<CardTemplate, 'round'>, CardMetrics> = {
  compact: { width: 186, height: 86 },
  standard: { width: 176, height: 86 },
  detailed: { width: 176, height: 120 }
};

const scaled = (design: CardMetrics): CardMetrics => ({
  width: Math.round(design.width * RECT_CARD_SCALE),
  height: Math.round(design.height * RECT_CARD_SCALE)
});

export const CARD_METRICS: Record<CardTemplate, CardMetrics> = {
  compact: scaled(RECT_CARD_DESIGN.compact),
  standard: scaled(RECT_CARD_DESIGN.standard),
  detailed: scaled(RECT_CARD_DESIGN.detailed),
  round: { width: 108, height: 96 }
};

/** Размер карточки выбранного шаблона. */
/**
 * Диаметр фотографии в круглом шаблоне — `.tpl-round .ht-avatar` в виджете.
 * Нужен и карточке, и сборке узлов: кольцо брака и линия к нему стоят по
 * центру фото, а не по середине узла — под фото ещё подпись в одну-две строки.
 */
export const ROUND_AVATAR_SIZE = 60;

export function metricsFor(template: CardTemplate): CardMetrics {
  return CARD_METRICS[template];
}

export const CARD_TEMPLATES: readonly CardTemplate[] = ['compact', 'standard', 'detailed', 'round'];

export const DEFAULT_CARD_DISPLAY: CardDisplaySettings = {
  template: 'round',
  showGhostButtons: true,
  showEditIcon: true,
  showLifeYears: true,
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
