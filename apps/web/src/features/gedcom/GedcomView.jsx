// Модуль GEDCOM: импорт файла в новое дерево и ссылка на экспорт.
// Выделен из main.jsx.
//
// Каждый файл создаёт новое дерево (слово владельца 22.11.2026): название берётся из имени
// файла, а если загрузка не удалась, пустое дерево удаляется. Импорт в существующее дерево
// больше не делается, поэтому дублей от повторной загрузки в то же дерево не бывает.
import React, { useRef, useState } from 'react';
import { Upload, FileJson, Download, AlertCircle } from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { PageTitle } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { treeNameFromFile } from './gedcomTreeName.js';
import { gedcomImportError } from './gedcomImportError.js';

function ImportGedcomView({ treeId, onTreeCreated }) {
  const { t } = useLang();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function handleFile(file) {
    if (!file) return;
    setBusy(true); setError(''); setResult(null);
    let created = null;
    let imported = false;
    let emptyFile = false;
    try {
      const name = treeNameFromFile(file.name, t('imp-default-name'));
      const treeBody = await apiFetch('/trees', { method: 'POST', body: JSON.stringify({ name }) });
      created = treeBody.tree;
      const body = await apiUpload('/trees/' + created.id + '/import/gedcom', file);
      // Файл без людей — тоже неудача: пустое дерево не создаём.
      if (!body.imported || !Number(body.imported.people)) { emptyFile = true; throw new Error('EMPTY_GEDCOM'); }
      imported = true;
      setResult({ ...body.imported, tree: created });
      await onTreeCreated(created);
    } catch (e) {
      // Загрузка не удалась — пустое дерево не оставляем; если сбой после успешной загрузки, дерево остаётся.
      if (created && !imported) await apiFetch('/trees/' + created.id, { method: 'DELETE' }).catch(() => {});
      setError(gedcomImportError(t, e, emptyFile));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return <>
    <PageTitle eyebrow={t('p-import')} title={t('h-gedcom')} description={t('d-import')}/>
    <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:24}}>
      <section className="panel">
        <h3 style={{marginBottom:16}}><Upload size={18} style={{verticalAlign:'middle', marginRight:8}}/>{t('b-import')}</h3>
        <p style={{fontSize:'1.05rem', marginBottom:12}}>{t('imp-new-tree-note')}</p>
        <input ref={fileRef} type="file" accept=".ged,.gedx" style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])}/>
        <div className="import-area" onClick={() => !busy && fileRef.current && fileRef.current.click()} style={{ cursor: busy ? 'default' : 'pointer' }}>
          <FileJson size={52}/><h3>{busy ? t('s-importing') : t('o-drop')}</h3><p>{t('b-or')}<button className="text-button-inline" type="button" disabled={busy}>{t('b-click-select')}</button></p><small>{t('b-formats')}</small>
        </div>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        {result && <div className="history-item"><span className="history-icon">✓</span><div>
          <strong>{t('imp-created')}: {result.tree.name}</strong>
          <small>{result.people} человек · {result.relationships} связей</small>
          <small><a href={'/tree/' + result.tree.id}>{t('imp-open-tree')}</a> · <a href="/app?section=cabinet&tab=trees">{t('imp-to-trees')}</a></small>
        </div></div>}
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
