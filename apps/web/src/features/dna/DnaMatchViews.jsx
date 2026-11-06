// Страницы ДНК-совпадений: выбор человека, обзор, список карточек со страницами и отдельная страница совпадения.
// Данные берутся постранично с сервера (limit/offset), для одного выбранного набора за раз.
import React, { useState, useEffect, useRef } from 'react';
import { User, Trash2, ChevronDown, Dna } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { Button, EmptyState } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import CompareResult from './DnaCompareResult.jsx';
import { RELATION_GROUPS, matchGroup, compareVerdict } from './dnaModel.js';
import { PAGE_SIZES, pageCount, pageRange, pageWindow, overviewGroups, matchesPath, treeSentenceKey } from './dnaMatchModel.js';

const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (all, key) => (values[key] === undefined ? all : values[key]));
export const ownerName = p => [p && p.given_name, p && p.surname].filter(Boolean).join(' ');
const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

// Родство в карточке: по дереву, если человек из своего дерева, иначе оценка по ДНК, иначе запись пользователя.
export function matchRelationText(m, t) {
  if (m.in_my_tree && m.relation_word_key) return t(m.relation_word_key);
  if (m.estimated_relationship) return m.estimated_relationship;
  if (m.relationship_key) return t(m.relationship_key);
  return '—';
}

function errorText(t, error) {
  const key = 'dna-error-' + (error && error.message);
  return t(key) === key ? t('dna-error-generic') : t(key);
}

// Совпадения выбранного набора: одна страница. revision меняют, чтобы перезагрузить после правки.
function useMatchesPage(treeId, profileId, params, revision) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!profileId) return undefined;
    const controller = new AbortController();
    setState(s => ({ ...s, loading: true, error: null }));
    apiFetch(matchesPath(treeId, profileId, params), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setState({ loading: false, error: null, data }); })
      .catch(error => { if (!controller.signal.aborted) setState({ loading: false, error, data: null }); });
    return () => controller.abort();
  }, [treeId, profileId, key, revision]);
  return state;
}

function MatchAvatar({ m, treeId, size = 52 }) {
  return m.avatar_document_id
    ? <img className="dna-match-photo" alt="" style={{ width: size, height: size }} src={'/api/trees/' + treeId + '/documents/' + m.avatar_document_id + '/file'}/>
    : <div className="dna-match-avatar" style={{ width: size, height: size }}><User size={Math.round(size / 2)}/></div>;
}

// Выбор человека, чей набор смотрим: список людей из дерева с их тестами.
export function ProfileSelector({ profiles, value, onChange }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const current = profiles.find(p => p.id === value) || profiles[0];
  if (!current) return null;
  const label = p => ownerName(p) || t('dna-owner-unknown');
  const sub = p => [p.testing_company, p.match_count + ' ' + t('dna-matches-short')].filter(Boolean).join(' · ');
  return <div className="dna-person-select" ref={box}>
    <button type="button" className="dna-person-current" aria-haspopup="true" aria-expanded={open} aria-label={t('dna-select-person')} onClick={() => setOpen(o => !o)}>
      <span className="avatar small">{initials(label(current))}</span>
      <strong>{label(current)}</strong>
      <ChevronDown size={15} aria-hidden="true"/>
    </button>
    {open && <ul className="dna-person-list" aria-label={t('dna-select-person')}>
      {profiles.map(p => <li key={p.id}>
        <button type="button" className={p.id === current.id ? 'dna-person-option on' : 'dna-person-option'} aria-current={p.id === current.id ? 'true' : undefined} onClick={() => { setOpen(false); onChange(p.id); }}>
          <span className="avatar small">{initials(label(p))}</span>
          <span><strong>{label(p)}</strong><small>{sub(p)}</small></span>
        </button>
      </li>)}
    </ul>}
  </div>;
}

function Pager({ total, limit, offset, onOffset, onLimit }) {
  const { t } = useLang();
  const pages = pageCount(total, limit);
  const current = Math.floor(offset / limit) + 1;
  return <nav className="dna-pager" aria-label={t('dna-pages-nav')}>
    <div className="dna-pager-pages">
      <button type="button" className="dna-page-btn" disabled={current <= 1} onClick={() => onOffset((current - 2) * limit)}>{t('dna-prev-page')}</button>
      {pageWindow(current, pages).map((n, i) => n === '…'
        ? <span key={'gap' + i} className="dna-page-gap">…</span>
        : <button type="button" key={n} className={n === current ? 'dna-page-btn on' : 'dna-page-btn'} aria-current={n === current ? 'page' : undefined}
            aria-label={fill(t('dna-page-n'), { n })} onClick={() => onOffset((n - 1) * limit)}>{n}</button>)}
      <button type="button" className="dna-page-btn" disabled={current >= pages} onClick={() => onOffset(current * limit)}>{t('dna-next-page')}</button>
    </div>
    <label className="dna-page-size">{t('dna-page-size')}
      <select value={limit} onChange={e => onLimit(Number(e.target.value))}>{PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}</select>
    </label>
  </nav>;
}

