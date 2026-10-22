// Модуль форума и колоний: список тем по региональным разделам и конфессиям,
// страница темы с вложениями, навигация по колониям в шапке и модерация
// предложенных поселений. Выделен из main.jsx.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MessageCircle, Plus, AlertCircle, Flame, ChevronLeft, ChevronRight, ChevronDown, FileText, Paperclip, Download, X, Search, Pencil, Flag, Bell, BellOff } from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { PageTitle, Button, EmptyState } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import {
  FORUM_SECTION_IDS, FORUM_CONFESSION_IDS, FORUM_RUBRIC_GROUPS, MAX_RUBRICS_PER_TOPIC,
  forumSectionKey, forumSectionDescKey, forumConfessionKey, forumRubricKey
} from '../../forumSections.js';
import { colonyHeadingKey } from '../../colonyHeadings.js';
import ForumNavigation from './ForumNavigation.jsx';

// ==================== ФОРУМ ====================
// Слева — рубрикатор тем (несколько рубрик, фильтр «И»). Раздел и конфессия
// остаются отдельными фильтрами над списком.

const FORUM_ACCEPT = '.jpg,.jpeg,.png,.pdf,.doc,.docx';
const FORUM_MAX_FILE_BYTES = 10 * 1024 * 1024;
// Расширение проверяется и здесь, и на сервере. Клиентская проверка нужна,
// чтобы не гнать заведомо негодный файл по сети; решение принимает сервер.
const FORUM_ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx'];

function forumFileProblem(file, t) {
  const dot = file.name.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  if (!FORUM_ALLOWED_EXTENSIONS.includes(extension)) return t('forum-file-type') + file.name;
  if (file.size > FORUM_MAX_FILE_BYTES) return t('forum-file-too-large') + file.name;
  return null;
}

/**
 * Отправляет файлы к уже созданному сообщению. Своя функция, а не apiUpload:
 * там одно поле file, здесь несколько файлов одним запросом.
 */
async function uploadForumFiles(postId, files) {
  const form = new FormData();
  for (const file of files) form.append('files', file);
  const res = await fetch('/api/forum/posts/' + postId + '/attachments', {
    method: 'POST', credentials: 'include', body: form
  });
  if (res.status === 401) { window.location.href = '/'; throw new Error('UNAUTHENTICATED'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || ('HTTP_' + res.status)); err.body = body; throw err; }
  return body;
}

const forumIsImage = mimeType => typeof mimeType === 'string' && mimeType.startsWith('image/');

// Порог «горячей темы»: столько ответов должно набраться, чтобы у темы
// появился значок пламени, как в списке тем на wolgadeutsche.
const FORUM_HOT_REPLIES = 20;

const FORUM_LOCALES = { ru: 'ru-RU', de: 'de-DE', en: 'en-GB' };

/** Дата и время сообщения на языке интерфейса. */
function forumDate(value, lang) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(FORUM_LOCALES[lang] || FORUM_LOCALES.ru) + ', ' +
    date.toLocaleTimeString(FORUM_LOCALES[lang] || FORUM_LOCALES.ru, { hour: '2-digit', minute: '2-digit' });
}

/** Выбор файлов с проверкой и показом уже выбранного списка. */
function ForumFilePicker({ files, onChange, error }) {
  const { t } = useLang();
  const inputRef = useRef(null);

  function pick(event) {
    const picked = Array.from(event.target.files || []);
    onChange(files.concat(picked));
    // Сброс значения: иначе повторный выбор того же файла не вызовет change.
    if (inputRef.current) inputRef.current.value = '';
  }

  return <div className="forum-picker">
    <input ref={inputRef} type="file" multiple accept={FORUM_ACCEPT} onChange={pick} style={{ display: 'none' }}/>
    <button type="button" className="forum-attach-button" onClick={() => inputRef.current && inputRef.current.click()}>
      <Paperclip size={15}/> {t('forum-attach')}
    </button>
    <small className="forum-attach-hint">{t('forum-attach-hint')}</small>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {files.length > 0 && <ul className="forum-picked">
      {files.map((file, index) => (
        <li key={file.name + index}>
          <FileText size={14}/> <span>{file.name}</span>
          <button type="button" className="member-action" onClick={() => onChange(files.filter((_, i) => i !== index))}>
            {t('b-delete')}
          </button>
        </li>
      ))}
    </ul>}
  </div>;
}

