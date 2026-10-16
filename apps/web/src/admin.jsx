import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, BarChart3, ChevronDown, ChevronsLeft, ChevronsRight, Database, FileClock, Flag, HardDrive,
  LayoutDashboard, LogOut, Maximize, Menu, Minimize, RefreshCw, Search, Settings, Shield, TreePine,
  UserCheck, Users, X
} from 'lucide-react';
import { ADMIN_PAGE, pagerState } from './adminPager.js';
import { formatBytes } from './adminFormat.js';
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

// Выбор режима в блоке с логотипом: «Админ» — эта панель, «Пользователь» — личные
// разделы. Во встроенном в кабинет виде переключает режим кабинета, отдельно
// (адрес /admin) открывает сайт.
function ModeSwitch({ onSwitchToUser }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const items = () => [...root.current.querySelectorAll('[role=menuitem]')];
    items()[0]?.focus();
    const onDown = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    const onKey = event => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); return; }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const list = items();
      const at = list.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
      list[next]?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const toUser = () => {
    setOpen(false);
    if (onSwitchToUser) onSwitchToUser(); else window.location.href = '/';
  };
  return <div className="mode-switch" ref={root}>
    <button ref={trigger} type="button" className="mode-trigger" aria-haspopup="menu" aria-expanded={open} aria-label="Режим: Админ. Выбрать режим" onClick={() => setOpen(value => !value)}>
      <span className="admin-logo">G</span>
      <span className="mode-text"><strong>GAMLB</strong><span className="mode-current">Админ <ChevronDown size={12}/></span></span>
    </button>
    {open && <div className="mode-menu" role="menu">
      <button type="button" role="menuitem" className="mode-item admin" aria-current="true" onClick={() => { setOpen(false); trigger.current?.focus(); }}>Админ</button>
      <button type="button" role="menuitem" className="mode-item user" onClick={toUser}>Пользователь</button>
    </div>}
  </div>;
}

// Окно подтверждения вместо window.confirm: ask({ title, text, confirmLabel }) → Promise<boolean>.
function useConfirm() {
  const [request, setRequest] = useState(null);
  const ask = useCallback(options => new Promise(resolve => setRequest({ ...options, resolve })), []);
  const close = result => { request.resolve(result); setRequest(null); };
  return [request ? <ConfirmDialog request={request} onClose={close}/> : null, ask];
}

function ConfirmDialog({ request, onClose }) {
  const cancel = useRef(null);
  const modal = useRef(null);
  const opener = useRef(document.activeElement);
  // Esc и ловушка Tab слушаются на документе: клик по тексту окна не лишает их силы.
  useEffect(() => {
    cancel.current?.focus();
    const back = opener.current;
    const onKey = event => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(false); return; }
      if (event.key !== 'Tab') return;
      const buttons = [...modal.current.querySelectorAll('button')];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!modal.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); back?.focus?.(); };
  }, []);
  return <div className="admin-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(false); }}>
    <div ref={modal} className="admin-modal" role="alertdialog" aria-modal="true" aria-labelledby="admin-modal-title" aria-describedby="admin-modal-text">
      <h3 id="admin-modal-title">{request.title}</h3>
      <p id="admin-modal-text">{request.text}</p>
      <div className="admin-modal-actions">
        <button ref={cancel} type="button" className="table-action" onClick={() => onClose(false)}>Отмена</button>
        <button type="button" className="primary-button" onClick={() => onClose(true)}>{request.confirmLabel || 'Подтвердить'}</button>
      </div>
    </div>
  </div>;
}

// Независимая загрузка блока: сбой одного блока не гасит остальные.
function useLoaded(load, key) {
  const [state, setState] = useState({ data: null, error: '' });
  useEffect(() => {
    let cancelled = false;
    load().then(data => { if (!cancelled) setState({ data, error: '' }); }).catch(e => { if (!cancelled) setState({ data: null, error: e.message }); });
    return () => { cancelled = true; };
  }, [key]);
  return state;
}

