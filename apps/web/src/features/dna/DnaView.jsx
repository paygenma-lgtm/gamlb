// Модуль ДНК: кабинет аутосомных профилей и совпадений (DnaView), отцовская
// линия Y-ДНК (YDnaView), модалки профилей, совпадений и гаплогрупп.
// Выделен из main.jsx.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Upload, Users, X, Download, Dna, User, Trash2, AlertCircle } from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { PageTitle, Button, EmptyState } from '../../shared/ui.jsx';
import { displayName } from '../../shared/people.js';
import { useLang } from '../../i18n.jsx';
import { DNA_CONSENT_VERSION } from './consentVersion.js';
import { groupMatches, matchGroup } from './dnaModel.js';
import { JOIN_ERROR_KEYS } from '../cabinet/privacyModel.js';

// ---------------------------------------------------------------------------
// Аутосомная ДНК и Y-ДНК
// ---------------------------------------------------------------------------
const DNA_TABS = ['overview', 'matches', 'kits'];

// Согласия при загрузке файла: право на данные и хранение — две отдельные галочки,
// ни одна не отмечена заранее; без обеих файл не отправляется (сервер тоже отклонит, 409).
// Формулировки требуют проверки юристом.
const NO_GRANTS = { rights: false, storage: false };
function uploadFields(grants) {
  return { rights: grants.rights ? 'true' : null, storage: grants.storage ? 'true' : null, consentVersion: DNA_CONSENT_VERSION };
}
function DnaUploadConsent({ grants, onChange, disabled }) {
  const { t } = useLang();
  return <fieldset className="dna-upload-consent" disabled={disabled} style={{ border: 0, padding: 0, margin: '12px 0' }}>
    <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('dna-upload-consent-title')}</legend>
    <label className="dna-share" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
      <input type="checkbox" checked={grants.rights} onChange={e => onChange({ ...grants, rights: e.target.checked })}/>
      <span>{t('dna-grant-rights')}</span>
    </label>
    <label className="dna-share" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
      <input type="checkbox" checked={grants.storage} onChange={e => onChange({ ...grants, storage: e.target.checked })}/>
      <span>{t('dna-grant-storage')}</span>
    </label>
    <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: 0 }}>{t('dna-upload-consent-needed')}</p>
  </fieldset>;
}
const DNA_RAW_LABELS = {
  Y_READY: 'dna-raw-ready', NO_Y_DATA: 'dna-raw-no-y', Y_TOO_SPARSE: 'dna-raw-sparse',
  UNRECOGNIZED: 'dna-raw-unknown', PARSE_FAILED: 'dna-raw-failed', RAR_UNSUPPORTED: 'dna-raw-rar'
};

// Строка о загруженном сыром файле: компания, число маркеров, пригодность для расчёта.

// Подпись степени родства: у рассчитанных совпадений приходит ключ перевода,
// у внесённых вручную — свободный текст пользователя.
function relationLabel(match, t) {
  if (match.estimated_relationship) return match.estimated_relationship;
  if (match.relationship_key) return t(match.relationship_key);
  return '—';
}

// Родство в карточке совпадения: по дереву (если человек из своего дерева), иначе оценка по ДНК, иначе запись пользователя.
function matchRelationText(m, t) {
  if (m.in_my_tree && m.relation_word_key) return t(m.relation_word_key);
  if (m.relationship_key) return t(m.relationship_key);
  return relationLabel(m, t);
}
const ownerName = p => [p && p.given_name, p && p.surname].filter(Boolean).join(' ');

// Ссылка на дерево совпавшего: для человека из своего дерева — открыть дерево на нём; для чужого дерева (адрес приходит
// только при раскрытии у обеих сторон, D65) — запрос доступа через существующие запросы на присоединение. Запрос просит
// доступ ко всему дереву владельца, а не к одному человеку, об этом написано рядом.
function MatchTreeAction({ m, treeId }) {
  const { t } = useLang();
  const [state, setState] = useState({ busy: false, done: false, error: '' });
  if (m.in_my_tree && m.matched_person_id) {
    return <a className="button secondary" style={{ textDecoration: 'none' }}
      href={'/tree/' + treeId + '?person=' + encodeURIComponent(m.matched_person_id)}>{t('dna-goto-tree')}</a>;
  }
  if (!m.matched_tree_id) return null;
  async function request() {
    setState({ busy: true, done: false, error: '' });
    try {
      await apiFetch('/trees/' + m.matched_tree_id + '/join-requests', { method: 'POST', body: JSON.stringify({ message: null }) });
      setState({ busy: false, done: true, error: '' });
    } catch (e) {
      const code = (e.body && e.body.error) || e.message;
      setState({ busy: false, done: false, error: JOIN_ERROR_KEYS[code] ? t(JOIN_ERROR_KEYS[code]) : t('x-error') + code });
    }
  }
  return <>
    {state.done ? <span className="dna-match-note">{t('dna-request-sent')}</span>
      : <Button secondary onClick={request} disabled={state.busy}>{t('dna-request-access')}</Button>}
    <small className="dna-match-note">{t('dna-request-access-note')}</small>
    {state.error && <span className="form-error">{state.error}</span>}
  </>;
}