/** Вложения одного сообщения: картинки миниатюрами, документы строками. */
function ForumAttachments({ attachments, canDelete, onDeleted }) {
  const { t } = useLang();
  if (!attachments || attachments.length === 0) return null;

  async function remove(id) {
    if (!window.confirm(t('c-attachment'))) return;
    await apiFetch('/forum/attachments/' + id, { method: 'DELETE' });
    onDeleted();
  }

  return <div className="forum-attach-list">
    {attachments.map(attachment => (
      <div className="forum-attach-item" key={attachment.id}>
        {forumIsImage(attachment.mime_type) && attachment.has_thumbnail
          ? <img src={'/api/forum/attachments/' + attachment.id + '/thumbnail'} alt={attachment.original_name}/>
          : <span className="forum-attach-icon"><FileText size={20}/></span>}
        <div className="forum-attach-meta">
          <strong>{attachment.original_name}</strong>
          <a href={'/api/forum/attachments/' + attachment.id + '/file'}>
            <Download size={13}/> {t('forum-download')}
          </a>
        </div>
        {canDelete && <button className="member-action" onClick={() => remove(attachment.id)}>{t('b-delete')}</button>}
      </div>
    ))}
  </div>;
}

// Плашка в рубриках группы «Судьбы XX века»: данные живых людей без согласия запрещены.
const FATES_LEAVES = (FORUM_RUBRIC_GROUPS.find(group => group.id === 'fates') || { leaves: [] }).leaves;
const hasFatesRubric = ids => (ids || []).some(id => FATES_LEAVES.includes(id));

function ForumFatesNotice() {
  const { t } = useLang();
  return <div className="forum-fates-warning" role="note">
    <AlertCircle size={16} aria-hidden="true"/><span>{t('forum-fates-warning')}</span>
  </div>;
}

function ForumRubricPicker({ value, onChange }) {
  const { t } = useLang();
  return <fieldset className="forum-rubric-picker">
    <legend>{t('forum-rub-pick')}</legend>
    {FORUM_RUBRIC_GROUPS.map(group => <div key={group.id} className="forum-rubric-group">
      <strong>{t(forumRubricKey(group.id))}</strong>
      {group.leaves.map(id => <label key={id} className="forum-rubric-option">
        <input type="checkbox" checked={value.includes(id)}
          disabled={!value.includes(id) && value.length >= MAX_RUBRICS_PER_TOPIC}
          onChange={() => onChange(value.includes(id) ? value.filter(r => r !== id) : [...value, id])}/>
        {t(forumRubricKey(id))}
      </label>)}
    </div>)}
  </fieldset>;
}

const FORUM_REPORT_REASONS = ['spam', 'abuse', 'living_person_data', 'off_topic', 'other'];

