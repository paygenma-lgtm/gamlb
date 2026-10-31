import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Upload, FileText, Image, Download, Sparkles, AlertCircle, X, Trash2, BookOpen, Plus } from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { PageTitle, Button, EmptyState } from '../../shared/ui.jsx';
import { displayName } from '../../shared/people.js';
import { useLang } from '../../i18n.jsx';
import { safeHref } from '../../safeHref.js';

const SOURCE_TYPES = ['Документ', 'Архив', 'Церковная книга', 'Метрическая книга', 'Перепись', 'Медиа', 'Публикация', 'Другое'];
const SOURCE_TYPE_KEYS = { 'Документ': 'st-document', 'Архив': 'st-archive', 'Церковная книга': 'st-church', 'Метрическая книга': 'st-metric', 'Перепись': 'st-census', 'Медиа': 'st-media', 'Публикация': 'st-publication', 'Другое': 'ev-other' };

function PhotosView({ treeId, people }) {
  const { t } = useLang();
  const [documents, setDocuments] = useState(null);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [openDoc, setOpenDoc] = useState(null);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents');
      setDocuments(body.documents);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId]);

  useEffect(() => { load(); }, [load]);

  async function handleFiles(fileList) {
    setError('');
    setUploading(true);
    try {
      for (const file of fileList) {
        await apiUpload('/trees/' + treeId + '/documents', file);
      }
      await load();
    } catch (e) {
      const msgs = { UNSUPPORTED_FILE_TYPE: t('v-filetype'), FILE_TOO_LARGE: t('v-filesize') };
      setError(msgs[(e.body && e.body.error)] || (t('x-upload') + ((e.body && e.body.error) || e.message)));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('c-file'))) return;
    await apiFetch('/trees/' + treeId + '/documents/' + id, { method: 'DELETE' });
    setOpenDoc(null);
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-photos')} title={t('h-my-photos')} description={t('d-photos')} action={
      <Button onClick={() => fileRef.current && fileRef.current.click()} disabled={uploading}>
        <Upload size={17}/> {uploading ? t('s-uploading') : t('s-upload')}
      </Button>
    }/>
    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,application/pdf" multiple style={{ display: 'none' }} onChange={e => { if (e.target.files.length) handleFiles(e.target.files); e.target.value = ''; }}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {documents === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       documents.length === 0 ? <EmptyState icon={Image} title={t('e-nothing')} text={t('et-photos')} action={<Button onClick={() => fileRef.current && fileRef.current.click()}><Upload size={17}/> {t('s-upload2')}</Button>}/> :
       <div className="photo-grid">{documents.map(d => (
         <button key={d.id} className="photo-tile" onClick={() => setOpenDoc(d)}>
           {d.mime_type.startsWith('image/')
             ? <img src={'/api/trees/' + treeId + '/documents/' + d.id + '/file'} alt={d.description || d.original_name} loading="lazy"/>
             : <div className="photo-tile-pdf"><FileText size={28}/><span>PDF</span></div>
           }
           <div className="photo-tile-caption">
             <small>{d.description || d.original_name}</small>
             {d.given_name && <em>{[d.given_name, d.surname].filter(Boolean).join(' ')}</em>}
           </div>
         </button>
       ))}</div>
      }
    </section>
    {openDoc && <PhotoDetailModal treeId={treeId} doc={openDoc} people={people} onClose={() => setOpenDoc(null)} onDelete={() => handleDelete(openDoc.id)} onChanged={async d => { await load(); setOpenDoc(d); }}/>}
  </>;
}