// До трёх вариантов родства по сМ с вероятностью каждого и общей долей остальных. Оценка модели, а не факт.
export function CandidateList({ candidates, withNote }) {
  const { t } = useLang();
  if (!candidates || !candidates.items || !candidates.items.length) return null;
  return <div className="dna-cand">
    <ul className="dna-cand-list" aria-label={t('dna-cand-title')}>
      {candidates.items.map(c => <li key={c.id}>
        <span className="dna-cand-pct">{c.percent}%</span>
        <span className="dna-cand-name">{c.word_keys.map(k => t(k)).join(' / ')}{c.half ? ' ' + t('dna-cand-half') : ''}</span>
        <span className="dna-cand-bar" aria-hidden="true"><i style={{ width: c.percent + '%' }}/></span>
      </li>)}
      {candidates.other_percent > 0 && <li className="dna-cand-rest"><span className="dna-cand-pct">{candidates.other_percent}%</span><span className="dna-cand-name">{t('dna-cand-other')}</span></li>}
    </ul>
    {withNote && <small className="dna-cand-note">{t('dna-cand-note')}</small>}
  </div>;
}

function MatchCard({ m, profile, treeId, joinAction, onOpen, onFavorite, onDelete }) {
  const { t, lang } = useLang();
  const sentenceKey = treeSentenceKey(m);
  const rel = m.in_my_tree && m.relation_word_key ? t(m.relation_word_key) : '';
  const sentence = sentenceKey && fill(t(sentenceKey), { name: m.matched_name, rel: lang === 'de' ? rel : rel.toLowerCase() });
  return <article className={m.is_new ? 'dna-match-card dna-match-wide is-new' : 'dna-match-card dna-match-wide'}>
    <div className="dna-match-side">
      <button className={m.is_favorite ? 'dna-star on' : 'dna-star'} title={t('dna-favorite')} aria-label={t('dna-favorite')} aria-pressed={!!m.is_favorite} onClick={() => onFavorite(m)}>★</button>
      <MatchAvatar m={m} treeId={treeId}/>
    </div>
    <div className="dna-match-main">
      <strong>{m.matched_name}</strong>
      {m.is_new && <span className="dna-new-badge">{t('dna-new')}</span>}
      {m.age_range && <span className="dna-match-kit">{t('dna-age-from')} {m.age_range.from} {t('dna-age-to')} {m.age_range.to}</span>}
      <span className="dna-match-kit">{profile.testing_company}{profile.kit_reference ? ' · ' + profile.kit_reference : ''}</span>
      {m.matched_tree_name && !m.in_my_tree &&
        <span className="dna-match-note">{t('tm-in-tree')} «{m.matched_tree_name}» ({m.matched_owner_name})</span>}
      {m.shared_surnames && m.shared_surnames.length > 0 &&
        <span className="dna-match-note">{t('dna-shared-surnames')} {m.shared_surnames.join(', ')}</span>}
      {m.notes && <span className="dna-match-note">{m.notes}</span>}
    </div>
    <div className="dna-match-rel">
      <span className="dna-match-label">{t('dna-probable-rel')}</span>
      {m.dna_candidates && m.is_auto && !(m.in_my_tree && m.relation_word_key)
        ? <CandidateList candidates={m.dna_candidates}/>
        : <strong>{matchRelationText(m, t)}</strong>}
      {!(m.in_my_tree && m.relation_word_key) && m.is_auto && <span className="dna-match-kit">{t('dna-estimate-unverified')}</span>}
    </div>
    <div className="dna-match-figures">
      <span className="dna-match-label">{t('dna-quality')}</span>
      <span>{t('f-shared-cm')}: <strong>{m.shared_cm != null ? m.shared_cm + ' ' + t('dna-cm') : '—'}</strong></span>
      <span>{t('dna-shared-segments')}: <strong>{m.shared_segments != null ? m.shared_segments : '—'}</strong></span>
      <span>{t('dna-largest-segment')}: <strong>{m.largest_segment_cm != null ? m.largest_segment_cm + ' ' + t('dna-cm') : '—'}</strong></span>
    </div>
    <div className="dna-match-actions">
      <Button onClick={() => onOpen(m)}>{t('dna-view-dna-match')}</Button>
      {joinAction}
    </div>
    <button className="dna-match-delete" title={t('b-delete')} aria-label={t('b-delete')} onClick={() => onDelete(m)}><Trash2 size={15}/></button>
    {sentence && <p className="dna-match-tree-line">{sentence}</p>}
  </article>;
}

