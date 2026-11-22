import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Upload, FileText, Image, Sparkles, AlertCircle, X, Trash2 } from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { PageTitle, Button, EmptyState } from '../../shared/ui.jsx';
import { displayName } from '../../shared/people.js';
import { useLang } from '../../i18n.jsx';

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

  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  // POST ставит задачу в очередь и отвечает 202; результат приходит опросом статуса.
  async function runOcr() {
    setOcrRunning(true); setOcrError('');
    const url = '/trees/' + treeId + '/documents/' + doc.id + '/ocr';
    try {
      await apiFetch(url, { method: 'POST' });
      for (let i = 0; i < 150; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!aliveRef.current) return;
        const state = await apiFetch(url);
        if (state.status === 'done') { setOcrText(state.ocrText || ''); return; }
        if (state.status === 'failed') throw Object.assign(new Error('OCR_FAILED'), { body: { error: 'OCR_FAILED' } });
      }
      throw Object.assign(new Error('OCR_TIMEOUT'), { body: { error: 'OCR_TIMEOUT' } });
    } catch (e) {
      if (!aliveRef.current) return;
      const msgs = { OCR_ONLY_FOR_IMAGES: t('v-ocr-pdf') };
      setOcrError(msgs[(e.body && e.body.error)] || (t('x-ocr') + ((e.body && e.body.error) || e.message)));
    } finally {
      if (aliveRef.current) setOcrRunning(false);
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

export default PhotosView;