export default function AdminApp({ onSwitchToUser }) {
  const [active, setActive] = useState('dashboard');
  const [mobile, setMobile] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [overview, setOverview] = useState({ data: null, error: '' });
  const shell = useRef(null);
  useEffect(() => { api('/settings').then(() => { setError(''); setMe(true); }).catch(e => setError(e.message)); }, [attempt]);
  useEffect(() => {
    if (!me) return undefined;
    let cancelled = false;
    api('/overview')
      .then(data => { if (!cancelled) setOverview({ data, error: '' }); })
      .catch(e => { if (!cancelled) setOverview({ data: null, error: e.message }); });
    return () => { cancelled = true; };
  }, [me, refresh]);
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    if (!mobile) return undefined;
    const onKey = event => { if (event.key === 'Escape') setMobile(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobile]);
  // Двухэтапный вход: код или настройка, затем проверка доступа повторяется.
  if (error === 'ADMIN_2FA_CODE_REQUIRED' || error === 'ADMIN_2FA_REQUIRED') return <MfaGate setup={error === 'ADMIN_2FA_REQUIRED'} onDone={() => { setError(''); setAttempt(n => n + 1); }}/>;
  if (error) return <AccessDenied error={error}/>;
  if (!me) return <div className="admin-loading">Проверка доступа…</div>;
  const stats = overview.data?.stats;
  const dbOk = stats?.database === 'connected';
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };
  return <div ref={shell} className={collapsed ? 'admin-shell collapsed' : 'admin-shell'}>
    <aside id="admin-sidebar" className={mobile ? 'admin-sidebar open' : 'admin-sidebar'} aria-label="Меню администратора">
      <div className="admin-brand">
        <ModeSwitch onSwitchToUser={onSwitchToUser}/>
        <button type="button" className="admin-collapse" aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronsRight size={18}/> : <ChevronsLeft size={18}/>}</button>
      </div>
      <div className="admin-context-label">Рабочая область</div>
      <nav className="admin-nav">{nav.map(([id, label, Icon]) => <button key={id} type="button" title={label} aria-label={label} aria-current={active === id ? 'page' : undefined} className={active === id ? 'admin-nav-item active' : 'admin-nav-item'} onClick={() => { setActive(id); setMobile(false); }}><Icon size={18}/><span className="lbl">{label}</span></button>)}</nav>
      <div className="admin-side-footer">
        <div className="side-media" role="group" title="Документы деревьев" aria-label={`Документы деревьев: ${formatBytes(stats?.mediaBytes)}`}><HardDrive size={18}/><span className="lbl"><strong>{formatBytes(stats?.mediaBytes)}</strong><small>{stats?.mediaFiles != null ? `${stats.mediaFiles} файлов · документы деревьев` : 'хранилище: нет данных'}</small></span></div>
        <div className={dbOk ? 'side-db ok' : 'side-db'} role="group" title="PostgreSQL" aria-label={stats ? (dbOk ? 'PostgreSQL: подключена' : 'PostgreSQL: не проверена') : 'PostgreSQL: нет данных'}><i/><span className="lbl">{stats ? (dbOk ? 'PostgreSQL: подключена' : 'PostgreSQL: не проверена') : 'PostgreSQL: нет данных'}</span></div>
        <div className="admin-security" role="group" title="Защита включена. Доступ по роли admin" aria-label="Защита включена. Доступ по роли admin"><Shield size={16}/><span className="lbl"><strong>Защита включена</strong><small>Доступ по роли admin</small></span></div>
        <button type="button" className="admin-nav-item" title="Вернуться на сайт" aria-label="Вернуться на сайт" onClick={() => { window.location.href = '/'; }}><LogOut size={18}/><span className="lbl">Вернуться на сайт</span></button>
      </div>
    </aside>
    {mobile && <button type="button" className="admin-scrim" aria-label="Закрыть меню" onClick={() => setMobile(false)}/>}
    <main className="admin-main">
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          <button type="button" className="admin-icon-button admin-mobile-menu" aria-label={mobile ? 'Закрыть меню' : 'Открыть меню'} aria-expanded={mobile} aria-controls="admin-sidebar" onClick={() => setMobile(value => !value)}>{mobile ? <X size={20}/> : <Menu size={20}/>}</button>
          <div><span className="admin-breadcrumb">GAMLB / ADMIN</span><h1>{nav.find(item => item[0] === active)?.[1]}</h1></div>
        </div>
        <div className="admin-topbar-right">
          {document.fullscreenEnabled && <button type="button" className="admin-icon-button" aria-label={fullscreen ? 'Выйти из полноэкранного режима' : 'Полный экран'} title={fullscreen ? 'Выйти из полноэкранного режима' : 'Полный экран'} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={18}/> : <Maximize size={18}/>}</button>}
          <div className="admin-user"><span className="admin-avatar">A</span><span><strong>Administrator</strong><small>Системный доступ</small></span></div>
        </div>
      </header>
      <div className="admin-content">
        {active === 'dashboard' && <Dashboard overview={overview} refresh={refresh} onRefresh={() => setRefresh(n => n + 1)} onNavigate={setActive}/>}
        {active === 'users' && <UsersPage/>}
        {active === 'trees' && <TreesPage/>}
        {active === 'moderation' && <ModerationPage/>}
        {active === 'audit' && <AuditPage/>}
        {active === 'settings' && <SettingsPage/>}
      </div>
    </main>
  </div>;
}