// Список совпадений выбранного набора: поиск, фильтр по группе родства, сортировка, страницы.
export function DnaMatchesPanel({ treeId, profile, onOpenMatch, renderJoin }) {
  const { t } = useLang();
  const [typed, setTyped] = useState(''), [q, setQ] = useState('');
  const appliedQ = useRef('');
  const [sort, setSort] = useState('cm'), [group, setGroup] = useState('all');
  const [limit, setLimit] = useState(10), [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0), [actionError, setActionError] = useState('');
  useEffect(() => { setOffset(0); setGroup('all'); setTyped(''); setQ(''); appliedQ.current = ''; }, [profile.id]);
  // Страница сбрасывается, только если поиск действительно изменился (пробел в конце или первые 300 мс её не трогают).
  useEffect(() => {
    const id = setTimeout(() => {
      const next = typed.trim();
      if (appliedQ.current === next) return;
      appliedQ.current = next;
      setQ(next);
      setOffset(0);
    }, 300);
    return () => clearTimeout(id);
  }, [typed]);
  const { loading, error, data } = useMatchesPage(treeId, profile.id, { limit, offset, q, sort, group }, revision);

  // После удаления или смены данных страница или группа могут опустеть: возвращаемся на последнюю непустую страницу, пустую группу сбрасываем.
  useEffect(() => {
    if (!data) return;
    if (group !== 'all' && !(data.groups[group] > 0)) { setGroup('all'); setOffset(0); return; }
    if (data.total > 0 && offset >= data.total) setOffset(Math.max(0, (pageCount(data.total, limit) - 1) * limit));
    else if (data.total === 0 && offset > 0) setOffset(0);
  }, [data]);

  async function favorite(m) {
    try {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, { method: 'PATCH', body: JSON.stringify({ isFavorite: !m.is_favorite }) });
      setRevision(r => r + 1);
    } catch (e) { setActionError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }
  async function remove(m) {
    if (!window.confirm(t('c-match'))) return;
    try {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, { method: 'DELETE' });
      setRevision(r => r + 1);
    } catch (e) { setActionError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  if (error) return <section className="panel"><p role="alert">{errorText(t, error)}</p><Button onClick={() => setRevision(r => r + 1)}>{t('dna-retry')}</Button></section>;
  if (!data) return <section className="panel"><p role="status" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p></section>;
  const range = pageRange(offset, limit, data.total);
  const filtering = q || group !== 'all';
  return <section className="panel">
    <div className="dna-panel-head"><h3>{t('dna-tab-matches')}</h3></div>
    {data.all === 0 ? <EmptyState icon={Dna} title={t('e-matches')} text={t('dna-no-matches-text')}/> : <>
      <div className="dna-match-tools">
        <input type="search" className="dna-match-search" maxLength={100} aria-label={t('dna-search-match')} placeholder={t('dna-search-match')} value={typed} onChange={e => setTyped(e.target.value)}/>
        <select value={group} onChange={e => { setGroup(e.target.value); setOffset(0); }} aria-label={t('dna-filter-all')}>
          <option value="all">{t('dna-filter-all')}</option>
          {RELATION_GROUPS.filter(g => data.groups[g] > 0).map(g => <option key={g} value={g}>{t('dna-group-' + g)} ({data.groups[g]})</option>)}
        </select>
        <select value={sort} aria-label={t('dna-sort-cm')} onChange={e => { setSort(e.target.value); setOffset(0); }}>
          <option value="cm">{t('dna-sort-cm')}</option>
          <option value="segments">{t('dna-sort-segments')}</option>
          <option value="name">{t('dna-sort-name')}</option>
        </select>
      </div>
      <p className="dna-match-count" role="status">{fill(t('dna-shown-range'), { from: range.from, to: range.to, total: data.total })}{loading ? ' …' : ''}</p>
      {actionError && <div className="form-error">{actionError}</div>}
      {data.total === 0 ? <p style={{ color: 'var(--text-muted)' }}>{filtering ? t('dna-nothing-found') : t('dna-no-matches-text')}</p> :
        <div className="dna-match-list">{data.matches.map(m => <MatchCard key={m.id} m={m} profile={profile} treeId={treeId}
          joinAction={renderJoin(m)} onOpen={onOpenMatch} onFavorite={favorite} onDelete={remove}/>)}</div>}
      {data.total > 0 && <Pager total={data.total} limit={limit} offset={offset} onOffset={setOffset} onLimit={n => { setLimit(n); setOffset(0); }}/>}
    </>}
  </section>;
}

// Обзор: число совпадений, три группы родства, пять ближайших совпадений набора.
export function DnaOverviewPanel({ treeId, profile, onOpenMatches, onOpenMatch }) {
  const { t } = useLang();
  const [revision, setRevision] = useState(0);
  const { error, data } = useMatchesPage(treeId, profile.id, { limit: 100, offset: 0, sort: 'cm' }, revision);
  if (error) return <section className="panel"><p role="alert">{errorText(t, error)}</p><Button onClick={() => setRevision(r => r + 1)}>{t('dna-retry')}</Button></section>;
  if (!data) return <section className="panel"><p role="status" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p></section>;
  const counts = overviewGroups(data.groups);
  const buckets = [
    { id: 'close', title: t('dna-overview-close'), count: counts.close, groups: ['parents-children', 'siblings', 'close'] },
    { id: 'extended', title: t('dna-overview-extended'), count: counts.extended, groups: ['cousin1', 'cousin2'] },
    { id: 'distant', title: t('dna-overview-distant'), count: counts.distant, groups: ['distant', 'other'] }
  ].filter(b => b.count > 0);
  return <>
    <div className="dna-overview-head">
      <div><h3>{t('dna-tab-matches')}</h3><p>{fill(t('dna-found-count'), { n: data.all })}</p></div>
      {data.all > 0 && <Button secondary onClick={onOpenMatches}>{t('dna-view-matches')}</Button>}
    </div>
    {data.all === 0 ? <section className="panel"><p style={{ color: 'var(--text-muted)' }}>{t('dna-no-matches-text')}</p></section> : <>
      <section className="panel">
        <h3 style={{ marginBottom: 4 }}>{t('dna-relatives-title')}</h3>
        <p className="dna-match-count">{t('dna-relatives-hint')}</p>
        <div className="dna-overview-groups">{buckets.map(b => {
          const people = data.matches.filter(m => b.groups.includes(matchGroup(m))).slice(0, 5);
          return <div className="dna-overview-group" key={b.id}>
            <strong className="dna-overview-count">{b.count.toLocaleString()}</strong>
            <div>
              <span className="dna-overview-title">{b.title}</span>
              <div className="dna-overview-people">
                {people.map(m => m.avatar_document_id
                  ? <img key={m.id} className="dna-person-photo" alt="" src={'/api/trees/' + treeId + '/documents/' + m.avatar_document_id + '/file'}/>
                  : <span key={m.id} className="avatar small" title={m.matched_name}>{initials(m.matched_name)}</span>)}
                {b.count > people.length && <span className="dna-overview-more">+{(b.count - people.length).toLocaleString()}</span>}
              </div>
            </div>
          </div>;
        })}</div>
      </section>
      <section className="panel">
        <h3 style={{ marginBottom: 10 }}>{t('dna-kit-matches-title')}</h3>
        <div className="dna-table-wrap"><table className="persons-table">
          <thead><tr><th>{t('f-match-name')}</th><th>{t('f-relation')}</th><th>{t('f-shared-cm')}</th><th>{t('dna-shared-segments')}</th><th>{t('dna-largest-segment')}</th><th/></tr></thead>
          <tbody>{data.matches.slice(0, 5).map(m => <tr key={m.id}>
            <td><strong>{m.matched_name}</strong>{m.in_my_tree && <small style={{ display: 'block', color: 'var(--text-muted)' }}>{t('dna-in-your-tree')}</small>}</td>
            <td>{matchRelationText(m, t)}</td>
            <td>{m.shared_cm != null ? m.shared_cm + ' ' + t('dna-cm') : '—'}</td>
            <td>{m.shared_segments != null ? m.shared_segments : '—'}</td>
            <td>{m.largest_segment_cm != null ? m.largest_segment_cm + ' ' + t('dna-cm') : '—'}</td>
            <td><Button secondary onClick={() => onOpenMatch(m)}>{t('dna-view-dna-match')}</Button></td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </>}
  </>;
}

// Отдельная страница совпадения: вы и совпавший, родство по дереву и по ДНК, суммы. Для своего набора — ещё хромосомы и сегменты.
export function DnaMatchComparePage({ treeId, profile, match, onBack }) {
  const { t, lang } = useLang();
  const [state, setState] = useState({ loading: false, result: null, error: null });
  const own = match.in_my_tree && match.matched_profile_id;
  useEffect(() => {
    if (!match.viewed_at) {
      apiFetch('/trees/' + treeId + '/dna/matches/' + match.id, { method: 'PATCH', body: JSON.stringify({ viewed: true }) }).catch(e => console.warn('[dna] отметка «просмотрено» не сохранена:', (e && e.message) || e));
    }
    if (!own) return undefined;
    const controller = new AbortController();
    setState({ loading: true, result: null, error: null });
    apiFetch('/trees/' + treeId + '/dna/compare', { method: 'POST', body: JSON.stringify({ profileA: profile.id, profileB: match.matched_profile_id }), signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setState({ loading: false, result, error: null }); })
      .catch(error => { if (!controller.signal.aborted) setState({ loading: false, result: null, error }); });
    return () => controller.abort();
  }, [treeId, profile.id, match.id]);

  const verdict = compareVerdict({ samePerson: false, treeRelationKey: match.in_my_tree ? match.relation_word_key : null, dnaRelationKey: match.relationship_key });
  const sentenceKey = treeSentenceKey(match);
  const rel = match.in_my_tree && match.relation_word_key ? t(match.relation_word_key) : '';
  return <>
    <p><button type="button" className="text-button" onClick={onBack}>← {t('dna-back-to-matches')}</button></p>
    <section className="panel">
      <h3 style={{ marginBottom: 12 }}>{t('dna-compare-title')}</h3>
      <div className="dna-compare-card dna-compare-page">
        <div className="dna-compare-side">
          <div className="dna-match-avatar"><User size={26}/></div>
          <strong>{ownerName(profile) || t('dna-owner-unknown')}</strong>
          <small>{t('dna-compare-you')} · {profile.testing_company}</small>
        </div>
        <div className="dna-compare-mid">
          <span className="dna-match-label">{t('dna-probable-rel')}</span>
          <strong>{matchRelationText(match, t)}</strong>
          <small>{t('dna-group-' + matchGroup(match))}</small>
        </div>
        <div className="dna-compare-side">
          <MatchAvatar m={match} treeId={treeId}/>
          <strong>{match.matched_name}</strong>
          {match.matched_tree_name && <small>{match.matched_tree_name}{match.in_my_tree ? '' : ' · ' + (match.matched_owner_name || '')}</small>}
        </div>
      </div>
      {sentenceKey && <p className="dna-match-tree-line">{fill(t(sentenceKey), { name: match.matched_name, rel: lang === 'de' ? rel : rel.toLowerCase() })}</p>}
      {match.dna_candidates && match.is_auto && !(match.in_my_tree && match.relation_word_key) && (
        <div className="dna-relation-summary">
          <p><strong>{t('dna-cand-title')}</strong></p>
          <CandidateList candidates={match.dna_candidates} withNote/>
        </div>
      )}
      {/* Для своего набора те же строки уже есть в результате сравнения ниже. */}
      {!(own && state.result) && (
        <div className="dna-relation-summary">
          <p><strong>{t('dna-by-tree')}:</strong> {match.in_my_tree && match.relation_word_key ? t(match.relation_word_key) : t('dna-tree-unlinked')}</p>
          <p><strong>{t('dna-by-dna')}:</strong> {match.relationship_key ? t(match.relationship_key) : '—'}</p>
          <p><strong>{t('dna-verdict-' + verdict)}</strong></p>
        </div>
      )}
      <div className="dna-match-figures">
        <span>{t('f-shared-cm')}: <strong>{match.shared_cm != null ? match.shared_cm + ' ' + t('dna-cm') : '—'}</strong></span>
        <span>{t('dna-shared-segments')}: <strong>{match.shared_segments != null ? match.shared_segments : '—'}</strong></span>
        <span>{t('dna-largest-segment')}: <strong>{match.largest_segment_cm != null ? match.largest_segment_cm + ' ' + t('dna-cm') : '—'}</strong></span>
      </div>
      {!own && <p className="dna-explanation">{t('dna-compare-foreign-note')}</p>}
    </section>
    {own && state.loading && <section className="panel"><p role="status">{t('dna-comparing')}</p></section>}
    {own && state.error && <section className="panel"><p role="alert">{errorText(t, state.error)}</p></section>}
    {own && state.result && <CompareResult result={state.result} kits={[profile, { person: match.matched_name }]}/>}
  </>;
}