function PhotoDetailModal({ treeId, doc, people, onClose, onDelete, onChanged }) {
  const { t } = useLang();
  const [description, setDescription] = useState(doc.description || '');
  const [takenDate, setTakenDate] = useState(doc.taken_date || '');
  const [personId, setPersonId] = useState(doc.person_id || '');
  const [saving, setSaving] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrText, setOcrText] = useState(doc.ocr_text || '');
  const [ocrError, setOcrError] = useState('');

  async function runOcr() {
    setOcrRunning(true); setOcrError('');
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents/' + doc.id + '/ocr', { method: 'POST' });
      setOcrText(body.ocrText);
    } catch (e) {
      const msgs = { OCR_ONLY_FOR_IMAGES: t('v-ocr-pdf') };
      setOcrError(msgs[(e.body && e.body.error)] || (t('x-ocr') + ((e.body && e.body.error) || e.message)));
    } finally {
      setOcrRunning(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents/' + doc.id, {
        method: 'PATCH',
        body: JSON.stringify({ description, takenDate: takenDate || undefined, personId: personId || null })
      });
      onChanged(body.document);
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 560 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      {doc.mime_type.startsWith('image/')
        ? <img src={'/api/trees/' + treeId + '/documents/' + doc.id + '/file'} alt={doc.description || doc.original_name} style={{ width: '100%', borderRadius: 10, marginBottom: 16 }}/>
        : <a className="button secondary" href={'/api/trees/' + treeId + '/documents/' + doc.id + '/file'} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', display: 'inline-flex', marginBottom: 16 }}><FileText size={17}/> {t('b-open-pdf')}</a>
      }
      <label>{t('f-caption')}<input value={description} onChange={e => setDescription(e.target.value)} placeholder={t('ph-wedding')}/></label>
      <div className="form-grid">
        <label>{t('f-photodate')}<input value={takenDate} onChange={e => setTakenDate(e.target.value)} placeholder="1952"/></label>
        <label>Человек
          <select value={personId} onChange={e => setPersonId(e.target.value)}>
            <option value="">— не привязано —</option>
            {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
          </select>
        </label>
      </div>
      {doc.mime_type.startsWith('image/') && <div style={{ marginBottom: 16 }}>
        <Button secondary onClick={runOcr} disabled={ocrRunning}><Sparkles size={15}/> {ocrRunning ? t('s-ocr-running') : (ocrText ? t('s-ocr-again') : t('s-ocr'))}</Button>
        {ocrError && <div className="form-error" style={{ marginTop: 10 }}><AlertCircle size={15}/> {ocrError}</div>}
        {ocrText && <textarea readOnly rows="5" value={ocrText} style={{ width: '100%', marginTop: 10, fontSize: '0.82rem' }}/>}
      </div>}
      <div className="modal-actions">
        <button className="detail-btn secondary" onClick={onDelete}><Trash2 size={14}/> {t('b-delete2')}</button>
        <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
      </div>
    </div>
  </div>;
}

export function SourcesView({ treeId, people }) {
  const { t } = useLang();
  const [sources, setSources] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [openSourceId, setOpenSourceId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/sources');
      setSources(body.sources);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId]);

  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-source'))) return;
    await apiFetch('/trees/' + treeId + '/sources/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-sources')} title={t('h-sources')} description={t('d-sources')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-source')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {sources === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       sources.length === 0 ? <EmptyState icon={BookOpen} title={t('e-sources')} text={t('et-sources')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-source')}</Button>}/> :
       <div className="source-grid">{sources.map(s => (
         <article className="source-card" key={s.id} style={{ cursor: 'pointer' }} onClick={() => setOpenSourceId(s.id)}>
           <div className="source-icon"><FileText size={20}/></div>
           <div>
             <span className="source-type">{s.source_type}{s.publication_date ? ' · ' + s.publication_date : ''}</span>
             <h3>{s.title}</h3>
             <span className={s.citation_count > 0 ? 'status good' : 'status warning'}>{s.citation_count > 0 ? s.citation_count + ' цитат' : t('o-nocit')}</span>
           </div>
           <button className="text-button" onClick={e => { e.stopPropagation(); handleDelete(s.id); }}><Trash2 size={14}/></button>
         </article>
       ))}</div>
      }
    </section>
    {showAdd && <AddSourceModal treeId={treeId} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
    {openSourceId && <SourceDetailModal treeId={treeId} sourceId={openSourceId} people={people} onClose={() => setOpenSourceId(null)} onChanged={load}/>}
  </>;
}

