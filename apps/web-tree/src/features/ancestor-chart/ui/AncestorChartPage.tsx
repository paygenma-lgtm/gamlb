import { useId, useMemo, useState } from 'react';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import { displayName } from '@/features/person-list/model/ordering';
import type { AncestorLineage, AncestorSlot } from '../model/ancestorLayout';
import { ANCESTOR_METRICS, calculateAncestorLayout, DEFAULT_ANCESTOR_DEPTH } from '../model/ancestorLayout';

interface Props {
  readonly people: readonly Person[];
  readonly relationships: readonly Relationship[];
  /** Чьи предки показаны. Пусто — схема просит выбрать человека. */
  readonly rootId: string | null;
  /** Выделенный человек: под него открыта боковая панель. */
  readonly selectedPersonId: string | null;
  readonly onSelect: (personId: string) => void;
  /** Сделать человека корнем схемы: его предки веером. */
  readonly onReroot: (personId: string) => void;
  readonly onClose: () => void;
}

/**
 * Цвета ветвей — по образцу владельца от 19.09: пастельные заливки с рамкой
 * в тон, текст тёмный. Выбранный человек — белая карточка с золотой рамкой.
 */
const LINEAGE_STYLE: Record<AncestorLineage, { fill: string; border: string }> = {
  self: { fill: '#ffffff', border: '#d9a441' },
  ff: { fill: '#cdeefc', border: '#7cc7e8' },
  fm: { fill: '#d9f0bb', border: '#9dcb6a' },
  mf: { fill: '#fbd9de', border: '#ee9daa' },
  mm: { fill: '#fdebbb', border: '#e6c46a' }
};

/** Цвет линий — серый, как на образце; на тёмном фоне чуть светлее. */
const LINE_COLOR = 'rgba(200, 212, 224, 0.55)';

const SEX_MARK: Record<Person['sex'], string> = { male: '♂', female: '♀', unknown: '' };

/** Годы жизни: «1911 – 1971»; у живого — только рождение. */
function years(person: Person): string {
  return [person.birthDate, person.deathDate].filter(Boolean).join(' – ');
}

