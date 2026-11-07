import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { shownName } from '@/entities/person/model/mappers';
import { documentThumbnailUrl, initialsOf } from '@/shared/lib/safe';
import { useLang } from '@/shared/i18n/useLang';
import { orderedPeople } from '@/features/person-list/model/ordering';
import { analyzeRelation, buildRelationEdges, halfSiblingSide, parentsByChild, relationReach, sharedSecondParent } from '../model/relationPath';
import { fillTemplate, marriageWord, peersWord, relationWord, relationWordInline } from '../model/relationWords';
import { layoutRelationDiagram } from '../model/diagramLayout';
import { buildDiagramSvg, diagramSize } from '../model/diagramSvg';
import type { CardView } from '../model/diagramSvg';
import { downloadPng, downloadSvg, inlineThumbnails, printSvg } from '../lib/exportDiagram';
import { researchHref } from '../model/researchLink';
import { DiagramView } from './DiagramView';
import type { CardEntry } from './DiagramView';

interface Props {
  readonly people: readonly Person[];
  readonly relationships: readonly Relationship[];
  /** Главное лицо дерева: «Человек 1» по умолчанию, если никто не выбран. */
  readonly rootId: string | null;
  /** Выбранный на дереве человек: «Человек 1» по умолчанию. */
  readonly selectedPersonId: string | null;
  /** Щелчок по карточке на схеме: показать человека на дереве. */
  readonly onOpenPerson: (personId: string) => void;
  /** Меню карточки «Посмотреть его дерево»: холст с человеком в центре. */
  readonly onOpenTree: (personId: string) => void;
  /** Меню карточки «Посмотреть профиль»: панель человека. */
  readonly onOpenProfile: (personId: string) => void;
  readonly onClose: () => void;
}

type Detail = 'basic' | 'extended';

const BUTTON =
  'rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-1.5 text-sm disabled:opacity-45 disabled:cursor-default';

const ICON_BUTTON =
  'flex h-9 w-9 items-center justify-center rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] disabled:opacity-45 disabled:cursor-default';

function lifeYears(person: Person): string {
  return [person.birthDate, person.deathDate].filter(Boolean).join(' – ');
}

function Avatar({ person, name }: { person: Person; name: string }) {
  const src = documentThumbnailUrl(person.treeId, person.avatarDocumentId);
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/10 text-xs text-[#cfe0ec]"
    >
      {src && !person.privacyMasked ? (
        <img
          src={src}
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
        <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="opacity-50">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
        </svg>
      ) : (
        initialsOf(name) || '?'
      )}
    </span>
  );
}

interface PickerProps {
  readonly caption: string;
  readonly person: Person | null;
  readonly people: readonly Person[];
  readonly nameOf: (person: Person) => string;
  readonly onPick: (personId: string) => void;
}

