// Модуль GEDCOM: импорт файла в дерево и ссылка на экспорт.
// Выделен из main.jsx.
import React, { useRef, useState } from 'react';
import { Upload, FileJson, Download, AlertCircle } from 'lucide-react';
import { apiUpload } from '../../shared/api.js';
import { PageTitle } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';

function ImportGedcomView({ treeId, onImported }) {
  const { t } = useLang();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function handleFile(file) {
    if (!file) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const body = await apiUpload('/trees/' + treeId + '/import/gedcom', file);
      setResult(body.imported);
      onImported();
    } catch (e) {
      setError(t('x-import') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('p-import')} title={t('h-gedcom')} description={t('d-import')}/>
    <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:24}}>
      <section className="panel">
        <h3 style={{marginBottom:16}}><Upload size={18} style={{verticalAlign:'middle', marginRight:8}}/>{t('b-import')}</h3>
        <input ref={fileRef} type="file" accept=".ged,.gedx" style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])}/>
        <div className="import-area" onClick={() => fileRef.current && fileRef.current.click()} style={{ cursor: 'pointer' }}>
          <FileJson size={52}/><h3>{busy ? t('s-importing') : t('o-drop')}</h3><p>{t('b-or')}<button className="text-button-inline" type="button">{t('b-click-select')}</button></p><small>{t('b-formats')}</small>
        </div>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        {result && <div className="history-item"><span className="history-icon">✓</span><div><strong>{t('b-imported')}</strong><small>{result.people} человек · {result.relationships} связей</small></div></div>}
      </section>
      <section className="panel">
        <h3 style={{marginBottom:16}}><Download size={18} style={{verticalAlign:'middle', marginRight:8}}/>{t('b-export')}</h3>
        <p style={{color:'var(--text-muted)', marginBottom:20, fontSize:'0.9rem'}}>{t('d-export')}</p>
        <a className="button" href={'/api/trees/' + treeId + '/export/gedcom'} download style={{ textDecoration: 'none', display: 'inline-flex' }}><Download size={17}/> {t('b-dl-gedcom')}</a>
      </section>
    </div>
  </>;
}

// Значения сохраняются в БД как есть (русские) — менять их нельзя,

export default ImportGedcomView;
