// Блок «Использование» на вкладке «Тариф и использование»: сколько деревьев, персон и
// документов у пользователя и сколько места занимают оригиналы (GET /api/user/usage).
// Только чтение; считаются деревья, где пользователь владелец.
import React, { useState, useEffect } from 'react';
import { TreePine, Users, Image as ImageIcon, HardDrive } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { useLang } from '../../i18n.jsx';
import { formatMegabytes } from './usageFormat.js';

const count = n => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString() : '—');

export default function UsageBlock() {
  const { t, lang } = useLang();
  const [state, setState] = useState({ loading: true, usage: null, error: '' });

  useEffect(() => {
    let cancelled = false;
    apiFetch('/user/usage')
      .then(body => { if (!cancelled) setState({ loading: false, usage: (body && body.usage) || null, error: '' }); })
      .catch(e => { if (!cancelled) setState({ loading: false, usage: null, error: (e.body && e.body.error) || e.message }); });
    return () => { cancelled = true; };
  }, []);

  const { loading, usage, error } = state;
  const rows = usage ? [
    { key: 'trees', icon: <TreePine size={19}/>, label: t('cab-usage-trees'), value: count(usage.trees) },
    { key: 'persons', icon: <Users size={19}/>, label: t('cab-usage-persons'), value: count(usage.persons) },
    { key: 'files', icon: <ImageIcon size={19}/>, label: t('cab-usage-files'), value: count(usage.documents) },
    { key: 'space', icon: <HardDrive size={19}/>, label: t('cab-usage-space'), value: formatMegabytes(usage.bytes, lang) }
  ] : [];

  return (
    <section className="panel settings-card usage-block" aria-labelledby="usage-title">
      <h3 id="usage-title">{t('cab-usage-title')}</h3>
      <p className="muted">{t('cab-usage-desc')}</p>
      {loading && <p className="muted">{t('b-loading')}</p>}
      {error && <p className="form-error">{t('x-error') + error}</p>}
      {rows.map(row => (
        <div className="stat-card" style={{ marginBottom: 12 }} key={row.key}>
          <span className="stat-icon gold">{row.icon}</span>
          <div><strong>{row.value}</strong><span>{row.label}</span></div>
        </div>
      ))}
    </section>
  );
}
