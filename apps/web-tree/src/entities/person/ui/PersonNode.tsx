import { memo, useEffect, useState } from 'react';
import { Handle, Position } from 'reactflow';
import type { Person } from '../model/types';
import { lifeSpan, lifeYears, shownName } from '../model/mappers';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import type { CardDisplaySettings, CardMetrics, CardTemplate } from '../model/displaySettings';
import { DEFAULT_CARD_DISPLAY, metricsFor, ROUND_AVATAR_SIZE } from '../model/displaySettings';
import { useLang } from '@/shared/i18n/useLang';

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
 * Размер сохранён прежним, иначе сместится место, куда приходит линия.
 */
const HANDLE_CLASS = '!h-2 !w-2 !border-0 !bg-transparent !opacity-0';

/**
 * Язычок «+» над карточкой — по образцу MyHeritage (снимок владельца 03.10),
 * только сверху, на входе линии: плавный выступ шириной 44 и высотой 16,
 * нижний край прилегает к карточке. Заливка непрозрачная — в тон карточки
 * на холсте, чтобы линия от родителей уходила под язычок, а не сквозь него.
 */
const ADD_TAB_PATH = 'M0 16 C9 16 10 1 19 1 H25 C34 1 35 16 44 16 Z';
const ADD_TAB_FILL = '#22394f';
const ADD_TAB_STROKE = 'rgba(255,255,255,0.18)';

/**
 * Кнопка в углу карточки: карандаш слева, шестерёнка справа.
 *
 * Обе вписаны в скругление рамки, внутри неё, у всех карточек. В круглом
 * шаблоне — по краям круга фотографии, на той же высоте.
 */