async function totpApi(path, options = {}) {
  const response = await fetch(`/api/auth/totp${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
  return body;
}
const MFA_ERRORS = {
  INVALID_CODE: 'Неверный код.',
  INVALID_INPUT: 'Введите код.',
  ALREADY_ENABLED: 'Двухэтапный вход уже включён.',
  SETUP_REQUIRED: 'Сначала начните настройку.',
  HTTP_429: 'Слишком много неверных попыток. Подождите 15 минут.'
};
const mfaText = message => MFA_ERRORS[message] || `Ошибка: ${message}`;

function MfaGate({ setup, onDone }) {
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await totpApi('/verify', { method: 'POST', body: JSON.stringify({ code }) }); onDone(); }
    catch (e) { setError(mfaText(e.message)); }
    finally { setBusy(false); }
  }
  return <div className="admin-denied mfa-gate"><Shield size={44}/>{setup
    ? <><h1>Включите двухэтапный вход</h1><p>Для входа в админку на этом сервере требуется код из приложения-аутентификатора.</p><MfaSetup onDone={onDone}/></>
    : <><h1>Код подтверждения</h1><p>Введите шесть цифр из приложения-аутентификатора или резервный код.</p><form onSubmit={submit}><input autoFocus autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} placeholder="123456"/><button className="primary-button" disabled={busy || !code.trim()}>Войти в админку</button></form>{error && <InlineError text={error}/>}</>}
    <a href="/">Вернуться на сайт</a></div>;
}

// Настройка: ключ → первый код → резервные коды (показываются один раз).
function MfaSetup({ onDone }) {
  const [step, setStep] = useState('start'); const [setupData, setSetupData] = useState(null); const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function begin() {
    setBusy(true); setError('');
    try { setSetupData(await totpApi('/setup', { method: 'POST' })); setStep('confirm'); }
    catch (e) { setError(mfaText(e.message)); }
    finally { setBusy(false); }
  }
  async function confirm(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const data = await totpApi('/enable', { method: 'POST', body: JSON.stringify({ code }) }); setBackupCodes(data.backupCodes || []); setStep('codes'); }
    catch (e) { setError(mfaText(e.message)); }
    finally { setBusy(false); }
  }
  return <div className="mfa-setup">
    {step === 'start' && <button className="primary-button" onClick={begin} disabled={busy}>Начать настройку</button>}
    {step === 'confirm' && setupData && <form onSubmit={confirm}>
      <p>В приложении (Google Authenticator, Aegis, 1Password и т. п.) добавьте ключ вручную, тип «по времени»:</p>
      <code className="mfa-secret">{setupData.secret}</code>
      <p><small>Или адрес для приложения: {setupData.otpauthUri}</small></p>
      <input autoFocus autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} placeholder="Код из приложения"/>
      <button className="primary-button" disabled={busy || !code.trim()}>Подтвердить</button>
    </form>}
    {step === 'codes' && <div>
      <p>Сохраните резервные коды в надёжном месте. Каждый подходит один раз и больше не будет показан.</p>
      <ul className="mfa-codes">{backupCodes.map(item => <li key={item}><code>{item}</code></li>)}</ul>
      <button className="primary-button" onClick={onDone}>Я сохранил коды</button>
    </div>}
    {error && <InlineError text={error}/>}
  </div>;
}

function TwoFactorCard() {
  const [status, setStatus] = useState(null); const [error, setError] = useState(''); const [reload, setReload] = useState(0);
  useEffect(() => { totpApi('/status').then(setStatus).catch(e => setError(mfaText(e.message))); }, [reload]);
  return <section className="admin-card mfa-card"><CardHead title="Двухэтапный вход"/>
    {error && <InlineError text={error}/>}
    {status && (status.enrolled
      ? <p>Включён. Резервных кодов осталось: {status.backupCodesLeft}.</p>
      : <><p>{status.required ? 'Обязателен на этом сервере.' : 'Не включён. Рекомендуется для всех администраторов.'}</p><MfaSetup onDone={() => setReload(n => n + 1)}/></>)}
  </section>;
}

function AccessDenied({ error }) { return <div className="admin-denied"><Shield size={44}/><h1>Доступ ограничен</h1><p>Для открытия административной панели необходима роль администратора.</p><code>{error}</code><a href="/">Вернуться на сайт</a></div>; }
function Metric({ icon: Icon, label, value, tone, note }) { return <article className="metric"><span className={`metric-icon ${tone}`}><Icon size={20}/></span><div><small>{label}</small><strong>{value}</strong><em>{note}</em></div></article>; }
const REPORT_LABELS = { new: 'Новая', reviewing: 'В работе', resolved: 'Решена', rejected: 'Отклонена' };
const REPORT_NEXT = { new: [['reviewing', 'В работу'], ['rejected', 'Отклонить']], reviewing: [['resolved', 'Решена'], ['rejected', 'Отклонить']] };

function Dashboard({ overview, refresh, onRefresh, onNavigate }) {
  const { data, error } = overview;
  const s = data?.stats || {};
  const shown = value => (data ? value ?? '—' : '—');
  // При сбое подсчёта сервер отдаёт нули и database: 'unavailable': ноль не показываем.
  const connected = s.database === 'connected';
  const counted = value => (connected ? shown(value) : '—');
  const reportsState = useLoaded(() => api('/moderation/reports'), refresh);
  const auditState = useLoaded(() => api('/audit?limit=6'), refresh);
  const [reportError, setReportError] = useState('');
  const [changed, setChanged] = useState({});
  const reports = reportsState.data ? reportsState.data.reports.map(report => (changed[report.id] ? { ...report, ...changed[report.id] } : report)) : null;
  const openReports = reports ? reports.filter(report => (report.status || 'new') === 'new' || report.status === 'reviewing').length : null;
  const latestReports = reports ? [...reports].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5) : null;
  async function changeStatus(report, status) {
    setReportError('');
    try { const { report: updated } = await api(`/moderation/reports/${report.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); setChanged(items => ({ ...items, [report.id]: updated })); }
    catch (e) { setReportError(e.message); }
  }
  return <>
    <PageIntro eyebrow="ОБЗОР СИСТЕМЫ" title="Панель управления" description="Статистика платформы, обращения и действия администраторов." actions={<button type="button" className="primary-button" onClick={onRefresh}><RefreshCw size={14}/> Обновить</button>}/>
    {error && <InlineError text={error}/>}
    <div className="metrics-grid">
      <Metric icon={Users} label="Пользователи" value={shown(s.fileUsers ?? s.users)} tone="blue" note="в системе"/>
      <Metric icon={TreePine} label="Семейные деревья" value={counted(s.trees)} tone="gold" note={connected ? 'в базе данных' : 'нет данных'}/>
      <Metric icon={UserCheck} label="Персоны" value={counted(s.persons)} tone="green" note={connected ? 'сохранено' : 'нет данных'}/>
      <Metric icon={Activity} label="События" value={counted(s.events)} tone="violet" note={connected ? 'в деревьях' : 'нет данных'}/>
      <Metric icon={Flag} label="Жалобы" value={openReports ?? '—'} tone="rose" note={reportsState.error ? 'нет данных' : 'открытых обращений'}/>
      <Metric icon={HardDrive} label="Хранилище медиа" value={formatBytes(s.mediaBytes)} tone="teal" note={s.mediaFiles != null ? `${s.mediaFiles} файлов · документы деревьев` : 'нет данных'}/>
    </div>
    <div className="admin-grid-two">
      <section className="admin-card">
        <CardHead title="Жалобы" action={<button type="button" onClick={() => onNavigate('moderation')}>Все обращения →</button>}/>
        {(reportsState.error || reportError) && <InlineError text={reportsState.error || reportError}/>}
        {reports === null ? (reportsState.error ? null : <Loading/>) : latestReports.length ? <div className="table-scroll"><table><thead><tr><th>Причина</th><th>Объект</th><th>Дата</th><th>Статус</th><th>Действия</th></tr></thead><tbody>{latestReports.map(report => <tr key={report.id}><td>{report.reason || 'Не указана'}</td><td>{report.targetType || '—'}: {report.targetId || '—'}</td><td>{formatDate(report.createdAt)}</td><td><span className={`status-pill ${report.status || 'new'}`}><i/>{REPORT_LABELS[report.status || 'new'] || report.status}</span></td><td>{(REPORT_NEXT[report.status || 'new'] || []).map(([next, label]) => <button type="button" key={next} className="table-action" onClick={() => changeStatus(report, next)}>{label}</button>)}</td></tr>)}</tbody></table></div> : <EmptyState text="Обращений пока нет"/>}
      </section>
      <section className="admin-card">
        <CardHead title="Журнал действий" action={<button type="button" onClick={() => onNavigate('audit')}>Весь журнал →</button>}/>
        {auditState.error && <InlineError text={auditState.error}/>}
        {auditState.data === null ? (auditState.error ? null : <Loading/>) : auditState.data.entries.length ? <div className="audit-list">{auditState.data.entries.map(item => <JournalRow key={item.id} kind="audit" item={item}/>)}</div> : <EmptyState text="Записей в журнале пока нет"/>}
      </section>
    </div>
    <div className="admin-grid-two">
      <section className="admin-card">
        <CardHead title="Последние пользователи" action={<button type="button" onClick={() => onNavigate('users')}>Все пользователи →</button>}/>
        {!data ? (error ? null : <Loading/>) : data.recentUsers?.length ? <div className="admin-list">{data.recentUsers.map(user => <div className="admin-list-row" key={user.id}><span className="user-dot">{(user.name || '?').slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.email}</small></div><Status status={user.status}/></div>)}</div> : <EmptyState text="Пользователи пока не найдены"/>}
      </section>
      <section className="admin-card system-card">
        <CardHead title="Состояние системы"/>
        <SystemRow icon={Database} label="PostgreSQL" value={data ? (s.database === 'connected' ? 'Подключена' : 'Не проверена') : 'Нет данных'} ok={s.database === 'connected'}/>
        <SystemRow icon={Shield} label="Окружение" value={data?.environment ?? '—'}/>
        <SystemRow icon={BarChart3} label="Админ-маршруты" value="Активны" ok/>
      </section>
    </div>
  </>;
}
const NO_PAGE_FILTERS = {};

