import React from 'react';
import { useLang } from '../../i18n.jsx';
import { Button } from '../../shared/ui.jsx';
import { kitLabel, segmentCsv, chromosomeRows, compareVerdict } from './dnaModel.js';

// Результат сравнения двух своих наборов: суммы, родство по дереву и по ДНК, хромосомы, таблица сегментов, качество входных данных.
// Общий для «Инструментов ДНК» и страницы совпадения. kits — оба набора в том же порядке, что в расчёте.
export default function CompareResult({ result, kits }) {
  const { t } = useLang();
  function download() {
    const url = URL.createObjectURL(new Blob([segmentCsv(result)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'gamlb-candidate-segments-grch37.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="panel" aria-live="polite"><h3>{t('dna-comparison-result')}</h3>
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
      <tbody>{result.quality.map((q, i) => <tr key={i}><td>{kitLabel(kits[i] || {})}</td><td>{q.totalSnps}</td><td>{q.noCalls}</td><td>{q.duplicates}</td><td>{q.conflicts}</td></tr>)}</tbody>
    </table></div>
  </section>;
}
