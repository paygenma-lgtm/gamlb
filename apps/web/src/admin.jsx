import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, BarChart3, ChevronDown, Database, FileClock, LayoutDashboard,
  LogOut, Menu, Search, Settings, Shield, TreePine, UserCheck, Users, X
} from 'lucide-react';
import './admin.css';

async function api(path, options = {}) {
  const response = await fetch(`/api/admin${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
  return body;
}

const nav = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['users', 'Пользователи', Users],
  ['trees', 'Семейные деревья', TreePine],
  ['moderation', 'Модерация', Shield],
  ['audit', 'Журнал действий', FileClock],
  ['settings', 'Настройки', Settings]
];

export default function AdminApp() {
  const [active, setActive] = useState('dashboard');
  const [mobile, setMobile] = useState(false);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/settings').then(() => setMe(true)).catch(e => setError(e.message)); }, []);
  if (error) return <AccessDenied error={error}/>;
  if (!me) return <div className="admin-loading">Проверка доступа…</div>;
  return <div className="admin-shell">
    <aside className={mobile ? 'admin-sidebar open' : 'admin-sidebar'}>
      <div className="admin-brand"><span className="admin-logo">G</span><div><strong>GAMLB</strong><small>ADMINISTRATION</small></div></div>
      <div className="admin-context"><span>РАБОЧАЯ ОБЛАСТЬ</span><strong>Панель управления</strong><small><i/> Тестовая среда</small></div>
      <nav className="admin-nav">{nav.map(([id, label, Icon]) => <button key={id} className={active === id ? 'admin-nav-item active' : 'admin-nav-item'} onClick={() => { setActive(id); setMobile(false); }}><Icon size={17}/><span>{label}</span></button>)}</nav>
      <div className="admin-side-footer"><div className="admin-security"><Shield size={16}/><span><strong>Защита включена</strong><small>Доступ по роли admin</small></span></div><button className="admin-nav-item" onClick={() => { window.location.href = '/'; }}><LogOut size={17}/><span>Вернуться на сайт</span></button></div>
    </aside>
    <main className="admin-main">
      <header className="admin-topbar"><button className="admin-mobile-menu" onClick={() => setMobile(!mobile)}>{mobile ? <X/> : <Menu/>}</button><div><span className="admin-breadcrumb">GAMLB / ADMIN</span><h1>{nav.find(item => item[0] === active)?.[1]}</h1></div><div className="admin-user"><span className="admin-avatar">A</span><span><strong>Administrator</strong><small>Системный доступ</small></span><ChevronDown size={15}/></div></header>
      <div className="admin-content">
        {active === 'dashboard' && <Dashboard onNavigate={setActive}/>} 
        {active === 'users' && <UsersPage/>}
        {active === 'trees' && <TreesPage/>}
        {active === 'moderation' && <ModerationPage/>}
        {active === 'audit' && <AuditPage/>}
        {active === 'settings' && <SettingsPage/>}
      </div>
    </main>
  </div>;
}

function AccessDenied({ error }) { return <div className="admin-denied"><Shield size={44}/><h1>Доступ ограничен</h1><p>Для открытия административной панели необходима роль администратора.</p><code>{error}</code><a href="/">Вернуться на сайт</a></div>; }
function Metric({ icon: Icon, label, value, tone, note }) { return <article className="metric"><span className={`metric-icon ${tone}`}><Icon size={19}/></span><div><small>{label}</small><strong>{value}</strong><em>{note}</em></div></article>; }
function Dashboard({ onNavigate }) {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  useEffect(() => { api('/overview').then(setData).catch(e => setError(e.message)); }, []);
  if (error) return <InlineError text={error}/>;
  if (!data) return <Loading/>;
  const s = data.stats || {};
  return <><PageIntro eyebrow="ОБЗОР СИСТЕМЫ" title="Добро пожаловать в GAMLB Admin" description="Контроль пользователей, данных и активности платформы."/><div className="metrics-grid"><Metric icon={Users} label="Пользователи" value={s.fileUsers ?? s.users ?? 0} tone="blue" note="в системе"/><Metric icon={TreePine} label="Семейные деревья" value={s.trees ?? 0} tone="gold" note="в базе данных"/><Metric icon={UserCheck} label="Персоны" value={s.persons ?? 0} tone="green" note="сохранено"/><Metric icon={Activity} label="События" value={s.events ?? 0} tone="violet" note="в деревьях"/></div><div className="admin-grid-two"><section className="admin-card"><CardHead title="Последние пользователи" action={<button onClick={() => onNavigate('users')}>Все пользователи →</button>}/>{data.recentUsers?.length ? <div className="admin-list">{data.recentUsers.map(user => <div className="admin-list-row" key={user.id}><span className="user-dot">{(user.name || '?').slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.email}</small></div><Status status={user.status}/></div>)}</div> : <EmptyState text="Пользователи пока не найдены"/>}</section><section className="admin-card system-card"><CardHead title="Состояние системы"/><SystemRow icon={Database} label="PostgreSQL" value={s.database === 'connected' ? 'Подключена' : 'Не проверена'} ok={s.database === 'connected'}/><SystemRow icon={Shield} label="Окружение" value={data.environment}/><SystemRow icon={BarChart3} label="Админ-маршруты" value="Активны" ok/></section></div></>;
}
function UsersPage() {
  const [users, setUsers] = useState([]); const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [error, setError] = useState('');
  const load = async (nextQuery = query, nextStatus = status) => {
    setError('');
    try {
      const data = await api(`/users?q=${encodeURIComponent(nextQuery)}&status=${encodeURIComponent(nextStatus)}`);
      setUsers(data.users || []);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);
  const visible = useMemo(() => users, [users]);
  async function patch(user, patch) {
    setError('');
    try {
      const data = await api(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setUsers(items => items.map(item => item.id === user.id ? data.user : item));
    } catch (e) { setError(e.message); }
  }
  async function endSessions(user) {
    if (!window.confirm(`Завершить все сессии пользователя ${user.email}? Ему придётся войти заново.`)) return;
    setError('');
    try { await api(`/users/${user.id}/logout`, { method: 'POST' }); }
    catch (e) { setError(e.message); }
  }
  return <><PageIntro eyebrow="УПРАВЛЕНИЕ АККАУНТАМИ" title="Пользователи" description="Поиск, статусы и роли пользователей платформы."/><div className="toolbar"><div className="admin-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && load()} placeholder="Поиск по имени или email"/></div><select value={status} onChange={e => { const nextStatus = e.target.value; setStatus(nextStatus); load(query, nextStatus); }}><option value="">Все статусы</option><option value="active">Активные</option><option value="blocked">Заблокированные</option></select><button className="primary-button" onClick={() => load()}>Обновить</button></div>{error && <InlineError text={error}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{visible.length} пользователей</strong><span>Действия записываются в журнал</span></div><div className="table-scroll"><table><thead><tr><th>Пользователь</th><th>Дата регистрации</th><th>Роль</th><th>Статус</th><th>Действие</th></tr></thead><tbody>{visible.map(user => <tr key={user.id}><td><div className="table-user"><span className="user-dot">{(user.name || '?').slice(0,1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div></td><td>{formatDate(user.createdAt)}</td><td><select className="inline-select" value={user.role || 'user'} onChange={e => patch(user, { role: e.target.value })}><option value="user">user</option><option value="moderator">moderator</option><option value="support">support</option><option value="content">content</option><option value="admin">admin</option></select></td><td><Status status={user.status}/></td><td><button className="table-action" onClick={() => patch(user, { status: user.status === 'blocked' ? 'active' : 'blocked' })}>{user.status === 'blocked' ? 'Разблокировать' : 'Заблокировать'}</button> <button className="table-action" onClick={() => endSessions(user)}>Завершить сессии</button></td></tr>)}</tbody></table></div>{!visible.length && <EmptyState text="Пользователи не найдены"/>}</section></>;
}
function TreesPage() {
  const [trees, setTrees] = useState(null); const [error, setError] = useState('');
  useEffect(() => { api('/trees').then(data => setTrees(data.trees || [])).catch(e => setError(e.message)); }, []);
  async function changeVisibility(tree, visibility) {
    setError('');
    try { const { tree: updated } = await api(`/trees/${tree.id}`, { method: 'PATCH', body: JSON.stringify({ visibility }) }); setTrees(items => items.map(item => item.id === tree.id ? { ...item, ...updated } : item)); }
    catch (e) { setError(e.message); }
  }
  return <><PageIntro eyebrow="ДАННЫЕ ПЛАТФОРМЫ" title="Семейные деревья" description="Все деревья, владельцы, количество персон и уровень видимости."/>{error && <InlineError text={error}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{trees?.length ?? '—'} деревьев</strong><span>Изменения фиксируются в журнале</span></div>{trees === null ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>Дерево</th><th>Владелец</th><th>Персон</th><th>Создано</th><th>Видимость</th></tr></thead><tbody>{trees.map(tree => <tr key={tree.id}><td><strong>{tree.name}</strong><br/><small>{tree.description || 'Без описания'}</small></td><td>{tree.owner?.name || tree.ownerId}</td><td>{tree.personsCount}</td><td>{formatDate(tree.createdAt)}</td><td><select className="inline-select" value={tree.visibility || 'private'} onChange={e => changeVisibility(tree, e.target.value)}><option value="private">private</option><option value="tree_members">tree_members</option><option value="public">public</option></select></td></tr>)}</tbody></table></div>{!trees.length && <EmptyState text="Семейные деревья пока не созданы"/>}</>}</section></>;
}
function ModerationPage() {
  const [reports, setReports] = useState(null); const [error, setError] = useState('');
  useEffect(() => { api('/moderation/reports').then(data => setReports(data.reports || [])).catch(e => setError(e.message)); }, []);
  async function changeStatus(report, status) {
    setError('');
    try { const { report: updated } = await api(`/moderation/reports/${report.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); setReports(items => items.map(item => item.id === report.id ? updated : item)); }
    catch (e) { setError(e.message); }
  }
  return <><PageIntro eyebrow="БЕЗОПАСНОСТЬ" title="Модерация" description="Жалобы и решения модераторов по материалам платформы."/>{error && <InlineError text={error}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{reports?.length ?? '—'} обращений</strong><span>Решения фиксируются в журнале</span></div>{reports === null ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>Причина</th><th>Объект</th><th>Автор жалобы</th><th>Дата</th><th>Статус</th></tr></thead><tbody>{reports.map(report => <tr key={report.id}><td>{report.reason || 'Не указана'}</td><td>{report.targetType || '—'}: {report.targetId || '—'}</td><td>{report.reporterName || report.reporterId || '—'}</td><td>{formatDate(report.createdAt)}</td><td><select className="inline-select" value={report.status || 'new'} onChange={e => changeStatus(report, e.target.value)}><option value="new">new</option><option value="reviewing">reviewing</option><option value="resolved">resolved</option><option value="rejected">rejected</option></select></td></tr>)}</tbody></table></div>{!reports.length && <EmptyState text="Новых обращений нет"/>}</>}</section></>;
}
const JOURNAL_PAGE = 50;
const JOURNAL_KINDS = {
  audit: {
    label: 'Действия администраторов',
    path: '/audit',
    filters: [['q', 'Поиск по действию, объекту, значениям'], ['action', 'Код действия, например USER_UPDATED']]
  },
  changes: {
    label: 'Изменения в деревьях',
    path: '/changes',
    filters: [['entityType', 'Объект', [['', 'Любой объект'], ['person', 'Человек'], ['relationship', 'Связь']]], ['action', 'Действие', [['', 'Любое действие'], ['create', 'Создание'], ['update', 'Правка'], ['delete', 'Удаление']]]]
  }
};
const NO_FILTERS = { q: '', action: '', entityType: '', from: '', to: '' };
const CHANGE_ACTIONS = { create: 'Создание', update: 'Правка', delete: 'Удаление' };
const CHANGE_ENTITIES = { person: 'человека', relationship: 'связи' };