function DnaRawSummary({ profile, t }) {
  if (!profile.raw_file_document_id) return <span className="dna-raw none">{t('dna-raw-none')}</span>;
  if (!profile.raw_status) return <span className="dna-raw">{t('dna-raw-pending')}</span>;
  const cls = profile.raw_snp_count > 0 ? 'dna-raw ok' : 'dna-raw warn';
  const counts = profile.raw_snp_count
    ? ' · ' + profile.raw_snp_count.toLocaleString() + ' ' + t('dna-markers') +
      (profile.raw_y_called_count ? ', Y — ' + profile.raw_y_called_count.toLocaleString() : '')
    : '';
  return <span className={cls}>
    {profile.raw_error_code ? t('dna-error-' + profile.raw_error_code) + ' · ' : ''}
    {profile.raw_file_document_id && <span>{t('dna-genome-build')}: {profile.raw_genome_build ? 'GRCh' + profile.raw_genome_build : t('dna-build-unknown')} · {t('dna-processing-status')}: {profile.match_status?.startsWith('DONE:') ? t('dna-state-DONE') : t('dna-state-' + (profile.match_status || 'PENDING'))} · </span>}
    {(profile.raw_vendor || t('dna-raw-vendor-unknown')) + counts + ' · ' + t(profile.raw_snp_count > 0 ? 'dna-file-read' : (DNA_RAW_LABELS[profile.raw_status] || 'dna-raw-failed'))}
  </span>;
}


