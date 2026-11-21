/**
 * SearchPage — full-featured genealogy search UI
 *
 * Communicates with GET /api/search (see apps/api/src/search.js).
 * Uses an AbortController to cancel in-flight requests on every keystroke.
 */

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useReducer,
} from 'react';
import { Search, Calendar, MapPin, ArrowRight, Bookmark, LayoutGrid } from 'lucide-react';
import { useLang } from './i18n.jsx';
import { safeHref } from './safeHref.js';
import { clearSearchHistory, readSearchHistory, saveSearchHistory } from './searchHistory.js';
import { prefillFromSearch } from './searchPrefill.js';
import './SearchPage.css';

// ── Constants ─────────────────────────────────────────────────────────────────

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';
const DEFAULT_LIMIT = 20;

const CATEGORIES = [
  { id: 'all',         label: 'Все записи',                  labelDe: 'Alle Einträge',               labelEn: 'All Records' },
  { id: 'vitals',      label: 'Рождение, браки и смерть',     labelDe: 'Geburts-, Heirats-Register',  labelEn: 'Birth, Marriage & Death' },
  { id: 'census',      label: 'Перепись населения',           labelDe: 'Volkszählungen',              labelEn: 'Census Records' },
  { id: 'trees',       label: 'Генеалогические деревья',      labelDe: 'Stammbäume',                  labelEn: 'Family Trees' },
  { id: 'news',        label: 'Газеты',                       labelDe: 'Zeitungen',                   labelEn: 'Newspapers' },
  { id: 'immigration', label: 'Иммиграция',                   labelDe: 'Einwanderung',                labelEn: 'Immigration' },
  { id: 'military',    label: 'Военные записи',               labelDe: 'Militär',                     labelEn: 'Military Records' },
];

const COLLECTIONS = [
  { id: 'vitals', icon: '📜', label: 'Реестры рождений, браков и смерти', labelDe: 'Geburts- und Sterberegister', labelEn: 'Birth and death records' },
  { id: 'census', icon: '📋', label: 'Переписи', labelDe: 'Volkszählungen', labelEn: 'Census records' },
  { id: 'trees', icon: '🌳', label: 'Деревья', labelDe: 'Stammbäume', labelEn: 'Family trees' },
  { id: 'immigration', icon: '🚢', label: 'Иммиграция', labelDe: 'Einwanderung', labelEn: 'Immigration' },
  { id: 'news', icon: '📰', label: 'Газеты', labelDe: 'Zeitungen', labelEn: 'Newspapers' },
  { id: 'military', icon: '🎖️', label: 'Военные записи', labelDe: 'Militärakten', labelEn: 'Military records' },
  { id: 'vitals', icon: '⛪', label: 'Церковные книги', labelDe: 'Kirchenbücher', labelEn: 'Church books' },
  { id: 'all', icon: '🗂️', label: 'Все коллекции', labelDe: 'Alle Sammlungen', labelEn: 'All collections' },
];

const SORT_OPTIONS = [
  { value: 'relevance', label: 'По релевантности', labelDe: 'Nach Relevanz', labelEn: 'By relevance' },
  { value: 'year_asc',  label: 'По году (возр.)', labelDe: 'Jahr aufsteigend', labelEn: 'Year ascending' },
  { value: 'year_desc', label: 'По году (убыв.)', labelDe: 'Jahr absteigend', labelEn: 'Year descending' },
  { value: 'name_asc',  label: 'По имени', labelDe: 'Nach Name', labelEn: 'By name' },
];

const TYPE_ICONS = {
  vitals:      '📜',
  census:      '📋',
  trees:       '🌳',
  immigration: '🚢',
  news:        '📰',
  military:    '🎖️',
  default:     '👤',
};