function AuditPage() {
  const [kind, setKind] = useState('audit');
  return <><PageIntro eyebrow="БЕЗОПАСНОСТЬ" title="Журнал действий" description="Что менялось, кто менял и как было раньше: действия администраторов и изменения людей и связей в деревьях."/><div className="journal-tabs">{Object.entries(JOURNAL_KINDS).map(([id, item]) => <button key={id} className={kind === id ? 'journal-tab active' : 'journal-tab'} onClick={() => setKind(id)}>{item.label}</button>)}</div><JournalList key={kind} kind={kind}/></>;
}

function JournalList({ kind }) {
  const config = JOURNAL_KINDS[kind];
  const [draft, setDraft] = useState(NO_FILTERS);
  const [applied, setApplied] = useState(NO_FILTERS);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setData(null); setError('');
    const params = new URLSearchParams({ limit: String(JOURNAL_PAGE), offset: String(offset) });
    for (const [key, value] of Object.entries(applied)) if (value) params.set(key, value);
    api(`${config.path}?${params}`).then(body => { if (!cancelled) setData(body); }).catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [config.path, applied, offset]);
  const apply = () => { setOffset(0); setApplied(draft); };
  const reset = () => { setOffset(0); setDraft(NO_FILTERS); setApplied(NO_FILTERS); };
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const entries = data?.entries || [];
  const from = data && data.total ? data.offset + 1 : 0;
  const to = data ? data.offset + entries.length : 0;
  return <>
    <div className="toolbar journal-filters">
      {config.filters.map(([key, label, options]) => options
        ? <select key={key} value={draft[key]} onChange={e => set(key, e.target.value)} aria-label={label}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
        : <div className="admin-search" key={key}><Search size={16}/><input value={draft[key]} onChange={e => set(key, e.target.value)} onKeyDown={e => e.key === 'Enter' && apply()} placeholder={label}/></div>)}
      <label className="journal-date">с <input type="date" value={draft.from} onChange={e => set('from', e.target.value)}/></label>
      <label className="journal-date">по <input type="date" value={draft.to} onChange={e => set('to', e.target.value)}/></label>
      <button className="primary-button" onClick={apply}>Применить</button>
      <button className="table-action" onClick={reset}>Сбросить</button>
    </div>
    {error && <InlineError text={error}/>}
    <section className="admin-card table-card">
      <div className="table-caption"><strong>{data ? `${data.total} записей` : '—'}</strong><span>{data ? `показано ${from}–${to}` : ''}</span></div>
      {data === null && !error ? <Loading/> : entries.length ? <div className="audit-list">{entries.map(item => <JournalRow key={item.id} kind={kind} item={item}/>)}</div> : data && <EmptyState text="Записей по этим условиям нет"/>}
      {data && data.total > JOURNAL_PAGE && <div className="journal-pager"><button className="table-action" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - JOURNAL_PAGE))}>← Назад</button><span>{from}–{to} из {data.total}</span><button className="table-action" disabled={offset + JOURNAL_PAGE >= data.total} onClick={() => setOffset(offset + JOURNAL_PAGE)}>Вперёд →</button></div>}
    </section>
  </>;
}