/** Выбор человека: кнопка с фото и именем, под ней список с поиском по имени. */
function PersonPicker({ caption, person, people, nameOf, onPick }: PickerProps) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const found = useMemo(() => (open ? orderedPeople(people, [], 'alpha', query) : []), [open, people, query]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="relative min-w-0 flex-1 basis-64">
      <span className="mb-1 block text-xs uppercase tracking-wide text-white/50">{caption}</span>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className="flex w-full items-center gap-3 rounded-lg border border-white/[.16] bg-white/[.06] px-3 py-2 text-left text-[#cfe0ec]"
      >
        {person ? (
          <>
            <Avatar person={person} name={nameOf(person)} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-white">{nameOf(person)}</span>
              {lifeYears(person) ? <span className="block truncate text-xs text-white/50">{lifeYears(person)}</span> : null}
            </span>
          </>
        ) : (
          <span className="flex-1 text-white/60">{t('rel.pick')}</span>
        )}
        <span aria-hidden="true" className="text-white/50">
          ▾
        </span>
      </button>

      {open ? (
        <>
          <button type="button" aria-label={t('rel.closePicker')} onClick={close} className="fixed inset-0 z-10 cursor-default" />
          <div className="absolute left-0 right-0 z-20 mt-1 rounded-lg border border-white/[.16] bg-[#16293e] p-2 shadow-xl">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('rel.search')}
              aria-label={t('rel.search')}
              className="mb-2 w-full rounded-md border border-white/[.16] bg-white/[.06] px-3 py-1.5 text-sm text-white placeholder:text-white/40"
            />
            <ul id={listId} role="listbox" aria-label={caption} className="max-h-72 overflow-y-auto">
              {found.slice(0, 200).map((candidate) => (
                <li key={candidate.id} role="option" aria-selected={candidate.id === person?.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(candidate.id);
                      close();
                    }}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-[#cfe0ec] hover:bg-white/10"
                  >
                    <Avatar person={candidate} name={nameOf(candidate)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-white">{nameOf(candidate)}</span>
                      {lifeYears(candidate) ? (
                        <span className="block truncate text-xs text-white/50">{lifeYears(candidate)}</span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
              {found.length === 0 ? <li className="px-2 py-2 text-sm text-white/50">{t('rel.noMatches')}</li> : null}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}

/**
 * «Отношения» — вид экрана древа: выбор двух людей, слово родства и схема
 * цепочки между ними. Считается по уже загруженным людям и связям, ничего не
 * пишет на сервер. Схему можно скачать (PNG) и напечатать.
 */
export function RelationshipsPage({ people, relationships, rootId, selectedPersonId, onOpenPerson, onOpenTree, onOpenProfile, onClose }: Props) {
  const { lang, t } = useLang();
  const titleId = useId();
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);

  // Человек 1 — выбранный на дереве, иначе главное лицо; человек 2 выбирают сами.
  const [fromId, setFromId] = useState<string | null>(() =>
    selectedPersonId && peopleById.has(selectedPersonId) ? selectedPersonId : rootId
  );
  // Вид открывают из меню при загрузке страницы: люди ещё не пришли, и выбранного с главным лицом пока нет.
  // Как только они появятся, «Человек 1» подставляется один раз; выбранного вручную не трогаем.
  const autoFilled = useRef(fromId !== null);
  useEffect(() => {
    if (autoFilled.current) return;
    const initial = selectedPersonId && peopleById.has(selectedPersonId) ? selectedPersonId : rootId && peopleById.has(rootId) ? rootId : null;
    if (!initial) return;
    autoFilled.current = true;
    setFromId(initial);
  }, [selectedPersonId, rootId, peopleById]);
  const [toId, setToId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail>('basic');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const nameOf = (person: Person): string => shownName(person, { noName: t('card.noName'), hidden: t('card.hidden') });
  const from = fromId ? (peopleById.get(fromId) ?? null) : null;
  const to = toId ? (peopleById.get(toId) ?? null) : null;

  // Обход считается один раз на смену первого человека и связей: смена второго его не повторяет.
  const edges = useMemo(() => buildRelationEdges(relationships), [relationships]);
  const reach = useMemo(() => (from ? relationReach(edges, from.id) : null), [edges, from]);
  const outcome = useMemo(
    () => (from && to && reach ? analyzeRelation(peopleById, relationships, reach, from.id, to.id) : null),
    [from, peopleById, reach, relationships, to]
  );

  const parentsMap = useMemo(() => parentsByChild(relationships), [relationships]);
  const layout = useMemo(
    () =>
      outcome && outcome.status === 'found'
        ? layoutRelationDiagram({
            nodes: outcome.nodes,
            kinds: outcome.kinds,
            blood: outcome.blood,
            otherParentId: outcome.otherParentId,
            otherParentOf: (ancestorId, leftChildId, rightChildId) =>
              sharedSecondParent(parentsMap, (id) => peopleById.has(id), ancestorId, leftChildId, rightChildId),
            halfSideOf: (ancestorId, leftChildId, rightChildId) =>
              halfSiblingSide(parentsMap, leftChildId, rightChildId, ancestorId, peopleById.get(ancestorId)?.sex ?? null),
            sexOf: (id) => peopleById.get(id)?.sex ?? null
          })
        : null,
    [outcome, parentsMap, peopleById]
  );

  const cardOf = (id: string): CardView => {
    const person = peopleById.get(id);
    if (!person) return { name: '—', years: '', masked: false, crop: { offsetX: 50, offsetY: 50, scale: 100 } };
    const name = nameOf(person);
    const href = person.privacyMasked ? undefined : documentThumbnailUrl(person.treeId, person.avatarDocumentId);
    return {
      name,
      years: person.privacyMasked ? '' : lifeYears(person),
      masked: person.privacyMasked === true,
      crop: person.avatar,
      ...(href ? { avatarHref: href } : {})
    };
  };

  const entryOf = (id: string): CardEntry => {
    const person = peopleById.get(id);
    if (!person) return { name: '—', masked: true, researchHref: null };
    return {
      name: nameOf(person),
      masked: person.privacyMasked === true,
      researchHref: researchHref(person, peopleById, relationships)
    };
  };

  // Путь через брак без точного слова: «Родственник по браку: N шагов» (N — шагов в найденном пути).
  const viaMarriage = outcome && outcome.status === 'found' && outcome.key === 'rel-relative' && outcome.kinds.includes('spouse');
  const headlineWord =
    outcome && outcome.status === 'found'
      ? viaMarriage
        ? marriageWord(lang, outcome.kinds.length).replace(': ', ', ').replace(/^./, (c) => (lang === 'de' ? c : c.toLowerCase()))
        : relationWordInline(lang, outcome.key)
      : '';
  const headline =
    from && to && outcome && outcome.status === 'found'
      ? fillTemplate(t('rel.headline'), { a: nameOf(from), b: nameOf(to), word: headlineWord }) +
        (outcome.side ? ` ${t(outcome.side === 'paternal' ? 'rel.side.paternal' : 'rel.side.maternal')}` : '')
      : null;

  const labelOf = (key: string): string => relationWordInline(lang, key);
  const peersOf = (degree: number): string => peersWord(lang, degree);
  const wordLine =
    outcome && outcome.status === 'found'
      ? (viaMarriage ? marriageWord(lang, outcome.kinds.length) : relationWord(lang, outcome.key)) +
        (outcome.side ? ` ${t(outcome.side === 'paternal' ? 'rel.side.paternal' : 'rel.side.maternal')}` : '')
      : undefined;
  const screenSvg = useMemo(
    () => (layout ? buildDiagramSvg(layout, cardOf, labelOf, { keepSize: layout.width > 1000 }, peersOf) : ''),
    [layout, lang, peopleById, t]
  );

  const swap = () => {
    autoFilled.current = true;
    setFromId(toId);
    setToId(fromId);
    setNotice(null);
  };

  /** Картинка для файла и печати: с заголовком и фото в data-URI. */
  const buildExportSvg = async (): Promise<{ svg: string; width: number; height: number } | null> => {
    if (!layout || !headline) return null;
    const hrefs = layout.nodes.flatMap((node) => {
      const href = cardOf(node.id).avatarHref;
      return href ? [href] : [];
    });
    const uris = await inlineThumbnails(hrefs);
    // Фото, которое не прочиталось, в файле и печати не загрузить: вместо пустого кольца — кружок с человечком.
    const exportCard = (id: string): CardView => {
      const { avatarHref, ...rest } = cardOf(id);
      return avatarHref && uris.has(avatarHref) ? { ...rest, avatarHref } : rest;
    };
    const svg = buildDiagramSvg(layout, exportCard, labelOf, { title: headline, resolveHref: (href) => uris.get(href) ?? href }, peersOf);
    return { svg, ...diagramSize(layout, true) };
  };

  const onDownload = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const built = await buildExportSvg();
      if (!built) return;
      const ok = await downloadPng(built.svg, built.width, built.height, 'gamlb-relationship');
      if (!ok) {
        downloadSvg(built.svg, 'gamlb-relationship');
        setNotice(t('rel.pngTooLarge'));
      }
    } finally {
      setBusy(false);
    }
  };

  const onPrint = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const built = await buildExportSvg();
      if (built && headline) printSvg(built.svg, headline);
    } finally {
      setBusy(false);
    }
  };

  /** Карточку на схеме открывают щелчком или клавишами Enter и пробел (карточка — кнопка для Tab). */
  const openCardOf = (target: EventTarget | null) => {
    const card = (target as Element | null)?.closest('[data-person-card]');
    if (!card || !layout) return;
    const node = layout.nodes[Number(card.getAttribute('data-person-card'))];
    if (node) onOpenPerson(node.id);
  };
  const onDiagramClick = (event: React.MouseEvent<HTMLDivElement>) => openCardOf(event.target);
  const onDiagramKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openCardOf(event.target);
  };

  const found = outcome && outcome.status === 'found' ? outcome : null;
  const message =
    !from || !to
      ? t('rel.chooseBoth')
      : outcome?.status === 'same'
        ? t('rel.same')
        : outcome?.status === 'none'
          ? t('rel.none')
          : outcome?.status === 'missing'
            ? t('rel.missing')
            : null;

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-0 flex-col bg-ink text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <button type="button" onClick={onClose} className={BUTTON}>
          {t('rel.close')}
        </button>
        <h2 id={titleId} className="text-lg font-semibold">
          {t('rel.title')}
        </h2>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
        <div className="flex flex-wrap items-end gap-3">
          <PersonPicker caption={t('rel.person1')} person={from} people={people} nameOf={nameOf} onPick={(id) => {
              autoFilled.current = true;
              setFromId(id);
            }} />
          <button
            type="button"
            onClick={swap}
            disabled={!fromId && !toId}
            aria-label={t('rel.swap')}
            title={t('rel.swap')}
            className={`${BUTTON} h-[52px] px-4 text-lg`}
          >
            ⇄
          </button>
          <PersonPicker caption={t('rel.person2')} person={to} people={people} nameOf={nameOf} onPick={(id) => setToId(id)} />
        </div>

        {!found ? (
          <p className="mt-6 text-white/60" aria-live="polite">
            {message}
          </p>
        ) : null}

        {found && layout && from && to ? (
          <>
            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              {/* Как на образце: «Родство X и Y:» и ниже слово родства. Полная фраза для файла — в `headline`. */}
              <h3 className="min-w-0" aria-live="polite">
                <span className="block text-sm text-white/60">{fillTemplate(t('rel.kinship'), { a: nameOf(to), b: nameOf(from) })}</span>
                <span className="block text-base font-semibold text-white">{wordLine}</span>
              </h3>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-white/60">
                  {t('rel.detailsLabel')}
                  <select
                    value={detail}
                    onChange={(event) => setDetail(event.target.value === 'extended' ? 'extended' : 'basic')}
                    aria-label={t('rel.details')}
                    className="rounded-md border border-white/[.16] bg-[#16293e] px-2 py-1 text-sm font-semibold text-white"
                  >
                    <option value="basic">{t('rel.basic')}</option>
                    <option value="extended">{t('rel.extended')}</option>
                  </select>
                </label>
                <span aria-hidden="true" className="h-6 w-px bg-white/15" />
                <button type="button" onClick={() => void onDownload()} disabled={busy} aria-label={t('rel.download')} title={t('rel.download')} className={ICON_BUTTON}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
                  </svg>
                </button>
                <button type="button" onClick={() => void onPrint()} disabled={busy} aria-label={t('rel.print')} title={t('rel.print')} className={ICON_BUTTON}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 9V3h10v6M7 18H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z" />
                  </svg>
                </button>
              </div>
            </div>
            {notice ? <p className="mt-2 text-sm text-[#e8c778]">{notice}</p> : null}

            <DiagramView
              layout={layout}
              svg={screenSvg}
              entryOf={entryOf}
              onClickCard={onDiagramClick}
              onKeyCard={onDiagramKey}
              onOpenTree={onOpenTree}
              onOpenProfile={onOpenProfile}
            />

            {detail === 'extended' ? (
              <dl className="mt-6 grid max-w-2xl grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 text-sm">
                {from && to ? (
                  <>
                    <dt className="text-white/60">{nameOf(to)}</dt>
                    <dd className="text-right font-semibold">{viaMarriage ? marriageWord(lang, found.kinds.length) : relationWordInline(lang, found.key)}</dd>
                    <dt className="text-white/60">{nameOf(from)}</dt>
                    <dd className="text-right font-semibold">{relationWordInline(lang, found.reverseKey)}</dd>
                  </>
                ) : null}
                <dt className="text-white/60">{t('rel.d.steps')}</dt>
                <dd className="text-right font-semibold">{found.kinds.length}</dd>
                {found.blood ? (
                  <>
                    {found.blood.up >= 1 && found.blood.down >= 1 && peopleById.get(found.nodes[found.blood.up] ?? '') ? (
                      <>
                        <dt className="text-white/60">{t('rel.d.ancestor')}</dt>
                        <dd className="text-right font-semibold">
                          {nameOf(peopleById.get(found.nodes[found.blood.up] as string) as Person)}
                        </dd>
                      </>
                    ) : null}
                    <dt className="text-white/60">{t('rel.d.up')}</dt>
                    <dd className="text-right font-semibold">{found.blood.up}</dd>
                    <dt className="text-white/60">{t('rel.d.down')}</dt>
                    <dd className="text-right font-semibold">{found.blood.down}</dd>
                    <dt className="text-white/60">{t('rel.d.degree')}</dt>
                    <dd className="text-right font-semibold">{found.blood.up + found.blood.down}</dd>
                    {Math.min(found.blood.up, found.blood.down) >= 2 ? (
                      <>
                        <dt className="text-white/60">{t('rel.d.cousin')}</dt>
                        <dd className="text-right font-semibold">{Math.min(found.blood.up, found.blood.down) - 1}</dd>
                      </>
                    ) : null}
                  </>
                ) : (
                  <div className="col-span-2">
                    <dd className="text-white/60">{t('rel.d.viaMarriage')}</dd>
                  </div>
                )}
              </dl>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