function DnaView({ treeId, people, initialTab, onNavigate, mode }) {
  const { t } = useLang();
  const [tab, setTab] = useState(mode || (DNA_TABS.includes(initialTab) ? initialTab : 'overview'));
  useEffect(() => { if (mode) setTab(mode); }, [mode]);
  const [profiles, setProfiles] = useState(null);
  const [matches, setMatches] = useState([]);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [openProfile, setOpenProfile] = useState(null);
  const [editHaplo, setEditHaplo] = useState(null);
  const [rawFile, setRawFile] = useState(null);
  const [rawPersonId, setRawPersonId] = useState('');
  const [rawUploading, setRawUploading] = useState(false);
  const [rawError, setRawError] = useState('');
  const [matchQuery, setMatchQuery] = useState('');
  const [matchSort, setMatchSort] = useState('cm');
  const [matchRel, setMatchRel] = useState('all');
  const [openMatchId, setOpenMatchId] = useState(null);
  const [consentFor, setConsentFor] = useState(null);
  const [disclosureFor, setDisclosureFor] = useState(null);
  const [uploadGrants, setUploadGrants] = useState(NO_GRANTS);

  // Профили + совпадения по каждому из них (наборов у пользователя единицы, не сотни).
  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/dna/profiles');
      setProfiles(body.profiles);
      const lists = await Promise.all(body.profiles.map(async pr => {
        try {
          const r = await apiFetch('/trees/' + treeId + '/dna/profiles/' + pr.id + '/matches');
          return r.matches.map(m => ({ ...m, profile: pr }));
        } catch (error) { throw error; }
      }));
      // Рассчитанное совпадение записывается с обеих сторон, чтобы его видел и
      // владелец второго теста. Когда оба набора в одном древе, обе записи попадают
      // в один список — зеркальную строку убираем, запомнив её id для удаления пары.
      // Имя Map занято иконкой из lucide-react, поэтому ключи держим в обычном объекте.
      const flat = lists.flat();
      const byKey = Object.create(null);
      const kept = [];
      for (const m of flat) {
        if (!m.is_auto || !m.matched_profile_id) { kept.push(m); continue; }
        const key = [m.profile.id, m.matched_profile_id].sort().join('|');
        if (byKey[key]) { byKey[key].mirrorId = m.id; continue; }
        byKey[key] = m;
        kept.push(m);
      }
      setMatches(kept);
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  // Включить сравнение можно только через окно согласия (сервер без согласия отвечает 409);
  // снятие галочки отзывает согласие. Согласие сразу ставит набор в очередь сравнения.
  async function toggleSharing(profile, enabled) {
    if (enabled) { setConsentFor(profile); return; }
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/consent', { method: 'DELETE' });
      await load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  // Раскрытие профиля совпавшим — отдельное согласие: включение через окно с предпросмотром
  // того, что увидит другая сторона, снятие галочки отзывает его.
  async function toggleDisclosure(profile, enabled) {
    if (enabled) { setDisclosureFor(profile); return; }
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/grants/disclosure', { method: 'DELETE' });
      await load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  async function handleDeleteProfile(id) {
    if (!window.confirm(t('c-dna'))) return;
    await apiFetch('/trees/' + treeId + '/dna/profiles/' + id, { method: 'DELETE' });
    load();
  }
  // Звёздочка и отметка «просмотрено» — как на карточке MyHeritage.
  async function toggleFavorite(m) {
    try {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, {
        method: 'PATCH', body: JSON.stringify({ isFavorite: !m.is_favorite })
      });
      load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  // Открытие совпадения раскрывает карточку «вы и совпавший» под строкой и снимает пометку «новое»; повторное нажатие сворачивает.
  async function openMatch(m) {
    if (openMatchId === m.id) { setOpenMatchId(null); return; }
    setOpenMatchId(m.id);
    if (!m.viewed_at) {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, {
        method: 'PATCH', body: JSON.stringify({ viewed: true })
      }).catch(() => {});
      load();
    }
  }

  async function handleDeleteMatch(id, mirrorId) {
    if (!window.confirm(t('c-match'))) return;
    await apiFetch('/trees/' + treeId + '/dna/matches/' + id, { method: 'DELETE' });
    // Пару удаляем целиком, иначе скрытая зеркальная запись всплывёт в списке.
    if (mirrorId) await apiFetch('/trees/' + treeId + '/dna/matches/' + mirrorId, { method: 'DELETE' }).catch(() => {});
    load();
  }

  // «Сохранить» на вкладке «Обзор»: создаёт новый набор, привязывает его к выбранному
  // человеку, загружает сырой файл (zip/rar/gz/txt/csv) и очищает форму под следующий тест.
  async function saveRaw() {
    if (!rawFile || !uploadGrants.rights || !uploadGrants.storage) return;
    setRawError('');
    setRawUploading(true);
    try {
      const created = await apiFetch('/trees/' + treeId + '/dna/profiles', {
        method: 'POST',
        body: JSON.stringify({ testingCompany: t('dna-raw-vendor-unknown'), personId: rawPersonId || undefined })
      });
      const target = created.profile;
      const body = await apiUpload('/trees/' + treeId + '/dna/profiles/' + target.id + '/file', rawFile, uploadFields(uploadGrants));
      if (body && body.report && body.report.vendor) {
        await apiFetch('/trees/' + treeId + '/dna/profiles/' + target.id, {
          method: 'PATCH', body: JSON.stringify({ testingCompany: body.report.vendor })
        }).catch(() => {});
      }
      setRawFile(null);
      setRawPersonId('');
      setUploadGrants(NO_GRANTS);
      await load();
    } catch (e) {
      setRawError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setRawUploading(false);
    }
  }

  if (error && profiles === null) return <section className="panel"><p role="alert">{error}</p><Button onClick={load}>{t('dna-retry')}</Button></section>;
  if (openProfile) return <DnaProfileView treeId={treeId} profile={openProfile} onBack={() => { setOpenProfile(null); load(); }}/>;

  const loading = profiles === null;
  const list = profiles || [];
  const relationKeys = [...new Set(matches.filter(m => !m.is_auto || m.in_my_tree).map(m => m.relationship_key).filter(Boolean))];
  const sortedMatches = matches
    .filter(m => !matchQuery || (m.matched_name || '').toLowerCase().includes(matchQuery.toLowerCase()))
    .filter(m => matchRel === 'all' || m.relationship_key === matchRel)
    .sort((a, b) => {
      if (matchSort === 'name') return (a.matched_name || '').localeCompare(b.matched_name || '');
      if (matchSort === 'segments') return (Number(b.shared_segments) || 0) - (Number(a.shared_segments) || 0);
      return (Number(b.shared_cm) || 0) - (Number(a.shared_cm) || 0);
    });

  return <>
    <PageTitle eyebrow={t('ph-dna')} title={t(mode ? 'dna-section-' + mode : 'h-dna')} description={t('d-dna')}
      action={(mode || tab) === 'kits' ? <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-dna')}</Button> : undefined}/>
    {error &&<div className="form-error"><AlertCircle size={15}/> {error}</div>}

    {!mode && <div className="dna-tabs" role="tablist">
      {DNA_TABS.map(id => (
        <button key={id} role="tab" aria-selected={tab === id}
          className={tab === id ? 'dna-tab active' : 'dna-tab'}
          onClick={() => setTab(id)}>{t('dna-tab-' + id)}</button>
      ))}
    </div>}

    {!loading && tab === 'kits' && <>
    <section className="panel dna-raw-panel">
      <h3 style={{ marginBottom: 6 }}>{t('dna-raw-title')}</h3>
      <p className="dna-raw-privacy">{t('dna-raw-privacy')}</p>
      {/* Две строки в одной сетке: кнопка и список — одного размера и в одной колонке, подпись справа. */}
      <div className="dna-raw-grid">
        <label className={rawUploading ? 'button secondary disabled' : 'button secondary'} style={{ cursor: rawUploading ? 'default' : 'pointer' }}>
          <Upload size={16}/> {t('dna-raw-choose')}
          <input type="file" accept=".zip,.gz,.txt,.csv,.tsv" style={{ display: 'none' }} disabled={rawUploading}
            onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { setRawFile(f); setRawError(''); } }}/>
        </label>
        <span className="dna-raw-hint">{rawFile ? rawFile.name : t('dna-raw-nofile')}</span>
        <select className="dna-raw-select" aria-label={t('dna-raw-person')} value={rawPersonId} onChange={e => setRawPersonId(e.target.value)}>
          <option value="">{t('dna-raw-person-none')}</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
        <span className="dna-raw-hint">{t('dna-raw-person')}</span>
      </div>
      <DnaUploadConsent grants={uploadGrants} onChange={setUploadGrants} disabled={rawUploading}/>
      <div className="dna-raw-actions">
        <Button onClick={saveRaw} disabled={!rawFile || !uploadGrants.rights || !uploadGrants.storage || rawUploading}>
          {rawUploading ? t('dna-raw-uploading') : t('s-save')}
        </Button>
      </div>
      <p className="dna-raw-formats">{t('dna-raw-formats')}</p>
      {rawError && <div className="form-error"><AlertCircle size={15}/> {rawError}</div>}
    </section>
    </>}

    {loading ? <section className="panel"><p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p></section> :
     list.length === 0 ? <section className="panel">
       <EmptyState icon={Dna} title={t('e-dna-tests')} text={t('et-dna')}
         action={(mode || tab) === 'kits' || !onNavigate
           ? <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-dna')}</Button>
           : <Button onClick={() => onNavigate('dna-kits')}>{t('dna-section-kits')}</Button>}/>
     </section> : <>

      {tab === 'overview' && <>
        <div className="dna-stats">
          <div className="dna-stat"><span>{t('dna-stat-kits')}</span><strong>{list.length}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-matches')}</span><strong>{matches.length}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-closest')}</span>
            <strong>{sortedMatches[0] && sortedMatches[0].shared_cm != null ? sortedMatches[0].shared_cm + ' ' + t('dna-cm') : '—'}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-haplo')}</span>
            <strong>{list.filter(p => p.y_haplogroup || p.mt_haplogroup).length} / {list.length}</strong></div>
        </div>
        {/* Все загруженные наборы с именем владельца (человек из дерева, выбранный в «Чей это тест»). */}
        <section className="panel">
          <h3 style={{ marginBottom: 10 }}>{t('dna-kits-title')}</h3>
          <div className="members-list">{list.map(p => (
            <div className="member-row" key={p.id}>
              <div>
                <strong>{ownerName(p) || t('dna-owner-unknown')}</strong>
                <small>{[
                  p.testing_company,
                  p.match_count + ' ' + t('dna-matches-short'),
                  p.y_haplogroup && 'Y ' + p.y_haplogroup,
                  p.mt_haplogroup && 'mt ' + p.mt_haplogroup
                ].filter(Boolean).join(' · ')}</small>
              </div>
              <span className="dna-match-kit">{p.consent_active && p.share_for_matching ? t('dna-kit-sharing-on') : t('dna-kit-sharing-off')}</span>
            </div>
          ))}</div>
        </section>
        <section className="panel">
          <h3 style={{ marginBottom: 10 }}>{t('dna-top-matches')}</h3>
          {sortedMatches.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>{t('dna-no-matches-text')}</p> :
           <table className="persons-table">
             <thead><tr><th>{t('f-match-name')}</th><th>{t('f-relation')}</th><th>{t('f-shared-cm')}</th><th>{t('dna-kit')}</th></tr></thead>
             <tbody>{sortedMatches.slice(0, 5).map(m => (
               <tr key={m.id}>
                 <td><strong>{m.matched_name}</strong></td>
                 <td>{m.in_my_tree && m.relation_word_key ? t(m.relation_word_key) : m.is_auto ? t('dna-estimate-unverified') : relationLabel(m, t)}</td>
                 <td>{m.shared_cm != null ? m.shared_cm + ' ' + t('dna-cm') : '—'}</td>
                 <td>{m.profile.testing_company}</td>
               </tr>
             ))}</tbody>
           </table>}
        </section>
      </>}

      {tab === 'matches' && <section className="panel">
        <div className="dna-panel-head">
          <h3>{t('dna-tab-matches')}</h3>
        </div>
        {sortedMatches.length === 0 ? <EmptyState icon={Dna} title={t('e-matches')} text={t('dna-no-matches-text')}/> : <>
          <div className="dna-match-tools">
            <input type="search" className="dna-match-search" placeholder={t('dna-search-match')}
              value={matchQuery} onChange={e => setMatchQuery(e.target.value)}/>
            <select value={matchRel} onChange={e => setMatchRel(e.target.value)}>
              <option value="all">{t('dna-filter-all')}</option>
              {relationKeys.map(k => <option key={k} value={k}>{t(k)}</option>)}
            </select>
            <select value={matchSort} onChange={e => setMatchSort(e.target.value)}>
              <option value="cm">{t('dna-sort-cm')}</option>
              <option value="segments">{t('dna-sort-segments')}</option>
              <option value="name">{t('dna-sort-name')}</option>
            </select>
          </div>
          <p className="dna-match-count">{t('dna-found-prefix')} {sortedMatches.length}</p>
          <div className="dna-match-list">{groupMatches(sortedMatches).map(g => <React.Fragment key={g.group}>
            <h4 className="dna-group-title">{t('dna-group-' + g.group)}</h4>
            {g.items.map(m => (
            <React.Fragment key={m.id}>
            <article className={m.is_new ? 'dna-match-card is-new' : 'dna-match-card'}>
              <div className="dna-match-side">
                <button className={m.is_favorite ? 'dna-star on' : 'dna-star'} title={t('dna-favorite')}
                  onClick={() => toggleFavorite(m)}>★</button>
                {m.avatar_document_id
                  ? <img className="dna-match-photo" alt=""
                      src={'/api/trees/' + treeId + '/documents/' + m.avatar_document_id + '/file'}/>
                  : <div className="dna-match-avatar"><User size={26}/></div>}
              </div>
              <div className="dna-match-main">
                <strong>{m.matched_name}</strong>
                <span className="dna-match-kit">{t(m.is_auto ? 'dna-entry-auto' : 'dna-entry-manual')}</span>
                {m.is_new && <span className="dna-new-badge">{t('dna-new')}</span>}
                {m.age_range && <span className="dna-match-kit">{t('dna-age-from')} {m.age_range.from} {t('dna-age-to')} {m.age_range.to}</span>}
                <span className="dna-match-kit">{m.profile.testing_company}{m.profile.kit_reference ? ' · ' + m.profile.kit_reference : ''}</span>
                {m.in_my_tree && <span className="dna-match-note">{t('dna-in-your-tree')}</span>}
                {m.matched_tree_name && !m.in_my_tree &&
                  <span className="dna-match-note">{t('tm-in-tree')} «{m.matched_tree_name}» ({m.matched_owner_name})</span>}
                {m.shared_surnames && m.shared_surnames.length > 0 &&
                  <span className="dna-match-note">{t('dna-shared-surnames')} {m.shared_surnames.join(', ')}</span>}
                {m.notes && <span className="dna-match-note">{m.notes}</span>}
              </div>
              <div className="dna-match-rel">
                <span className="dna-match-label">{t('dna-probable-rel')}</span>
                <strong>{m.in_my_tree && m.relation_word_key ? t(m.relation_word_key) : m.is_auto ? t('dna-estimate-unverified') : relationLabel(m, t)}</strong>
                {!m.is_auto && m.relation_word_key && <span className="dna-match-kit">{m.in_my_tree && m.relation_word_key ? t(m.relation_word_key) : m.is_auto ? t('dna-estimate-unverified') : relationLabel(m, t)}</span>}
              </div>
              <div className="dna-match-figures">
                <span className="dna-match-label">{t('dna-quality')}</span>
                <span>{t('f-shared-cm')}: <strong>{m.shared_cm != null ? m.shared_cm + ' ' + t('dna-cm') : '—'}</strong></span>
                <span>{t('dna-shared-segments')}: <strong>{m.shared_segments != null ? m.shared_segments : '—'}</strong></span>
                <span>{t('dna-largest-segment')}: <strong>{m.largest_segment_cm != null ? m.largest_segment_cm + ' ' + t('dna-cm') : '—'}</strong></span>
              </div>
              <div className="dna-match-actions">
                <Button onClick={() => openMatch(m)}>{t(openMatchId === m.id ? 'dna-close-match' : 'dna-open-match')}</Button>
                <MatchTreeAction m={m} treeId={treeId}/>
              </div>
              <button className="dna-match-delete" title={t('b-delete')} onClick={() => handleDeleteMatch(m.id, m.mirrorId)}><Trash2 size={15}/></button>
            </article>
            {openMatchId === m.id && <div className="dna-compare-card">
              <div className="dna-compare-side">
                <div className="dna-match-avatar"><User size={26}/></div>
                <strong>{ownerName(m.profile) || t('dna-owner-unknown')}</strong>
                <small>{t('dna-compare-you')} · {m.profile.testing_company}</small>
              </div>
              <div className="dna-compare-mid">
                <span className="dna-match-label">{t('dna-probable-rel')}</span>
                <strong>{matchRelationText(m, t)}</strong>
                <small>{t('dna-group-' + matchGroup(m))}</small>
              </div>
              <div className="dna-compare-side">
                {m.avatar_document_id
                  ? <img className="dna-match-photo" alt=""
                      src={'/api/trees/' + treeId + '/documents/' + m.avatar_document_id + '/file'}/>
                  : <div className="dna-match-avatar"><User size={26}/></div>}
                <strong>{m.matched_name}</strong>
                {m.matched_tree_name && <small>{m.matched_tree_name}{m.in_my_tree ? '' : ' · ' + (m.matched_owner_name || '')}</small>}
              </div>
            </div>}
            </React.Fragment>
          ))}</React.Fragment>)}</div>
        </>}
      </section>}

      {tab === 'kits' && <section className="panel">
        <div className="members-list">{list.map(p => (
          <div className="member-row" key={p.id} style={{ cursor: 'pointer' }} onClick={() => setOpenProfile(p)}>
            <div>
              <strong>{p.testing_company}{p.kit_reference ? ' · ' + p.kit_reference : ''}</strong>
              <small>{p.given_name ? [p.given_name, p.surname].filter(Boolean).join(' ') + ' · ' : ''}{p.match_count} {t('dna-matches-short')}{p.tested_at ? ' · ' + p.tested_at : ''}{p.consent_active && p.share_for_matching ? '' : ' · ' + t('dna-consent-needed')}</small>
            </div>
            <label className="dna-share" onClick={e => e.stopPropagation()} title={t('dna-share-hint')}>
              <input type="checkbox" checked={!!(p.consent_active && p.share_for_matching)}
                onChange={e => toggleSharing(p, e.target.checked)}/>
              <span>{t('dna-share')}</span>
            </label>
            <label className="dna-share" onClick={e => e.stopPropagation()}>
              <input type="checkbox" checked={!!p.disclosure_active}
                onChange={e => toggleDisclosure(p, e.target.checked)}/>
              <span>{t('dna-disclosure-label')}</span>
            </label>
            {p.raw_file_document_id && (
              <a className="member-action" style={{ color: '#31546c' }} onClick={e => e.stopPropagation()}
                 href={'/api/trees/' + treeId + '/documents/' + p.raw_file_document_id + '/file'} download>{t('dna-raw-download')}</a>
            )}
            <button className="member-action" onClick={e => { e.stopPropagation(); handleDeleteProfile(p.id); }}>{t('b-delete')}</button>
          </div>
        ))}</div>
      </section>}
    </>}

    {showAdd && <AddDnaProfileModal treeId={treeId} people={people} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
    {editHaplo && <EditHaplogroupModal treeId={treeId} profile={editHaplo} onClose={() => setEditHaplo(null)} onSaved={() => { setEditHaplo(null); load(); }}/>}
    {consentFor && <DnaConsentModal treeId={treeId} profile={consentFor} onClose={() => setConsentFor(null)} onGiven={() => { setConsentFor(null); load(); }}/>}
    {disclosureFor && <DnaDisclosureModal treeId={treeId} profile={disclosureFor} onClose={() => setDisclosureFor(null)} onGiven={() => { setDisclosureFor(null); load(); }}/>}
  </>;
}