const CARD_ICON_CLASS =
  'absolute z-20 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-accent/85 text-[10px] leading-none text-ink shadow hover:bg-accent';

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
          ? 'border-2 border-accent ring-2 ring-accent/60 shadow-[0_0_16px_rgba(217,164,65,0.45)]'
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
 * Вид взят с виджета: светлая пилюля, силуэт слева, подпись тёмным текстом,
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
      className="flex max-w-[190px] items-center gap-2 whitespace-nowrap rounded-full border border-white/70 bg-[#eef1f5] px-3 py-2 text-left text-[13px] font-medium text-[#10202e] shadow-lg transition hover:bg-white"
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
function PersonNodeComponent({ data }: { data: PersonNodeData }) {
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
    onCloseGhosts
  } = data;
  const { t } = useLang();
  const name = shownName(person, { noName: t('card.noName'), hidden: t('card.hidden') });
  // Две подписи вместо одной: полные даты для крупного масштаба и одни годы
  // для мелкого (решение владельца 24.09). Какую показать, решает CSS по
  // классу масштаба на холсте — React при вращении колеса не участвует,
  // иначе каждый щелчок перерисовывал бы все карточки дерева.
  const years = display.showLifeYears ? lifeSpan(person) : '';
  const yearsShort = display.showLifeYears ? lifeYears(person) : '';
  // Когда дата и так состоит из одного года, вторая строка не нужна.
  const yearsDiffer = years !== yearsShort;
  const deceased = person.livingStatus === 'deceased';
  const template: CardTemplate = display.template;
  // У скрытого от этого пользователя человека заполненность не считается:
  // поля не пусты, а скрыты, и низкий процент вводил бы в заблуждение.
  const completeness = display.showCompleteness && !person.privacyMasked ? completenessOf(person) : null;
  const metrics: CardMetrics = metricsFor(template);
  const round = template === 'round';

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
        round ? 'items-center' : 'rounded-xl border bg-white/5 px-3 py-2 shadow-sm',
        // Главная персона — тот, вокруг кого построена линия (при открытии —
        // главное лицо, дальше — выбранный пилюлей, поиском или «Показать
        // семью»): золото со свечением, как голубая рамка у MyHeritage.
        // Выбранный щелчком — светлая рамка, чтобы два выделения не путались
        // (решение владельца 03.10, №13).
        round
          ? ''
          : isLineRoot
            ? 'border-accent ring-2 ring-accent/60 shadow-[0_0_16px_rgba(217,164,65,0.45)]'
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
      <Handle type="target" position={Position.Top} id="parent-in" className={HANDLE_CLASS} />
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
        className={HANDLE_CLASS}
        style={round ? { left: (metrics.width - ROUND_AVATAR_SIZE) / 2, top: ROUND_AVATAR_SIZE / 2 } : undefined}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="marriage-right"
        className={HANDLE_CLASS}
        style={round ? { right: (metrics.width - ROUND_AVATAR_SIZE) / 2, top: ROUND_AVATAR_SIZE / 2 } : undefined}
      />

      {/* Пилюли сворачивания ветви — над карточкой, цвет по полу. Так же в
          виджете (`.ht-collapse`): под карточкой они перекрывали бы имя. */}
      {/* «+» на входе линии в карточку — сверху по центру, там же, где
          порт `parent-in`: открывает прежнее меню родни; щелчок по самой
          карточке только выбирает человека (решения владельца 03.10, №14).
          Пилюли — справа, «+» им не мешает. */}
      {/* В круглом шаблоне язычок над фото выглядел треуголкой (замечание
          владельца 04.10): там «+» — золотой кружок, как карандаш и
          шестерёнка по краям фото, на верхнем краю круга, где входит линия. */}
      {onOpenMenu && onAddRelative && round ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu(person.id);
          }}
          className={`${CARD_ICON_CLASS} -top-[9px] left-1/2 -translate-x-1/2 !text-[14px] font-bold`}
          aria-label={`${t('card.addRelatives')}: ${name}`}
          aria-expanded={menuOpen}
          title={t('card.addRelatives')}
        >
          <span aria-hidden="true">+</span>
        </button>
      ) : null}
      {onOpenMenu && onAddRelative && !round ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu(person.id);
          }}
          className="group absolute -top-[16px] left-1/2 z-10 h-[16px] w-[44px] -translate-x-1/2"
          aria-label={`${t('card.addRelatives')}: ${name}`}
          aria-expanded={menuOpen}
          title={t('card.addRelatives')}
        >
          <svg aria-hidden="true" width="44" height="16" viewBox="0 0 44 16" className="absolute inset-0">
            <path d={ADD_TAB_PATH} fill={ADD_TAB_FILL} stroke={ADD_TAB_STROKE} strokeWidth="1" />
          </svg>
          <span
            aria-hidden="true"
            className="relative block pt-[1px] text-center text-[15px] font-semibold leading-[15px] text-accent group-hover:text-white"
          >
            +
          </span>
        </button>
      ) : null}

      {onToggleLine && hasPills ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleLine(person.id);
          }}
          // Виджет ставит скрепку на -15px; у новой карточки она прижималась к
          // скруглённому углу, поэтому поднята на 7px (решение владельца 24.09),
          // а ножка удлинена, чтобы по-прежнему доходить до карточки.
          className="absolute -top-[22px] right-[10px] z-10 flex items-center gap-[5px] px-1 py-[3px]"
          aria-label={`${t(isLineRoot ? 'card.expandAncestors' : 'card.collapseAncestors')}: ${name}`}
          aria-pressed={isLineRoot}
          title={t(isLineRoot ? 'card.expandAncestors' : 'card.collapseAncestors')}
        >
          <span
            aria-hidden="true"
            className="block h-[10px] w-[15px] rounded-[3px]"
            style={{ background: pillColor(person, isLineRoot) }}
          />
          {/* Перемычка между пилюлями и ножка вниз — `.ht-collapse::before`
              и `::after` в виджете. Без них скрепка читается как две
              оторванные плашки, а не как одна метка на карточке. */}
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 block h-[2px] w-[7px] -translate-x-1/2 -translate-y-1/2"
            style={{ background: PILL_LINE_COLOR }}
          />
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-full block h-[16px] w-[2px] -translate-x-1/2"
            style={{ background: PILL_LINE_COLOR }}
          />
          <span
            aria-hidden="true"
            className="block h-[10px] w-[15px] rounded-[3px]"
            style={{ background: pillColor(person, isLineRoot) }}
          />
        </button>
      ) : null}

      {round ? (
        <div className="flex w-full flex-col items-center">
          {display.showAvatar ? (
            <Avatar person={person} name={name} size={ROUND_AVATAR_SIZE} selected={selected} focus={isLineRoot} />
          ) : null}
          <div className="mt-1.5 w-full text-center text-[12px] leading-tight text-white/90">{name}</div>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-left">
          {/* Фото есть во всех прямоугольных шаблонах, включая компактный:
              в виджете `.tpl-compact .ht-avatar` — 46 px (замечание владельца
              19.09: «на втором снимке нет фотографий людей»). */}
          {display.showAvatar ? (
            <Avatar person={person} name={name} size={template === 'compact' ? 46 : 36} />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold leading-tight">{name}</div>
            {years ? (
              <>
                <div className={`card-dates-full truncate text-xs text-white/60${yearsDiffer ? '' : ' card-dates-always'}`}>
                  {years}
                </div>
                {yearsDiffer ? (
                  <div className="card-dates-years truncate text-xs text-white/60">{yearsShort}</div>
                ) : null}
              </>
            ) : null}
            {template !== 'compact' && display.showBirthPlace && person.birthPlace ? (
              <div className="truncate text-[11px] text-white/45">{person.birthPlace}</div>
            ) : null}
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
          // Та же светлая пилюля, что у кнопок добавления: бледный текст без
          // фона терялся на размытом дереве (замечание владельца 24.09).
          className="nopan nodrag absolute bottom-full left-full z-20 ml-3 mb-2 flex items-center gap-2 whitespace-nowrap rounded-full border border-white/70 bg-[#eef1f5] px-3 py-2 text-[13px] font-medium text-[#10202e] shadow-lg transition hover:bg-white"
          aria-label={t('card.closeRelatives')}
        >
          {t('card.close')}
          <span aria-hidden="true" className="text-base leading-none">
            ✕
          </span>
        </button>
      ) : null}

      {/* Карандаш встроен в карточку: вписан в нижнее правое скругление,
          внутри рамки, у всех карточек, а не только у выделенной (решение
          владельца 20.09). В круглом шаблоне — в нижнем правом краю круга
          фотографии. Клик открывает форму редактирования этого человека
          (решение владельца 24.09). */}
      {display.showEditIcon && onEdit ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEdit(person.id);
          }}
          className={CARD_ICON_CLASS}
          style={
            round
              ? {
                  right: (metrics.width + ROUND_AVATAR_SIZE) / 2 - 16,
                  top: ROUND_AVATAR_SIZE - 16
                }
              : { left: 3, bottom: 3 }
          }
          aria-label={`${t('card.edit')}: ${name}`}
          title={t('card.edit')}
        >
          ✎
        </button>
      ) : null}

      {/* Шестерёнка открывает боковую панель человека (решение владельца
          25.09). До неё панель открывалась двойным кликом, и перед ней успевало
          мелькнуть меню добавления родни: браузер выдаёт двойной клик как два
          одиночных. Отдельная кнопка убирает и мелькание, и задержку. */}
      {display.showEditIcon && onOpenCard ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenCard(person.id);
          }}
          className={CARD_ICON_CLASS}
          style={
            round
              ? {
                  left: (metrics.width + ROUND_AVATAR_SIZE) / 2 - 16,
                  top: ROUND_AVATAR_SIZE - 16
                }
              : { right: 3, bottom: 3 }
          }
          aria-label={`${t('card.openCard')}: ${name}`}
          title={t('card.openCard')}
        >
          ⚙
        </button>
      ) : null}
    </div>
  );
}

export const PersonNode = memo(PersonNodeComponent);
