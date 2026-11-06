import { useLang } from '@/shared/i18n/useLang';
import type { ReactNode } from 'react';
import { useId, useMemo } from 'react';
import { useTreeStore } from '@/shared/model/treeStore';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { downloadGedcom, toGedcom } from '@/features/export-gedcom/lib/toGedcom';
import { CARD_TEMPLATES } from '@/entities/person/model/displaySettings';
import type { CardTemplate } from '@/entities/person/model/displaySettings';
import { MAX_GEN_LIMIT, MIN_GEN_LIMIT } from '@/widgets/tree-canvas/model/visibility';
import { AccessPanel } from '@/features/tree-access/ui/AccessPanel';
import { PersonSearch } from '@/features/search-person/ui/PersonSearch';
import { usePanels } from '../model/usePanels';
import type { PanelId } from '../model/panels';

interface Props {
  readonly treeId: string;
  /** Все люди дерева — счётчик показывает полное число до фильтров. */
  readonly people: readonly Person[];
  /** Роль в дереве: доступы открыты только владельцу. */
  readonly role: string;
  /** Связи — для экспорта GEDCOM из панели. */
  readonly relationships: readonly Relationship[];
  readonly treeName?: string;
}

// Ключи, а не готовые подписи: язык выбирается при отрисовке.
const TEMPLATE_LABEL_KEYS: Record<CardTemplate, string> = {
  compact: 'template.compact',
  standard: 'template.standard',
  detailed: 'template.detailed',
  round: 'template.round'
};

function Icon({ children, label }: { children: ReactNode; label: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={label}
    >
      {children}
    </svg>
  );
}