// ==================== Y-ДНК: отцовская линия ====================

export function YDnaView({ treeId }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/ydna').then(setData)
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  return <>
    <PageTitle eyebrow={t('nav-ydna')} title={t('h-ydna')} description={t('d-ydna')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {!data ? <section className="panel"><p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p></section> :
     data.profiles.length === 0 ? <section className="panel">
       <EmptyState icon={Dna} title={t('e-ydna')} text={t('et-ydna')}/>
     </section> : <>
      {data.profiles.map(p => (
        <section className="panel" key={p.id}>
          <div className="dna-panel-head">
            <div>
              <span className="eyebrow">{p.person || p.testingCompany}</span>
              <h3 style={{ margin: '6px 0 0' }}>{p.haplogroup}</h3>
            </div>
            <Button secondary onClick={() => setEditing(p)}>{t('b-edit')}</Button>
          </div>
          <div className="ydna-chain">
            {p.chain.map((step, i) => (
              <span key={step} className={i === p.chain.length - 1 ? 'ydna-step last' : 'ydna-step'}>{step}</span>
            ))}
          </div>
          {p.branchKey && <p className="ydna-branch-text">{t(p.branchKey)}</p>}
          {p.branchAgeKya && <p className="dna-match-count">{t('ydna-age')} {p.branchAgeKya} {t('ydna-kya')}</p>}
          {!p.sharing && <p className="dna-raw-hint">{t('ydna-not-shared')}</p>}
        </section>
      ))}
      <section className="panel">
        <h3>{t('ydna-matches')}</h3>
        {data.matches.length === 0
          ? <EmptyState icon={Users} title={t('e-ydna-matches')} text={t('et-ydna-matches')}/>
          : <div className="members-list">{data.matches.map((m, k) => (
              <div className="member-row" key={k}>
                <div>
                  <strong>{m.person || m.ownerName || m.haplogroup}</strong>
                  <small>{m.haplogroup}{m.treeName ? ' · ' + t('tm-in-tree') + ' «' + m.treeName + '»' + (m.ownerName ? ' (' + m.ownerName + ')' : '') : ''}</small>
                </div>
                <span className="ann-when">{m.closeness}%</span>
              </div>
            ))}</div>}
      </section>
    </>}
    {editing && <EditHaplogroupModal treeId={treeId} profile={{ id: editing.id, y_haplogroup: editing.haplogroup }}
      onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}/>}
  </>;
}

