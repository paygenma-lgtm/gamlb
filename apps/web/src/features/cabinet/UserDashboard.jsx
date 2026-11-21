// Панель кабинета пользователя: краткое резюме выбранного дерева. Только чтение
// готовых маршрутов (summary, stats, activity, anniversaries); приватность
// живых людей применяет сервер, клиент ничего не дописывает и не записывает.
import React, { useEffect, useState } from 'react';
import { Activity, BookOpen, CalendarDays, FolderOpen, Heart, Image as ImageIcon, Network, Users } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { useLang } from '../../i18n.jsx';
import { CardHead, EmptyState, Metric, PageIntro, useText } from '../../admin.jsx';
import { activityLabelKey, groupActivity } from './activityLabels.js';
import { birthTip, buildTips, mergeTips, pickSummary } from './dashboardData.js';

// Выдержка из ленты: запрашиваем 20 записей, сворачиваем похожие и показываем 5 карточек; полная лента — вкладка «Лента обновлений».
const FEED_FETCH = 20;
const FEED_CARDS = 5;
// Подпись вида события в ленте дат; годовщина смерти — свой ключ, не «свадьба».
const ANN_LABEL = { birthday: 'ann-birthday', anniversary: 'ann-wedding', death: 'ann-death' };
// Блок дат на главной показывает до 50 записей (слово владельца 07.11.2026); остальные — на экране «Дни рождения».
const DATES_LIMIT = 50;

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

export default function UserDashboard({ user, tree, treeId, ownsTree, onNavigate }) {
  const { t } = useLang();
  const { number, date, dateTime } = useText();
  const summary = useApi(ownsTree && treeId ? `/trees/${treeId}/summary` : null);
  const stats = useApi(ownsTree && treeId ? `/trees/${treeId}/stats` : null);
  const activity = useApi(treeId ? `/trees/${treeId}/activity?limit=${FEED_FETCH}` : null);
  const dates = useApi(treeId ? `/trees/${treeId}/anniversaries?days=90` : null);
  // Только признак «даты рождения нет» (свои данные); ошибка и загрузка подсказку не показывают.
  const prefs = useApi('/profile-prefs');

  const feed = activity.data ? groupActivity(activity.data.activity).slice(0, FEED_CARDS) : [];
  const s = pickSummary(summary.data);
  const st = stats.data;
  const first = (user && (user.firstName || (user.name || '').split(' ')[0])) || '';
  const tips = mergeTips(ownsTree ? buildTips(s, st) : null, birthTip(prefs.data));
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

    <div className="admin-lower">
      <section className="admin-card">
        <CardHead title={t('cab-dates-title')} description={t('cab-dates-desc')}/>
        {dates.loading ? <div className="admin-loading small">{t('b-loading')}</div>
          : dates.error ? <div className="admin-error">{t('x-error')}{dates.error}</div>
          : dates.data && dates.data.anniversaries.length
            ? <div className="adm-feed">{dates.data.anniversaries.slice(0, DATES_LIMIT).map((a, i) => <div className="adm-feed-item" key={`${a.type}-${a.personId || a.relationshipId || i}`}>
                <span className="adm-feed-icon purple"><CalendarDays size={14}/></span>
                <div><strong>{a.name}</strong><small>{t(ANN_LABEL[a.type] || 'ann-wedding')} • {a.date} • {a.inDays === 0 ? t('ann-today') : `${t('ann-in')} ${a.inDays} ${t('ann-days')}`}</small></div>
              </div>)}</div>
            : <EmptyState text={t('e-anniversaries')}/>}
      </section>
      <section className="admin-card">
        <CardHead title={t('cab-feed-title')} description={t('cab-feed-desc')}
          action={<button type="button" onClick={() => onNavigate('activity')}>{t('cab-feed-all')}</button>}/>
        {activity.loading ? <div className="admin-loading small">{t('b-loading')}</div>
          : activity.error ? <div className="admin-error">{t('x-error')}{activity.error}</div>
          : feed.length
            ? <div className="adm-feed">{feed.map(item => <div className="adm-feed-item" key={item.id}>
                <span className="adm-feed-icon blue"><Activity size={14}/></span>
                <div><strong>{t(activityLabelKey(item))}{item.count > 1 ? ` ×${item.count}` : ''}{item.summary && item.action === 'create' && item.entity_type === 'person' ? ` — ${item.summary}` : ''}</strong><small>{item.user_name || '—'} • {dateTime(item.created_at)}</small></div>
              </div>)}</div>
            : <EmptyState text={t('e-activity')}/>}
      </section>
    </div>

    {(ownsTree || tips) && <section className="admin-card cu-tips">
      <CardHead title={t('cab-start-title')} description={t('cab-start-desc')}/>
      {ownsTree && (summary.loading || prefs.loading) ? <div className="admin-loading small">{t('b-loading')}</div>
        : tips === null ? null
        : tips.length
          ? <div className="adm-feed">{tips.map(tip => <button type="button" className="cu-tip" key={tip.key} onClick={() => onNavigate(tip.section)}>
              <span className="adm-feed-icon green"><FolderOpen size={14}/></span><span>{t(tip.key)}</span>
            </button>)}</div>
          : <EmptyState text={t('cab-start-done')}/>}
    </section>}
  </>;
}
