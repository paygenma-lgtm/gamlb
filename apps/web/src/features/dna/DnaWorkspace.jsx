import React, { useCallback, useEffect, useState } from 'react';
import DnaView from './DnaView.jsx';
import { apiFetch } from '../../shared/api.js';
import { useLang } from '../../i18n.jsx';
import { PageTitle, Button } from '../../shared/ui.jsx';
import { DNA_SECTIONS, SECTION_KEYS, kitLabel, segmentCsv, chromosomeRows, compareVerdict } from './dnaModel.js';
import './dna-workspace.css';

function message(t, error) {
  const key = 'dna-error-' + error.message;
  return t(key) === key ? t('dna-error-generic') : t(key);
}
function useDnaResource(url) {
  const [data, setData] = useState(null), [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(r => r + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(null);
    apiFetch(url, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) setData(value); }).catch(e => { if (!controller.signal.aborted) setError(e); });
    return () => controller.abort();
  }, [url, revision]);
  return { data, error, reload };
}
function ResourceState({ error, reload }) {
  const { t } = useLang();
  return <section className="panel">{error ? <><p role="alert">{message(t, error)}</p><Button onClick={reload}>{t('dna-retry')}</Button></> : <p role="status">{t('b-loading')}</p>}</section>;
}
export default function DnaWorkspace({ section, treeId, people, onNavigate }) {
  const { t } = useLang();
  if (!treeId) return <section className="panel"><p>{t('dna-select-tree')}</p></section>;
  return <div className="dna-workspace">
    <nav className="dna-section-nav" aria-label={t('top-dna')}>
      {DNA_SECTIONS.map(id => <a key={id} href={'/app?section=' + id} aria-current={section === id ? 'page' : undefined} onClick={e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault(); onNavigate(id);
      }}>{t('dna-section-' + SECTION_KEYS[id])}</a>)}
    </nav>
    {section === 'dna' && <DnaView key="overview" treeId={treeId} people={people} mode="overview" onNavigate={onNavigate}/>}
    {section === 'dna-matches' && <><p className="dna-explanation">{t('dna-candidate-warning')}</p><DnaView key="matches" treeId={treeId} people={people} mode="matches" onNavigate={onNavigate}/></>}
    {section === 'dna-kits' && <><p className="dna-explanation">{t('dna-owner-only')}</p><DnaView key="kits" treeId={treeId} people={people} mode="kits" onNavigate={onNavigate}/></>}
    {(section === 'ydna' || section === 'mtdna') && <LineageView key={section} kind={section === 'ydna' ? 'y' : 'mt'} treeId={treeId} onNavigate={onNavigate}/>}
    {section === 'dna-tools' && <DnaTools treeId={treeId} onNavigate={onNavigate}/>}
  </div>;
}
function LineageView({ kind, treeId, onNavigate }) {
  const { t } = useLang();
  const { data, error, reload } = useDnaResource('/trees/' + treeId + '/dna/lineages/' + kind);
  const [selected, setSelected] = useState(''), [haplogroup, setHaplogroup] = useState(''), [source, setSource] = useState('');
  const [saving, setSaving] = useState(false), [saveError, setSaveError] = useState(null), [saved, setSaved] = useState(false);
  const profiles = data?.profiles || [];
  useEffect(() => {
    if (!data) return;
    const p = profiles.find(p => p.id === selected) || profiles[0];
    if (p) { setSelected(p.id); setHaplogroup(p.haplogroup || ''); setSource(p.source || ''); }
  }, [data, selected]);
  async function save(e) {
    e.preventDefault(); setSaving(true); setSaveError(null); setSaved(false);
    try {
      const body = kind === 'y' ? { yHaplogroup: haplogroup.trim(), yHaplogroupSource: source.trim() } : { mtHaplogroup: haplogroup.trim(), mtHaplogroupSource: source.trim() };
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + selected, { method: 'PATCH', body: JSON.stringify(body) });
      setSaved(true); reload();
    } catch (e) { setSaveError(e); } finally { setSaving(false); }
  }
  async function lineageConsent(enabled) {
    setSaving(true); setSaveError(null);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + selected + '/lineage-consent/' + kind,
        { method: 'PATCH', body: JSON.stringify({ enabled, version: '2026-10-lineage-v1' }) });
      reload();
    } catch (e) { setSaveError(e); } finally { setSaving(false); }
  }
  return <>
    <PageTitle eyebrow={t('top-dna')} title={t('dna-section-' + kind)} description={t('dna-lineage-description-' + kind)}/>
    <p className="dna-explanation">{t('dna-lineage-warning')}</p>
    {!data ? <ResourceState error={error} reload={reload}/> : !profiles.length ? <section className="panel"><p>{t('dna-no-kits')}</p><Button onClick={() => onNavigate('dna-kits')}>{t('dna-section-kits')}</Button></section> : <>
      <form className="panel dna-lineage-form" onSubmit={save}>
        <h3>{t('dna-lab-result')}</h3>
        <label>{t('dna-kit')}<select value={selected} onChange={e => { setSelected(e.target.value); setSaved(false); setSaveError(null); }} disabled={saving}>
          {profiles.map(p => <option key={p.id} value={p.id}>{kitLabel(p)}</option>)}
        </select></label>
        <label>{t('dna-lineage-group')}<input value={haplogroup} onChange={e => { setHaplogroup(e.target.value); setSaved(false); }} maxLength={60} disabled={saving}/></label>
        <label>{t('dna-lineage-source')}<input value={source} onChange={e => { setSource(e.target.value); setSaved(false); }} maxLength={500} required={!!haplogroup.trim()} disabled={saving}/></label>
        <p className="dna-explanation">{t('dna-source-hint')}</p>
        {saveError && <p role="alert">{message(t, saveError)}</p>}
        {saved && <p role="status">{t('dna-saved')}</p>}
        <Button disabled={saving || !selected}>{saving ? t('b-loading') : t('s-save')}</Button>
        <fieldset className="dna-lineage-consent" disabled={saving}>
          <legend>{t('dna-lineage-consent-title')}</legend>
          <p>{t('dna-lineage-consent-text')}</p>
          <label><input type="checkbox" checked={!!profiles.find(p => p.id === selected)?.lineageConsent} onChange={e => lineageConsent(e.target.checked)}/><span>{t('dna-lineage-consent-check')}</span></label>
        </fieldset>
      </form>
      <section className="panel">
        <h3>{t('dna-lineage-results')}</h3>
        <div className="dna-table-wrap"><table className="persons-table"><thead><tr><th>{t('dna-kit')}</th><th>{t('dna-lineage-group')}</th><th>{t('dna-lineage-source')}</th><th>{t('dna-called-lineage-markers')}</th><th>{t('dna-share')}</th></tr></thead>
          <tbody>{profiles.map(p => <tr key={p.id}><td>{kitLabel(p)}</td><td>{p.haplogroup || '—'}</td><td>{p.source || '—'}</td><td>{p.calledMarkers ?? '—'}</td><td>{t(p.sharing ? 'dna-active' : 'dna-inactive')}</td></tr>)}</tbody>
        </table></div>
        <Button secondary onClick={() => onNavigate('dna-kits')}>{t('dna-manage-consents')}</Button>
      </section>
      <section className="panel"><h3>{t('dna-lineage-exact-matches')}</h3>
        {!data.matches.length ? <p>{t('dna-no-lineage-matches')}</p> : <div className="members-list">{data.matches.map((m, i) => <div className="member-row" key={i}><div>
          <strong>{m.person || t('dna-anonymous')}</strong><small>{m.haplogroup} · {t('dna-same-reported-group')}</small>
          {m.treeName && <small>{m.treeName}{m.ownerName ? ' · ' + m.ownerName : ''}</small>}
        </div></div>)}</div>}
        {data.truncated && <p>{t('dna-results-limited')}</p>}
      </section>
    </>}
  </>;
}
function DnaTools({ treeId, onNavigate }) {
  const { t } = useLang();
  const { data, error, reload } = useDnaResource('/trees/' + treeId + '/dna/profiles');
  const [a, setA] = useState(''), [b, setB] = useState(''), [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false), [compareError, setCompareError] = useState(null);
  const profiles = data?.profiles || [];
  const eligible = profiles.filter(p => p.raw_file_document_id && p.share_for_matching && p.consent_active && p.rights_active && p.storage_active);
  useEffect(() => { setResult(null); setCompareError(null); }, [a, b]);
  async function compare(e) {
    e.preventDefault(); setBusy(true); setResult(null); setCompareError(null);
    try {
      const value = await apiFetch('/trees/' + treeId + '/dna/compare', { method: 'POST', body: JSON.stringify({ profileA: a, profileB: b }) });
      setResult(value);
    } catch (e) { setCompareError(e); } finally { setBusy(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([segmentCsv(result)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'gamlb-candidate-segments-grch37.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <>
    <PageTitle eyebrow={t('top-dna')} title={t('dna-section-tools')} description={t('dna-tools-description')}/>
    <p className="dna-explanation">{t('dna-candidate-warning')}</p>
    {!data ? <ResourceState error={error} reload={reload}/> : <>
      <form className="panel" onSubmit={compare}><h3>{t('dna-compare-own-kits')}</h3>
        <p>{t('dna-compare-requirements')}</p>
        <div className="form-grid">{[[a, setA, 'dna-first-kit'], [b, setB, 'dna-second-kit']].map(([value, change, key]) => <label key={key}>{t(key)}<select value={value} onChange={e => change(e.target.value)} disabled={busy}>
          <option value="">{t('dna-select-kit')}</option>{eligible.map(p => <option key={p.id} value={p.id}>{kitLabel(p)}</option>)}
        </select></label>)}</div>
        <Button disabled={busy || !a || !b || a === b}>{busy ? t('dna-comparing') : t('dna-compare')}</Button>
        {eligible.length < 2 && <p>{t('dna-two-kits-needed')} <button type="button" className="text-button" onClick={() => onNavigate('dna-kits')}>{t('dna-section-kits')}</button></p>}
        {compareError && <p role="alert">{message(t, compareError)}</p>}
      </form>
      {result && <section className="panel" aria-live="polite"><h3>{t('dna-comparison-result')}</h3>
        <p>{result.totalCm} {t('dna-cm')} · {result.segmentCount} {t('dna-shared-segments')} · {result.sharedSnps.toLocaleString()} {t('dna-common-positions')}</p>
        {/* Родство: по дереву (если оба набора привязаны к людям и они связаны) и по ДНК (группа по сантиморганам). */}
        <div className="dna-relation-summary">
          <p><strong>{t('dna-by-tree')}:</strong> {result.samePerson ? t('dna-same-person') : result.treeRelationKey ? t(result.treeRelationKey) : t('dna-tree-unlinked')}</p>
          <p><strong>{t('dna-by-dna')}:</strong> {result.dnaRelationKey ? t(result.dnaRelationKey) : '—'}</p>
          {(result.samePerson || (result.totalCm >= 3300 && (result.coverage ?? 0) >= 0.99)) && <p className="dna-explanation">{t('dna-full-genome')}</p>}
          {!result.samePerson && <p><strong>{t('dna-verdict-' + compareVerdict(result))}</strong></p>}
        </div>
        <p className="dna-explanation">GRCh37 · {t('dna-threshold-note')}</p>
        {!result.segmentCount ? <p>{t('dna-no-candidate-segments')}</p> : <>
          <h4>{t('dna-chromosomes')}</h4><p className="dna-explanation">{t('dna-axis-note')}</p>
          <div className="dna-chromosomes" role="img" aria-label={t('dna-chromosome-description')}>
            {chromosomeRows(result).map(row => <div className="dna-chromosome" key={row.chr}><span>{row.chr}</span><svg viewBox="0 0 1000 22" preserveAspectRatio="none" aria-hidden="true">
              <rect x="0" y="5" width="1000" height="12" rx="6" className="dna-chromosome-bg"/>
              {row.segments.map((s, i) => <rect key={i} x={1000 * s.startPosition / row.end} y="3" width={Math.max(1, 1000 * (s.endPosition - s.startPosition) / row.end)} height="16" rx="3" className="dna-chromosome-segment"/>)}
            </svg></div>)}
          </div>
          <Button secondary onClick={download}>{t('dna-export-segments')}</Button>
          <div className="dna-table-wrap"><table className="persons-table"><thead><tr><th>{t('dna-chromosome')}</th><th>{t('dna-start-bp')}</th><th>{t('dna-end-bp')}</th><th>{t('dna-cm')}</th><th>{t('dna-identical-snps')}</th></tr></thead>
            <tbody>{result.segments.map((s, i) => <tr key={i}><td>{s.chromosome}</td><td>{s.startPosition.toLocaleString()}</td><td>{s.endPosition.toLocaleString()}</td><td>{s.cm}</td><td>{s.snps}</td></tr>)}</tbody>
          </table></div>
        </>}
        <h4>{t('dna-input-quality')}</h4><div className="dna-table-wrap"><table className="persons-table"><thead><tr><th>{t('dna-kit')}</th><th>{t('dna-markers')}</th><th>{t('dna-no-calls')}</th><th>{t('dna-duplicates')}</th><th>{t('dna-conflicts')}</th></tr></thead>
          <tbody>{result.quality.map((q, i) => <tr key={i}><td>{kitLabel(profiles.find(p => p.id === (i ? b : a)) || {})}</td><td>{q.totalSnps}</td><td>{q.noCalls}</td><td>{q.duplicates}</td><td>{q.conflicts}</td></tr>)}</tbody>
        </table></div>
      </section>}
    </>}
  </>;
}