// ---------------------------------------------------------------------------
// Модалки профилей, совпадений и гаплогрупп
// ---------------------------------------------------------------------------
function EditHaplogroupModal({ treeId, profile, onClose, onSaved }) {
  const { t } = useLang();
  const [value, setValue] = useState(profile.y_haplogroup || '');
  const [source, setSource] = useState(profile.y_haplogroup_source || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id, {
        method: 'PATCH',
        body: JSON.stringify({ yHaplogroup: value.trim(), yHaplogroupSource: source.trim() })
      });
      onSaved();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{profile.testing_company}</span>
      <h2>{t('dna-haplogroup')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('dna-haplogroup')}
        <input autoFocus value={value} onChange={e => setValue(e.target.value)} placeholder="R1a-M458"/>
      </label>
      <label>{t('dna-lineage-source')}<input value={source} onChange={e => setSource(e.target.value)} required={!!value.trim()}/></label>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{t('dna-haplo-hint')}</p>
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={busy}>{busy ? t('s-saving') : t('s-save')}</Button>
      </div>
    </div>
  </div>;
}

// Отдельное явное согласие на сравнение ДНК: текст, последствия, отзыв и отдельная галочка;
// кнопка активна только после неё. Формулировки требуют проверки юристом.
export function DnaConsentModal({ treeId, profile, onClose, onGiven }) {
  const { t } = useLang();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/consent', {
        method: 'POST', body: JSON.stringify({ version: DNA_CONSENT_VERSION })
      });
      onGiven();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="dna-consent-title">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{profile.testing_company}{profile.kit_reference ? ' · ' + profile.kit_reference : ''}</span>
      <h2 id="dna-consent-title">{t('dna-consent-title')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <p>{t('dna-consent-text')}</p>
      <p>{t('dna-consent-warn')}</p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('dna-consent-withdraw')}</p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('dna-consent-who')}</p>
      <label className="dna-share">
        <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>
        <span>{t('dna-consent-check')}</span>
      </label>
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={!agreed || busy}>{t('dna-consent-accept')}</Button>
      </div>
    </div>
  </div>;
}

