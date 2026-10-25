import { memo, useEffect, useState } from 'react';
import { Handle, Position, useUpdateNodeInternals } from 'reactflow';
import type { Person } from '../model/types';
import { cardNameParts, lifeYears, shownName } from '../model/mappers';
import { formatCardDate } from '../model/cardDate';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import type { CardDisplaySettings, CardMetrics, CardTemplate } from '../model/displaySettings';
import { DEFAULT_CARD_DISPLAY, metricsFor, RECT_CARD_DESIGN, RECT_CARD_SCALE, ROUND_AVATAR_SIZE } from '../model/displaySettings';
import { useLang } from '@/shared/i18n/useLang';
import { DNA_BADGE_SIZE, DNA_CARD_BADGE_SIZE, badgeCount, dnaCardSpots, dnaSpots } from '@/features/dna/model/dnaBadges';
import type { PersonDna } from '@/features/dna/model/dnaBadges';

export type { CardDisplaySettings, CardMetrics, CardTemplate };
export { DEFAULT_CARD_DISPLAY, metricsFor };

/** Сторона карточки, у которой стоит кнопка добавления родни. */
export type CardGhostSide = 'top' | 'bottom' | 'left' | 'right';

/**
 * Кнопка «добавить родственника» вокруг карточки.
 *
 * Карточка не знает, какие бывают виды родства и когда их предлагать: это
 * правила связей, и считает их тот, кто собирает узлы. Сюда приходит готовый
 * список — что написать на кнопке и с какой стороны её поставить.
 */
export interface CardGhostButton {
  readonly id: string;
  readonly labelKey: string;
  readonly hintKey: string;
  readonly side: CardGhostSide;
}

export interface PersonNodeData {
  readonly person: Person;
  readonly selected: boolean;
  readonly display: CardDisplaySettings;
  /** Есть ли что раскрывать — родители или дети; без них пилюль нет, как в виджете. */
  readonly hasPills: boolean;
  /** Линия этого человека сейчас раскрыта: пилюли подсвечены (`.ht-collapse.collapsed`). */
  readonly isLineRoot: boolean;
  /** Кнопки добавления родни. Пусто у всех карточек, кроме выбранной. */
  readonly ghosts?: readonly CardGhostButton[];
  /** Добавить родственника от этой карточки: идентификатор нажатой кнопки. */
  readonly onAddRelative?: (personId: string, ghostId: string) => void;
  /** Пилюли: раскрыть линию человека; повторно — оставить только семью. */
  readonly onToggleLine?: (personId: string) => void;
  /** «+» над карточкой: открыть меню добавления родни (№14, 03.10). */
  readonly onOpenMenu?: (personId: string) => void;
  /** Карандаш в нижнем левом углу карточки: открыть редактор человека. */
  readonly onEdit?: (personId: string) => void;
  /** Шестерёнка в нижнем правом углу карточки: открыть боковую панель. */
  readonly onOpenCard?: (personId: string) => void;
  /** Закрыть меню добавления, не снимая выбор с человека. */
  readonly onCloseGhosts?: () => void;
  /**
   * Вид «Альбом» (решение владельца 04.10): круглое фото, под ним имя и
   * годы, значков нет; `arrowUp` / `arrowDown` — стрелки ⌃ ⌄ у крайних
   * рядов, где родня скрыта.
   */
  readonly album?: boolean;
  readonly arrowUp?: boolean;
  readonly arrowDown?: boolean;
  readonly onAlbumArrow?: (personId: string, direction: 'up' | 'down') => void;
  /** ДНК человека: сколько наборов и совпадений. Нет — значков ДНК нет. */
  readonly dna?: PersonDna;
  /** Клик по значку совпадений: открыть страницу со всеми совпадениями. */
  readonly onOpenDna?: (personId: string) => void;
}

/**
 * Заполненность профиля: доля заполненных полей из тех, что имеют смысл
 * для этого человека. Дата смерти считается только для умерших — у живого
 * её отсутствие не пробел.
 */
export function completenessOf(person: Person): number {
  const fields: boolean[] = [
    Boolean(person.givenName),
    Boolean(person.surname),
    person.sex !== 'unknown',
    Boolean(person.birthDate),
    Boolean(person.birthPlace),
    Boolean(person.avatarDocumentId)
  ];
  if (person.livingStatus === 'deceased') fields.push(Boolean(person.deathDate));
  const filled = fields.filter(Boolean).length;
  return Math.round((filled / fields.length) * 100);
}

/** Запасной знак, когда нет ни фотографии, ни имени: буква пола вместо пустого круга. */
function fallbackMark(person: Person, name: string): string {
  const initials = initialsOf(name);
  if (initials) return initials;
  if (person.sex === 'male') return 'М';
  if (person.sex === 'female') return 'Ж';
  return '?';
}

/**
 * Чёрный уголок у карточки умершего — как `.ht-person.has-died` в виджете
 * на главной: полоса поперёк левого верхнего угла.
 *
 * Круглому шаблону она не ставится: там нет ни фона, ни рамки, и полоса
 * легла бы прямо на фотографию. В виджете то же исключение
 * (`.ht-person.tpl-round.has-died { background-image: none }`).
 */