const PERIOD_OPTIONS = [
  { value: 'all',  label: 'Все', labelDe: 'Alle', labelEn: 'All' },
  { value: '1500', label: '1500–1700', labelDe: '1500–1700', labelEn: '1500–1700' },
  { value: '1700', label: '1700–1850', labelDe: '1700–1850', labelEn: '1700–1850' },
  { value: '1850', label: '1850–1950', labelDe: '1850–1950', labelEn: '1850–1950' },
  { value: '1950', label: '1950+', labelDe: '1950+', labelEn: '1950+' },
];

// ── Filter state reducer ──────────────────────────────────────────────────────

const VALID_TYPES = ['all', 'vitals', 'census', 'trees', 'news', 'immigration', 'military'];
function initialTypeFromUrl() {
  try {
    const t = new URLSearchParams(window.location.search).get('type');
    return VALID_TYPES.includes(t) ? t : 'all';
  } catch (e) { return 'all'; }
}

const INITIAL_FILTERS = {
  q:          '',
  type:       initialTypeFromUrl(),
  firstName:  '',
  lastName:   '',
  birthYear:  '',
  birthPlace: '',
  deathYear:  '',
  deathPlace: '',
  fatherName: '',
  motherName: '',
  spouseName: '',
  immYear:    '',
  immPlace:   '',
  period:     'all',    // maps to yearFrom / yearTo
  exact:      false,
  sort:       'relevance',
  page:       1,
};

const PERIOD_MAP = {
  all:    { yearFrom: undefined, yearTo: undefined },
  '1500': { yearFrom: 1500,      yearTo: 1700 },
  '1700': { yearFrom: 1700,      yearTo: 1850 },
  '1850': { yearFrom: 1850,      yearTo: 1950 },
  '1950': { yearFrom: 1950,      yearTo: undefined },
};

// Fields considered part of the "advanced filters" set for the toolbar's
// active-count badge and the conditional "Очистить" button. Deliberately
// excludes q/type/sort/page — those are handled by the search bar, the
// category tabs and the results toolbar respectively, not by this filter set.
function filterReducer(state, action) {
  switch (action.type) {
    case 'SET_FIELD':
      return { ...state, [action.field]: action.value, page: 1 };
    case 'SET_PAGE':
      return { ...state, page: action.page };
    case 'RESET':
      return { ...INITIAL_FILTERS };
    case 'LOAD':
      return { ...INITIAL_FILTERS, ...action.filters, page: 1 };
    default:
      return state;
  }
}

// ── API hook ──────────────────────────────────────────────────────────────────

