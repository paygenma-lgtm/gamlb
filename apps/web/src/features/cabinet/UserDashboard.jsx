// Панель кабинета пользователя: краткое резюме выбранного дерева. Только чтение
// готовых маршрутов (summary, stats); приватность
// живых людей применяет сервер, клиент ничего не дописывает и не записывает.
import React, { useEffect, useState } from 'react';
import { BookOpen, Heart, Image as ImageIcon, Network, Users } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { useLang } from '../../i18n.jsx';
import { Metric, PageIntro, useText } from '../../admin.jsx';
import { pickSummary } from './dashboardData.js';

// Независимая загрузка блока: сбой одного маршрута не гасит остальные.
function useApi(path) {
  const [state, setState] = useState({ data: null, error: '', loading: Boolean(path) });
  useEffect(() => {
    if (!path) { setState({ data: null, error: '', loading: false }); return undefined; }
    let cancelled = false;
    setState({ data: null, error: '', loading: true });
    apiFetch(path)
      .then(data => { if (!cancelled) setState({ data, error: '', loading: false }); })
      .catch(e => { if (!cancelled) setState({ data: null, error: (e.body && e.body.error) || e.message, loading: false }); });
    return () => { cancelled = true; };
  }, [path]);
  return state;
}

export default function UserDashboard({ user, tree, treeId, ownsTree }) {
  const { t } = useLang();
  const { number, date } = useText();
  const summary = useApi(ownsTree && treeId ? `/trees/${treeId}/summary` : null);
  const stats = useApi(ownsTree && treeId ? `/trees/${treeId}/stats` : null);

  const s = pickSummary(summary.data);
  const st = stats.data;
  const first = (user && (user.firstName || (user.name || '').split(' ')[0])) || '';
  const shown = value => (value != null ? number(value) : '—');
  const gender = st ? `${number(st.male)} ${t('cab-male')} · ${number(st.female)} ${t('cab-female')}` : null;

  return <>
    <PageIntro title={first ? `${t('cab-hello')}, ${first}` : t('cab-hello')} description={tree ? `${tree.name} — ${t('cab-dash-desc')}` : t('cab-dash-desc')}
      actions={tree ? <a className="primary-button" href={'/tree/' + treeId} style={{ textDecoration: 'none' }}>{t('cab-open-tree')}</a> : null}/>

    {ownsTree
      ? <div className="metrics-grid">
          <Metric icon={Users} label={t('cab-m-people')} value={shown(s && s.people)} tone="blue" note={gender || (summary.error ? t('x-error') + summary.error : '')}/>
          <Metric icon={Heart} label={t('cab-m-families')} value={shown(s && s.families)} tone="green"/>
          <Metric icon={BookOpen} label={t('cab-m-sources')} value={shown(s && s.sources)} tone="amber"/>
          <Metric icon={ImageIcon} label={t('cab-m-docs')} value={shown(st && st.documents)} tone="purple"/>
          <Metric icon={Network} label={t('cab-m-events')} value={shown(s && s.events)} tone="blue" note={s && s.last_update ? `${t('cab-updated')}: ${date(s.last_update)}` : ''}/>
        </div>
      : <section className="admin-card cu-note"><p>{t('cab-shared-note')}</p></section>}
  </>;
}