function AncestorCard({
  slot,
  selected,
  onSelect,
  onExpand,
  onCollapse
}: {
  slot: AncestorSlot;
  selected: boolean;
  onSelect: (personId: string) => void;
  onExpand: (personId: string) => void;
  onCollapse: (personId: string) => void;
}) {
  const { person } = slot;
  const name = displayName(person);
  const avatar = documentThumbnailUrl(person.treeId, person.avatarDocumentId);
  const style = LINEAGE_STYLE[slot.lineage];
  const { cardWidth, cardHeight } = ANCESTOR_METRICS;

  return (
    <div
      className="absolute"
      style={{ left: slot.x, top: slot.y, width: cardWidth, height: cardHeight }}
    >
      <button
        type="button"
        onClick={() => onSelect(person.id)}
        aria-pressed={selected}
        aria-label={`${name}, поколение ${slot.generation}`}
        className="flex h-full w-full items-center gap-3 rounded-full border-2 pl-2 pr-4 text-left text-[#10202e] shadow-md transition hover:brightness-105"
        style={{
          background: style.fill,
          borderColor: selected ? '#d9a441' : style.border,
          boxShadow: selected ? '0 0 0 3px rgba(217,164,65,.35)' : undefined
        }}
      >
        <span
          aria-hidden="true"
          className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/80 bg-white/60 text-sm text-[#54687d]"
        >
          {avatar ? (
            <img
              src={avatar}
              alt=""
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover"
              style={{
                objectPosition: `${person.avatar.offsetX}% ${person.avatar.offsetY}%`,
                transform: `scale(${person.avatar.scale / 100})`
              }}
            />
          ) : person.privacyMasked ? (
            // Скрытый живой — силуэт без пола, как на карточке.
            <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="opacity-50">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
            </svg>
          ) : (
            initialsOf(name) || '?'
          )}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="line-clamp-2 text-[13px] font-semibold">
            {name}
            <span className="ml-1 font-normal text-[#54687d]">
              №{person.number} {SEX_MARK[person.sex]}
            </span>
          </span>
          {years(person) ? <span className="block truncate text-[11px] text-[#3c4f62]">{years(person)}</span> : null}
        </span>
      </button>

      {slot.hasHiddenParents ? (
        <button
          type="button"
          onClick={() => onExpand(person.id)}
          aria-label={`Показать предков: ${name}`}
          title="Показать предков дальше"
          className="absolute -right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 translate-x-full items-center justify-center rounded-full border border-white/30 bg-ink text-sm text-white/80 shadow hover:border-accent hover:text-accent"
        >
          ›
        </button>
      ) : null}

      {/* «‹» сворачивает показанных предков (решение владельца 03.10): та же
          кнопка, на том же месте, что «›», — на карточке всегда одна из двух. */}
      {slot.hasShownParents ? (
        <button
          type="button"
          onClick={() => onCollapse(person.id)}
          aria-label={`Свернуть предков: ${name}`}
          title="Свернуть предков"
          className="absolute -right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 translate-x-full items-center justify-center rounded-full border border-white/30 bg-ink text-sm text-white/80 shadow hover:border-accent hover:text-accent"
        >
          ‹
        </button>
      ) : null}
    </div>
  );
}

/**
 * «Схема предков» — третий вид экрана древа.
 *
 * Выбранный человек слева, предки веером вправо: отец над матерью в каждом
 * поколении, цвет карточки по ветви второго поколения. По образцу владельца
 * от 19.09. Линии — серые скобки от правого края ребёнка к левому краю
 * родителя. Холст прокручивается в обе стороны — масштаба здесь нет: карточки
 * одного размера, а глубина ограничена и раскрывается по кнопке «›».
 */
export function AncestorChartPage({
  people,
  relationships,
  rootId,
  selectedPersonId,
  onSelect,
  onReroot,
  onClose
}: Props) {
  const titleId = useId();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set<string>());

  const layout = useMemo(
    () =>
      calculateAncestorLayout(people, relationships, rootId, DEFAULT_ANCESTOR_DEPTH, expanded, ANCESTOR_METRICS, collapsed),
    [collapsed, expanded, people, relationships, rootId]
  );
  const byId = useMemo(() => new Map(layout.slots.map((slot) => [slot.person.id, slot])), [layout]);
  const root = rootId === null ? undefined : people.find((person) => person.id === rootId);

  /**
   * Кнопка «›»: свёрнутую ветвь — развернуть как была, иначе раскрыть ветвь
   * этого человека ещё на глубину по умолчанию.
   */
  const expand = (personId: string) => {
    if (collapsed.has(personId)) {
      setCollapsed((current) => {
        const next = new Set(current);
        next.delete(personId);
        return next;
      });
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      next.add(personId);
      return next;
    });
  };

  /** Кнопка «‹»: свернуть предков этого человека. */
  const collapse = (personId: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      next.add(personId);
      return next;
    });

  const { cardWidth, cardHeight, columnGap } = ANCESTOR_METRICS;
  // Запас по краям: кнопка «›» выступает за правый край последнего столбца.
  const padding = 24;

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-0 flex-col bg-ink text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-white/20 px-3 py-1.5 text-sm hover:border-accent"
        >
          ← Назад к древу
        </button>
        <h2 id={titleId} className="text-lg font-semibold">
          Схема предков{root ? `: ${displayName(root)}` : ''}
        </h2>
        {selectedPersonId && selectedPersonId !== rootId ? (
          <button
            type="button"
            onClick={() => onReroot(selectedPersonId)}
            className="rounded-lg border border-accent/60 px-3 py-1.5 text-sm text-accent hover:bg-accent/10"
          >
            Предки выбранного
          </button>
        ) : null}
        <span className="text-sm text-white/50">
          {layout.slots.length > 0 ? `${layout.slots.length} человек, ${maxGeneration(layout.slots)} поколений` : ''}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {root ? (
          <div
            className="relative"
            style={{
              width: layout.width + padding * 2 + 32,
              height: layout.height + padding * 2,
              margin: padding
            }}
          >
            <svg
              aria-hidden="true"
              className="absolute left-0 top-0"
              width={layout.width + 32}
              height={layout.height}
              style={{ left: padding, top: padding }}
            >
              {layout.slots.map((slot) => {
                if (slot.childId === null) return null;
                const child = byId.get(slot.childId);
                if (!child) return null;
                // От правого края ребёнка до середины просвета, вверх/вниз до
                // высоты родителя, затем к его левому краю — скобка, как на образце.
                const x0 = child.x + cardWidth;
                const y0 = child.y + cardHeight / 2;
                const x1 = slot.x;
                const y1 = slot.y + cardHeight / 2;
                const xm = x0 + columnGap / 2;
                return (
                  <path
                    key={`${slot.childId}-${slot.person.id}`}
                    d={`M${x0} ${y0} H${xm} V${y1} H${x1}`}
                    fill="none"
                    stroke={LINE_COLOR}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}
            </svg>
            <div className="absolute" style={{ left: padding, top: padding }}>
              {layout.slots.map((slot) => (
                <AncestorCard
                  key={slot.person.id}
                  slot={slot}
                  selected={slot.person.id === selectedPersonId}
                  onSelect={onSelect}
                  onExpand={expand}
                  onCollapse={collapse}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="p-6 text-white/60">Выберите человека на дереве или в списке — здесь появятся его предки.</p>
        )}
      </div>
    </section>
  );
}

function maxGeneration(slots: readonly AncestorSlot[]): number {
  return slots.reduce((max, slot) => Math.max(max, slot.generation), 0) + 1;
}