// Список с серверной пагинацией. Прежняя страница остаётся на экране, пока грузится новая.
function usePagedList(path, filters, tick) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    const params = new URLSearchParams({ limit: String(ADMIN_PAGE), offset: String(offset) });
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    api(`${path}?${params}`)
      .then(body => { if (!cancelled) { setData(body); setLoading(false); } })
      .catch(e => { if (!cancelled) { setError(e.message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [path, filters, offset, tick]);
  return { data, error, loading, offset, setOffset };
}

function Pager({ data, count, loading, onPage }) {
  if (!data) return null;
  const state = pagerState({ total: data.total, limit: data.limit, offset: data.offset, count });
  if (!state.visible) return null;
  return <div className="journal-pager"><button className="table-action" disabled={loading || !state.canPrev} onClick={() => onPage(state.prevOffset)}>← Назад</button>{state.outOfRange ? <button className="table-action" onClick={() => onPage(state.lastOffset)}>К последней странице</button> : <span>{state.from}–{state.to} из {data.total}</span>}<button className="table-action" disabled={loading || !state.canNext} onClick={() => onPage(state.nextOffset)}>Вперёд →</button></div>;
}

function UsersPage() {
  const [draft, setDraft] = useState(''); const [status, setStatus] = useState('');
  const [applied, setApplied] = useState({ q: '', status: '' }); const [tick, setTick] = useState(0);
  const [actionError, setActionError] = useState('');
  const [confirmDialog, confirm] = useConfirm();
  const { data, error, loading, setOffset } = usePagedList('/users', applied, tick);
  const users = data?.users || [];
  const apply = (nextStatus = status) => { setOffset(0); setApplied({ q: draft.trim(), status: nextStatus }); setTick(value => value + 1); };
  async function patch(user, patch) {
    setActionError('');
    try {
      await api(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setTick(value => value + 1);
    } catch (e) { setActionError(e.message); }
  }
  async function endSessions(user) {
    if (!(await confirm({ title: 'Завершить все сессии?', text: `Пользователю ${user.email} придётся войти заново.`, confirmLabel: 'Завершить' }))) return;
    setActionError('');
    try { await api(`/users/${user.id}/logout`, { method: 'POST' }); }
    catch (e) { setActionError(e.message); }
  }
  return <>{confirmDialog}<PageIntro eyebrow="УПРАВЛЕНИЕ АККАУНТАМИ" title="Пользователи" description="Поиск, статусы и роли пользователей платформы."/><div className="toolbar"><div className="admin-search"><Search size={16}/><input value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && apply()} placeholder="Поиск по имени или email"/></div><select value={status} onChange={e => { const nextStatus = e.target.value; setStatus(nextStatus); apply(nextStatus); }}><option value="">Все статусы</option><option value="active">Активные</option><option value="blocked">Заблокированные</option></select><button className="primary-button" onClick={() => apply()}>Обновить</button></div>{(error || actionError) && <InlineError text={error || actionError}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{data ? data.total : '—'} пользователей</strong><span>Действия записываются в журнал</span></div>{data === null && !error ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>Пользователь</th><th>Дата регистрации</th><th>Роль</th><th>Статус</th><th>Действие</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><div className="table-user"><span className="user-dot">{(user.name || '?').slice(0,1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div></td><td>{formatDate(user.createdAt)}</td><td><select className="inline-select" value={user.role || 'user'} onChange={e => patch(user, { role: e.target.value })}><option value="user">user</option><option value="moderator">moderator</option><option value="support">support</option><option value="content">content</option><option value="admin">admin</option></select></td><td><Status status={user.status}/></td><td><button className="table-action" onClick={() => patch(user, { status: user.status === 'blocked' ? 'active' : 'blocked' })}>{user.status === 'blocked' ? 'Разблокировать' : 'Заблокировать'}</button> <button className="table-action" onClick={() => endSessions(user)}>Завершить сессии</button></td></tr>)}</tbody></table></div>{!users.length && data && data.total === 0 && <EmptyState text="Пользователи не найдены"/>}<Pager data={data} count={users.length} loading={loading} onPage={setOffset}/></>}</section></>;
}
function TreesPage() {
  const [tick, setTick] = useState(0); const [actionError, setActionError] = useState('');
  const { data, error, loading, setOffset } = usePagedList('/trees', NO_PAGE_FILTERS, tick);
  const trees = data?.trees || [];
  async function changeVisibility(tree, visibility) {
    setActionError('');
    try { await api(`/trees/${tree.id}`, { method: 'PATCH', body: JSON.stringify({ visibility }) }); setTick(value => value + 1); }
    catch (e) { setActionError(e.message); }
  }
  return <><PageIntro eyebrow="ДАННЫЕ ПЛАТФОРМЫ" title="Семейные деревья" description="Все деревья, владельцы, количество персон и уровень видимости."/>{(error || actionError) && <InlineError text={error || actionError}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{data ? data.total : '—'} деревьев</strong><span>Изменения фиксируются в журнале</span></div>{data === null && !error ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>Дерево</th><th>Владелец</th><th>Персон</th><th>Создано</th><th>Видимость</th></tr></thead><tbody>{trees.map(tree => <tr key={tree.id}><td><strong>{tree.name}</strong><br/><small>{tree.description || 'Без описания'}</small></td><td>{tree.owner?.name || tree.ownerId}</td><td>{tree.personsCount}</td><td>{formatDate(tree.createdAt)}</td><td><select className="inline-select" value={tree.visibility || 'private'} onChange={e => changeVisibility(tree, e.target.value)}><option value="private">private</option><option value="tree_members">tree_members</option><option value="public">public</option></select></td></tr>)}</tbody></table></div>{!trees.length && data && data.total === 0 && <EmptyState text="Семейные деревья пока не созданы"/>}<Pager data={data} count={trees.length} loading={loading} onPage={setOffset}/></>}</section></>;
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
  return <><PageIntro eyebrow="КОНФИГУРАЦИЯ" title="Настройки системы" description="Техническое состояние и параметры административного доступа."/>{error && <InlineError text={error}/>} {data && <section className="admin-card settings-list">{Object.entries(data.settings).map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}</section>}<TwoFactorCard/></>;
}
function EmptyPage({ icon: Icon, title, description }) { return <><PageIntro eyebrow="МОДУЛЬ" title={title} description={description}/><section className="admin-empty"><Icon size={42}/><h2>Модуль подготовлен</h2><p>Структура раздела создана. Подключение реальных данных добавляется следующим этапом.</p></section></>; }
function PageIntro({ eyebrow, title, description, actions }) { return <div className="admin-page-intro"><div><span>{eyebrow}</span><h2>{title}</h2><p>{description}</p></div>{actions && <div className="admin-page-actions">{actions}</div>}</div>; }
function CardHead({ title, action }) { return <div className="card-head"><h3>{title}</h3>{action}</div>; }
function SystemRow({ icon: Icon, label, value, ok }) { return <div className="system-row"><Icon size={17}/><span>{label}</span><strong className={ok ? 'ok' : ''}>{value}</strong></div>; }
function Status({ status = 'active' }) { return <span className={`status-pill ${status === 'blocked' ? 'blocked' : 'active'}`}><i/> {status === 'blocked' ? 'Заблокирован' : 'Активен'}</span>; }
function EmptyState({ text }) { return <div className="admin-empty-state">{text}</div>; }
function InlineError({ text }) { return <div className="admin-error">Ошибка: {text}</div>; }
function Loading() { return <div className="admin-loading small">Загрузка…</div>; }
function formatDateTime(value) { if (!value) return '—'; return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
function formatDate(value) { if (!value) return '—'; return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' }).format(new Date(value)); }