function useSearch(filters) {
  const [state, setState] = useState({ loading: false, data: null, error: null });
  const abortRef = useRef(null);

  const hasQuery = Boolean(
    filters && (filters.q || filters.firstName || filters.lastName ||
    filters.birthPlace || filters.deathPlace || filters.immPlace ||
    filters.fatherName || filters.motherName || filters.spouseName ||
    filters.birthYear || filters.deathYear || filters.immYear ||
    (filters.type !== 'all'))
  );

  const run = useCallback(async () => {
    if (!filters || !hasQuery) {
      setState({ loading: false, data: null, error: null });
      return;
    }

    // Cancel previous request
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();

    setState(s => ({ ...s, loading: true, error: null }));

    try {
      const period   = PERIOD_MAP[filters.period] ?? {};
      const params   = new URLSearchParams();

      const add = (key, val) => { if (val !== '' && val !== undefined && val !== null) params.set(key, val); };

      add('q',          filters.q);
      add('type',       filters.type);
      add('firstName',  filters.firstName);
      add('lastName',   filters.lastName);
      add('birthYear',  filters.birthYear);
      add('birthPlace', filters.birthPlace);
      add('deathYear',  filters.deathYear);
      add('deathPlace', filters.deathPlace);
      add('fatherName', filters.fatherName);
      add('motherName', filters.motherName);
      add('spouseName', filters.spouseName);
      add('immYear',    filters.immYear);
      add('immPlace',   filters.immPlace);
      add('yearFrom',   period.yearFrom);
      add('yearTo',     period.yearTo);
      add('exact',      filters.exact ? 'true' : undefined);
      add('sort',       filters.sort);
      add('page',       filters.page);
      add('limit',      DEFAULT_LIMIT);

      const res = await fetch(`${API_BASE}/search?${params}`, {
        credentials: 'include',
        signal: abortRef.current.signal,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }

      const data = await res.json();
      setState({ loading: false, data, error: null });

    } catch (err) {
      if (err.name === 'AbortError') return; // intentionally cancelled
      setState({ loading: false, data: null, error: err.message });
    }
  }, [filters, hasQuery]);

  useEffect(() => { run(); }, [run]);

  return { ...state, hasQuery };
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ResultCard({ result, query, t }) {
  if (result.resultType === 'tree') {
    return (
      <article className="sp__card">
        <div className="sp__card__icon">{TYPE_ICONS.trees}</div>
        <div>
          <h3 className="sp__card__name">{result.name}</h3>
          {result.description && <div className="sp__card__meta"><span className="sp__card__meta-item">{result.description}</span></div>}
          <div className="sp__card__meta"><span className="sp__card__meta-item">{t('search-owner')}: {result.owner_name}</span></div>
        </div>
        <div className="sp__card__actions">
          <button className="sp__card__btn sp__card__btn--primary">{t('search-open')}</button>
        </div>
      </article>
    );
  }
  if (result.resultType === 'archive') {
    const period = [result.year_from, result.year_to].filter(Boolean).join(' – ');
    return (
      <article className="sp__card">
        <div className="sp__card__icon">{TYPE_ICONS.news}</div>
        <div>
          <h3 className="sp__card__name">{result.title}</h3>
          <div className="sp__card__meta">
            {result.settlement && <span className="sp__card__meta-item"><MapPin size={12}/>{result.settlement}{result.region ? ', ' + result.region : ''}</span>}
            {period && <span className="sp__card__meta-item"><Calendar size={12}/>{period}</span>}
            {result.repository && <span className="sp__card__meta-item">{result.repository}</span>}
          </div>
          {result.notes && <div className="sp__card__meta"><span className="sp__card__meta-item">{result.notes}</span></div>}
        </div>
        <div className="sp__card__actions">
          {safeHref(result.url)
            ? <a className="sp__card__btn sp__card__btn--primary" href={safeHref(result.url)} target="_blank" rel="noreferrer">{t('search-open')}</a>
            : <button className="sp__card__btn sp__card__btn--primary" disabled>{t('search-no-link')}</button>}
        </div>
      </article>
    );
  }

  const fullName = [result.given_name, result.surname].filter(Boolean).join(' ');
  const icon     = TYPE_ICONS.default;

  /** Highlight query terms in a string */
  const highlight = (text) => {
    if (!query || !text) return text;
    const words = query.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return text;
    const pattern = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    const parts = text.split(pattern);
    return parts.map((p, i) =>
      pattern.test(p) ? <mark key={i}>{p}</mark> : p
    );
  };

  const tags = [
    result.birth_date && t('search-tag-birth'),
    result.death_date && t('search-tag-death'),
    result.imm_date   && t('search-tag-immigration'),
  ].filter(Boolean);

  return (
    <article className="sp__card">
      <div className="sp__card__icon">{icon}</div>

      <div>
        <h3 className="sp__card__name">{highlight(fullName) || '—'}</h3>
        <div className="sp__card__meta">
          {(result.birth_year || result.birth_date) && (
            <span className="sp__card__meta-item">
              <Calendar size={12} />
              {result.birth_year ?? result.birth_date}
              {result.death_year ? ` — ${result.death_year}` : ''}
            </span>
          )}
          {result.birth_place && (
            <span className="sp__card__meta-item">
              <MapPin size={12} />
              {highlight(result.birth_place)}
            </span>
          )}
          {result.imm_place && (
            <span className="sp__card__meta-item">
              <ArrowRight size={12} />
              {highlight(result.imm_place)}
            </span>
          )}
        </div>
        {tags.length > 0 && (
          <div className="sp__card__tags">
            {tags.map(t => <span key={t} className="sp__card__tag">{t}</span>)}
          </div>
        )}
      </div>

      <div className="sp__card__actions">
        <button className="sp__card__btn sp__card__btn--primary">{t('search-open')}</button>
        <button className="sp__card__btn sp__card__btn--secondary">
          <Bookmark size={12} /> {t('search-save')}
        </button>
      </div>
    </article>
  );
}

function Pagination({ page, pages, onPage, label }) {
  if (pages <= 1) return null;

  const items = [];
  const pushPage = (n) => items.push(
    <button
      key={n}
      className={`sp__page-btn${page === n ? ' sp__page-btn--active' : ''}`}
      onClick={() => onPage(n)}
    >{n}</button>
  );

  if (pages <= 7) {
    for (let i = 1; i <= pages; i++) pushPage(i);
  } else {
    pushPage(1);
    if (page > 3) items.push(<span key="s1" className="sp__page-btn sp__page-btn--dots">…</span>);
    for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i++) pushPage(i);
    if (page < pages - 2) items.push(<span key="s2" className="sp__page-btn sp__page-btn--dots">…</span>);
    pushPage(pages);
  }

  return <nav className="sp__pagination" aria-label={label}>{items}</nav>;
}

function SkeletonList() {
  return (
    <div className="sp__skeleton">
      {[1, 2, 3, 4, 5].map(i => <div key={i} className="sp__skeleton__row" />)}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function SearchPage() {
  const { t, lang } = useLang();
  const [filters, dispatch] = useReducer(filterReducer, INITIAL_FILTERS);
  const [searchRequest, setSearchRequest] = useState(null);
  const { loading, data, error, hasQuery } = useSearch(searchRequest);
  const [counts, setCounts] = useState(null);
  const [userId, setUserId] = useState(null);
  const [identityReady, setIdentityReady] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyAvailable, setHistoryAvailable] = useState(true);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [collectionsExpanded, setCollectionsExpanded] = useState(false);
  const [openChips, setOpenChips] = useState({});

  // Поля из адреса (пункт «Исследовать персону» на экране «Отношения»): форма заполняется, поиск идёт сразу.
  // В историю запросов такой поиск не пишется: имя человека не должно оставаться в браузере.
  useEffect(() => {
    const prefill = prefillFromSearch(window.location.search);
    if (!prefill) return;
    const request = { ...INITIAL_FILTERS, ...prefill.filters, page: 1 };
    dispatch({ type: 'LOAD', filters: request });
    setOpenChips(prefill.openChips);
    setSearchRequest(request);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/auth/me`, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (!body.user?.id) throw new Error('Missing authenticated user');
        if (!cancelled) {
          setUserId(String(body.user.id));
          setIdentityReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHistoryAvailable(false);
          setIdentityReady(true);
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    const result = readSearchHistory(storage, userId);
    setHistory(result.items);
    setHistoryAvailable(result.available);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    fetch(API_BASE + '/search/counts', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (!cancelled) setCounts(body.counts);
      })
      .catch(() => {
        if (!cancelled) setCounts(null);
      });
    return () => { cancelled = true; };
  }, []);

  function formatCount(id) {
    if (!counts || typeof counts[id] !== 'number') return '…';
    return counts[id].toLocaleString(lang === 'de' ? 'de-DE' : lang === 'en' ? 'en-US' : 'ru-RU');
  }

  const set = (field) => (value) => dispatch({ type: 'SET_FIELD', field, value });
  const handleInputChange = (field) => (event) => set(field)(event.target.value);

  function recordSearch(request) {
    if (!userId) return;
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    const saved = saveSearchHistory(storage, userId, request);
    const result = readSearchHistory(storage, userId);
    setHistory(result.items);
    setHistoryAvailable(saved && result.available);
  }

  function submitSearch(next = filters) {
    const request = { ...next, page: 1 };
    dispatch({ type: 'LOAD', filters: request });
    setSearchRequest(request);
    recordSearch(request);
  }

  function selectCategory(id) {
    const request = { ...filters, type: id, page: 1 };
    dispatch({ type: 'SET_FIELD', field: 'type', value: id });
    setSearchRequest(request);
    recordSearch(request);
  }

  function selectHistory(entry) {
    const request = { ...INITIAL_FILTERS, ...entry.params, page: 1 };
    dispatch({ type: 'LOAD', filters: request });
    setSearchRequest(request);
  }

  function clearHistory() {
    let storage;
    try { storage = window.localStorage; } catch { storage = null; }
    const cleared = clearSearchHistory(storage, userId);
    if (cleared) setHistory([]);
    else setHistoryAvailable(false);
  }

  function toggleChip(id) {
    setOpenChips((current) => ({ ...current, [id]: !current[id] }));
  }

  function changePage(page) {
    dispatch({ type: 'SET_PAGE', page });
    setSearchRequest((current) => current ? { ...current, page } : current);
    // Страница по высоте равна окну, прокручивается область содержимого, а не окно.
    const area = document.querySelector('.app-shell.no-sidebar .main .content');
    if (area) area.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function changeSort(value) {
    dispatch({ type: 'SET_FIELD', field: 'sort', value });
    setSearchRequest((current) => current ? { ...current, sort: value, page: 1 } : current);
  }

  const categoryLabel = (category) =>
    lang === 'de' ? category.labelDe : lang === 'en' ? category.labelEn : category.label;
  const collectionLabel = (collection) =>
    lang === 'de' ? collection.labelDe : lang === 'en' ? collection.labelEn : collection.label;
  const historyLabel = (entry) => [
    entry.firstName,
    entry.lastName,
    entry.birthYear,
    entry.birthPlace,
  ].filter(Boolean).join(' · ');

  return (
    <div className="sp">
      <header className="sp__hero">
        <h1 className="sp__hero-title">{t('search-page-title')}</h1>
        <p className="sp__hero-subtitle">{t('search-page-description')}</p>
      </header>

      <div className="sp__content">
        <form className="sp__search-panel sp__reference-panel" onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
          <div className="sp__reference-fields">
            <label className="sp__reference-field">
              <span>{t('search-name-first')}</span>
              <input className="sp__input" maxLength={100} value={filters.firstName} onChange={handleInputChange('firstName')} />
            </label>
            <label className="sp__reference-field">
              <span>{t('search-name-last')}</span>
              <input className="sp__input" maxLength={100} value={filters.lastName} onChange={handleInputChange('lastName')} />
            </label>
            <label className="sp__reference-field">
              <span>{t('search-birth-year')}</span>
              <input className="sp__input" type="number" min={1400} max={2100} value={filters.birthYear} onChange={handleInputChange('birthYear')} />
            </label>
            <label className="sp__reference-field">
              <span>{t('search-birth-place')}</span>
              <input className="sp__input" maxLength={200} value={filters.birthPlace} onChange={handleInputChange('birthPlace')} />
            </label>
          </div>

          <div className="sp__reference-chips" aria-label={t('search-related-filters')}>
            {[
              ['father', 'search-father', 'fatherName'],
              ['mother', 'search-mother', 'motherName'],
              ['spouse', 'search-spouse', 'spouseName'],
              ['death', 'search-death', 'deathYear'],
            ].map(([id, label, field]) => (
              <button
                key={id}
                type="button"
                className={`sp__chip${openChips[id] || filters[field] ? ' sp__chip--active' : ''}`}
                aria-expanded={Boolean(openChips[id])}
                onClick={() => toggleChip(id)}
              >{t(label)}</button>
            ))}
            <button
              type="button"
              className={`sp__chip sp__chip--more${filtersExpanded ? ' sp__chip--active' : ''}`}
              aria-expanded={filtersExpanded}
              aria-controls="sp-more-filters"
              onClick={() => setFiltersExpanded((open) => !open)}
            >{t('search-more')}</button>
          </div>

          {openChips.father && (
            <label className="sp__reference-field sp__relative-field">
              <span>{t('search-father-name')}</span>
              <input className="sp__input" maxLength={100} value={filters.fatherName} onChange={handleInputChange('fatherName')} />
            </label>
          )}
          {openChips.mother && (
            <label className="sp__reference-field sp__relative-field">
              <span>{t('search-mother-name')}</span>
              <input className="sp__input" maxLength={100} value={filters.motherName} onChange={handleInputChange('motherName')} />
            </label>
          )}
          {openChips.spouse && (
            <label className="sp__reference-field sp__relative-field">
              <span>{t('search-spouse-name')}</span>
              <input className="sp__input" maxLength={100} value={filters.spouseName} onChange={handleInputChange('spouseName')} />
            </label>
          )}
          {openChips.death && (
            <div className="sp__reference-fields sp__reference-fields--death">
              <label className="sp__reference-field">
                <span>{t('search-death-year')}</span>
                <input className="sp__input" type="number" min={1400} max={2100} value={filters.deathYear} onChange={handleInputChange('deathYear')} />
              </label>
              <label className="sp__reference-field">
                <span>{t('search-death-place')}</span>
                <input className="sp__input" maxLength={200} value={filters.deathPlace} onChange={handleInputChange('deathPlace')} />
              </label>
            </div>
          )}

          {filtersExpanded && (
            <div id="sp-more-filters" className="sp__more-filters" role="region" aria-label={t('search-more')}>
              <label className="sp__reference-field">
                <span>{t('search-immigration-year')}</span>
                <input className="sp__input" type="number" min={1400} max={2100} value={filters.immYear} onChange={handleInputChange('immYear')} />
              </label>
              <label className="sp__reference-field">
                <span>{t('search-immigration-place')}</span>
                <input className="sp__input" maxLength={200} value={filters.immPlace} onChange={handleInputChange('immPlace')} />
              </label>
              <label className="sp__reference-field">
                <span>{t('search-period')}</span>
                <select className="sp__input" value={filters.period} onChange={(event) => set('period')(event.target.value)}>
                  {PERIOD_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {lang === 'de' ? option.labelDe : lang === 'en' ? option.labelEn : option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sp__exact-option">
                <input type="checkbox" checked={filters.exact} onChange={(event) => set('exact')(event.target.checked)} />
                {t('search-exact')}
              </label>
            </div>
          )}

          <button className="sp__searchbar__btn sp__reference-submit" type="submit">
            <Search size={14} aria-hidden="true" />
            {t('search-submit')}
          </button>

          {identityReady && (
            <section className="sp__recent" aria-label={t('search-recent-title')}>
              <div className="sp__recent-heading">
                <h2>{t('search-recent-title')}</h2>
                {userId && history.length > 0 && (
                  <button type="button" className="sp__recent-clear" onClick={clearHistory}>
                    {t('search-recent-clear')}
                  </button>
                )}
              </div>
              {!historyAvailable && <p className="sp__history-notice" role="status">{t('search-history-unavailable')}</p>}
              {userId && history.length > 0 ? (
                <div className="sp__recent-list">
                  {history.map((entry, index) => (
                    <button key={`${historyLabel(entry.params)}-${index}`} type="button" className="sp__recent-item" onClick={() => selectHistory(entry)}>
                      <span>{historyLabel(entry.params) || t('search-recent-empty-query')}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : historyAvailable ? <p className="sp__history-notice">{t('search-recent-empty')}</p> : null}
              {userId && <p className="sp__history-notice">{t('search-history-local')}</p>}
            </section>
          )}

          <section className="sp__external" aria-label={t('search-external-title')}>
            <h2>{t('search-external-title')}</h2>
            <p>{t('search-external-notice')}</p>
            <div className="sp__external-links">
              <a href="https://www.familysearch.org/" target="_blank" rel="noopener noreferrer">{t('search-external-familysearch')}</a>
              <a href="https://www.myheritage.com/" target="_blank" rel="noopener noreferrer">{t('search-external-myheritage')}</a>
              <a href="https://familio.org/" target="_blank" rel="noopener noreferrer">{t('search-external-familio')}</a>
            </div>
          </section>
        </form>

        <nav className="sp__tabs" aria-label={t('search-categories')}>
          <ul className="sp__tabs__list">
            {CATEGORIES.map((category) => (
              <li key={category.id} className="sp__tabs__item">
                <button
                  className={`sp__tabs__btn${filters.type === category.id ? ' sp__tabs__btn--active' : ''}`}
                  onClick={() => selectCategory(category.id)}
                  type="button"
                >
                  {categoryLabel(category)}
                  <span className="sp__tabs__count">{formatCount(category.id)}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sp__toolbar-bar">
          <button type="button" className="sp__filters-toggle" aria-expanded={collectionsExpanded} aria-controls="sp-collections-panel" onClick={() => setCollectionsExpanded((open) => !open)}>
            <LayoutGrid size={14} />
            {t('search-collections')}
          </button>
        </div>

        {collectionsExpanded && (
          <div id="sp-collections-panel" className="sp__collections-panel" role="region" aria-label={t('search-collections')}>
            <p className="sp__collections__title">{t('search-popular-collections')}</p>
            <div className="sp__collections__grid">
              {COLLECTIONS.map((collection, index) => (
                <button key={index} className="sp__coll-card" onClick={() => selectCategory(collection.id)} type="button">
                  <div className="sp__coll-card__icon">{collection.icon}</div>
                  <div className="sp__coll-card__name">{collectionLabel(collection)}</div>
                  <div className="sp__coll-card__count">{formatCount(collection.id)}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        <section className="sp__results-area" aria-label={t('search-results')}>
          {!loading && !error && !hasQuery && (
            <div className="sp__state">
              <div className="sp__state__icon">🔍</div>
              <h3>{t('search-idle-title')}</h3>
              <p>{t('search-idle-description')}</p>
            </div>
          )}
          {loading && <SkeletonList />}
          {error && (
            <div className="sp__state" role="alert">
              <div className="sp__state__icon">⚠️</div>
              <h3>{t('search-error-title')}</h3>
              <p>{error}</p>
            </div>
          )}
          {!loading && data && (
            <>
              <div className="sp__toolbar">
                <p className="sp__toolbar__count">{t('search-result-count').replace('{count}', data.total.toLocaleString())}</p>
                <div className="sp__toolbar__sort">
                  <label htmlFor="sort-select">{t('search-sort')}</label>
                  <select id="sort-select" value={searchRequest?.sort ?? filters.sort} onChange={(event) => changeSort(event.target.value)}>
                    {SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {lang === 'de' ? option.labelDe : lang === 'en' ? option.labelEn : option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {data.results.length === 0 ? (
                <div className="sp__state">
                  <div className="sp__state__icon">🔍</div>
                  <h3>{t('search-empty-title')}</h3>
                  <p>{t('search-empty-description')}</p>
                </div>
              ) : (
                <>
                  {data.results.map((result) => (
                    <ResultCard key={result.id} result={result} query={searchRequest?.q || searchRequest?.firstName || ''} t={t} />
                  ))}
                  <Pagination page={data.page} pages={data.pages} onPage={changePage} label={t('search-pages')} />
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