function ToolButton({
  label,
  active,
  onClick,
  children
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active ?? false}
      title={label}
      className={[
        'flex h-9 w-9 items-center justify-center rounded-lg border transition',
        active ? 'border-accent bg-accent/15 text-accent' : 'border-white/[.16] bg-white/[.06] text-[#cfe0ec]'
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function ToolLink({ label, href, children }: { label: string; href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      title={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec]"
    >
      {children}
    </a>
  );
}

/** Всплывающая панель под кнопкой. */
function Popover({ open, children }: { open: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="absolute left-1/2 top-full z-20 mt-2 -translate-x-1/2 rounded-xl border border-white/15 bg-panel p-4 shadow-xl">
      {children}
    </div>
  );
}

/**
 * Панель управления деревом.
 *
 * Слева направо: счётчик, печать, видимость, доступы (владельцу), внешний
 * вид, список, поиск, настройки, редактор. Все всплывающие панели ведёт
 * один хук: открыта не более одной, клик мимо и Escape закрывают.
 */
export function TreeToolbar({
  treeId,
  people,
  role,
  relationships,
  treeName
}: Props) {
  const { t } = useLang();
  const { open, toggle, rootRef } = usePanels();
  // Ползунок показывает большую из двух глубин: после пилюли они разные.
  const genLimit = useTreeStore((state) => Math.max(state.genUp, state.genDown));
  const setGenLimit = useTreeStore((state) => state.setGenLimit);
  const showCousins = useTreeStore((state) => state.showCousins);
  const setShowCousins = useTreeStore((state) => state.setShowCousins);
  const view = useTreeStore((state) => state.view);
  const setView = useTreeStore((state) => state.setView);
  const album = useTreeStore((state) => state.album);
  const setAlbum = useTreeStore((state) => state.setAlbum);
  const selectedPersonId = useTreeStore((state) => state.selectedPersonId);
  const openAncestors = useTreeStore((state) => state.openAncestors);
  const openRelationships = useTreeStore((state) => state.openRelationships);
  const requestZoom = useTreeStore((state) => state.requestZoom);
  const display = useTreeStore((state) => state.display);
  const setDisplay = useTreeStore((state) => state.setDisplay);

  const cousinsId = useId();
  const sliderId = useId();

  const isOwner = role === 'owner';

  const toggles = useMemo(
    () =>
      [
        ['showGhostButtons', 'display.ghostButtons'],
        ['showEditIcon', 'display.editIcon'],
        ['showLifeYears', 'display.lifeYears'],
        ['showAvatar', 'display.avatar'],
        ['dimDeceased', 'display.dimDeceased'],
        ['showCompleteness', 'display.completeness']
      ] as const,
    []
  );

  const panelButton = (id: PanelId, label: string, icon: ReactNode, content: ReactNode) => (
    <div className="relative">
      <ToolButton label={label} active={open === id} onClick={() => toggle(id)}>
        {icon}
      </ToolButton>
      <Popover open={open === id}>{content}</Popover>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="tree-toolbar flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-white/10 px-4 py-3"
    >
      {/* Две части (решение владельца 02.10): кнопки по центру своей части
          и переносятся внутри неё, поиск — всегда у правого края. Если места
          нет и на это (телефон), поиск уходит строкой ниже, но тоже вправо. */}
      {/* Название дерева — в самом левом краю, отдельно от счётчика
          (решение владельца 02.10). Длинное обрезается, целиком — в подсказке.
          Без названия ничего не выводится; GEDCOM сам подставит «GAMLB». */}
      {treeName && (
        <span
          className="tree-toolbar-name max-w-[16rem] shrink-0 truncate font-serif text-lg font-bold text-accent"
          title={treeName}
        >
          {treeName}
        </span>
      )}
      <div className="flex min-w-0 grow basis-[22rem] flex-wrap items-center justify-center gap-2">
      <span className="mr-2 text-sm text-white/70">
        <strong className="text-accent">{people.length}</strong> {t('canvas.peopleCount')}
      </span>

      {/* «Вид: Древо | Альбом» (решение владельца 04.10). «Альбом» — круглые
          фото без значков, для просмотра; работа с древом — в «Древе». */}
      <div className="mr-2 flex items-center gap-1 text-sm" role="group" aria-label={t('toolbar.view')}>
        <span className="mr-1 text-white/70">{t('toolbar.view')}:</span>
        {([false, true] as const).map((isAlbum) => {
          const active = view === 'canvas' && album === isAlbum;
          return (
            <button
              key={String(isAlbum)}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setView('canvas');
                setAlbum(isAlbum);
              }}
              className={`rounded-lg border px-3 py-1.5 ${
                active ? 'border-accent bg-accent/15 text-[#f0d9a8]' : 'border-white/[.16] bg-white/[.06] text-[#cfe0ec]'
              }`}
            >
              {t(isAlbum ? 'toolbar.viewAlbum' : 'toolbar.viewTree')}
            </button>
          );
        })}
      </div>

      <ToolButton
        label={t('toolbar.personList')}
        active={view === 'persons'}
        onClick={() => setView(view === 'persons' ? 'canvas' : 'persons')}
      >
        <Icon label={t('toolbar.personList')}>
          <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
        </Icon>
      </ToolButton>

      {/* Схема предков: выбранный слева, предки веером вправо. Открывается
          для выбранного человека; без выбора — для главного лица дерева
          (его подставляет App, получив пустой корень). */}
      <ToolButton
        label={t('toolbar.ancestorChart')}
        active={view === 'ancestors'}
        onClick={() => (view === 'ancestors' ? setView('canvas') : openAncestors(selectedPersonId))}
      >
        <Icon label={t('toolbar.ancestorChart')}>
          <path d="M3 12h5M8 12V6h5M8 12v6h5M13 6h3M13 18h3M13 6V3h4M13 6v3h4M13 18v-3h4M13 18v3h4" />
        </Icon>
      </ToolButton>

      {/* Отношения: кто кому кем приходится, схема цепочки между двумя людьми. */}
      <ToolButton
        label={t('toolbar.relationships')}
        active={view === 'relationships'}
        onClick={() => (view === 'relationships' ? setView('canvas') : openRelationships(selectedPersonId))}
      >
        <Icon label={t('toolbar.relationships')}>
          <path d="M5 4h6v5H5zM13 15h6v5h-6zM8 9v3h8v3" />
        </Icon>
      </ToolButton>

      {panelButton(
        'visibility',
        t('toolbar.visibility'),
        <Icon label={t('toolbar.visibility')}>
          <path d="M12 3v6M8 9h8M12 9v6M6 15h12M6 15v6M12 15v6M18 15v6" />
        </Icon>,
        <div className="w-72 text-sm">
          {/* Один заголовок, а не два: «Видимость» сверху повторяла подпись
              ползунка, а счётчик людей на экране владелец попросил убрать
              (оба замечания 03.10). Золотой стала сама подпись. */}
          <label htmlFor={sliderId} className="mb-1 block font-semibold text-accent">
            {t('toolbar.visibilityTitle')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id={sliderId}
              type="range"
              min={MIN_GEN_LIMIT}
              max={MAX_GEN_LIMIT}
              step={1}
              value={genLimit}
              onChange={(event) => setGenLimit(Number(event.target.value))}
              className="flex-1 accent-accent"
            />
            <span className="w-6 text-accent">{genLimit >= MAX_GEN_LIMIT ? '5+' : genLimit}</span>
          </div>
          <div className="mt-3 flex items-start gap-2">
            <input
              id={cousinsId}
              type="checkbox"
              checked={showCousins}
              onChange={(event) => setShowCousins(event.target.checked)}
              className="mt-1 h-4 w-4 accent-accent"
            />
            <label htmlFor={cousinsId}>
              {t('toolbar.showCousinsLong')}
              <span className="block text-xs text-white/50">{t('toolbar.showCousinsHint')}</span>
            </label>
          </div>
        </div>
      )}

      {isOwner
        ? panelButton(
            'access',
            t('toolbar.accessShort'),
            <Icon label={t('toolbar.accessShort')}>
              <circle cx="9" cy="8" r="4" />
              <path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" />
            </Icon>,
            <AccessPanel treeId={treeId} />
          )
        : null}

      {panelButton(
        'appearance',
        t('toolbar.appearance'),
        <Icon label={t('toolbar.appearance')}>
          <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </Icon>,
        <div className="w-56 text-sm">
          <h3 className="mb-2 font-semibold text-accent">{t('toolbar.cardTemplate')}</h3>
          <div role="radiogroup" aria-label={t('toolbar.cardTemplate')} className="flex flex-col gap-1">
            {CARD_TEMPLATES.map((template) => (
              <label key={template} className="flex items-center gap-2 py-1">
                <input
                  type="radio"
                  name="card-template"
                  value={template}
                  checked={display.template === template}
                  onChange={() => setDisplay({ template })}
                  className="accent-accent"
                />
                {t(TEMPLATE_LABEL_KEYS[template])}
              </label>
            ))}
          </div>
        </div>
      )}

      <ToolLink label={t('toolbar.peopleList')} href="/app?section=persons">
        <Icon label={t('toolbar.peopleList')}>
          <circle cx="9" cy="8" r="4" />
          <path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7" />
        </Icon>
      </ToolLink>

      {panelButton(
        'settings',
        t('toolbar.displaySettings'),
        <Icon label={t('toolbar.displaySettings')}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </Icon>,
        <div className="w-64 text-sm">
          <h3 className="mb-2 font-semibold text-accent">{t('toolbar.displaySettings')}</h3>
          <div className="flex flex-col gap-1">
            {toggles.map(([key, labelKey]) => (
              <label key={key} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={display[key]}
                  onChange={(event) => setDisplay({ [key]: event.target.checked })}
                  className="accent-accent"
                />
                {t(labelKey)}
              </label>
            ))}
          </div>
        </div>
      )}

      <ToolLink label={t('toolbar.openEditor')} href="/app">
        <Icon label={t('toolbar.openEditor')}>
          <path d="M4 20h4l10-10-4-4L4 16v4z" />
          <path d="M12 4l4 4M3 21h18" />
        </Icon>
      </ToolLink>

      {/* Масштаб и экспорт — здесь же, а не на холсте и не отдельной строкой
          под панелью (владелец 19.09: «поставь две первые картинки сзади
          третьей»). Команды масштаба уходят холсту через стор. */}
      <ToolButton label={t('toolbar.zoomIn')} onClick={() => requestZoom('in')}>
        <Icon label={t('toolbar.zoomIn')}>
          <path d="M12 5v14M5 12h14" />
        </Icon>
      </ToolButton>
      <ToolButton label={t('toolbar.zoomOut')} onClick={() => requestZoom('out')}>
        <Icon label={t('toolbar.zoomOut')}>
          <path d="M5 12h14" />
        </Icon>
      </ToolButton>
      <ToolButton label={t('toolbar.zoomFit')} onClick={() => requestZoom('fit')}>
        <Icon label={t('toolbar.zoomFit')}>
          <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
        </Icon>
      </ToolButton>
      <ToolButton
        label={t('toolbar.export')}
        onClick={() => downloadGedcom(toGedcom([...people], [...relationships], treeName))}
      >
        <Icon label={t('toolbar.export')}>
          <path d="M12 3v12M7 10l5 5 5-5M4 17v3h16v-3" />
        </Icon>
      </ToolButton>

      </div>

      {/* Поиск — последним: его список найденных раскрывается по правой
          стороне экрана и не закрывает середину дерева. */}
      <div className="ml-auto w-56" data-toolbar-search>
        <PersonSearch people={people} />
      </div>
    </div>
  );
}