const DECEASED_CORNER =
  'linear-gradient(135deg, transparent 0 15px, #0b0f14 15px 27px, transparent 27px)';

/**
 * Цвет пилюль сворачивания по полу — как в виджете на главной
 * (`.ht-collapse.male` и `.ht-collapse.female` в `apps/web/index.html`).
 */
function pillColor(person: Person, lit = false): string {
  // Раскрытая линия подсвечивает пилюли светлее — `.ht-collapse.collapsed`.
  if (person.sex === 'male') return lit ? '#f0c675' : '#d9a441';
  if (person.sex === 'female') return lit ? '#f2b3d1' : '#e08bb4';
  return lit ? '#d9a441' : '#8fa3b5';
}

/**
 * Цвет перемычки и ножки скрепки — золотой у всех, независимо от пола.
 *
 * Решение владельца 19.09: «пилюли только у женского пола это правильно, но
 * линии должны быть все одного цвета». В виджете `.ht-collapse::before` и
 * `::after` красятся вместе с пилюлями и у женщин выходят розовыми — здесь
 * это сознательное расхождение с образцом, а не недосмотр. Значение то же,
 * что у линий родословной (`EDGE_STYLE` в `TreeCanvas`).
 */
const PILL_LINE_COLOR = '#d9a441';

/**
 * Точка соединения. Невидима: линию к ней ведёт React Flow, а человеку
 * показывать нечего — в виджете на главной никаких точек на карточках нет.
 *
 * Размер — 2 × 2, и точка прижата изнутри к самому краю карточки (`!left-0`,
 * `!right-0`, `!top-0`). React Flow ведёт линию не к центру точки, а к её
 * дальнему краю (`getHandlePosition`: справа — `x + width`, слева — `x`), а
 * свою точку ставит на 4 px за край (`left: -4px`, `right: -4px`). С точкой
 * 8 × 8 линия выходила на 4 px за карточку и на 4 px за кольцо — то есть на
 * карточку соседа, видимую сквозь её полупрозрачный фон (замечание владельца
 * 10.10 со снимками: «линии от колец залазиют на карточки»). Теперь дальний
 * край точки и есть граница, и линия кончается ровно на ней. Нулевой размер
 * не годится: нулевую ширину React Flow подменяет шириной узла.
 */
const HANDLE_CLASS = '!h-0.5 !w-0.5 !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0';

/**
 * Значки над карточкой: «+», карандаш, шестерёнка и пилюля предков.
 *
 * Решение владельца 04.10.2026 (со снимками и набросками): все значки — без
 * подложек, золотые; «+» — точно по центру карточки, там же, куда сверху
 * приходит линия от родителей; слева от него шестерёнка и карандаш, справа
 * — пилюля, на том же расстоянии, что карандаш; пилюля — только обводка,
 * без ножки к карточке. У прямоугольных шаблонов значки стоят в ряд над
 * верхним краем, у круглого — по дуге вокруг фото, пилюля изогнута по краю.
 *
 * До этого «+» был язычком (03.10), карандаш и шестерёнка — золотыми
 * кружками в нижних углах (20.09, 25.09), пилюля — сплошной скрепкой с
 * ножкой (19.09, 24.09); в круглом шаблоне это закрывало фото.
 */
const ICON_BUTTON_CLASS =
  'nopan nodrag absolute z-20 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center leading-none text-accent hover:text-white';

/**
 * Половина высоты знака «+» (18 px) с небольшим зазором: на столько выше
 * его центра кончается линия от родителей.
 */
const PLUS_HALF_HEIGHT = 11;

/** Точка значка относительно левого верхнего угла узла. */
interface IconSpot {
  readonly x: number;
  readonly y: number;
}