function ForumReportModal({ target, onClose }) {
  const { t } = useLang();
  const [reason, setReason] = useState('spam');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setError('');
    try {
      await apiFetch('/forum/reports', {
        method: 'POST',
        body: JSON.stringify({ ...target, reason, details: details.trim() || undefined })
      });
      setSent(true);
    } catch (e) {
      const code = (e.body && e.body.error) || e.message;
      const key = 'forum-report-' + code;
      setError(t(key) !== key ? t(key) : t('x-error') + code);
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <h2>{t('forum-report-title')}</h2>
      {sent ? <p>{t('forum-report-sent')}</p> : <>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        <label>{t('forum-report-reason')}
          <select className="forum-select" value={reason} onChange={e => setReason(e.target.value)}>
            {FORUM_REPORT_REASONS.map(id => <option key={id} value={id}>{t('forum-report-reason-' + id)}</option>)}
          </select>
        </label>
        <label>{t('forum-report-details')}
          <textarea rows="3" maxLength={500} value={details} onChange={e => setDetails(e.target.value)}/>
        </label>
      </>}
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        {!sent && <Button onClick={submit} disabled={busy}>{t('forum-report-send')}</Button>}
      </div>
    </div>
  </div>;
}

function ForumView({ user, colonyTree, heading, motherColony, settlement, onColonyTreeChanged }) {
  const { t, lang } = useLang();
  const [searchText, setSearchText] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [searchError, setSearchError] = useState('');

  async function runSearch(pageNumber) {
    const q = searchText.trim();
    setSearchError('');
    if (q.length < 3) { setSearchError(t('forum-search-short')); return; }
    try {
      setSearchResult(await apiFetch('/forum/search?q=' + encodeURIComponent(q) + '&page=' + pageNumber));
    } catch (e) { setSearchError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }
  function clearSearch() { setSearchText(''); setSearchResult(null); setSearchError(''); }
  const [sections, setSections] = useState(null);
  const [topics, setTopics] = useState(null);
  const [paging, setPaging] = useState({ total: 0, page: 1, pageCount: 1 });
  const [page, setPage] = useState(1);
  const [section, setSection] = useState('');
  const [confession, setConfession] = useState('');
  const [rubrics, setRubrics] = useState([]);
  const [noRubric, setNoRubric] = useState(false);
  const [openGroup, setOpenGroup] = useState('');
  const [showModeration, setShowModeration] = useState(false);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [openTopicId, setOpenTopicId] = useState(null);

  const loadSections = useCallback(async () => {
    try { setSections(await apiFetch('/forum/sections')); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);

  const loadTopics = useCallback(async () => {
    const query = ['page=' + page];
    if (section) query.push('category=' + encodeURIComponent(section));
    if (confession) query.push('confession=' + encodeURIComponent(confession));
    if (rubrics.length > 0) query.push('rubric=' + rubrics.map(encodeURIComponent).join(','));
    if (noRubric) query.push('no_rubric=1');
    if (settlement) query.push('settlement=' + encodeURIComponent(settlement));
    else if (motherColony) query.push('mother=' + encodeURIComponent(motherColony));
    else if (heading) query.push('heading=' + encodeURIComponent(heading));
    try {
      const body = await apiFetch('/forum/topics?' + query.join('&'));
      setTopics(body.topics);
      setPaging({ total: body.total_count, page: body.page, pageCount: body.total_pages });
    } catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [section, confession, rubrics, noRubric, heading, motherColony, settlement, page]);

  useEffect(() => { loadSections(); }, [loadSections]);
  useEffect(() => { loadTopics(); }, [loadTopics]);
  // Смена фильтра возвращает на первую страницу: третьей страницы
  // в только что выбранном разделе может не быть вовсе. Колония теперь
  // выбирается в шапке (App), но страница списка тем всё равно должна
  // сброситься при её смене — heading/motherColony/settlement пришли
  // пропсами и остаются в зависимостях.
  useEffect(() => { setPage(1); }, [section, confession, rubrics, noRubric, heading, motherColony, settlement]);

  function toggleRubric(id) {
    setNoRubric(false);
    setRubrics(current => current.includes(id) ? current.filter(r => r !== id)
      : current.length >= MAX_RUBRICS_PER_TOPIC ? current : [...current, id]);
  }
  function toggleNoRubric() { setRubrics([]); setNoRubric(current => !current); }
  function resetRubrics() { setRubrics([]); setNoRubric(false); }

  function reload() { loadSections(); loadTopics(); }

  if (openTopicId) {
    return <ForumTopicView topicId={openTopicId} user={user}
      onBack={() => { setOpenTopicId(null); reload(); }}/>;
  }


  return <>
    <PageTitle eyebrow={t('p-community')} title={t('h-forum')} description={t('d-forum')}
      action={<div style={{ display: 'flex', gap: 10 }}>
        {user && user.role === 'admin' && <Button secondary onClick={() => setShowModeration(true)}>
          {t('colony-suggestions-pending')}
        </Button>}
        <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-topic2')}</Button>
      </div>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <form className="forum-search" role="search" onSubmit={e => { e.preventDefault(); runSearch(1); }}>
      <input type="search" aria-label={t('forum-search-ph')} placeholder={t('forum-search-ph')} maxLength={100}
        value={searchText} onChange={e => setSearchText(e.target.value)}/>
      <button type="submit" className="button"><Search size={15}/> {t('forum-search-btn')}</button>
      {searchResult && <button type="button" className="button secondary" onClick={clearSearch}>{t('forum-search-clear')}</button>}
    </form>
    {searchError && <div className="form-error"><AlertCircle size={15}/> {searchError}</div>}
    {searchResult && <section className="panel forum-search-results">
      <p>{searchResult.total_count + ' ' + t('forum-search-count')}</p>
      {searchResult.results.length === 0 ? <p>{t('forum-search-none')}</p> : <ul>
        {searchResult.results.map(r => <li key={(r.postId || r.topicId) + r.kind}>
          <button className="text-button" onClick={() => setOpenTopicId(r.topicId)}>
            <span className="forum-badge muted">{t(r.kind === 'topic' ? 'forum-search-topic' : 'forum-search-post')}</span> {r.title}
          </button>
          {r.snippet && <small>{r.snippet}</small>}
        </li>)}
      </ul>}
      {searchResult.total_pages > 1 && <nav className="forum-pager">
        <button disabled={searchResult.page <= 1} onClick={() => runSearch(searchResult.page - 1)}><ChevronLeft size={15}/></button>
        <span>{searchResult.page + ' / ' + searchResult.total_pages}</span>
        <button disabled={searchResult.page >= searchResult.total_pages} onClick={() => runSearch(searchResult.page + 1)}><ChevronRight size={15}/></button>
      </nav>}
    </section>}
    {hasFatesRubric(rubrics) && <ForumFatesNotice/>}
    <div className="forum-wrapper">
      <div className="forum-body">
        <ForumNavigation rubrics={rubrics} noRubric={noRubric} openGroup={openGroup}
          counts={sections && sections.rubrics ? Object.fromEntries(sections.rubrics.map(r => [r.id, r.topicCount])) : null}
          unclassifiedCount={sections ? sections.unclassifiedCount : null}
          onToggleRubric={toggleRubric} onToggleNoRubric={toggleNoRubric} onReset={resetRubrics}
          onToggleGroup={id => setOpenGroup(current => current === id ? '' : id)}/>
        <section className="panel forum-topics forum-main-content">
        <header className="forum-section-head">
          <span className="forum-total">{paging.total + ' ' + t('forum-topics-total')}</span>
          <select className="forum-select" aria-label={t('forum-section')} value={section} onChange={e => setSection(e.target.value)}>
            <option value="">{t('forum-section-pick')}</option>
            {FORUM_SECTION_IDS.map(id => <option key={id} value={id}>{t(forumSectionKey(id))}</option>)}
          </select>
          <select className="forum-select" aria-label={t('forum-confession')} value={confession} onChange={e => setConfession(e.target.value)}>
            <option value="">{t('forum-confession-none')}</option>
            {FORUM_CONFESSION_IDS.map(id => <option key={id} value={id}>{t(forumConfessionKey(id))}</option>)}
          </select>
        </header>
        {topics === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
         topics.length === 0 ? <EmptyState icon={MessageCircle} title={t('e-topics')} text={t('et-topics')}
           action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-topic2')}</Button>}/> :
         <><div className="forum-table-scroll"><table className="persons-table forum-table">
           <thead><tr>
             <th>{t('forum-col-topic')}</th>
             <th className="forum-num">{t('forum-col-answers')}</th>
             <th className="forum-num">{t('forum-col-views')}</th>
             <th className="forum-last">{t('forum-col-last')}</th>
           </tr></thead>
           <tbody>{topics.map(topic => (
             <tr key={topic.id} className="forum-topic-row" onClick={() => setOpenTopicId(topic.id)}>
               <td>
                 <div className="forum-topic-title">
                   {topic.post_count >= FORUM_HOT_REPLIES && <Flame size={14} className="forum-hot" aria-hidden="true"/>}
                   <strong>{topic.title}</strong>
                 </div>
                 <small>{(topic.created_by_name || '—') + ' · ' + forumDate(topic.created_at, lang)}</small>
                 <div className="forum-badges">
                   <span className="forum-badge">{t(forumSectionKey(topic.category))}</span>
                   {topic.confession && <span className="forum-badge muted">
                     {t(forumConfessionKey(topic.confession))}
                   </span>}
                   {(topic.rubric_ids || []).map(id => <span key={id} className="forum-badge muted">{t(forumRubricKey(id))}</span>)}
                 </div>
               </td>
               <td className="forum-num">{topic.post_count}</td>
               <td className="forum-num">{topic.views_count}</td>
               <td className="forum-last">
                 {topic.last_activity
                   ? <><strong>{topic.last_author_name || '—'}</strong><small>{forumDate(topic.last_activity, lang)}</small></>
                   : <small>—</small>}
               </td>
             </tr>
           ))}</tbody>
         </table></div>
         {paging.pageCount > 1 && <nav className="forum-pager">
           <button className="forum-page" disabled={paging.page <= 1} onClick={() => setPage(paging.page - 1)}>
             <ChevronLeft size={15}/>
           </button>
           {Array.from({ length: paging.pageCount }, (_, i) => i + 1).map(number => (
             <button key={number} className={'forum-page' + (number === paging.page ? ' active' : '')}
               onClick={() => setPage(number)}>{number}</button>
           ))}
           <button className="forum-page" disabled={paging.page >= paging.pageCount} onClick={() => setPage(paging.page + 1)}>
             <ChevronRight size={15}/>
           </button>
         </nav>}</>
        }
        </section>
      </div>
    </div>
    {showAdd && <AddForumTopicModal defaultSection={section} defaultConfession={confession} defaultRubrics={rubrics}
      defaultSettlementId={settlement || null}
      onClose={() => setShowAdd(false)}
      onCreated={id => { setShowAdd(false); reload(); setOpenTopicId(id); }}/>}
    {showModeration && <ColonySuggestionsModeration
      onClose={() => setShowModeration(false)}
      onChanged={onColonyTreeChanged}/>}
  </>;
}

function ColonySuggestionsModeration({ onClose, onChanged }) {
  const { t } = useLang();
  const [suggestions, setSuggestions] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setSuggestions((await apiFetch('/forum/colony-suggestions')).suggestions); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function decide(id, action) {
    try {
      await apiFetch('/forum/colony-suggestions/' + id + '/' + action, { method: 'POST' });
      load();
      if (action === 'accept') onChanged();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <h2>{t('colony-suggestions-pending')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {!suggestions ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       suggestions.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>—</p> :
       <div className="members-list">{suggestions.map(s => (
         <div className="member-row" key={s.id}>
           <div>
             <strong>{[s.name_de, s.name_ru].filter(Boolean).join(' / ')}</strong>
             <small>{s.mother_colony_name} · {s.proposed_by_name || '—'}{s.founded_year ? ' · ' + s.founded_year : ''}</small>
             {s.note && <small>{s.note}</small>}
           </div>
           <div style={{ display: 'flex', gap: 8 }}>
             <button className="member-action" onClick={() => decide(s.id, 'accept')}>{t('colony-suggest-accept')}</button>
             <button className="member-action" onClick={() => decide(s.id, 'reject')}>{t('colony-suggest-reject')}</button>
           </div>
         </div>
       ))}</div>}
    </div>
  </div>;
}

export function SuggestSettlementModal({ motherColonyId, motherColonyName, onClose }) {
  const { t } = useLang();
  const [nameDe, setNameDe] = useState('');
  const [nameRu, setNameRu] = useState('');
  const [year, setYear] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!nameDe.trim() && !nameRu.trim()) { setError(t('colony-suggest-need-name')); return; }
    setBusy(true);
    try {
      await apiFetch('/forum/colony-suggestions', {
        method: 'POST',
        body: JSON.stringify({
          motherColonyId,
          nameDe: nameDe.trim() || undefined,
          nameRu: nameRu.trim() || undefined,
          foundedYear: year.trim() ? Number(year.trim()) : undefined,
          note: note.trim() || undefined
        })
      });
      setSent(true);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{motherColonyName}</span>
      <h2>{t('colony-suggest-settlement')}</h2>
      {sent ? <p>{t('colony-suggest-sent')}</p> : <>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        <label>{t('colony-suggest-name-de')}<input value={nameDe} onChange={e => setNameDe(e.target.value)}/></label>
        <label>{t('colony-suggest-name-ru')}<input value={nameRu} onChange={e => setNameRu(e.target.value)}/></label>
        <label>{t('colony-suggest-year')}<input type="number" value={year} onChange={e => setYear(e.target.value)}/></label>
        <label>{t('colony-suggest-note')}<textarea rows="3" value={note} onChange={e => setNote(e.target.value)}/></label>
        <div className="modal-actions">
          <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
          <Button onClick={submit} disabled={busy}>{busy ? t('s-sending') : t('s-create')}</Button>
        </div>
      </>}
    </div>
  </div>;
}

/**
 * Выпадающее меню меню колоний: заголовок → материнская колония → село,
 * той же разметкой, что верхнее меню кабинета (.cab-menu-drop) — не отдельный
 * остров стиля. Клик по строке одновременно выбирает этот уровень фильтром
 * и раскрывает вложенный список; повторный клик по раскрытой строке
 * сворачивает список, не снимая фильтр.
 */
/**
 * Все 12 заголовков колоний — постоянно видимые пункты одной строки между
 * хлебными крошками и полем поиска (тот же паттерн cab-menu-item/cab-menu-btn/
 * cab-menu-drop, что у верхнего меню кабинета). Каждый заголовок — отдельная
 * кнопка со своим выпадающим деревом «материнская колония → село», а не общая
 * кнопка «Колонии» со всеми заголовками внутри одного списка. Открыт не более
 * одного выпадающего списка сразу: клик по другому заголовку закрывает
 * предыдущий, как в обычном горизонтальном меню.
 */
export function ColonyTopNav({ tree, heading, motherColony, settlement, onSelectHeading, onSelectMother, onSelectSettlement, onSuggest }) {
  const { t } = useLang();
  const [openHeadingId, setOpenHeadingId] = useState(null);
  const [expandedMother, setExpandedMother] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!openHeadingId) return;
    function onOutside(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpenHeadingId(null); }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openHeadingId]);

  function pickHeading(h) {
    onSelectHeading(h.id);
    setOpenHeadingId(prev => prev === h.id ? null : h.id);
    setExpandedMother(null);
  }
  function pickMother(h, m) {
    onSelectMother(h.id, m.id);
    setExpandedMother(prev => prev === m.id ? null : m.id);
  }
  function pickSettlement(h, m, st) {
    onSelectSettlement(h.id, m.id, st.id);
    setOpenHeadingId(null);
  }

  return <nav className="forum-colony-topnav" ref={rootRef}>
    {(tree || []).map(h => <div key={h.id} className="cab-menu-item">
      <button type="button"
        className={'cab-menu-btn' + (openHeadingId === h.id ? ' open' : '') + (heading === h.id ? ' current' : '')}
        onClick={() => pickHeading(h)}>
        {t(colonyHeadingKey(h.id))}<ChevronRight size={11} className="cab-menu-caret"/>
      </button>
      <div className={'cab-menu-drop' + (openHeadingId === h.id ? ' open' : '')}>
        {h.motherColonies.map(m => <div key={m.id}>
          <button className={motherColony === m.id && settlement === '' ? 'current' : ''} onClick={() => pickMother(h, m)}>
            {expandedMother === m.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {m.name}
          </button>
          {expandedMother === m.id && <>
            {m.settlements.map(st => (
              <button key={st.id} style={{ paddingLeft: 26 }} className={settlement === st.id ? 'current' : ''}
                onClick={() => pickSettlement(h, m, st)}>
                {(st.name_de || st.name_ru) + (st.name_de && st.name_ru ? ' / ' + st.name_ru : '')}
                {st.status === 'needs_verification' ? ' (' + t('colony-needs-verification') + ')' : ''}
              </button>
            ))}
            <button style={{ paddingLeft: 26, color: '#d9a441' }} onClick={() => { onSuggest({ id: m.id, name: m.name }); setOpenHeadingId(null); }}>
              <Plus size={12}/> {t('colony-suggest-settlement')}
            </button>
          </>}
        </div>)}
      </div>
    </div>)}
  </nav>;
}

/**
 * Свёрнутая версия того же меню — на узких экранах, где 12 отдельных
 * пунктов не помещаются в строку, они собираются в один пункт «Колонии»
 * с тем же деревом внутри. Показывается и прячется медиа-запросом
 * (см. .forum-colony-topnav-wide/-collapsed в styles.css), а не измерением
 * ширины в JS: и надёжнее при масштабировании страницы, и не мигает при
 * изменении размера окна.
 */
export function ColonyTopNavCollapsed({ tree, heading, motherColony, settlement, onSelectHeading, onSelectMother, onSelectSettlement, onSuggest }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [expandedHeading, setExpandedHeading] = useState(null);
  const [expandedMother, setExpandedMother] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const headingRow = tree && heading ? tree.find(h => h.id === heading) : null;
  const motherRow = headingRow ? headingRow.motherColonies.find(m => m.id === motherColony) : null;
  const settlementRow = motherRow ? motherRow.settlements.find(s => s.id === settlement) : null;
  let label = t('colony-menu-title');
  if (settlementRow) label = settlementRow.name_de || settlementRow.name_ru;
  else if (motherRow) label = motherRow.name;
  else if (headingRow) label = t(colonyHeadingKey(headingRow.id));

  function pickHeading(h) {
    onSelectHeading(h.id);
    setExpandedHeading(prev => prev === h.id ? null : h.id);
    setExpandedMother(null);
  }
  function pickMother(h, m) {
    onSelectMother(h.id, m.id);
    setExpandedMother(prev => prev === m.id ? null : m.id);
  }
  function pickSettlement(h, m, st) {
    onSelectSettlement(h.id, m.id, st.id);
    setOpen(false);
  }

  return <div className="cab-menu-item forum-colony-topnav-collapsed" ref={rootRef}>
    <button type="button" className={'cab-menu-btn' + (open ? ' open' : '') + (heading ? ' current' : '')}
      onClick={() => setOpen(o => !o)}>
      {label}<ChevronRight size={12} className="cab-menu-caret"/>
    </button>
    <div className={'cab-menu-drop' + (open ? ' open' : '')}>
      {(tree || []).map(h => <div key={h.id}>
        <button className={heading === h.id && motherColony === '' ? 'current' : ''} onClick={() => pickHeading(h)}>
          {expandedHeading === h.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {t(colonyHeadingKey(h.id))}
        </button>
        {expandedHeading === h.id && h.motherColonies.map(m => <div key={m.id}>
          <button style={{ paddingLeft: 26 }} className={motherColony === m.id && settlement === '' ? 'current' : ''}
            onClick={() => pickMother(h, m)}>
            {expandedMother === m.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {m.name}
          </button>
          {expandedMother === m.id && <>
            {m.settlements.map(st => (
              <button key={st.id} style={{ paddingLeft: 40 }} className={settlement === st.id ? 'current' : ''}
                onClick={() => pickSettlement(h, m, st)}>
                {(st.name_de || st.name_ru) + (st.name_de && st.name_ru ? ' / ' + st.name_ru : '')}
                {st.status === 'needs_verification' ? ' (' + t('colony-needs-verification') + ')' : ''}
              </button>
            ))}
            <button style={{ paddingLeft: 40, color: '#d9a441' }} onClick={() => { onSuggest({ id: m.id, name: m.name }); setOpen(false); }}>
              <Plus size={12}/> {t('colony-suggest-settlement')}
            </button>
          </>}
        </div>)}
      </div>)}
    </div>
  </div>;
}

function AddForumTopicModal({ defaultSection, defaultConfession, defaultRubrics, defaultSettlementId, onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [section, setSection] = useState(defaultSection || '');
  const [confession, setConfession] = useState(defaultConfession || '');
  const [rubricIds, setRubricIds] = useState(defaultRubrics || []);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function changeFiles(next) {
    for (const file of next) {
      const problem = forumFileProblem(file, t);
      if (problem) { setFileError(problem); return; }
    }
    setFileError('');
    setFiles(next);
  }

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-topic')); return; }
    if (!section) { setError(t('v-section')); return; }
    if (rubricIds.length === 0) { setError(t('forum-rub-required')); return; }
    setBusy(true);
    try {
      const created = await apiFetch('/forum/topics', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), category: section, confession: confession || null, rubricIds,
          settlementId: defaultSettlementId || null
        })
      });
      // Файлы прикладываются к сообщению, поэтому без первого сообщения
      // их прикладывать некуда: тема создаётся, файлы остаются у человека.
      if (body.trim()) {
        const post = await apiFetch('/forum/topics/' + created.topic.id + '/posts', {
          method: 'POST', body: JSON.stringify({ body: body.trim() })
        });
        if (files.length > 0) await uploadForumFiles(post.post.id, files);
      }
      onCreated(created.topic.id);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-topic')}</span>
      <h2>{t('b-new-topic')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-heading')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ph-searching')}/></label>
      <label>{t('forum-section')}
        <select className="forum-select" value={section} onChange={e => setSection(e.target.value)}>
          <option value="">{t('forum-section-pick')}</option>
          {FORUM_SECTION_IDS.map(id => (
            <option key={id} value={id}>{t(forumSectionKey(id))}</option>
          ))}
        </select>
      </label>
      <label>{t('forum-confession')}
        <select className="forum-select" value={confession} onChange={e => setConfession(e.target.value)}>
          <option value="">{t('forum-confession-none')}</option>
          {FORUM_CONFESSION_IDS.map(id => (
            <option key={id} value={id}>{t(forumConfessionKey(id))}</option>
          ))}
        </select>
      </label>
      <ForumRubricPicker value={rubricIds} onChange={setRubricIds}/>
      {hasFatesRubric(rubricIds) && <ForumFatesNotice/>}
      <label>{t('f-firstmsg')}<textarea rows="4" value={body} onChange={e => setBody(e.target.value)}/></label>
      {body.trim() !== '' && <ForumFilePicker files={files} onChange={changeFiles} error={fileError}/>}
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-create')}</Button>
      </div>
    </div>
  </div>;
}

function ForumTopicView({ topicId, user, onBack }) {
  const { t, lang } = useLang();
  const [data, setData] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [editText, setEditText] = useState('');
  const [editingTopic, setEditingTopic] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [topicRubrics, setTopicRubrics] = useState([]);
  const [reportTarget, setReportTarget] = useState(null);
  const [reply, setReply] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await apiFetch('/forum/topics/' + topicId)); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [topicId]);
  useEffect(() => { load(); }, [load]);

  function changeFiles(next) {
    for (const file of next) {
      const problem = forumFileProblem(file, t);
      if (problem) { setFileError(problem); return; }
    }
    setFileError('');
    setFiles(next);
  }

  async function submitReply() {
    if (!reply.trim()) return;
    setBusy(true);
    try {
      const created = await apiFetch('/forum/topics/' + topicId + '/posts', {
        method: 'POST', body: JSON.stringify({ body: reply.trim() })
      });
      if (files.length > 0) await uploadForumFiles(created.post.id, files);
      setReply('');
      setFiles([]);
      load();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(id) {
    if (!window.confirm(t('c-message'))) return;
    await apiFetch('/forum/posts/' + id, { method: 'DELETE' });
    load();
  }

  async function savePost(id) {
    if (!editText.trim()) return;
    try {
      await apiFetch('/forum/posts/' + id, { method: 'PATCH', body: JSON.stringify({ body: editText.trim() }) });
      setEditingPost(null);
      load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  async function saveTopic() {
    if (!topicTitle.trim()) { setError(t('v-topic')); return; }
    if (topicRubrics.length === 0) { setError(t('forum-rub-required')); return; }
    try {
      await apiFetch('/forum/topics/' + topicId, {
        method: 'PATCH',
        body: JSON.stringify({ title: topicTitle.trim(), confession: data.topic.confession || null, rubricIds: topicRubrics })
      });
      setEditingTopic(false);
      setError('');
      load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  const canManage = post => post.author_id === (user && user.id) || (user && user.role === 'admin');
  const isMine = authorId => Boolean(user) && authorId === user.id;

  async function toggleMute() {
    const muted = Boolean(data.topic.muted);
    try {
      await apiFetch('/forum/topics/' + topicId + '/mute', { method: muted ? 'DELETE' : 'PUT' });
      setData(current => ({ ...current, topic: { ...current.topic, muted: !muted } }));
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  return <>
    <button className="text-button" onClick={onBack} style={{ marginBottom: 16 }}>{t('forum-back')}</button>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {reportTarget && <ForumReportModal target={reportTarget} onClose={() => setReportTarget(null)}/>}
    {!data ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> : <>
      <PageTitle eyebrow={t('p-topic')} title={data.topic.title} description={t('o-author-p') + (data.topic.created_by_name || '—')}
        action={<div className="forum-post-actions">
          {isMine(data.topic.created_by) && !editingTopic && <button className="member-action" onClick={() => {
            setTopicTitle(data.topic.title); setTopicRubrics(data.topic.rubric_ids || []); setEditingTopic(true);
          }}><Pencil size={13} aria-hidden="true"/> {t('forum-edit')}</button>}
          {user && <button className="member-action" onClick={toggleMute}>
            {data.topic.muted ? <BellOff size={13} aria-hidden="true"/> : <Bell size={13} aria-hidden="true"/>}
            {' ' + t(data.topic.muted ? 'forum-unmute' : 'forum-mute')}</button>}
          {user && !isMine(data.topic.created_by) && <button className="member-action"
            onClick={() => setReportTarget({ topicId: data.topic.id })}><Flag size={13} aria-hidden="true"/> {t('forum-report')}</button>}
        </div>}/>
      {data.topic.edited_at && <small className="forum-edited">{t('forum-edited') + ' · ' + forumDate(data.topic.edited_at, lang)}</small>}
      {editingTopic && <section className="panel forum-edit-box">
        <label>{t('f-heading')}<input value={topicTitle} onChange={e => setTopicTitle(e.target.value)}/></label>
        <ForumRubricPicker value={topicRubrics} onChange={setTopicRubrics}/>
        <div className="modal-actions">
          <Button secondary onClick={() => setEditingTopic(false)}>{t('b-cancel')}</Button>
          <Button onClick={saveTopic}>{t('forum-save')}</Button>
        </div>
      </section>}
      {hasFatesRubric(data.topic.rubric_ids) && <ForumFatesNotice/>}
      <div className="forum-breadcrumb">
        <span className="forum-badge">{t(forumSectionKey(data.topic.category))}</span>
        {data.topic.confession && <span className="forum-badge muted">
          {t(forumConfessionKey(data.topic.confession))}
        </span>}
        {(data.topic.rubric_ids || []).map(id => <span key={id} className="forum-badge muted">{t(forumRubricKey(id))}</span>)}
      </div>
      <section className="panel">
        {data.posts.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>{t('et-replies')}</p> :
         <div className="members-list">{data.posts.map(p => (
           <div className="member-row forum-post-row" key={p.id}>
             <div>
               <strong>{p.author_name || '—'}</strong>
               {editingPost === p.id ? <>
                 <textarea rows="4" value={editText} onChange={e => setEditText(e.target.value)} style={{ width: '100%', margin: '8px 0' }}/>
                 <div className="forum-post-actions">
                   <button className="member-action" onClick={() => savePost(p.id)}>{t('forum-save')}</button>
                   <button className="member-action" onClick={() => setEditingPost(null)}>{t('b-cancel')}</button>
                 </div>
               </> : <small style={{ whiteSpace: 'pre-wrap' }}>{p.body}</small>}
               {p.edited_at && <small className="forum-edited">{t('forum-edited') + ' · ' + forumDate(p.edited_at, lang)}</small>}
               <ForumAttachments attachments={p.attachments} canDelete={canManage(p)} onDeleted={load}/>
             </div>
             <div className="forum-post-actions">
               {isMine(p.author_id) && editingPost !== p.id && <button className="member-action"
                 onClick={() => { setEditingPost(p.id); setEditText(p.body); }}>{t('forum-edit')}</button>}
               {user && !isMine(p.author_id) && <button className="member-action"
                 onClick={() => setReportTarget({ postId: p.id })}>{t('forum-report')}</button>}
               {canManage(p) && <button className="member-action" onClick={() => deletePost(p.id)}>{t('b-delete')}</button>}
             </div>
           </div>
         ))}</div>
        }
        <div style={{ marginTop: 20 }}>
          <textarea rows="3" value={reply} onChange={e => setReply(e.target.value)} placeholder={t('ph-reply')} style={{ width: '100%', marginBottom: 12 }}/>
          <ForumFilePicker files={files} onChange={changeFiles} error={fileError}/>
          <Button onClick={submitReply} disabled={busy || !reply.trim()}>{busy ? t('s-sending') : t('s-reply')}</Button>
        </div>
      </section>
    </>}
  </>;
}

export default ForumView;