// Раскрытие профиля тем, с кем найдено совпадение: отдельное согласие со своей галочкой и
// предпросмотром «что видит другая сторона». Формулировки требуют проверки юристом.
export function DnaDisclosureModal({ treeId, profile, onClose, onGiven }) {
  const { t } = useLang();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/grants/disclosure', {
        method: 'POST', body: JSON.stringify({ version: DNA_CONSENT_VERSION })
      });
      onGiven();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="dna-disclosure-title">
      <button className="modal-close" aria-label={t('b-cancel')} onClick={onClose}><X/></button>
      <span className="eyebrow">{profile.testing_company}{profile.kit_reference ? ' · ' + profile.kit_reference : ''}</span>
      <h2 id="dna-disclosure-title">{t('dna-disclosure-title')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <p>{t('dna-disclosure-text')}</p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('dna-disclosure-without')}</p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('dna-disclosure-with')}</p>
      <label className="dna-share">
        <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>
        <span>{t('dna-disclosure-check')}</span>
      </label>
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={!agreed || busy}>{t('dna-disclosure-accept')}</Button>
      </div>
    </div>
  </div>;
}

function AddDnaProfileModal({ treeId, people, onClose, onCreated }) {
  const { t } = useLang();
  const [testingCompany, setTestingCompany] = useState('');
  const [kitReference, setKitReference] = useState('');
  const [testedAt, setTestedAt] = useState('');
  const [personId, setPersonId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!testingCompany.trim()) { setError(t('v-company')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles', {
        method: 'POST',
        body: JSON.stringify({ testingCompany: testingCompany.trim(), kitReference: kitReference.trim() || undefined, testedAt: testedAt || undefined, personId: personId || undefined, notes: notes.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-test')}</span>
      <h2>{t('b-add-dna')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-company')}<input autoFocus value={testingCompany} onChange={e => setTestingCompany(e.target.value)} placeholder="23andMe, MyHeritage, FamilyTreeDNA…"/></label>
      <div className="form-grid">
        <label>{t('f-kit')}<input value={kitReference} onChange={e => setKitReference(e.target.value)}/></label>
        <label>{t('f-test-date')}<input type="date" value={testedAt} onChange={e => setTestedAt(e.target.value)}/></label>
      </div>
      <label>Чей это тест
        <select value={personId} onChange={e => setPersonId(e.target.value)}>
          <option value="">— не привязано —</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <label>{t('f-note')}<textarea rows="3" value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function DnaProfileView({ treeId, profile, onBack }) {
  const { t } = useLang();
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [rawFileDocId, setRawFileDocId] = useState(profile.raw_file_document_id || null);
  const [raw, setRaw] = useState(profile);
  const [uploading, setUploading] = useState(false);
  const [pendingFile, setPendingFile] = useState(null);
  const [grants, setGrants] = useState(NO_GRANTS);
  // Если оба согласия на этот набор уже даны (прежняя загрузка), повторно их не спрашиваем.
  const [grantsDone, setGrantsDone] = useState(!!(profile.rights_active && profile.storage_active));
  const fileInputRef = useRef(null);

  function handleFileChange(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (grantsDone) uploadFile(file, NO_GRANTS); else { setGrants(NO_GRANTS); setPendingFile(file); }
  }

  async function uploadFile(file, given) {
    setUploading(true);
    setError('');
    try {
      const body = await apiUpload('/trees/' + treeId + '/dna/profiles/' + profile.id + '/file', file, grantsDone ? {} : uploadFields(given));
      setPendingFile(null);
      setGrantsDone(true);
      setRawFileDocId(body.documentId);
      if (body.report) setRaw(r => ({ ...r, raw_file_document_id: body.documentId, raw_status: body.report.status,
        raw_vendor: body.report.vendor, raw_snp_count: body.report.totalSnps, raw_y_snp_count: body.report.ySnps,
        raw_y_called_count: body.report.yCalled }));
    } catch (err) {
      const code = err.body && err.body.error;
      // Согласие могло быть отозвано или текст обновлён: снова спрашиваем обе галочки.
      if (code === 'CONSENT_REQUIRED' || code === 'CONSENT_VERSION_MISMATCH') { setGrantsDone(false); setGrants(NO_GRANTS); setPendingFile(file); }
      setError(t('x-upload') + (code || err.message));
    } finally {
      setUploading(false);
    }
  }

  const load = useCallback(async () => {
    try { const body = await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/matches'); setMatches(body.matches); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [treeId, profile.id]);
  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-match'))) return;
    await apiFetch('/trees/' + treeId + '/dna/matches/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <button className="text-button" onClick={onBack} style={{ marginBottom: 16 }}>← Назад к тестам</button>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <PageTitle eyebrow={t('p-dna')} title={profile.testing_company} description={profile.kit_reference ? t('o-kit-p') + profile.kit_reference : t('o-matches-found')}/>
    <section className="panel" style={{ marginBottom: 16 }}>
      <h3 style={{ marginBottom: 10 }}>{t('dna-raw-file')}</h3>
      <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleFileChange}/>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {rawFileDocId && (
          <a className="button secondary" style={{ textDecoration: 'none' }}
             href={'/api/trees/' + treeId + '/documents/' + rawFileDocId + '/file'} download>
            <Download size={15}/> Скачать файл
          </a>
        )}
        <Button secondary onClick={() => fileInputRef.current && fileInputRef.current.click()} disabled={uploading}>
          {uploading ? t('s-adding') : (rawFileDocId ? 'Заменить файл' : 'Загрузить файл теста')}
        </Button>
      </div>
      {pendingFile && <>
        <p style={{ marginTop: 12 }}>{pendingFile.name}</p>
        <DnaUploadConsent grants={grants} onChange={setGrants} disabled={uploading}/>
        <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
          <Button onClick={() => uploadFile(pendingFile, grants)} disabled={!grants.rights || !grants.storage || uploading}>
            {uploading ? t('s-adding') : t('s-upload')}
          </Button>
          <Button secondary onClick={() => setPendingFile(null)} disabled={uploading}>{t('b-cancel')}</Button>
        </div>
      </>}
      <p style={{ marginTop: 12 }}><DnaRawSummary profile={{ ...raw, raw_file_document_id: rawFileDocId }} t={t}/></p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: 10 }}>{t('dna-raw-hint')}</p>
    </section>
    <section className="panel">
      {matches === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       matches.length === 0 ? <EmptyState icon={Dna} title={t('e-matches')} text={t('dna-no-matches-text')}/> :
       <table className="persons-table">
         <thead><tr><th>{t('f-firstname')}</th><th>{t('f-relation')}</th><th>{t('f-shared-cm')}</th><th></th></tr></thead>
         <tbody>{matches.map(m => (
           <tr key={m.id}>
             <td><strong>{m.matched_name}</strong>{m.notes && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{m.notes}</div>}</td>
             <td>{m.in_my_tree && m.relation_word_key ? t(m.relation_word_key) : m.is_auto ? t('dna-estimate-unverified') : relationLabel(m, t)}</td>
             <td>{m.shared_cm != null ? m.shared_cm + ' сМ' : '—'}{m.shared_segments != null ? ' / ' + m.shared_segments + ' сегм.' : ''}</td>
             <td><button className="text-button" onClick={() => handleDelete(m.id)}><Trash2 size={14}/></button></td>
           </tr>
         ))}</tbody>
       </table>
      }
    </section>
  </>;
}

export default DnaView;