/** Дуга вокруг фото круглого шаблона: центр и радиус. */
interface IconArc {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

/**
 * Угол на дуге отсчитывается от вершины круга по часовой стрелке, в
 * градусах: 0 — над фото, где «+», минус — влево, плюс — вправо.
 */
function onArc(arc: IconArc, radius: number, degrees: number): IconSpot {
  const rad = (degrees * Math.PI) / 180;
  return { x: arc.cx + radius * Math.sin(rad), y: arc.cy - radius * Math.cos(rad) };
}

/**
 * Шестерёнка — текстовый знак: без U+FE0E Windows рисует его цветной
 * картинкой-эмодзи, и он не красится в золото.
 */
const GEAR_GLYPH = '\u2699\uFE0E';

/**
 * Значки перед датами, как у MyHeritage: звёздочка у рождения, крестик у
 * смерти (снимки владельца 10.10; крестик вместо надгробия — его команда
 * 10.10 «поменять на крестик»). `\uFE0E` — текстовый вид, не эмодзи.
 */
const BIRTH_SIGN = '\u273B\uFE0E';
const DEATH_SIGN = '\u271D\uFE0E';

/** Углы значков на дуге круглого шаблона. Пилюля — две дуги и перемычка. */
const ARC_PENCIL = -28;
const ARC_GEAR = -54;
const ARC_PILL = 42;
const ARC_PILL_PARTS: readonly (readonly [number, number])[] = [
  [27, 40],
  [44, 57]
];

/**
 * Где стоят значки. Прямоугольная карточка — ряд над верхним краем, по
 * центру; круглая — дуга в 11 px от края фото. Чистая функция: только от
 * шаблона и ширины узла.
 */
export function iconSpots(round: boolean, width: number): {
  plus: IconSpot;
  pencil: IconSpot;
  gear: IconSpot;
  pill: IconSpot;
  arc: IconArc | null;
} {
  const cx = width / 2;
  if (round) {
    const arc = { cx, cy: ROUND_AVATAR_SIZE / 2, r: ROUND_AVATAR_SIZE / 2 + 11 };
    return {
      plus: onArc(arc, arc.r, 0),
      pencil: onArc(arc, arc.r, ARC_PENCIL),
      gear: onArc(arc, arc.r, ARC_GEAR),
      pill: onArc(arc, arc.r, ARC_PILL),
      arc
    };
  }
  const y = -13;
  return { plus: { x: cx, y }, pencil: { x: cx - 22, y }, gear: { x: cx - 42, y }, pill: { x: cx + 33, y }, arc: null };
}

/**
 * На сколько пикселей выше верхнего края карточки кончается линия от
 * родителей, когда над карточкой стоит «+» (решение владельца 04.10: линия
 * кончается над «+»). Это же число берёт линия к ребёнку, чтобы перекладина
 * между рядами осталась посередине между карточками, а не поднялась к
 * нижнему краю родителей (замечание владельца 04.10: «линии слились с
 * карточками»).
 */
export function parentInLift(round: boolean, width: number): number {
  return -(iconSpots(round, width).plus.y - PLUS_HALF_HEIGHT);
}

/** Контур изогнутой пилюли: дуга шириной 7 px от угла a1 до a2, концы скруглены. */
function arcCapsulePath(arc: IconArc, a1: number, a2: number): string {
  const h = 3.5;
  const outerStart = onArc(arc, arc.r + h, a1);
  const outerEnd = onArc(arc, arc.r + h, a2);
  const innerEnd = onArc(arc, arc.r - h, a2);
  const innerStart = onArc(arc, arc.r - h, a1);
  const f = (point: IconSpot) => `${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
  return [
    `M ${f(outerStart)}`,
    `A ${arc.r + h} ${arc.r + h} 0 0 1 ${f(outerEnd)}`,
    `A ${h} ${h} 0 0 1 ${f(innerEnd)}`,
    `A ${arc.r - h} ${arc.r - h} 0 0 0 ${f(innerStart)}`,
    `A ${h} ${h} 0 0 1 ${f(outerStart)}`,
    'Z'
  ].join(' ');
}

function Avatar({
  person,
  name,
  size,
  selected = false,
  focus = false
}: {
  person: Person;
  name: string;
  size: number;
  selected?: boolean;
  /** Главная персона — вокруг фото золото со свечением (№13, 03.10). */
  focus?: boolean;
}) {
  const url = documentThumbnailUrl(person.treeId, person.avatarDocumentId);
  // Файл фотографии может отсутствовать на диске (боевой, 20.09.2026: том
  // загрузок был пересоздан пустым). Тогда браузер рисует значок битой
  // картинки; вместо него показываются инициалы — как у людей без фото.
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <div
      className={[
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-accent/10 text-xs',
        focus
          // Тонкое золото, как на прямоугольной карточке (замечание
          // владельца 10.10: золотая обводка «сильно жирная»).
          ? 'border-accent ring-1 ring-accent/70 shadow-[0_0_10px_rgba(217,164,65,0.35)]'
          : selected
            ? 'border-2 border-white/70'
            : 'border-accent/40'
      ].join(' ')}
      style={{ width: size, height: size }}
    >
      {person.privacyMasked ? (
        // Скрытый живой — серый силуэт без пола, как у Ancestry (образец
        // владельца 02.10): ни фото, ни инициалов.
        <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="text-white/40">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
        </svg>
      ) : url && !failed ? (
        <img
          src={url}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
          // Кадрирование задал владелец дерева при загрузке фотографии:
          // те же три числа применяет виджет на главной, иначе один и тот же
          // человек будет обрезан здесь и там по-разному.
          style={{
            objectPosition: `${person.avatar.offsetX}% ${person.avatar.offsetY}%`,
            transform: `scale(${person.avatar.scale / 100})`
          }}
        />
      ) : (
        <span aria-hidden="true">{fallbackMark(person, name)}</span>
      )}
    </div>
  );
}

/** Двойная спираль ДНК — значок теста и совпадений (золото берётся из цвета текста). */
function DnaIcon() {
  return (
    <svg aria-hidden="true" width="12" height="16" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <path d="M3 1C3 6 9 10 9 15" />
      <path d="M9 1C9 6 3 10 3 15" />
      <path d="M4.3 4h3.4M4.3 12h3.4" strokeWidth="1" />
    </svg>
  );
}

/** Силуэт человека в кружке — значок кнопки добавления, как в виджете. */
function Silhouette() {
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/10 text-[#54687d]"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
      </svg>
    </span>
  );
}

/**
 * Кнопка добавления родственника.
 *
 * Вид взят с виджета: серая пилюля (с 10.10.2026 — как все кнопки сайта,
 * без светлого фона), силуэт слева, подпись светлым текстом,
 * при необходимости — пояснение второй строкой. Размер нажатия заведомо
 * больше 24 px по обеим сторонам (требование WCAG 2.2 к целям нажатия).
 */
function GhostButton({
  ghost,
  personName,
  onClick
}: {
  ghost: CardGhostButton;
  personName: string;
  onClick: () => void;
}) {
  const { t } = useLang();
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="flex max-w-[190px] items-center gap-2 whitespace-nowrap rounded-full border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-2 text-left text-[13px] font-medium shadow-lg"
      aria-label={`${t(ghost.labelKey)} — ${personName}`}
    >
      <Silhouette />
      <span className="min-w-0">
        <span className="block leading-tight">{t(ghost.labelKey)}</span>
        {ghost.hintKey ? (
          <span className="block truncate text-[11px] font-normal leading-tight text-[#54687d]">
            {t(ghost.hintKey)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** Порядок сторон при отрисовке и место группы кнопок у карточки. */
const GHOST_SIDES: readonly CardGhostSide[] = ['top', 'bottom', 'left', 'right'];

/**
 * Где стоит группа кнопок.
 *
 * Нижняя группа отодвинута на полную высоту подписи: у круглого шаблона имя
 * занимает низ карточки, и кнопки, стоящие вплотную, перекрывали его.
 */
const GHOST_SIDE_CLASS: Record<CardGhostSide, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 -translate-y-2 gap-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 translate-y-3 gap-2',
  left: 'right-full top-1/2 -translate-y-1/2 -translate-x-3 flex-col gap-2 items-end',
  right: 'left-full top-1/2 -translate-y-1/2 translate-x-3 flex-col gap-2 items-start'
};

/**
 * Карточка человека на холсте. Размер берётся из `CARD_METRICS` по выбранному
 * шаблону — из того же словаря, по которому считает координаты раскладка.
 * Держать здесь собственные числа нельзя: они разойдутся с раскладкой, и
 * карточки либо наедут друг на друга, либо разъедутся.
 *
 * Точек соединения две, обе заданы графом: сверху `parent-in` — линия из
 * союза родителей; по бокам `marriage-left` и `marriage-right` — линия в союз,
 * где человек партнёр: наружу уходит та сторона, с которой стоит кольцо.
 * Обе невидимы.
 *
 * Шаблон и переключатели приходят из настроек: одна карточка, четыре вида.
 */
function PersonNodeComponent({ id, data }: { id: string; data: PersonNodeData }) {
  const {
    person,
    selected,
    display,
    ghosts,
    onAddRelative,
    hasPills,
    isLineRoot,
    onToggleLine,
    onOpenMenu,
    onEdit,
    onOpenCard,
    onCloseGhosts,
    album = false,
    arrowUp = false,
    arrowDown = false,
    onAlbumArrow,
    dna,
    onOpenDna
  } = data;
  const { t } = useLang();
  const nameLabels = { noName: t('card.noName'), hidden: t('card.hidden') };
  const name = shownName(person, nameLabels);
  const cardName = cardNameParts(person, nameLabels);
  // Две подписи вместо одной: полные даты для крупного масштаба и одни годы
  // для мелкого (решение владельца 24.09). Какую показать, решает CSS по
  // классу масштаба на холсте — React при вращении колеса не участвует,
  // иначе каждый щелчок перерисовывал бы все карточки дерева.
  // Полные даты — двумя рядами со значками, как у MyHeritage: «✻ 28 янв 1869»
  // и «⚰ 18 окт 1942» (замечание владельца 10.10, `cardDate.ts`).
  const born = display.showLifeYears ? formatCardDate(person.birthDate, t) : '';
  const died = display.showLifeYears ? formatCardDate(person.deathDate, t) : '';
  const yearsShort = display.showLifeYears ? lifeYears(person) : '';
  const deceased = person.livingStatus === 'deceased';
  const template: CardTemplate = display.template;
  // У скрытого от этого пользователя человека заполненность не считается:
  // поля не пусты, а скрыты, и низкий процент вводил бы в заблуждение.
  const completeness = display.showCompleteness && !person.privacyMasked ? completenessOf(person) : null;
  const metrics: CardMetrics = metricsFor(template);
  const round = template === 'round';
  const spots = iconSpots(round, metrics.width);
  const dnaAt = dnaSpots(round, metrics.width);
  const matchCountLabel = dna ? badgeCount(dna.matches) : '';
  const showDnaTest = Boolean(!album && dna && !person.privacyMasked && dna.tests > 0);
  const showDnaMatches = Boolean(!album && dna && !person.privacyMasked && matchCountLabel && onOpenDna);
  // Прямоугольная карточка: значки внутри, в правом верхнем углу; круглая — по дуге у фото.
  const dnaCard = dnaCardSpots(metrics.width, showDnaTest, showDnaMatches);
  const dnaTestAt = round ? dnaAt.test : dnaCard.test;
  const dnaMatchesAt = round ? dnaAt.matches : dnaCard.matches;
  const dnaSize = round ? DNA_BADGE_SIZE : DNA_CARD_BADGE_SIZE;

  // Точка входа линии от родителей в «Древе» поднята к «+», в «Альбоме» —
  // на краю карточки. React Flow замеряет точки только при смене размера
  // карточки, а размер при переключении вида не меняется: без нового замера
  // линия в «Альбоме» обрывалась над фото, где раньше стоял «+» (найдено
  // при проверке 04.10).
  const lifted = Boolean(onOpenMenu && onAddRelative);
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, lifted, template, updateNodeInternals]);

  const menuOpen = display.showGhostButtons && Boolean(onAddRelative) && (ghosts?.length ?? 0) > 0;

  // До 04.10.2026 карточки, не совпавшие с поиском, гасли до 30 %; владелец
  // решил: поиск древо не приглушает, он — список под полем.

  /**
   * Умерший приглушается обесцвечиванием, а не прозрачностью — как
   * `.ht-person.deceased` в виджете (`filter: saturate(0.55)`). Прозрачность
   * тут не годится: она наследуется кнопками меню и выцвечивает их.
   */
  const deceasedDim = deceased && display.dimDeceased && !menuOpen;

  // Уголок ставится по дате смерти, как в виджете: статус «умер» без даты
  // метки не даёт, зато дата без статуса — даёт.
  const showCorner = Boolean(person.deathDate) && !round;

  return (
    <div
      // Класс читает холст: пока меню открыто, эта карточка остаётся резкой,
      // а остальное дерево приглушается (`index.css`, правила `.tree-focus`).
      className={[
        // Круглый шаблон прижат к верху: фото всегда на одной высоте, сколько бы
        // строк ни заняло имя под ним. С центрированием по вертикали двухстрочное
        // имя поднимало фото, и супруги оказывались на разной высоте.
        round ? 'relative flex flex-col justify-start text-white transition' : 'relative flex flex-col justify-center text-white transition',
        menuOpen ? 'is-card-focused' : '',
        // Круглый шаблон — как в виджете на главной: ни фона, ни рамки,
        // только фотография в круге и имя под ней. Выделение показывает
        // кольцо вокруг фотографии, а не рамка вокруг пустого места.
        // Заливка и рамка — полупрозрачное белое поверх фона холста, точно как
        // `.ht-person` в виджете (`rgba(255,255,255,0.05)` и `…0.12`). Сплошной
        // цвет тут не годится: фон холста градиентный, и карточка со сплошной
        // заливкой в верхней части экрана оказывается темнее фона за собой —
        // ровно та разница в цвете «внутри карточки и за ней», на которую
        // показал владелец 19.09. Полупрозрачная заливка всегда светлее того,
        // что под ней, на одну и ту же величину.
        // Контур — 0.5 px (замечание владельца 10.10: «обрамление слишком
        // жирное» — на самом крупном увеличении 1 px становился почти 2).
        // Рамкой 0.5 px не нарисовать: браузер округляет её до целого
        // пикселя. Внутренняя тень дробную толщину держит. Цвет прежний —
        // белый 12 %, как `.ht-person` в виджете.
        round ? 'items-center' : 'rounded-xl border-0 bg-white/5 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12),0_1px_2px_rgba(0,0,0,0.05)]',
        // Главная персона — тот, вокруг кого построена линия (при открытии —
        // главное лицо, дальше — выбранный пилюлей, поиском или «Показать
        // семью»): золото со свечением, как голубая рамка у MyHeritage.
        // Выбранный щелчком — светлая рамка, чтобы два выделения не путались
        // (решение владельца 03.10, №13).
        round
          ? ''
          : isLineRoot
            // Обводка 1 px и мягкое свечение: 2 px со свечением 16 px
            // владелец назвал жирной (замечание 10.10 «золотая линия
            // вокруг карточки сильно жирная, сделай тонкой»).
            ? 'border-accent ring-1 ring-accent/70 shadow-[0_0_10px_rgba(217,164,65,0.35)]'
            : selected
              ? 'border-white/70 ring-1 ring-white/40'
              : 'border-white/[0.12]'
      ].join(' ')}
      style={{
        width: metrics.width,
        height: metrics.height,
        ...(showCorner ? { backgroundImage: DECEASED_CORNER, backgroundRepeat: 'no-repeat' } : {}),
        ...(deceasedDim ? { filter: 'saturate(0.55)' } : {})
      }}
    >
      {/* Линия от родителей кончается над «+», а не проходит сквозь него до
          карточки (замечание владельца 04.10, во всех шаблонах): точка входа
          поднята к верхнему краю знака. Где «+» нет («Альбом»), линия
          доходит до карточки, как раньше.
          «!top-0» ставится только без подъёма: пометка «важно» в классе
          перебивает поднятую точку из style, и линия снова шла сквозь «+»
          (замечание владельца 10.10 «линия проходит сквозь плюс» — ошибка
          правки точек соединения тем же днём). */}
      <Handle
        type="target"
        position={Position.Top}
        id="parent-in"
        className={`${HANDLE_CLASS} ${lifted ? '' : '!top-0'}`}
        {...(lifted ? { style: { top: -parentInLift(round, metrics.width) } } : {})}
      />
      {/* Линия брака выходит вбок, на высоте середины карточки: кольцо союза
          стоит на той же высоте, и линия получается строго горизонтальной.
          Через нижний порт она ныряла бы под карточку и возвращалась вверх
          «корытом» — в виджете на главной такой линии нет. */}
      {/* В круглом шаблоне линия должна упираться в край фотографии, а не в край
          узла: узел шире фото на 24 px с каждой стороны, и линия обрывалась,
          не дойдя до круга (замечание владельца 19.09). */}
      <Handle
        type="source"
        position={Position.Left}
        id="marriage-left"
        className={`${HANDLE_CLASS} !left-0`}
        style={round ? { left: (metrics.width - ROUND_AVATAR_SIZE) / 2, top: ROUND_AVATAR_SIZE / 2 } : undefined}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="marriage-right"
        className={`${HANDLE_CLASS} !right-0`}
        style={round ? { right: (metrics.width - ROUND_AVATAR_SIZE) / 2, top: ROUND_AVATAR_SIZE / 2 } : undefined}
      />

      {/* Значки над карточкой — «+», шестерёнка, карандаш, пилюля; где и
          почему — у `iconSpots` (решение владельца 04.10). «+» открывает
          меню родни, карандаш — правку, шестерёнка — панель, пилюля —
          линию предков. */}
      {onOpenMenu && onAddRelative ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu(person.id);
          }}
          className={`${ICON_BUTTON_CLASS} text-[18px] font-bold`}
          style={{ left: spots.plus.x, top: spots.plus.y }}
          aria-label={`${t('card.addRelatives')}: ${name}`}
          aria-expanded={menuOpen}
          title={t('card.addRelatives')}
        >
          <span aria-hidden="true">+</span>
        </button>
      ) : null}
      {display.showEditIcon && onEdit ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEdit(person.id);
          }}
          className={`${ICON_BUTTON_CLASS} text-[15px]`}
          style={{ left: spots.pencil.x, top: spots.pencil.y }}
          aria-label={`${t('card.edit')}: ${name}`}
          title={t('card.edit')}
        >
          <span aria-hidden="true">✎</span>
        </button>
      ) : null}
      {display.showEditIcon && onOpenCard ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenCard(person.id);
          }}
          className={`${ICON_BUTTON_CLASS} text-[15px]`}
          style={{ left: spots.gear.x, top: spots.gear.y }}
          aria-label={`${t('card.openCard')}: ${name}`}
          title={t('card.openCard')}
        >
          <span aria-hidden="true">{GEAR_GLYPH}</span>
        </button>
      ) : null}
      {/* Значки ДНК (слова владельца 17.10): «есть тест» и «есть совпадения» со
          счётчиком; второй открывает страницу со всеми совпадениями. Золотые,
          как остальные значки; в «Альбоме» и у скрытого живого их нет. */}
      {showDnaTest && dnaTestAt ? (
        <span
          className={`absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center ${
            round ? 'text-accent' : 'rounded-full bg-[#d63b3b] text-white'
          }`}
          style={{ left: dnaTestAt.x, top: dnaTestAt.y, width: dnaSize, height: dnaSize }}
          role="img"
          aria-label={`${t('card.dnaTest')}: ${name}`}
          title={t('card.dnaTest')}
        >
          <DnaIcon />
        </span>
      ) : null}
      {showDnaMatches && dnaMatchesAt && onOpenDna ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenDna(person.id);
          }}
          className={`nopan nodrag absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center ${
            round ? 'text-accent hover:text-white' : 'rounded-full bg-accent text-ink hover:bg-white'
          }`}
          style={{ left: dnaMatchesAt.x, top: dnaMatchesAt.y, width: dnaSize, height: dnaSize }}
          aria-label={`${t('card.dnaMatches')}: ${matchCountLabel} — ${name}`}
          title={t('card.dnaMatches')}
        >
          <DnaIcon />
          <span
            aria-hidden="true"
            className={`absolute min-w-[13px] rounded-full px-[3px] text-center text-[9px] font-bold leading-[13px] ${
              round ? '-right-1.5 -top-1.5 bg-accent text-ink' : '-bottom-1 -left-1.5 bg-ink text-accent'
            }`}
          >
            {matchCountLabel}
          </span>
        </button>
      ) : null}
      {/* Стрелки «Альбома»: ⌃ над фото — раскрыть предков, ⌄ под подписью —
          детей и внуков; повторное нажатие возвращает прежний вид. */}
      {album && arrowUp && onAlbumArrow ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAlbumArrow(person.id, 'up');
          }}
          className={`${ICON_BUTTON_CLASS} text-[18px]`}
          style={{ left: spots.plus.x, top: spots.plus.y }}
          aria-label={`${t('album.showAncestors')}: ${name}`}
          title={t('album.showAncestors')}
        >
          <span aria-hidden="true">⌃</span>
        </button>
      ) : null}
      {album && arrowDown && onAlbumArrow ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAlbumArrow(person.id, 'down');
          }}
          className={`${ICON_BUTTON_CLASS} text-[18px]`}
          style={{ left: metrics.width / 2, top: metrics.height + 12 }}
          aria-label={`${t('album.showDescendants')}: ${name}`}
          title={t('album.showDescendants')}
        >
          <span aria-hidden="true">⌄</span>
        </button>
      ) : null}
      {onToggleLine && hasPills && spots.arc ? (
        // Круглый шаблон: пилюля изогнута по краю фото — две дуги-обводки и
        // перемычка. Рисунок не ловит щелчки, их ловит кнопка поверх.
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible"
          width={metrics.width}
          height={ROUND_AVATAR_SIZE}
        >
          {ARC_PILL_PARTS.map(([a1, a2]) => (
            <path
              key={a1}
              d={arcCapsulePath(spots.arc as IconArc, a1, a2)}
              fill="none"
              stroke={pillColor(person, isLineRoot)}
              strokeWidth="1.6"
            />
          ))}
          <path
            d={(() => {
              const arc = spots.arc as IconArc;
              const from = onArc(arc, arc.r, (ARC_PILL_PARTS[0] as readonly [number, number])[1] + 1);
              const to = onArc(arc, arc.r, (ARC_PILL_PARTS[1] as readonly [number, number])[0] - 1);
              return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} A ${arc.r} ${arc.r} 0 0 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
            })()}
            fill="none"
            stroke={PILL_LINE_COLOR}
            strokeWidth="2"
          />
        </svg>
      ) : null}
      {onToggleLine && hasPills ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleLine(person.id);
          }}
          className={`${ICON_BUTTON_CLASS} !w-10 gap-[5px]`}
          style={{ left: spots.pill.x, top: spots.pill.y }}
          aria-label={`${t('card.showFamily')}: ${name}`}
          aria-pressed={isLineRoot}
          title={t('card.showFamily')}
        >
          {round ? null : (
            <>
              <span
                aria-hidden="true"
                className="block h-[10px] w-[13px] rounded-[3px] border-[1.6px]"
                style={{ borderColor: pillColor(person, isLineRoot) }}
              />
              {/* Перемычка между пилюлями — золотая у всех (решение 19.09);
                  ножки к карточке больше нет (решение 04.10). */}
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-1/2 block h-[2px] w-[5px] -translate-x-1/2 -translate-y-1/2"
                style={{ background: PILL_LINE_COLOR }}
              />
              <span
                aria-hidden="true"
                className="block h-[10px] w-[13px] rounded-[3px] border-[1.6px]"
                style={{ borderColor: pillColor(person, isLineRoot) }}
              />
            </>
          )}
        </button>
      ) : null}

      {round ? (
        <div className="flex w-full flex-col items-center">
          {display.showAvatar ? (
            <Avatar person={person} name={name} size={ROUND_AVATAR_SIZE} selected={selected} focus={isLineRoot || (album && selected)} />
          ) : null}
          <div className="mt-1.5 w-full text-center text-[12px] leading-tight text-white/90">
            {name}
            <SexSign person={person} />
          </div>
          {/* В «Альбоме» под именем — годы (картинка владельца 04.10). */}
          {album && yearsShort ? (
            <div className="w-full text-center text-[11px] leading-tight text-white/55">{yearsShort}</div>
          ) : null}
        </div>
      ) : (
        // Содержимое прямоугольной карточки раскладывается в прежнем размере
        // (228 px) и выводится уменьшенным до размера MyHeritage — вместе со
        // шрифтом и фото (замечание владельца 10.10, `RECT_CARD_SCALE`).
        <div
          // Отступ сверху и снизу 4 px, а не 8: с двумя рядами дат имя в две
          // строки и место рождения в две иначе не помещаются в 105 px.
          className="pointer-events-none absolute left-0 top-0 flex flex-col justify-center px-3 py-1"
          style={{
            width: RECT_CARD_DESIGN[template].width,
            height: RECT_CARD_DESIGN[template].height,
            transform: `scale(${RECT_CARD_SCALE})`,
            transformOrigin: 'top left'
          }}
        >
        <div className="flex items-center gap-2 text-left">
          {/* Фото есть во всех прямоугольных шаблонах, включая компактный:
              в виджете `.tpl-compact .ht-avatar` — 46 px (замечание владельца
              19.09: «на втором снимке нет фотографий людей»). */}
          {display.showAvatar ? (
            <Avatar person={person} name={name} size={template === 'compact' ? 46 : 36} />
          ) : null}
          <div className="min-w-0 flex-1">
            {/* Имя — первой строкой, фамилия начинается с новой строки под ним, знак пола — в
                конце: как у MyHeritage (замечание владельца 11.10). Блок один и ограничен тремя
                строками в сумме: короткое имя оставляет место длинной фамилии, и три строки
                помещаются в высоту карточки. Перенос — `<br />`, а не два блока, иначе
                ограничение строк считалось бы для каждого отдельно. */}
            {/* Шрифт мельче и тоньше — 13 px, вес 400 (замечание владельца 10.10:
                «уменьши шрифт в карточках, сделай его не жирным или не сильно
                жирным»; было 14 px, вес 600, потом 500; 11.10: «меняй шрифт по
                толщине» — теперь обычный). */}
            <div className="line-clamp-3 break-words text-[13px] font-normal leading-tight">
              {cardName.first}
              {cardName.last ? (
                <>
                  <br />{cardName.last}
                </>
              ) : null}
              <SexSign person={person} />
            </div>
            {born || died ? (
              <>
                {/* Даты тоньше и мельче имени (владелец 10.10): 11 px, вес 300. */}
                <div className="card-dates-full text-[11px] font-light leading-tight text-white/60">
                  {born ? (
                    <div className="truncate">
                      <span aria-hidden="true">{BIRTH_SIGN} </span>
                      <span className="sr-only">{t('card.born')} </span>
                      {born}
                    </div>
                  ) : null}
                  {died ? (
                    <div className="truncate">
                      <span aria-hidden="true">{DEATH_SIGN} </span>
                      <span className="sr-only">{t('card.died')} </span>
                      {died}
                    </div>
                  ) : null}
                </div>
                <div className="card-dates-years truncate text-[11px] font-light text-white/60">{yearsShort}</div>
              </>
            ) : null}
            {/* Места рождения на карточке нет (решение владельца 10.10: «не стоит
                показывать место рождения в карточках»); оно — в панели человека. */}
            {template === 'detailed' && completeness !== null ? (
              <div
                className="mt-1 h-1 w-full overflow-hidden rounded bg-white/10"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completeness}
                aria-label={t('card.completeness')}
              >
                <div className="h-full bg-accent" style={{ width: `${completeness}%` }} />
              </div>
            ) : null}
          </div>
        </div>
        </div>
      )}

      {menuOpen && onAddRelative && ghosts
        ? GHOST_SIDES.map((side) => {
            const forSide = ghosts.filter((ghost) => ghost.side === side);
            if (forSide.length === 0) return null;
            return (
              // `nopan nodrag` — нажатие на пункт меню не начинает сдвиг холста.
              // Без этого React Flow на mousedown начинал сдвиг, сдвиг закрывал
              // меню (a6753d3, 03.10), и щелчок по «Сын» и другим пунктам
              // пропадал: меню исчезало до отпускания кнопки (замечание
              // владельца 04.10).
              <div key={side} className={`nopan nodrag absolute z-20 flex ${GHOST_SIDE_CLASS[side]}`}>
                {forSide.map((ghost) => (
                  <GhostButton
                    key={ghost.id}
                    ghost={ghost}
                    personName={name}
                    onClick={() => onAddRelative(person.id, ghost.id)}
                  />
                ))}
              </div>
            );
          })
        : null}

      {/* Закрытие меню — над правой группой кнопок, на высоте верхней. */}
      {menuOpen && onCloseGhosts ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onCloseGhosts();
          }}
          // Та же серая пилюля, что у кнопок добавления: бледный текст без
          // фона терялся на размытом дереве (замечание владельца 24.09);
          // без светлого фона — решение владельца 10.10.2026.
          className="nopan nodrag absolute bottom-full left-full z-20 ml-3 mb-2 flex items-center gap-2 whitespace-nowrap rounded-full border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-2 text-[13px] font-medium shadow-lg"
          aria-label={t('card.closeRelatives')}
        >
          {t('card.close')}
          <span aria-hidden="true" className="text-base leading-none">
            ✕
          </span>
        </button>
      ) : null}

    </div>
  );
}

export const PersonNode = memo(PersonNodeComponent);

/**
 * Знак пола после имени во всех шаблонах карточки: ♂ мужчинам, ♀ женщинам
 * (решение владельца 10.10.2026, образец — профиль GRANDMA). Ставится
 * автоматически по полю пола; у неизвестного пола и у скрытых живых знака нет.
 */
function SexSign({ person }: { person: Person }) {
  const sign = person.sex === 'male' ? '♂' : person.sex === 'female' ? '♀' : '';
  if (!sign || person.privacyMasked) return null;
  return (
    <span aria-hidden="true" className="sex-sign ml-1 font-normal">
      {sign}
    </span>
  );
}