function AddSourceModal({ treeId, onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState(SOURCE_TYPES[0]);
  const [repository, setRepository] = useState('');
  const [author, setAuthor] = useState('');
  const [publicationDate, setPublicationDate] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-source')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/sources', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), sourceType, repository: repository.trim() || undefined, author: author.trim() || undefined, publicationDate: publicationDate.trim() || undefined, url: url.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-source-title">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-source')}</span>
      <h2 id="add-source-title">{t('b-add-source')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-title')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ph-metric')}/></label>
      <label>{t('f-type')}<select value={sourceType} onChange={e => setSourceType(e.target.value)}>{SOURCE_TYPES.map(st => <option key={st} value={st}>{t(SOURCE_TYPE_KEYS[st] || 'ev-other')}</option>)}</select></label>
      <div className="form-grid">
        <label>{t('f-repo')}<input value={repository} onChange={e => setRepository(e.target.value)} placeholder={t('ph-gako')}/></label>
        <label>{t('f-author')}<input value={author} onChange={e => setAuthor(e.target.value)} placeholder={t('f-optional')}/></label>
      </div>
      <div className="form-grid">
        <label>{t('f-pubdate')}<input value={publicationDate} onChange={e => setPublicationDate(e.target.value)} placeholder="1880"/></label>
        <label>{t('f-url')}<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      </div>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function SourceDetailModal({ treeId, sourceId, people, onClose, onChanged }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [showAddCitation, setShowAddCitation] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/sources/' + sourceId);
      setData(body);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId, sourceId]);

  useEffect(() => { load(); }, [load]);

  async function handleDeleteCitation(id) {
    if (!window.confirm(t('c-citation'))) return;
    await apiFetch('/trees/' + treeId + '/citations/' + id, { method: 'DELETE' });
    load();
    onChanged();
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 620 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {!data ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> : <>
        <span className="eyebrow">{data.source.source_type}</span>
        <h2>{data.source.title}</h2>
        <div className="detail-row"><span>{t('f-archive-c')}</span><strong>{data.source.repository || '—'}</strong></div>
        <div className="detail-row"><span>{t('f-author-c')}</span><strong>{data.source.author || '—'}</strong></div>
        <div className="detail-row"><span>{t('f-date-c')}</span><strong>{data.source.publication_date || '—'}</strong></div>
        {data.source.url && <div className="detail-row"><span>{t('f-link-c')}</span><strong>{safeHref(data.source.url) ? <a href={safeHref(data.source.url)} target="_blank" rel="noreferrer">{data.source.url}</a> : data.source.url}</strong></div>}

        <h3 style={{ marginTop: 24 }}>Цитаты ({data.citations.length})</h3>
        {data.citations.length === 0
          ? <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t('et-citations')}</p>
          : <div className="members-list">{data.citations.map(c => (
              <div key={c.id} className="member-row">
                <div>
                  <strong>{c.given_name ? [c.given_name, c.surname].filter(Boolean).join(' ') : t('o-noperson')}</strong>
                  <small>{[c.page && (t('o-page-p') + c.page), c.record_number && ('№ ' + c.record_number)].filter(Boolean).join(' · ') || c.quote || '—'}</small>
                </div>
                <button className="member-action" onClick={() => handleDeleteCitation(c.id)}>{t('b-delete')}</button>
              </div>
            ))}</div>
        }
        <Button secondary onClick={() => setShowAddCitation(true)} style={{ marginTop: 16 }}><Plus size={16}/> {t('b-add-citation')}</Button>
      </>}
    </div>
    {showAddCitation && <AddCitationModal treeId={treeId} sourceId={sourceId} people={people} onClose={() => setShowAddCitation(false)} onCreated={() => { setShowAddCitation(false); load(); onChanged(); }}/>}
  </div>;
}

function AddCitationModal({ treeId, sourceId, people, onClose, onCreated }) {
  const { t } = useLang();
  const [personId, setPersonId] = useState('');
  const [page, setPage] = useState('');
  const [recordNumber, setRecordNumber] = useState('');
  const [quote, setQuote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/sources/' + sourceId + '/citations', {
        method: 'POST',
        body: JSON.stringify({ personId: personId || undefined, page: page.trim() || undefined, recordNumber: recordNumber.trim() || undefined, quote: quote.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()} style={{ zIndex: 11 }}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-citation')}</span>
      <h2>{t('b-link-person')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>Человек (необязательно)
        <select value={personId} onChange={e => setPersonId(e.target.value)}>
          <option value="">— не привязывать —</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <div className="form-grid">
        <label>{t('f-page')}<input value={page} onChange={e => setPage(e.target.value)} placeholder="12"/></label>
        <label>{t('f-recordno')}<input value={recordNumber} onChange={e => setRecordNumber(e.target.value)} placeholder="45"/></label>
      </div>
      <label>{t('f-citation')}<textarea rows="3" value={quote} onChange={e => setQuote(e.target.value)} placeholder={t('f-exact')}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

export default PhotosView;