function JournalRow({ kind, item }) {
  const who = item.actorName || item.actorEmail || (item.actorId ? item.actorId : 'система');
  const title = kind === 'audit' ? item.action : `${CHANGE_ACTIONS[item.action] || item.action} ${CHANGE_ENTITIES[item.entityType] || item.entityType}`;
  const subject = kind === 'audit'
    ? [item.targetType, item.targetId].filter(Boolean).join(': ')
    : [item.treeName, item.entityId].filter(Boolean).join(' · ');
  const hasBeforeAfter = kind === 'changes' || (item.details && ('before' in item.details || 'after' in item.details));
  const lines = hasBeforeAfter
    ? diffLines(kind === 'changes' ? item.before : item.details.before, kind === 'changes' ? item.after : item.details.after)
    // Записи, сделанные до появления «было → стало», хранят только новые значения.
    : diffLines(null, item.details);
  return <div className="audit-row journal-row"><span className="audit-icon"><FileClock size={16}/></span><div><strong>{title}</strong><small>{who}{subject ? ` · ${subject}` : ''}</small>{lines.length > 0 && <div className="diff-lines">{lines.map(line => <div className="diff-line" key={line.key}><span>{line.key}</span>{line.hasBefore && <del>{line.before}</del>}{line.hasBefore && line.hasAfter && ' → '}{line.hasAfter && <ins>{line.after}</ins>}</div>)}</div>}</div><time>{formatDateTime(item.createdAt)}</time></div>;
}

function showValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// Строки «поле: было → стало». Создание (было нет) показывает заполненные поля,
// удаление (стало нет) — прежние; правка — только изменившиеся.
function diffLines(before, after) {
  const was = before && typeof before === 'object' ? before : null;
  const now = after && typeof after === 'object' ? after : null;
  const keys = [...new Set([...Object.keys(was || {}), ...Object.keys(now || {})])];
  const lines = [];
  for (const key of keys) {
    const a = was ? was[key] : undefined;
    const b = now ? now[key] : undefined;
    if (was && now) {
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      lines.push({ key, hasBefore: true, hasAfter: true, before: showValue(a), after: showValue(b) });
    } else if (now) {
      if (b === null || b === undefined || b === '') continue;
      lines.push({ key, hasBefore: false, hasAfter: true, after: showValue(b) });
    } else if (was) {
      if (a === null || a === undefined || a === '') continue;
      lines.push({ key, hasBefore: true, hasAfter: false, before: showValue(a) });
    }
  }
  return lines;
}
function SettingsPage() {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  useEffect(() => { api('/settings').then(setData).catch(e => setError(e.message)); }, []);
  return <><PageIntro eyebrow="КОНФИГУРАЦИЯ" title="Настройки системы" description="Техническое состояние и параметры административного доступа."/>{error && <InlineError text={error}/>} {data && <section className="admin-card settings-list">{Object.entries(data.settings).map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}</section>}</>;
}
function EmptyPage({ icon: Icon, title, description }) { return <><PageIntro eyebrow="МОДУЛЬ" title={title} description={description}/><section className="admin-empty"><Icon size={42}/><h2>Модуль подготовлен</h2><p>Структура раздела создана. Подключение реальных данных добавляется следующим этапом.</p></section></>; }
function PageIntro({ eyebrow, title, description }) { return <div className="admin-page-intro"><span>{eyebrow}</span><h2>{title}</h2><p>{description}</p></div>; }
function CardHead({ title, action }) { return <div className="card-head"><h3>{title}</h3>{action}</div>; }
function SystemRow({ icon: Icon, label, value, ok }) { return <div className="system-row"><Icon size={17}/><span>{label}</span><strong className={ok ? 'ok' : ''}>{value}</strong></div>; }
function Status({ status = 'active' }) { return <span className={`status-pill ${status === 'blocked' ? 'blocked' : 'active'}`}><i/> {status === 'blocked' ? 'Заблокирован' : 'Активен'}</span>; }
function EmptyState({ text }) { return <div className="admin-empty-state">{text}</div>; }
function InlineError({ text }) { return <div className="admin-error">Ошибка: {text}</div>; }
function Loading() { return <div className="admin-loading small">Загрузка…</div>; }
function formatDateTime(value) { if (!value) return '—'; return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
function formatDate(value) { if (!value) return '—'; return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' }).format(new Date(value)); }
