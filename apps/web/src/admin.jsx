import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Bell, ChevronDown, ChevronsLeft, ChevronsRight, Database, FileClock, Flag, HardDrive, Hourglass, Image,
  LayoutDashboard, Menu, Maximize, Minimize, Network, RefreshCw, RotateCcw, Search, Settings, Shield,
  ShieldCheck, Trash2, TreePine, Upload, Users, X, Zap, Globe
} from 'lucide-react';
import { AUDIT_ACTIONS, auditFeedLine, groupByDay, journalRow, loginDayLabel } from './adminJournal.js';
import { ADMIN_PAGE, pagerState } from './adminPager.js';
import { badgeText, countOpenReports, formatBytes } from './adminFormat.js';
import { adminTranslator } from './adminI18n.js';
import { useLang } from './i18n.jsx';
import './admin.css';

async function api(path, options = {}) {
  const response = await fetch(`/api/admin${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
  return body;
}

// Тексты панели на языке сайта (DE / EN / RU): переводчик кладётся в контекст.
const AdminText = createContext(adminTranslator('ru'));
export const useText = () => useContext(AdminText);

// Переводчик панели для оболочки режима «Пользователь» кабинета: тот же словарь,
// те же общие подписи (меню, полный экран, выбор режима).
export function AdminTextScope({ children }) {
  const { lang } = useLang();
  const text = useMemo(() => adminTranslator(lang), [lang]);
  return <AdminText.Provider value={text}>{children}</AdminText.Provider>;
}

const NAV_MAIN = [
  ['dashboard', 'nav.dashboard', LayoutDashboard],
  ['users', 'nav.users', Users],
  ['trees', 'nav.trees', TreePine],
  ['moderation', 'nav.moderation', Hourglass],
  ['media', 'nav.media', Image],
  ['db', 'nav.db', Database]
];
const NAV_SECURITY = [
  ['privacy', 'nav.privacy', ShieldCheck],
  ['ip', 'nav.ip', Globe],
  ['audit', 'nav.audit', FileClock],
  ['settings', 'nav.settings', Settings]
];
const NAV_ALL = [...NAV_MAIN, ...NAV_SECURITY];


// Узкий экран (до 720 px): панель выезжает; шире — сворачивается в рейку.
export function useIsMobile() {
  const query = '(max-width:720px)';
  const [mobile, setMobile] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMobile(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

// Выбор режима в блоке с логотипом: «Админ» — эта панель, «Пользователь» — личные
// разделы. Во встроенном в кабинет виде переключает режим кабинета, отдельно
// (адрес /admin) открывает сайт.
// current: 'admin' | 'user' — какой режим сейчас открыт; onSwitchToAdmin задаёт
// переход из режима «Пользователь» (кабинет), без него выбор не раскрывается.
export function ModeSwitch({ current = 'admin', onSwitchToUser, onSwitchToAdmin }) {
  const { t } = useText();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const items = () => [...root.current.querySelectorAll('[role=menuitem]')];
    items()[0]?.focus();
    const onDown = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    // Фаза перехвата и preventDefault: один Esc закрывает только верхний слой (меню, а не панель).
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); return; }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const list = items();
      const at = list.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
      list[next]?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  const toUser = () => {
    setOpen(false);
    if (current === 'user') { trigger.current?.focus(); return; }
    if (onSwitchToUser) onSwitchToUser(); else window.location.href = '/';
  };
  const toAdmin = () => {
    setOpen(false);
    if (current === 'admin' || !onSwitchToAdmin) { trigger.current?.focus(); return; }
    onSwitchToAdmin();
  };
  const isUser = current === 'user';
  const mark = <span className="adm-mark" aria-hidden="true">G</span>;
  // Обычному пользователю выбирать не из чего: показывается только логотип.
  if (isUser && !onSwitchToAdmin) {
    return <div className="adm-mode-switch"><div className="adm-mode-trigger static">{mark}
      <span className="adm-brand"><strong className="adm-name">GAMLB</strong><span className="adm-badge user">{t('mode.user')}</span></span></div></div>;
  }
  return <div className="adm-mode-switch" ref={root}>
    <button ref={trigger} type="button" className="adm-mode-trigger" aria-haspopup="menu" aria-expanded={open} aria-label={isUser ? t('mode.labelUser') : t('mode.label')} onClick={() => setOpen(value => !value)}>
      {mark}
      <span className="adm-brand"><strong className="adm-name">GAMLB</strong><span className={isUser ? 'adm-badge user' : 'adm-badge'}>{isUser ? t('mode.user') : t('mode.admin')} <ChevronDown size={12}/></span></span>
    </button>
    {open && <div className="adm-mode-menu" role="menu">
      <button type="button" role="menuitem" className="adm-mode-item admin" aria-current={isUser ? undefined : 'true'} onClick={toAdmin}>{t('mode.admin')}</button>
      <button type="button" role="menuitem" className="adm-mode-item user" aria-current={isUser ? 'true' : undefined} onClick={toUser}>{t('mode.user')}</button>
    </div>}
  </div>;
}

// Свёрнутые и раскрытые дни списка: по умолчанию открыт самый свежий (byDefault у первого дня),
// запоминается только то, что пользователь переключил сам; новые данные (resetKey) — заново.
function useDayToggles(resetKey) {
  const [state, setState] = useState({ resetKey, toggled: {} });
  const toggled = state.resetKey === resetKey ? state.toggled : {};
  const isOpen = (key, byDefault) => (key in toggled ? toggled[key] : byDefault);
  const toggle = (key, byDefault) => setState(current => {
    const known = current.resetKey === resetKey ? current.toggled : {};
    return { resetKey, toggled: { ...known, [key]: !(key in known ? known[key] : byDefault) } };
  });
  return { isOpen, toggle };
}

// Окно подтверждения вместо window.confirm: ask({ title, text, confirmLabel }) → Promise<boolean>.
function useConfirm() {
  const [request, setRequest] = useState(null);
  const ask = useCallback(options => new Promise(resolve => setRequest({ ...options, resolve })), []);
  const close = result => { request.resolve(result); setRequest(null); };
  return [request ? <ConfirmDialog request={request} onClose={close}/> : null, ask];
}

function ConfirmDialog({ request, onClose }) {
  const { t } = useText();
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
        <button ref={cancel} type="button" className="table-action" onClick={() => onClose(false)}>{t('common.cancel')}</button>
        <button type="button" className="primary-button" onClick={() => onClose(true)}>{request.confirmLabel || t('common.confirm')}</button>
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
  const { lang } = useLang();
  const text = useMemo(() => adminTranslator(lang), [lang]);
  return <AdminText.Provider value={text}><AdminPanel onSwitchToUser={onSwitchToUser}/></AdminText.Provider>;
}

function AdminPanel({ onSwitchToUser }) {
  const { t } = useText();
  const isMobile = useIsMobile();
  const [active, setActive] = useState('dashboard');
  const [usersQuery, setUsersQuery] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1000);
  const [fullscreen, setFullscreen] = useState(false);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [overview, setOverview] = useState({ data: null, error: '' });
  const [reports, setReports] = useState({ data: null, error: '' });
  const shell = useRef(null);
  useEffect(() => { api('/settings').then(() => { setError(''); setMe(true); }).catch(e => setError(e.message)); }, [attempt]);
  useEffect(() => {
    if (!me) return undefined;
    let cancelled = false;
    api('/overview')
      .then(data => { if (!cancelled) setOverview({ data, error: '' }); })
      .catch(e => { if (!cancelled) setOverview({ data: null, error: e.message }); });
    api('/moderation/reports')
      .then(body => { if (!cancelled) setReports({ data: body.reports || [], error: '' }); })
      .catch(e => { if (!cancelled) setReports({ data: null, error: e.message }); });
    return () => { cancelled = true; };
  }, [me, refresh]);
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => { if (!isMobile) setDrawer(false); }, [isMobile]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = event => { if (event.key === 'Escape' && !event.defaultPrevented) setDrawer(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);
  // Статус жалобы меняют и дашборд, и экран «Модерация»: общее состояние держит панель,
  // поэтому число на пункте меню и на кнопке очереди не отстаёт.
  const changeReport = useCallback(async (report, status) => {
    const { report: updated } = await api(`/moderation/reports/${report.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    setReports(state => ({ ...state, data: state.data.map(item => (item.id === report.id ? updated : item)) }));
  }, []);
  // Двухэтапный вход: код или настройка, затем проверка доступа повторяется.
  if (error === 'ADMIN_2FA_CODE_REQUIRED' || error === 'ADMIN_2FA_REQUIRED') return <MfaGate setup={error === 'ADMIN_2FA_REQUIRED'} onDone={() => { setError(''); setAttempt(n => n + 1); }}/>;
  if (error) return <AccessDenied error={error}/>;
  if (!me) return <div className="admin-loading">{t('common.checkingAccess')}</div>;
  const stats = overview.data?.stats;
  const dbOk = stats?.database === 'connected';
  const openReports = countOpenReports(reports.data);
  const badge = badgeText(openReports);
  const go = id => { setActive(id); setDrawer(false); };
  const toggleMenu = () => (isMobile ? setDrawer(value => !value) : setCollapsed(value => !value));
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };
  const navButton = ([id, key, Icon]) => {
    const label = t(key);
    const counted = id === 'moderation' && badge;
    const name = counted ? t('nav.withOpen', { label, count: openReports }) : label;
    return <button key={id} type="button" title={name} aria-label={name} aria-current={active === id ? 'page' : undefined} className={active === id ? 'admin-nav-item active' : 'admin-nav-item'} onClick={() => go(id)}><Icon size={18}/><span className="lbl">{label}</span>{counted && <span className="adm-nav-badge">{badge}</span>}</button>;
  };
  return <div ref={shell} className={collapsed ? 'admin-shell collapsed' : 'admin-shell'}>
    <aside id="admin-sidebar" className={drawer ? 'admin-sidebar open' : 'admin-sidebar'} aria-label={t('nav.aria')}>
      <div className="admin-brand">
        <ModeSwitch onSwitchToUser={onSwitchToUser}/>
        {!isMobile && <button type="button" className="admin-collapse" aria-label={collapsed ? t('nav.expand') : t('nav.collapse')} aria-expanded={!collapsed} aria-controls="admin-sidebar" onClick={toggleMenu}>{collapsed ? <ChevronsRight size={16}/> : <ChevronsLeft size={16}/>}</button>}
      </div>
      <div className="admin-context-label">{t('nav.groupMain')}</div>
      <nav className="admin-nav">{NAV_MAIN.map(navButton)}</nav>
      <div className="admin-context-label">{t('nav.groupSecurity')}</div>
      <nav className="admin-nav">{NAV_SECURITY.map(navButton)}</nav>
      <div className="admin-side-footer">
        <div className="adm-side-status" role="group" aria-label={stats ? (dbOk ? t('status.dbOk') : t('status.dbDown')) : t('status.dbUnknown')}>
          <span className={dbOk ? 'adm-side-db ok' : 'adm-side-db'}><i/><span className="lbl">{stats ? (dbOk ? t('status.dbOk') : t('status.dbDown')) : t('status.dbUnknown')}</span></span>
        </div>
        <button type="button" className="adm-portal" title={t('nav.portal')} aria-label={t('nav.portal')} onClick={() => { window.location.href = '/'; }}><Zap size={16}/><span className="lbl">{t('nav.portal')}</span></button>
      </div>
    </aside>
    {drawer && <button type="button" className="admin-scrim" aria-label={t('nav.closeMenu')} onClick={() => setDrawer(false)}/>}
    <main className="admin-main">
      <header className="admin-topbar">
        {isMobile && <button type="button" className="admin-icon-button" aria-label={t('nav.menu')} aria-expanded={drawer} aria-controls="admin-sidebar" onClick={toggleMenu}><Menu size={20}/></button>}
        <GlobalSearch onOpenUser={email => { setUsersQuery(email); go('users'); }} onOpenTrees={() => go('trees')}/>
        <div className="admin-topbar-right">
          {document.fullscreenEnabled && <button type="button" className="admin-icon-button" aria-label={fullscreen ? t('top.exitFullscreen') : t('top.fullscreen')} title={fullscreen ? t('top.exitFullscreen') : t('top.fullscreen')} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={18}/> : <Maximize size={18}/>}</button>}
          <NotificationBell reports={reports.data} recentUsers={overview.data?.recentUsers} onOpen={go}/>
          <div className="admin-user"><span className="admin-avatar">A</span><span className="admin-user-text"><strong>Administrator</strong><small>{t('top.systemAccess')}</small></span></div>
        </div>
      </header>
      <div className="admin-content">
        {active === 'dashboard' && <Dashboard overview={overview} reports={reports} openReports={openReports} onReportChange={changeReport} refresh={refresh} onRefresh={() => setRefresh(n => n + 1)} onNavigate={go}/>}
        {active === 'users' && <UsersPage initialQuery={usersQuery}/>}
        {active === 'trees' && <TreesPage/>}
        {active === 'moderation' && <ModerationPage reports={reports} onChange={changeReport}/>}
        {active === 'media' && <MediaPage/>}
        {active === 'db' && <DbPage/>}
        {active === 'privacy' && <PrivacyPage/>}
        {active === 'ip' && <IpPage/>}
        {active === 'audit' && <AuditPage/>}
        {active === 'settings' && <SettingsPage/>}
      </div>
    </main>
  </div>;
}

// Поиск по панели: пользователи, деревья и справочник GRanDMA.
function GlobalSearch({ onOpenUser, onOpenTrees }) {
  const { t, date } = useText();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const input = useRef(null);
  // Сначала фокус: onFocus ещё видит прежний результат и открыл бы список, сброс ниже его закрывает.
  const clear = () => { input.current?.focus(); setQuery(''); setResult(null); setError(''); setOpen(false); };
  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) { setResult(null); setError(''); return undefined; }
    let cancelled = false;
    const timer = setTimeout(() => {
      api(`/search?q=${encodeURIComponent(value)}`)
        .then(body => { if (!cancelled) { setResult(body); setError(''); setOpen(true); } })
        .catch(e => { if (!cancelled) { setError(e.message); setOpen(true); } });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  const empty = result && !result.users.length && !result.trees.length && !result.reference.length && !(result.persons || []).length;
  return <div className="adm-search" ref={root}>
    <Search size={16} aria-hidden="true"/>
    <input ref={input} value={query} onChange={e => setQuery(e.target.value)} onFocus={() => result && setOpen(true)} placeholder={t('top.searchPlaceholder')} aria-label={t('top.searchPlaceholder')}/>
    {query && <button type="button" className="adm-search-clear" onClick={clear} aria-label={t('top.clearSearch')} title={t('top.clearSearch')}><X size={16} aria-hidden="true"/></button>}
    {open && (result || error) && <div className="adm-search-results" role="listbox">
      {error && <InlineError text={error}/>}
      {empty && <div className="adm-search-empty">{t('search.nothing')}</div>}
      {result?.users.length > 0 && <div className="adm-search-group"><span>{t('search.users')}</span>{result.users.map(user => <button type="button" key={user.id} onClick={() => { setOpen(false); onOpenUser(user.email); }}><strong>{user.name}</strong><small>{user.email}</small></button>)}</div>}
      {result?.trees.length > 0 && <div className="adm-search-group"><span>{t('search.trees')}</span>{result.trees.map(tree => <button type="button" key={tree.id} onClick={() => { setOpen(false); onOpenTrees(); }}><strong>{tree.name}</strong><small>{tree.ownerName || '—'}</small></button>)}</div>}
      {result?.reference.length > 0 && <div className="adm-search-group"><span>{t('search.reference')}</span>{result.reference.map(person => <div className="adm-search-item" key={person.gm}><strong>{[person.givenName, person.surname].filter(Boolean).join(' ') || '—'}</strong><small>#{person.gm}{person.birthDate ? ` · ${person.birthDate}` : ''}</small></div>)}</div>}
      {result?.persons?.length > 0 && <div className="adm-search-group"><span>{t('search.persons')}</span>{result.persons.map(person => <div className="adm-search-item" key={person.id}><strong>{[person.givenName, person.surname].filter(Boolean).join(' ') || '—'}{person.birth || person.death ? ` (${person.birth || '?'} – ${person.death || ''})` : ''}</strong><small>{person.treeName}{person.ownerName ? ` · ${person.ownerName}` : ''}</small></div>)}</div>}
      {result && <div className="adm-search-note">{result.persons === null ? t('search.note') : t('search.noteMatching')} · {date(new Date())}</div>}
    </div>}
  </div>;
}

// Колокольчик: новые жалобы и новые пользователи с последнего просмотра (отметка в браузере).
const SEEN_KEY = 'gamlb_admin_seen_at';
function readSeen() { try { return Number(localStorage.getItem(SEEN_KEY)) || 0; } catch { return 0; } }
function writeSeen(value) { try { localStorage.setItem(SEEN_KEY, String(value)); } catch { /* приватный режим: отметка не сохранится */ } }
function NotificationBell({ reports, recentUsers, onOpen }) {
  const { t, dateTime } = useText();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  const root = useRef(null);
  const items = useMemo(() => {
    const list = [];
    for (const report of reports || []) {
      const at = Date.parse(report.createdAt);
      if (Number.isFinite(at) && at > seen) list.push({ id: `r-${report.id}`, at, kind: 'report', text: report.reason || t('report.noReason') });
    }
    for (const user of recentUsers || []) {
      const at = Date.parse(user.createdAt);
      if (Number.isFinite(at) && at > seen) list.push({ id: `u-${user.id}`, at, kind: 'user', text: `${user.name} · ${user.email}` });
    }
    return list.sort((a, b) => b.at - a.at);
  }, [reports, recentUsers, seen, t]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  const toggle = () => {
    if (open) { const now = Date.now(); writeSeen(now); setSeen(now); }
    setOpen(value => !value);
  };
  const count = items.length;
  return <div className="adm-bell" ref={root}>
    <button type="button" className={count ? 'admin-icon-button has-new' : 'admin-icon-button'} aria-label={count ? t('bell.labelNew', { count }) : t('bell.label')} aria-expanded={open} onClick={toggle}><Bell size={18}/>{count > 0 && <span className="adm-bell-dot"/>}</button>
    {open && <div className="adm-bell-panel">
      <strong>{t('bell.title')}</strong>
      {count === 0 ? <div className="adm-search-empty">{t('bell.empty')}</div> : items.map(item => <button type="button" key={item.id} onClick={() => { setOpen(false); onOpen(item.kind === 'report' ? 'moderation' : 'users'); }}><span>{item.kind === 'report' ? t('bell.report') : t('bell.user')}</span><strong>{item.text}</strong><small>{dateTime(item.at)}</small></button>)}
    </div>}
  </div>;
}

async function totpApi(path, options = {}) {
  const response = await fetch(`/api/auth/totp${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
  return body;
}
const MFA_ERRORS = { INVALID_CODE: 'mfa.errInvalid', INVALID_INPUT: 'mfa.errInput', ALREADY_ENABLED: 'mfa.errEnabled', SETUP_REQUIRED: 'mfa.errSetup', HTTP_429: 'mfa.errTooMany' };
const mfaText = (t, message) => (MFA_ERRORS[message] ? t(MFA_ERRORS[message]) : `${t('common.error')}: ${message}`);

function MfaGate({ setup, onDone }) {
  const { t } = useText();
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await totpApi('/verify', { method: 'POST', body: JSON.stringify({ code }) }); onDone(); }
    catch (e) { setError(mfaText(t, e.message)); }
    finally { setBusy(false); }
  }
  return <div className="admin-denied mfa-gate"><Shield size={44}/>{setup
    ? <><h1>{t('mfa.enableTitle')}</h1><p>{t('mfa.enableText')}</p><MfaSetup onDone={onDone}/></>
    : <><h1>{t('mfa.codeTitle')}</h1><p>{t('mfa.codeText')}</p><form onSubmit={submit}><input autoFocus autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} placeholder="123456"/><button className="primary-button" disabled={busy || !code.trim()}>{t('mfa.enter')}</button></form>{error && <InlineError text={error} raw/>}</>}
    <a href="/">{t('nav.backToSite')}</a></div>;
}

// Настройка: ключ → первый код → резервные коды (показываются один раз).
function MfaSetup({ onDone }) {
  const { t } = useText();
  const [step, setStep] = useState('start'); const [setupData, setSetupData] = useState(null); const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function begin() {
    setBusy(true); setError('');
    try { setSetupData(await totpApi('/setup', { method: 'POST' })); setStep('confirm'); }
    catch (e) { setError(mfaText(t, e.message)); }
    finally { setBusy(false); }
  }
  async function confirm(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const data = await totpApi('/enable', { method: 'POST', body: JSON.stringify({ code }) }); setBackupCodes(data.backupCodes || []); setStep('codes'); }
    catch (e) { setError(mfaText(t, e.message)); }
    finally { setBusy(false); }
  }
  return <div className="mfa-setup">
    {step === 'start' && <button className="primary-button" onClick={begin} disabled={busy}>{t('mfa.start')}</button>}
    {step === 'confirm' && setupData && <form onSubmit={confirm}>
      <p>{t('mfa.addKey')}</p>
      <code className="mfa-secret">{setupData.secret}</code>
      <p><small>{t('mfa.uri')} {setupData.otpauthUri}</small></p>
      <input autoFocus autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e => setCode(e.target.value)} placeholder={t('mfa.codePlaceholder')}/>
      <button className="primary-button" disabled={busy || !code.trim()}>{t('common.confirm')}</button>
    </form>}
    {step === 'codes' && <div>
      <p>{t('mfa.saveCodes')}</p>
      <ul className="mfa-codes">{backupCodes.map(item => <li key={item}><code>{item}</code></li>)}</ul>
      <button className="primary-button" onClick={onDone}>{t('mfa.savedCodes')}</button>
    </div>}
    {error && <InlineError text={error} raw/>}
  </div>;
}

function TwoFactorCard() {
  const { t } = useText();
  const [status, setStatus] = useState(null); const [error, setError] = useState(''); const [reload, setReload] = useState(0);
  useEffect(() => { totpApi('/status').then(setStatus).catch(e => setError(mfaText(t, e.message))); }, [reload, t]);
  return <section className="admin-card mfa-card"><CardHead title={t('mfa.title')}/>
    {error && <InlineError text={error} raw/>}
    {status && (status.enrolled
      ? <p>{t('mfa.enabled', { count: status.backupCodesLeft })}</p>
      : <><p>{status.required ? t('mfa.required') : t('mfa.recommended')}</p><MfaSetup onDone={() => setReload(n => n + 1)}/></>)}
  </section>;
}

function AccessDenied({ error }) {
  const { t } = useText();
  return <div className="admin-denied"><Shield size={44}/><h1>{t('denied.title')}</h1><p>{error === 'ADMIN_IP_NOT_ALLOWED' ? t('denied.ipText') : t('denied.text')}</p><code>{error}</code><a href="/">{t('nav.backToSite')}</a></div>;
}

export function Metric({ icon: Icon, label, value, tone, pill, pillTone, note, progress }) {
  return <article className="metric">
    <div className="adm-metric-top"><small>{label}</small><span className={`metric-icon ${tone}`}><Icon size={18}/></span></div>
    <div className="adm-metric-value"><strong>{value}</strong>{pill && <span className={`adm-pill ${pillTone || tone}`}>{pill}</span>}</div>
    {progress != null && <div className="adm-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/></div>}
    {note && <em>{note}</em>}
  </article>;
}

const REPORT_STATUS = ['new', 'reviewing', 'resolved', 'rejected'];
const REPORT_NEXT = { new: [['reviewing', 'report.accept', 'green'], ['rejected', 'report.reject', 'rose']], reviewing: [['resolved', 'report.resolve', 'green'], ['rejected', 'report.reject', 'rose']] };

// Цвет и значок строки ленты по коду действия.
function feedKind(action = '') {
  if (/SESSION|BLOCK|DELETE|REVOKE/.test(action)) return { tone: 'rose', Icon: Shield };
  if (/TREE/.test(action)) return { tone: 'green', Icon: TreePine };
  if (/MODERATION|REPORT/.test(action)) return { tone: 'purple', Icon: Flag };
  return { tone: 'blue', Icon: Users };
}

function Dashboard({ overview, reports, openReports, onReportChange, refresh, onRefresh, onNavigate }) {
  const text = useText();
  const { t, number, bytes, date, dateTime, time, relative } = text;
  const { data, error } = overview;
  // Лента складывается по дням; при «Обновить» снова открыт самый свежий день.
  const feedDays = useDayToggles(refresh);
  const s = data?.stats || {};
  const shown = value => (data && value != null ? number(value) : '—');
  // При сбое подсчёта сервер отдаёт нули и database: 'unavailable': ноль не показываем.
  const connected = s.database === 'connected';
  const counted = value => (connected ? shown(value) : '—');
  const auditState = useLoaded(() => api('/audit?limit=6'), refresh);
  const securityState = useLoaded(() => api('/security'), refresh);
  const [reportError, setReportError] = useState('');
  // Лента безопасности: действия администраторов и неудачные входы вместе, новые сверху.
  const feed = auditState.data ? [
    ...auditState.data.entries.map(item => ({ ...feedKind(item.action), id: `a-${item.id}`, at: item.createdAt, ...auditFeedLine(text, item) })),
    ...(securityState.data?.failures || []).map(item => ({ tone: 'rose', Icon: Shield, id: `f-${item.id}`, at: item.createdAt, title: `${item.email || '—'} — ${t('security.failure')}: ${t(`security.reason.${item.reason}`) === `security.reason.${item.reason}` ? item.reason : t(`security.reason.${item.reason}`)}`, note: item.ip ? t('security.ip', { ip: item.ip }) : '' }))
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6) : null;
  const latestReports = reports.data ? [...reports.data].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5) : null;
  async function changeStatus(report, status) {
    setReportError('');
    try { await onReportChange(report, status); }
    catch (e) { setReportError(e.message); }
  }
  const growth = s.usersGrowthPercent;
  const usersPill = growth != null ? t('kpi.growth', { value: `${growth > 0 ? '+' : ''}${number(growth)}` }) : (s.newUsers30 != null ? t('kpi.newUsers', { count: number(s.newUsers30) }) : null);
  const disk = s.disk;
  return <>
    <section className="adm-hero">
      <div>
        <h1>{t('hero.title')}</h1>
        <p>{t('hero.text')}</p>
      </div>
      <div className="adm-hero-actions">
        <button type="button" className="adm-ghost" onClick={onRefresh}><RefreshCw size={16}/> {t('common.refresh')}</button>
        <button type="button" className="primary-button" onClick={() => onNavigate('moderation')}><Zap size={16}/> {t('hero.queue', { count: openReports ?? 0 })}</button>
      </div>
    </section>
    {error && <InlineError text={error}/>}
    <div className="metrics-grid">
      <Metric icon={Users} label={t('kpi.users')} value={shown(s.fileUsers ?? s.users)} tone="green" pill={usersPill} note={s.activeToday != null ? t('kpi.activeToday', { count: number(s.activeToday) }) : s.newUsers30 != null ? t('kpi.newUsersNote', { count: number(s.newUsers30) }) : t('common.noData')}/>
      <Metric icon={Network} label={t('kpi.persons')} value={counted(s.persons)} tone="blue" pill={connected && s.relationships != null ? t('kpi.relations', { count: number(s.relationships) }) : null} note={connected ? t('kpi.trees', { count: number(s.trees) }) : t('common.noData')}/>
      <Metric icon={Hourglass} label={t('kpi.moderation')} value={openReports != null ? number(openReports) : '—'} tone="amber" pill={openReports ? t('kpi.attention') : null} note={reports.error ? t('common.noData') : t('kpi.avgResponse', { value: s.averageResponseHours != null ? t('kpi.hours', { value: number(s.averageResponseHours) }) : '—' })}/>
      <Metric icon={HardDrive} label={t('kpi.storage')} value={bytes(s.mediaBytes)} tone="purple" pill={disk ? t('kpi.ofDisk', { total: bytes(disk.total) }) : null} pillTone="muted" progress={disk ? disk.percent : null} note={disk ? t('kpi.diskUsed', { percent: number(disk.percent), files: number(s.mediaFiles ?? 0) }) : t('kpi.diskUnknown')}/>
      <Metric icon={Upload} label={t('kpi.import')} value={s.lastImport ? relative(s.lastImport.loadedAt) : '—'} tone="blue" pill={s.lastImport ? t('kpi.importOk') : null} note={s.lastImport ? t('kpi.lastFile', { name: s.lastImport.fileName }) : t('kpi.noImport')}/>
    </div>
    <div className="admin-lower">
      <section className="admin-card">
        <CardHead title={t('queue.title')} description={t('queue.text')} action={<button type="button" onClick={() => onNavigate('moderation')}>{t('queue.all')} →</button>}/>
        {(reports.error || reportError) && <InlineError text={reports.error || reportError}/>}
        {latestReports === null ? (reports.error ? null : <Loading/>) : latestReports.length ? <div className="table-scroll"><table><thead><tr><th>ID</th><th>{t('queue.user')}</th><th>{t('queue.type')}</th><th>{t('queue.target')}</th><th>{t('queue.date')}</th><th>{t('queue.status')}</th><th className="adm-right">{t('queue.actions')}</th></tr></thead><tbody>{latestReports.map(report => { const status = REPORT_STATUS.includes(report.status) ? report.status : 'new'; return <tr key={report.id}><td className="adm-mono">#{report.id}</td><td>{report.reporterName || report.reporterId || '—'}</td><td><span className="adm-type">{report.targetType || '—'}</span></td><td><span className="adm-mono">{report.targetId || '—'}</span><small className="adm-cell-note">{report.reason || t('report.noReason')}</small></td><td>{dateTime(report.createdAt)}</td><td><span className={`status-pill ${status}`}>{t(`report.${status}`)}</span></td><td className="adm-right">{(REPORT_NEXT[status] || []).map(([next, key, tone]) => <button type="button" key={next} className={`adm-row-action ${tone}`} onClick={() => changeStatus(report, next)}>{t(key)}</button>)}</td></tr>; })}</tbody></table></div> : <EmptyState text={t('queue.empty')}/>}
      </section>
      <section className="admin-card">
        <CardHead title={t('security.title')} description={t('security.text')}/>
        {auditState.error && <InlineError text={auditState.error}/>}
        {feed === null ? (auditState.error ? null : <Loading/>) : feed.length ? <div className="adm-feed-days">{groupByDay(feed, 'at').map((group, index) => {
          const open = feedDays.isOpen(group.key, index === 0);
          const dayId = `feed-day-${group.key}`;
          return <div className="adm-feed-day" key={group.key}>
            <button type="button" className="journal-day-head" aria-expanded={open} aria-controls={dayId} onClick={() => feedDays.toggle(group.key, index === 0)}>
              <ChevronDown size={16} aria-hidden="true" className={open ? 'journal-day-chevron open' : 'journal-day-chevron'}/>
              <strong>{date(group.items[0].at)}</strong><span>{t('journal.count', { count: number(group.items.length) })}</span>
            </button>
            <div id={dayId} className="adm-feed" hidden={!open}>{group.items.map(({ id, tone, Icon, at, title, note }) => <div className="adm-feed-item" key={id}><span className={`adm-feed-icon ${tone}`}><Icon size={14}/></span><div><strong>{title}</strong><small><time dateTime={at} title={dateTime(at)}>{time(at)}</time>{note ? ` • ${note}` : ''}</small></div></div>)}</div>
          </div>;
        })}</div> : <EmptyState text={t('security.empty')}/>}
        <div className="adm-card-foot"><span>{t('security.db')}: <b className={connected ? 'ok' : ''}>{data ? (connected ? t('status.connected') : t('status.notChecked')) : '—'}</b></span><button type="button" onClick={() => onNavigate('audit')}>{t('security.all')} →</button></div>
      </section>
    </div>
    <p className="adm-updated">{t('common.updated')}: {date(new Date())}</p>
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
  const { t } = useText();
  if (!data) return null;
  const state = pagerState({ total: data.total, limit: data.limit, offset: data.offset, count });
  if (!state.visible) return null;
  return <div className="journal-pager"><button className="table-action" disabled={loading || !state.canPrev} onClick={() => onPage(state.prevOffset)}>← {t('pager.prev')}</button>{state.outOfRange ? <button className="table-action" onClick={() => onPage(state.lastOffset)}>{t('pager.last')}</button> : <span>{t('pager.range', { from: state.from, to: state.to, total: data.total })}</span>}<button className="table-action" disabled={loading || !state.canNext} onClick={() => onPage(state.nextOffset)}>{t('pager.next')} →</button></div>;
}

function UsersPage({ initialQuery = '' }) {
  const { t, date } = useText();
  const [draft, setDraft] = useState(initialQuery); const [status, setStatus] = useState('');
  const [applied, setApplied] = useState({ q: initialQuery, status: '' }); const [tick, setTick] = useState(0);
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
    if (!(await confirm({ title: t('users.endTitle'), text: t('users.endText', { email: user.email }), confirmLabel: t('users.endConfirm') }))) return;
    setActionError('');
    try { await api(`/users/${user.id}/logout`, { method: 'POST' }); }
    catch (e) { setActionError(e.message); }
  }
  return <>{confirmDialog}<PageIntro title={t('nav.users')} description={t('users.text')}/><div className="toolbar"><div className="admin-search"><Search size={16}/><input value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && apply()} placeholder={t('users.search')} aria-label={t('users.search')}/></div><select value={status} aria-label={t('users.status')} onChange={e => { const nextStatus = e.target.value; setStatus(nextStatus); apply(nextStatus); }}><option value="">{t('users.allStatuses')}</option><option value="active">{t('users.active')}</option><option value="blocked">{t('users.blocked')}</option></select><button className="primary-button" onClick={() => apply()}>{t('common.refresh')}</button></div>{(error || actionError) && <InlineError text={error || actionError}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{t('users.count', { count: data ? data.total : '—' })}</strong><span>{t('common.logged')}</span></div>{data === null && !error ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>{t('users.user')}</th><th>{t('users.registered')}</th><th>{t('users.role')}</th><th>{t('users.status')}</th><th>{t('queue.actions')}</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><div className="table-user"><span className="user-dot">{(user.name || '?').slice(0,1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div></td><td>{date(user.createdAt)}</td><td><select className="inline-select" aria-label={t('users.role')} value={user.role || 'user'} onChange={e => patch(user, { role: e.target.value })}><option value="user">user</option><option value="moderator">moderator</option><option value="support">support</option><option value="content">content</option><option value="admin">admin</option></select></td><td><Status status={user.status}/></td><td><button className="table-action" onClick={() => patch(user, { status: user.status === 'blocked' ? 'active' : 'blocked' })}>{user.status === 'blocked' ? t('users.unblock') : t('users.block')}</button> <button className="table-action" onClick={() => endSessions(user)}>{t('users.endSessions')}</button></td></tr>)}</tbody></table></div>{!users.length && data && data.total === 0 && <EmptyState text={t('users.empty')}/>}<Pager data={data} count={users.length} loading={loading} onPage={setOffset}/></>}</section></>;
}
function TreesPage() {
  const { t, number, date } = useText();
  const [tick, setTick] = useState(0); const [actionError, setActionError] = useState('');
  const { data, error, loading, setOffset } = usePagedList('/trees', NO_PAGE_FILTERS, tick);
  const trees = data?.trees || [];
  async function changeVisibility(tree, visibility) {
    setActionError('');
    try { await api(`/trees/${tree.id}`, { method: 'PATCH', body: JSON.stringify({ visibility }) }); setTick(value => value + 1); }
    catch (e) { setActionError(e.message); }
  }
  return <><PageIntro title={t('nav.trees')} description={t('trees.text')}/>{(error || actionError) && <InlineError text={error || actionError}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{t('trees.count', { count: data ? data.total : '—' })}</strong><span>{t('common.logged')}</span></div>{data === null && !error ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>{t('trees.tree')}</th><th>{t('trees.owner')}</th><th>{t('trees.persons')}</th><th>{t('trees.created')}</th><th>{t('trees.visibility')}</th></tr></thead><tbody>{trees.map(tree => <tr key={tree.id}><td><strong>{tree.name}</strong><small className="adm-cell-note">{tree.description || t('trees.noDescription')}</small></td><td>{tree.owner?.name || tree.ownerId}</td><td>{number(tree.personsCount)}</td><td>{date(tree.createdAt)}</td><td><select className="inline-select" aria-label={t('trees.visibility')} value={tree.visibility || 'private'} onChange={e => changeVisibility(tree, e.target.value)}><option value="private">{t('visibility.private')}</option><option value="tree_members">{t('visibility.tree_members')}</option><option value="public">{t('visibility.public')}</option></select></td></tr>)}</tbody></table></div>{!trees.length && data && data.total === 0 && <EmptyState text={t('trees.empty')}/>}<Pager data={data} count={trees.length} loading={loading} onPage={setOffset}/></>}</section></>;
}
function ModerationPage({ reports, onChange }) {
  const { t, date } = useText();
  const [error, setError] = useState('');
  const list = reports.data;
  async function changeStatus(report, status) {
    setError('');
    try { await onChange(report, status); }
    catch (e) { setError(e.message); }
  }
  return <><PageIntro title={t('nav.moderation')} description={t('moderation.text')}/>{(error || reports.error) && <InlineError text={error || reports.error}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{t('moderation.count', { count: list?.length ?? '—' })}</strong><span>{t('common.logged')}</span></div>{list === null ? (reports.error ? null : <Loading/>) : <><div className="table-scroll"><table><thead><tr><th>{t('moderation.reason')}</th><th>{t('queue.target')}</th><th>{t('moderation.author')}</th><th>{t('queue.date')}</th><th>{t('queue.status')}</th></tr></thead><tbody>{list.map(report => <tr key={report.id}><td>{report.reason || t('report.noReason')}</td><td>{report.targetType || '—'}: {report.targetId || '—'}</td><td>{report.reporterName || report.reporterId || '—'}</td><td>{date(report.createdAt)}</td><td><select className="inline-select" aria-label={t('queue.status')} value={REPORT_STATUS.includes(report.status) ? report.status : 'new'} onChange={e => changeStatus(report, e.target.value)}>{REPORT_STATUS.map(status => <option key={status} value={status}>{t(`report.${status}`)}</option>)}</select></td></tr>)}</tbody></table></div>{!list.length && <EmptyState text={t('queue.empty')}/>}</>}</section></>;
}

// Медиафайлы: описание файлов без открытия; сырые файлы ДНК не показываются.
function MediaPage() {
  const { t, bytes, dateTime } = useText();
  const { data, error, loading, setOffset } = usePagedList('/media', NO_PAGE_FILTERS, 0);
  const files = data?.files || [];
  return <><PageIntro title={t('nav.media')} description={t('media.text')}/>{error && <InlineError text={error}/>}<section className="admin-card table-card"><div className="table-caption"><strong>{t('media.count', { count: data ? data.total : '—' })}</strong><span>{t('media.note')}</span></div>{data === null && !error ? <Loading/> : <><div className="table-scroll"><table><thead><tr><th>{t('media.file')}</th><th>{t('media.type')}</th><th>{t('media.size')}</th><th>{t('trees.tree')}</th><th>{t('trees.owner')}</th><th>{t('media.uploaded')}</th></tr></thead><tbody>{files.map(file => <tr key={file.id}><td><strong>{file.name}</strong></td><td className="adm-mono">{file.mimeType}</td><td>{bytes(file.sizeBytes)}</td><td>{file.treeName}</td><td>{file.ownerName || '—'}</td><td>{dateTime(file.createdAt)}</td></tr>)}</tbody></table></div>{!files.length && data && data.total === 0 && <EmptyState text={t('media.empty')}/>}<Pager data={data} count={files.length} loading={loading} onPage={setOffset}/></>}</section></>;
}

// БД: загрузки закрытого справочника GRanDMA — что, объём, кто, когда; загрузка файла
// с проверкой перед записью (новый файл обновляет справочник); «Удалить» загрузку (D60)
// и восстановление загрузок, скрытых до D60.
const JOB_ACTIVE = ['checking', 'loading', 'deleting', 'restoring'];
const dbError = (t, code) => { const text = t(`db.err.${code}`); return text === `db.err.${code}` ? code : text; };

function DbPage() {
  const { t, number, dateTime, bytes } = useText();
  const archive = useArchive();
  const [tick, setTick] = useState(0);
  const [confirmDialog, confirm] = useConfirm();
  const [actionError, setActionError] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dismissed, setDismissed] = useState(null);
  const state = useLoaded(() => api('/db'), tick);
  const job = state.data?.job;
  const busy = Boolean(job && JOB_ACTIVE.includes(job.status));
  // Пока идёт операция, состояние обновляется раз в 2 секунды.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setTimeout(() => setTick(n => n + 1), 2000);
    return () => clearTimeout(timer);
  }, [busy, tick]);
  const reload = () => setTick(n => n + 1);
  const run = async (action) => {
    setActionError('');
    try { await action(); reload(); }
    catch (e) { setActionError(dbError(t, e.message)); }
  };
  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    setUploading(true); setActionError('');
    try {
      const data = new FormData();
      data.append('file', file);
      const response = await fetch('/api/admin/db/upload', { method: 'POST', credentials: 'include', body: data });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
      setFile(null); form.reset(); setDismissed(null); reload();
    } catch (e) { setActionError(dbError(t, e.message)); }
    finally { setUploading(false); }
  }
  // «Удалить» (D60): окно с настоящими числами тех, кого удалит сервер, затем физическое удаление.
  async function remove(item) {
    setActionError('');
    let preview;
    try { preview = await api(`/db/imports/${item.id}/delete-preview`); }
    catch (e) { setActionError(dbError(t, e.message)); return; }
    if (!(await confirm({ title: t('db.deleteTitle'), text: t('db.deleteText', { name: preview.fileName, people: number(preview.people), families: number(preview.families) }), confirmLabel: t('db.delete') }))) return;
    setDismissed(null);
    run(() => api(`/db/imports/${item.id}`, { method: 'DELETE' }));
  }
  async function restore(item) {
    if (!(await confirm({ title: t('db.restoreTitle'), text: t('db.restoreText', { name: item.fileName }), confirmLabel: t('db.restore') }))) return;
    setDismissed(null);
    run(() => api(`/db/imports/${item.id}/restore`, { method: 'POST' }));
  }
  const imports = state.data?.imports || [];
  const showJob = job && dismissed !== job.id;
  const r = job?.report;
  return <>{confirmDialog}<PageIntro title={t('nav.db')} description={t('db.text')}/>
    {(state.error || actionError) && <InlineError text={actionError || state.error}/>}
    <div className="adm-db-uploads">
    {state.data && state.data.available && <section className="admin-card">
      <CardHead title={t('db.uploadTitle')} description={t('db.uploadText')}/>
      <form className="toolbar" onSubmit={upload}>
        <label className="adm-file"><Upload size={16}/><span>{file ? `${file.name} · ${bytes(file.size)}` : t('db.chooseFile')}</span><input type="file" accept=".ged" onChange={e => setFile(e.target.files?.[0] || null)} disabled={busy || uploading}/></label>
        <button className="primary-button" disabled={!file || busy || uploading}>{uploading ? t('db.sending') : t('db.check')}</button>
      </form>
      {showJob && <div className={`adm-job ${job.status}`} role="status">
        {job.status === 'checking' && <p>{t('db.checking', { name: job.fileName, size: bytes(job.size) })}</p>}
        {job.status === 'loading' && <p>{t('db.loadingNow', { name: job.fileName })}</p>}
        {job.status === 'deleting' && <p>{t('db.deletingNow')}</p>}
        {job.status === 'restoring' && <p>{t('db.restoringNow')}</p>}
        {job.status === 'ready' && r && <>
          <p><strong>{t('db.ready', { name: job.fileName })}</strong></p>
          <div className="adm-db-report">
            <div className="adm-kv"><span>{t('db.reportPeople')}</span><strong>{number(r.people)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportFamilies')}</span><strong>{number(r.families)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportSources')}</span><strong>{number(r.sources)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportLiving')}</span><strong>{number(r.living)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportAdded')}</span><strong>{number(r.addedPeople)} / {number(r.addedFamilies)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportUpdated')}</span><strong>{number(r.updatedPeople)} / {number(r.updatedFamilies)}</strong></div>
            <div className="adm-kv"><span>{t('db.reportUnchanged')}</span><strong>{number(r.unchangedPeople)} / {number(r.unchangedFamilies)}</strong></div>
          </div>
          <div className="admin-page-actions"><button type="button" className="primary-button" onClick={() => run(() => api('/db/job/apply', { method: 'POST', body: JSON.stringify({ id: job.id }) }))}>{t('db.apply')}</button><button type="button" className="table-action" onClick={() => run(() => api('/db/job/cancel', { method: 'POST', body: JSON.stringify({ id: job.id }) }))}>{t('common.cancel')}</button></div>
        </>}
        {job.status === 'done' && r && <p>{job.kind === 'upload' ? t('db.doneUpload', { people: number(r.people), families: number(r.families) }) : t(job.kind === 'delete' ? 'db.doneDelete' : 'db.doneRestore', { people: number(r.people), families: number(r.families) })}</p>}
        {job.status === 'failed' && <p>{t('db.failed')}: {dbError(t, job.error)}</p>}
        {(job.status === 'done' || job.status === 'failed') && <button type="button" className="table-action" onClick={() => (job.kind === 'upload' && job.status === 'failed' ? run(() => api('/db/job/cancel', { method: 'POST', body: JSON.stringify({ id: job.id }) })) : setDismissed(job.id))}>{t('db.close')}</button>}
      </div>}
    </section>}
    <ArchiveUpload archive={archive}/>
    </div>
    <section className="admin-card table-card adm-section-gap"><div className="table-caption"><strong>{t('db.count', { count: state.data ? imports.length : '—' })}</strong><span>{t('db.note')}</span></div>
      {state.data === null && !state.error ? <Loading/> : !state.data ? null : !state.data.available ? <EmptyState text={t('db.notInstalled')}/> : <><div className="table-scroll"><table><thead><tr><th>{t('db.file')}</th><th>{t('db.size')}</th><th>{t('db.by')}</th><th>{t('db.people')}</th><th>{t('db.families')}</th><th>{t('db.sources')}</th><th>{t('db.loaded')}</th><th>{t('queue.status')}</th><th className="adm-right">{t('queue.actions')}</th></tr></thead><tbody>{imports.map(item => <tr key={item.id}><td><strong>{item.fileName}</strong><small className="adm-cell-note adm-mono" title={item.sha256}>SHA-256 {String(item.sha256 || '').slice(0, 12)}…</small></td><td>{item.fileSize == null ? '—' : bytes(item.fileSize)}</td><td>{item.uploadedBy || '—'}</td><td>{number(item.people)}</td><td>{number(item.families)}</td><td>{number(item.sources)}</td><td>{dateTime(item.loadedAt)}</td><td><span className={`status-pill ${item.purgedAt || item.deletedAt ? 'rejected' : 'resolved'}`}>{item.purgedAt ? t('db.deleted') : item.deletedAt ? t('db.hidden') : t('db.active')}</span>{item.purgedAt && <small className="adm-cell-note">{t('db.deletedBy', { who: item.purgedBy || '—', date: dateTime(item.purgedAt), people: number(item.purgedPeople), families: number(item.purgedFamilies) })}</small>}</td><td className="adm-right">{item.purgedAt ? '—' : item.deletedAt ? (state.data.softDelete ? <button type="button" className="adm-row-action green" disabled={busy} onClick={() => restore(item)}><RotateCcw size={13}/> {t('db.restore')}</button> : '—') : state.data.purge ? <button type="button" className="adm-row-action rose" disabled={busy} onClick={() => remove(item)}><Trash2 size={13}/> {t('db.delete')}</button> : '—'}</td></tr>)}</tbody></table></div>{!imports.length && <EmptyState text={t('db.empty')}/>}{!state.data.softDelete && imports.length > 0 && <p className="adm-hint adm-pad">{t('db.noSoftDelete')}</p>}{state.data.softDelete && !state.data.purge && imports.length > 0 && <p className="adm-hint adm-pad">{t('db.noPurge')}</p>}</>}
    </section>
    <ArchiveSection archive={archive}/>
    <section className="admin-card table-card adm-section-gap"><div className="table-caption"><strong>{t('db.treeTitle')}</strong><span>{t('db.treeText')}</span></div>
      {state.data === null && !state.error ? <Loading/> : state.data && state.data.treeImports === null ? <EmptyState text={t('db.treeNotInstalled')}/> : state.data && <><div className="table-scroll"><table><thead><tr><th>{t('db.file')}</th><th>{t('db.size')}</th><th>{t('db.tree')}</th><th>{t('db.user')}</th><th>{t('db.people')}</th><th>{t('db.families')}</th><th>{t('db.relations')}</th><th>{t('db.loaded')}</th></tr></thead><tbody>{state.data.treeImports.map(item => <tr key={item.id}><td><strong>{item.fileName}</strong></td><td>{bytes(item.sizeBytes)}</td><td>{item.treeName || '—'}</td><td>{item.userName || '—'}</td><td>{number(item.people)}</td><td>{number(item.families)}</td><td>{number(item.relationships)}</td><td>{dateTime(item.createdAt)}</td></tr>)}</tbody></table></div>{!state.data.treeImports.length && <EmptyState text={t('db.treeEmpty')}/>}</>}
    </section></>;
}

// Архив документов (PDF, Excel, Word) — хранится как есть; таблицу .xlsx можно разобрать
// в записи источника. Не зависит от того, установлен ли справочник GRanDMA.
const ARCHIVE_ACCEPT = '.pdf,.xlsx,.xls,.docx,.doc';
const RECORD_FIELDS = ['village', 'name', 'gm', 'p', 'father', 'comment'];

// Состояние архива — общее для карточки загрузки (стоит рядом с загрузкой справочника)
// и таблицы документов: после загрузки или скрытия файла таблица обновляется.
function useArchive() {
  const { t } = useText();
  const [tick, setTick] = useState(0);
  const [confirmDialog, confirm] = useConfirm();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [listError, setListError] = useState('');
  const [parsing, setParsing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const state = useLoaded(() => api('/db/files'), tick);
  const reload = () => setTick(n => n + 1);
  const files = state.data?.files || [];
  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    setUploading(true); setActionError(''); setMessage('');
    try {
      const data = new FormData();
      data.append('file', file);
      const response = await fetch('/api/admin/db/files', { method: 'POST', credentials: 'include', body: data });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || `HTTP_${response.status}`);
      setMessage(t('db.files.uploaded', { name: file.name })); setFile(null); form.reset(); reload();
    } catch (e) { setActionError(dbError(t, e.message)); }
    finally { setUploading(false); }
  }
  async function toggle(item) {
    const hide = !item.deletedAt;
    if (!(await confirm(hide
      ? { title: t('db.files.hideTitle'), text: t('db.files.hideText', { name: item.fileName }), confirmLabel: t('db.hide') }
      : { title: t('db.files.restoreTitle'), text: t('db.files.restoreText', { name: item.fileName }), confirmLabel: t('db.restore') }))) return;
    setListError(''); setMessage('');
    try {
      await api(hide ? `/db/files/${item.id}` : `/db/files/${item.id}/restore`, { method: hide ? 'DELETE' : 'POST' });
      if (hide && parsing?.id === item.id) setParsing(null);
      if (hide && viewing?.id === item.id) setViewing(null);
      reload();
    } catch (e) { setListError(dbError(t, e.message)); }
  }
  return { state, files, reload, file, setFile, uploading, upload, toggle, message, actionError, listError, parsing, setParsing, viewing, setViewing, confirmDialog };
}

function ArchiveUpload({ archive }) {
  const { t, bytes } = useText();
  const { state, file, setFile, uploading, upload, message, actionError } = archive;
  return <section className="admin-card">
    <CardHead title={t('db.files.title')} description={t('db.files.text')}/>
    {state.data && !state.data.available ? <EmptyState text={t('db.files.notInstalled')}/> : <form className="toolbar" onSubmit={upload}>
      <label className="adm-file"><Upload size={16}/><span>{file ? `${file.name} · ${bytes(file.size)}` : t('db.files.choose')}</span><input type="file" accept={ARCHIVE_ACCEPT} onChange={e => setFile(e.target.files?.[0] || null)} disabled={uploading}/></label>
      <button className="primary-button" disabled={!file || uploading}>{uploading ? t('db.sending') : t('db.files.upload')}</button>
    </form>}
    {message && <p className="adm-hint" role="status">{message}</p>}
    {actionError && <InlineError text={actionError}/>}
  </section>;
}

function ArchiveSection({ archive }) {
  const { t, dateTime, bytes, number } = useText();
  const { state, files, reload, toggle, listError, parsing, setParsing, viewing, setViewing, confirmDialog } = archive;
  return <>{confirmDialog}
    <section className="admin-card table-card adm-section-gap"><div className="table-caption"><strong>{t('db.files.count', { count: state.data ? files.length : '—' })}</strong><span>{t('db.note')}</span></div>
      {state.error && <InlineError text={dbError(t, state.error)}/>}
      {listError && <InlineError text={listError}/>}
      {state.data === null && !state.error ? <Loading/> : state.data && state.data.available && <><div className="table-scroll"><table><thead><tr><th>{t('db.file')}</th><th>{t('db.files.type')}</th><th>{t('db.size')}</th><th>{t('db.by')}</th><th>{t('db.loaded')}</th><th>{t('db.files.records')}</th><th>{t('queue.status')}</th><th className="adm-right">{t('queue.actions')}</th></tr></thead><tbody>{files.map(item => <tr key={item.id}>
        <td><strong>{item.fileName}</strong><small className="adm-cell-note adm-mono" title={item.sha256}>SHA-256 {String(item.sha256 || '').slice(0, 12)}…</small></td>
        <td className="adm-mono">{String(item.extension || '').replace('.', '').toUpperCase()}</td>
        <td>{bytes(item.sizeBytes)}</td>
        <td>{item.uploadedBy || '—'}</td>
        <td>{dateTime(item.createdAt)}</td>
        <td>{item.records == null ? '—' : number(item.records)}</td>
        <td><span className={`status-pill ${item.deletedAt ? 'rejected' : 'resolved'}`}>{item.deletedAt ? t('db.hidden') : t('db.active')}</span></td>
        <td className="adm-right"><span className="adm-row-actions">
          {!item.deletedAt && <a className="adm-row-action" href={`/api/admin/db/files/${item.id}/download`}>{t('db.files.download')}</a>}
          {!item.deletedAt && item.extension === '.xlsx' && state.data.records && <button type="button" className="adm-row-action" onClick={() => { setViewing(null); setParsing(item); }}>{t('db.files.parse')}</button>}
          {!item.deletedAt && item.records > 0 && <button type="button" className="adm-row-action" onClick={() => { setParsing(null); setViewing(item); }}>{t('db.files.view')}</button>}
          {item.deletedAt ? <button type="button" className="adm-row-action green" onClick={() => toggle(item)}><RotateCcw size={13}/> {t('db.restore')}</button> : <button type="button" className="adm-row-action rose" onClick={() => toggle(item)}><Trash2 size={13}/> {t('db.hide')}</button>}
        </span></td></tr>)}</tbody></table></div>{!files.length && <EmptyState text={t('db.files.empty')}/>}{!state.data.records && <p className="adm-hint adm-pad">{t('db.rec.notInstalled')}</p>}</>}
    </section>
    {parsing && <ParsePanel key={parsing.id} item={parsing} onClose={() => setParsing(null)} onSaved={reload}/>}
    {viewing && <RecordsPanel key={viewing.id} item={viewing} onClose={() => setViewing(null)}/>}
  </>;
}

const recordReason = (t, code) => { const text = t(`db.rec.reason.${code}`); return text === `db.rec.reason.${code}` ? code : text; };

// Разбор таблицы .xlsx: лист, строка заголовка, последняя строка, колонки → пробный отчёт → сохранение.
function ParsePanel({ item, onClose, onSaved }) {
  const { t, number } = useText();
  const [sheet, setSheet] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [headerRow, setHeaderRow] = useState('');
  const [endRow, setEndRow] = useState('');
  const [columns, setColumns] = useState({});
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setError(''); setReport(null); setSaved(null);
    api(`/db/files/${item.id}/sheets${sheet ? `?sheet=${encodeURIComponent(sheet)}` : ''}`)
      .then(body => { if (!cancelled) { setPreview(body); if (!sheet && body.sheet) setSheet(body.sheet); } })
      .catch(e => { if (!cancelled) setError(dbError(t, e.message)); });
    return () => { cancelled = true; };
  }, [item.id, sheet]);
  const mapping = () => ({ sheet, headerRow: headerRow === '' ? 0 : Number(headerRow), endRow: endRow === '' ? null : Number(endRow), columns });
  async function check() {
    setBusy(true); setError(''); setReport(null); setSaved(null);
    try { setReport(await api(`/db/files/${item.id}/records/check`, { method: 'POST', body: JSON.stringify(mapping()) })); }
    catch (e) { setError(dbError(t, e.message)); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setError('');
    try { setSaved(await api(`/db/files/${item.id}/records`, { method: 'POST', body: JSON.stringify(mapping()) })); setReport(null); onSaved(); }
    catch (e) { setError(dbError(t, e.message)); }
    finally { setBusy(false); }
  }
  const letters = preview?.columns || [];
  const change = setter => value => { setter(value); setReport(null); setSaved(null); };
  return <section className="admin-card adm-section-gap adm-parse">
    <CardHead title={t('db.rec.title', { name: item.fileName })} description={t('db.rec.text')} action={<button type="button" className="table-action" onClick={onClose}>{t('db.close')}</button>}/>
    {error && <InlineError text={error}/>}
    {!preview && !error ? <Loading/> : preview && <>
      <div className="adm-parse-form">
        <label><span>{t('db.rec.sheet')}</span><select value={sheet} onChange={e => change(setSheet)(e.target.value)}>{preview.sheets.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        <label><span>{t('db.rec.headerRow')}</span><input type="number" min="0" value={headerRow} onChange={e => change(setHeaderRow)(e.target.value)}/></label>
        <label><span>{t('db.rec.endRow')}</span><input type="number" min="1" value={endRow} onChange={e => change(setEndRow)(e.target.value)} placeholder={t('db.rec.endRowHint')}/></label>
        {RECORD_FIELDS.map(field => <label key={field}><span>{t(`db.rec.col.${field}`)}{field === 'name' ? ' *' : ''}</span><select value={columns[field] || ''} onChange={e => change(setColumns)({ ...columns, [field]: e.target.value || undefined })}><option value="">—</option>{letters.map(letter => <option key={letter} value={letter}>{letter}</option>)}</select></label>)}
      </div>
      <p className="adm-hint">{t('db.rec.villageRule')}</p>
      <div className="table-caption"><strong>{t('db.rec.previewTitle', { shown: preview.rows.length })}</strong></div>
      <div className="table-scroll adm-parse-preview"><table><thead><tr><th>#</th>{letters.map(letter => <th key={letter}>{letter}</th>)}</tr></thead><tbody>{preview.rows.map(row => <tr key={row.row}><td className="adm-mono">{row.row}</td>{letters.map(letter => <td key={letter} title={row.cells[letter] || ''}>{String(row.cells[letter] || '').slice(0, 80)}</td>)}</tr>)}</tbody></table></div>
      <div className="admin-page-actions"><button type="button" className="primary-button" disabled={busy || !sheet || !columns.name} onClick={check}>{busy && !report ? t('db.rec.checking') : t('db.rec.check')}</button></div>
    </>}
    {saved && <p className="adm-hint" role="status">{t('db.rec.saved', { inserted: number(saved.inserted), skipped: number(saved.skipped) })}</p>}
    {report && <RecordsReport report={report} busy={busy} onSave={save} onCancel={() => setReport(null)}/>}
  </section>;
}

function RecordsReport({ report, busy, onSave, onCancel }) {
  const { t, number } = useText();
  return <div className="adm-job ready" role="status">
    <p><strong>{t('db.rec.reportTitle', { sheet: report.sheet })}</strong></p>
    <div className="adm-db-report">
      <div className="adm-kv"><span>{t('db.rec.reportRecords')}</span><strong>{number(report.records)}</strong></div>
      <div className="adm-kv"><span>{t('db.rec.reportVillages')}</span><strong>{number(report.villages)}</strong></div>
      <div className="adm-kv"><span>{t('db.rec.reportLinked')}</span><strong>{number(report.linked)}</strong></div>
      <div className="adm-kv"><span>{t('db.rec.reportNotLinked')}</span><strong>{number(report.notLinkedTotal)}</strong></div>
      <div className="adm-kv"><span>{t('db.rec.reportWithoutName')}</span><strong>{number(report.withoutNameTotal)}</strong></div>
      <div className="adm-kv"><span>{t('db.rec.reportSaved')}</span><strong>{number(report.alreadySaved)}</strong></div>
    </div>
    {!report.referenceInstalled && <p className="adm-hint">{t('db.rec.noReference')}</p>}
    <h3 className="adm-sub">{t('db.rec.sampleTitle', { shown: report.sample.length, total: number(report.records) })}</h3>
    <div className="table-scroll"><table><thead><tr><th>#</th><th>{t('db.rec.col.village')}</th><th>{t('db.rec.col.name')}</th><th>{t('db.rec.col.gm')}</th><th>{t('db.rec.col.p')}</th><th>{t('db.rec.col.father')}</th><th>{t('db.rec.col.comment')}</th></tr></thead><tbody>{report.sample.map(r => <tr key={r.row}><td className="adm-mono">{r.row}</td><td>{r.village || '—'}{r.villageRow && r.villageRow !== r.row ? <small className="adm-cell-note">{t('db.rec.fromRow', { row: r.villageRow })}</small> : null}</td><td>{r.name}</td><td className="adm-mono">{r.gm || '—'}</td><td>{r.p || '—'}</td><td>{r.father || '—'}</td><td>{r.comment || '—'}</td></tr>)}</tbody></table></div>
    {report.notLinked.length > 0 && <><h3 className="adm-sub">{t('db.rec.notLinkedTitle', { shown: report.notLinked.length, total: number(report.notLinkedTotal) })}</h3>
      <div className="table-scroll"><table><thead><tr><th>#</th><th>{t('db.rec.col.name')}</th><th>{t('db.rec.col.gm')}</th><th>{t('db.rec.reason')}</th></tr></thead><tbody>{report.notLinked.map(r => <tr key={r.row}><td className="adm-mono">{r.row}</td><td>{r.name}</td><td className="adm-mono">{r.gm || '—'}</td><td>{recordReason(t, r.reason)}</td></tr>)}</tbody></table></div></>}
    {report.withoutName.length > 0 && <><h3 className="adm-sub">{t('db.rec.withoutNameTitle', { shown: report.withoutName.length, total: number(report.withoutNameTotal) })}</h3>
      <div className="table-scroll"><table><thead><tr><th>#</th><th>{t('db.rec.cells')}</th></tr></thead><tbody>{report.withoutName.map(r => <tr key={r.row}><td className="adm-mono">{r.row}</td><td>{Object.entries(r.cells).map(([letter, value]) => `${letter}: ${String(value).slice(0, 80)}`).join(' · ')}</td></tr>)}</tbody></table></div></>}
    <div className="admin-page-actions"><button type="button" className="primary-button" disabled={busy || report.records === 0} onClick={onSave}>{t('db.rec.save')}</button><button type="button" className="table-action" disabled={busy} onClick={onCancel}>{t('common.cancel')}</button></div>
  </div>;
}

// Сохранённые записи файла с совпадением в справочнике GRanDMA.
function RecordsPanel({ item, onClose }) {
  const { t } = useText();
  const { data, error, loading, setOffset } = usePagedList(`/db/files/${item.id}/records`, NO_PAGE_FILTERS, 0);
  const records = data?.records || [];
  return <section className="admin-card table-card adm-section-gap">
    <div className="table-caption"><strong>{t('db.rec.listTitle', { name: item.fileName, count: data ? data.total : '—' })}</strong><button type="button" className="table-action" onClick={onClose}>{t('db.close')}</button></div>
    {error && <InlineError text={dbError(t, error)}/>}
    {data === null && !error ? <Loading/> : data && <><div className="table-scroll"><table><thead><tr><th>{t('db.rec.sheet')}</th><th>#</th><th>{t('db.rec.col.village')}</th><th>{t('db.rec.col.name')}</th><th>{t('db.rec.col.gm')}</th><th>{t('db.rec.match')}</th><th>{t('db.rec.col.p')}</th><th>{t('db.rec.col.father')}</th><th>{t('db.rec.col.comment')}</th></tr></thead><tbody>{records.map(r => <tr key={r.id}><td>{r.sheet}</td><td className="adm-mono">{r.row}</td><td>{r.village || '—'}</td><td>{r.name}</td><td className="adm-mono">{r.gm || '—'}</td><td>{r.gmSurname || r.gmGivenName ? <>{[r.gmGivenName, r.gmSurname].filter(Boolean).join(' ')}{r.gmBirth ? <small className="adm-cell-note">{r.gmBirth}</small> : null}</> : '—'}</td><td>{r.p || '—'}</td><td>{r.father || '—'}</td><td>{r.comment || '—'}</td></tr>)}</tbody></table></div>{!records.length && <EmptyState text={t('db.rec.empty')}/>}<Pager data={data} count={records.length} loading={loading} onPage={setOffset}/></>}
  </section>;
}

// IP и страна (D50): страны за 7 или 30 дней и последние входы с полным IP. Страна —
// по локальному файлу DB-IP (лицензия CC BY 4.0 требует ссылку на источник).
const countryName = (code, lang) => {
  if (!code) return null;
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || code; } catch { return code; }
};
const ipReason = (t, code) => { const text = t(`ip.reason.${code}`); return text === `ip.reason.${code}` ? code : text; };

function IpPage() {
  const text = useText();
  const { t, lang, number, date, dateTime, time } = text;
  const [days, setDays] = useState(30);
  const stats = useLoaded(() => api(`/ip/stats?days=${days}`), days);
  const { data, error, loading, setOffset } = usePagedList('/ip/logins', NO_PAGE_FILTERS, 0);
  // Входы по дням: на первой странице открыт самый свежий день, остальные свёрнуты.
  const loginDays = useDayToggles(data);
  const countries = stats.data?.countries;
  const geoip = stats.data?.geoip;
  const entries = data?.entries || [];
  const country = code => (code ? `${countryName(code, lang)} (${code})` : t('ip.unknownCountry'));
  return <><PageIntro title={t('nav.ip')} description={t('ip.text', { days: stats.data?.retentionDays ?? 30 })} actions={<div className="adm-seg" role="group" aria-label={t('ip.period')}>{[7, 30].map(d => <button key={d} type="button" className={days === d ? 'active' : ''} aria-pressed={days === d} onClick={() => setDays(d)}>{t('ip.days', { days: d })}</button>)}</div>}/>
    {stats.error && <InlineError text={stats.error}/>}
    {geoip && geoip.status !== 'ready' && <p className="adm-hint adm-ip-note">{t(`ip.geoip.${geoip.status}`)}</p>}
    <section className="admin-card table-card"><div className="table-caption"><strong>{t('ip.countriesTitle', { days })}</strong><span>{t('ip.note')}</span></div>
      {stats.data === null && !stats.error ? <Loading/> : stats.data && countries === null ? <EmptyState text={t('ip.notInstalled')}/> : stats.data && <><div className="table-scroll"><table><thead><tr><th>{t('ip.country')}</th><th>{t('ip.logins')}</th><th>{t('ip.failures')}</th><th>{t('ip.users')}</th></tr></thead><tbody>{countries.map(row => <tr key={row.country || '—'}><td>{country(row.country)}</td><td>{number(row.logins)}</td><td>{number(row.failures)}</td><td>{number(row.users)}</td></tr>)}</tbody></table></div>{!countries.length && <EmptyState text={t('ip.empty')}/>}</>}
    </section>
    <section className="admin-card table-card adm-section-gap"><div className="table-caption"><strong>{t('ip.recentTitle', { count: data ? data.total : '—' })}</strong><span>{t('ip.recentNote')}</span></div>
      {error && <InlineError text={error}/>}
      {data === null && !error ? <Loading/> : data && data.entries === null ? <EmptyState text={t('ip.notInstalled')}/> : data && <><div className="table-scroll"><table><thead><tr><th>{t('ip.when')}</th><th>{t('ip.result')}</th><th>{t('ip.who')}</th><th>{t('ip.address')}</th><th>{t('ip.country')}</th><th>{t('ip.how')}</th></tr></thead>{groupByDay(entries).map((group, index) => {
        const byDefault = index === 0 && !data.offset;
        const open = loginDays.isOpen(group.key, byDefault);
        const ids = group.items.map(row => `login-${row.kind}-${row.id}`);
        return <tbody key={group.key}>
          <tr className="journal-day-row"><th scope="rowgroup" colSpan={6}>
            <button type="button" className="journal-day-head" aria-expanded={open} aria-controls={ids.join(' ')} onClick={() => loginDays.toggle(group.key, byDefault)}>
              <ChevronDown size={16} aria-hidden="true" className={open ? 'journal-day-chevron open' : 'journal-day-chevron'}/>
              <strong>{date(group.items[0].createdAt)}</strong><span>{loginDayLabel(text, group.items)}</span>
            </button>
          </th></tr>
          {group.items.map((row, rowIndex) => <tr key={`${row.kind}-${row.id}`} id={ids[rowIndex]} hidden={!open}><td><time dateTime={row.createdAt} title={dateTime(row.createdAt)}>{time(row.createdAt)}</time></td><td><span className={`status-pill ${row.kind === 'ok' ? 'resolved' : 'rejected'}`}>{row.kind === 'ok' ? t('ip.ok') : t('ip.failed')}</span></td><td>{row.userName || row.email || '—'}{row.userName && row.email ? <small className="adm-cell-note">{row.email}</small> : null}</td><td className="adm-mono">{row.ip || '—'}</td><td>{country(row.country)}</td><td>{row.kind === 'ok' ? t(`ip.method.${row.detail}`) === `ip.method.${row.detail}` ? row.detail : t(`ip.method.${row.detail}`) : ipReason(t, row.detail)}</td></tr>)}
        </tbody>;
      })}</table></div>{!entries.length && <EmptyState text={t('ip.empty')}/>}<Pager data={data} count={entries.length} loading={loading} onPage={setOffset}/></>}
    </section>
    <p className="adm-hint adm-ip-note"><a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a></p>
  </>;
}

// GDPR и приватность: видимость деревьев, живые и скрытые люди, согласия ДНК.
function PrivacyPage() {
  const { t, number } = useText();
  const state = useLoaded(() => api('/privacy'), 0);
  const data = state.data;
  const visibility = Object.fromEntries((data?.visibility || []).map(row => [row.visibility, row.count]));
  return <><PageIntro title={t('nav.privacy')} description={t('privacy.text')}/>{state.error && <InlineError text={state.error}/>}{data === null && !state.error ? <Loading/> : data && <div className="adm-privacy-grid">
    <section className="admin-card"><CardHead title={t('privacy.trees')}/>{['private', 'tree_members', 'public'].map(key => <div className="adm-kv" key={key}><span>{t(`visibility.${key}`)}</span><strong>{number(visibility[key] || 0)}</strong></div>)}</section>
    <section className="admin-card"><CardHead title={t('privacy.persons')}/><div className="adm-kv"><span>{t('privacy.personsTotal')}</span><strong>{number(data.persons.total)}</strong></div><div className="adm-kv"><span>{t('privacy.living')}</span><strong>{number(data.persons.living)}</strong></div><div className="adm-kv"><span>{t('privacy.private')}</span><strong>{number(data.persons.private)}</strong></div><p className="adm-hint">{t('privacy.livingNote')}</p></section>
    <section className="admin-card"><CardHead title={t('privacy.dnaProfiles')}/><div className="adm-kv"><span>{t('privacy.dnaProfilesTotal')}</span><strong>{number(data.dnaProfiles?.total || 0)}</strong></div><div className="adm-kv"><span>{t('privacy.dnaProfilesConsent')}</span><strong>{number(data.dnaProfiles?.consent || 0)}</strong></div></section>

  </div>}</>;
}

// Строк на странице журнала: выбор 50 / 100 / 200 (сервер отдаёт не больше 200).
const JOURNAL_SIZES = [50, 100, 200];
const JOURNAL_KINDS = {
  audit: { label: 'journal.audit', path: '/audit', filters: [['q', 'journal.searchAudit'], ['action', 'journal.action', [['', 'journal.anyAction'], ...AUDIT_ACTIONS.map(code => [code, `journal.act.${code}`])]]] },
  changes: { label: 'journal.changes', path: '/changes', filters: [['entityType', 'journal.entity', [['', 'journal.anyEntity'], ['person', 'journal.person'], ['relationship', 'journal.relationship']]], ['action', 'journal.action', [['', 'journal.anyAction'], ['create', 'journal.create'], ['update', 'journal.update'], ['delete', 'journal.delete']]]] }
};
const NO_FILTERS = { q: '', action: '', entityType: '', from: '', to: '' };

function AuditPage() {
  const { t } = useText();
  const [kind, setKind] = useState('audit');
  return <><PageIntro title={t('nav.audit')} description={t('journal.text')}/><div className="journal-tabs">{Object.entries(JOURNAL_KINDS).map(([id, item]) => <button key={id} className={kind === id ? 'journal-tab active' : 'journal-tab'} onClick={() => setKind(id)}>{t(item.label)}</button>)}</div><JournalList key={kind} kind={kind}/></>;
}

function JournalList({ kind }) {
  const { t, date, dateTime, number } = useText();
  const config = JOURNAL_KINDS[kind];
  const [draft, setDraft] = useState(NO_FILTERS);
  const [applied, setApplied] = useState(NO_FILTERS);
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(JOURNAL_SIZES[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [openDays, setOpenDays] = useState(() => new Set());
  const [confirmDialog, confirm] = useConfirm();
  useEffect(() => {
    let cancelled = false;
    setData(null); setError('');
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
    for (const [key, value] of Object.entries(applied)) if (value) params.set(key, value);
    api(`${config.path}?${params}`).then(body => {
      if (cancelled) return;
      setData(body);
      // Открыт самый свежий день — первый на первой странице (D59), остальные свёрнуты.
      const first = offset === 0 ? groupByDay(body.entries || [])[0] : null;
      setOpenDays(new Set(first ? [first.key] : []));
    }).catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [config.path, applied, offset, pageSize, reload]);
  const toggleDay = key => setOpenDays(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  // Очистка (D59): записи старше 7 дней, граница — из предпросмотра сервера.
  async function purge() {
    setNotice(''); setError(''); setBusy(true);
    try {
      const preview = await api(`${config.path}/purge`);
      if (!preview.count) { setNotice(t('journal.purgeNothing')); return; }
      // Пока открыто окно, кнопка доступна: окно возвращает на неё фокус после закрытия.
      setBusy(false);
      if (!(await confirm({ title: t('journal.purgeTitle'), text: t('journal.purgeText', { tab: t(config.label), date: dateTime(preview.before), count: preview.count }), confirmLabel: t('journal.purgeConfirm') }))) return;
      setBusy(true);
      const result = await api(`${config.path}/purge`, { method: 'POST', body: JSON.stringify({ before: preview.before }) });
      setNotice(t('journal.purgeDone', { count: result.removed }));
      setOffset(0); setReload(value => value + 1);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const apply = () => { setOffset(0); setApplied(draft); };
  const reset = () => { setOffset(0); setDraft(NO_FILTERS); setApplied(NO_FILTERS); };
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const entries = data?.entries || [];
  const from = data && data.total ? data.offset + 1 : 0;
  const to = data ? data.offset + entries.length : 0;
  return <>
    <div className="toolbar journal-filters">
      {config.filters.map(([key, label, options]) => options
        ? <select key={key} value={draft[key]} onChange={e => set(key, e.target.value)} aria-label={t(label)}>{options.map(([value, textKey]) => <option key={value} value={value}>{t(textKey)}</option>)}</select>
        : <div className="admin-search" key={key}><Search size={16}/><input value={draft[key]} onChange={e => set(key, e.target.value)} onKeyDown={e => e.key === 'Enter' && apply()} placeholder={t(label)} aria-label={t(label)}/></div>)}
      <label className="journal-date">{t('journal.from')} <input type="date" value={draft.from} onChange={e => set('from', e.target.value)}/></label>
      <label className="journal-date">{t('journal.to')} <input type="date" value={draft.to} onChange={e => set('to', e.target.value)}/></label>
      <button className="primary-button" onClick={apply}>{t('journal.apply')}</button>
      <button className="table-action" onClick={reset}>{t('journal.reset')}</button>
      <button type="button" className="table-action journal-purge" onClick={purge} disabled={busy}><Trash2 size={14} aria-hidden="true"/> {t('journal.purge')}</button>
    </div>
    {error && <InlineError text={error}/>}
    {notice && <p className="adm-hint journal-notice" role="status">{notice}</p>}
    {confirmDialog}
    <section className="admin-card table-card">
      <div className="table-caption">
        <strong>{data ? t('journal.count', { count: number(data.total) }) : '—'}</strong>
        <span className="journal-caption-side">
          <label className="journal-size">{t('journal.pageSize')} <select value={pageSize} onChange={e => { setOffset(0); setPageSize(Number(e.target.value)); }}>{JOURNAL_SIZES.map(size => <option key={size} value={size}>{size}</option>)}</select></label>
          <span>{data ? t('journal.shown', { from: number(from), to: number(to) }) : ''}</span>
        </span>
      </div>
      {data === null && !error ? <Loading/> : entries.length ? <div className="journal-table-wrap">
        <table className="journal-table" role="table" aria-label={t(config.label)}>
          <thead><tr role="row">
            <th scope="col" role="columnheader" className="jt-time">{t('journal.col.time')}</th>
            <th scope="col" role="columnheader" className="jt-who">{t('journal.col.who')}</th>
            <th scope="col" role="columnheader" className="jt-action">{t('journal.col.action')}</th>
            <th scope="col" role="columnheader" className="jt-object">{t('journal.col.object')}</th>
            <th scope="col" role="columnheader" className="jt-details">{t('journal.col.details')}</th>
          </tr></thead>
          {groupByDay(entries).map(group => {
            const open = openDays.has(group.key);
            const ids = group.items.map(item => `journal-${kind}-${item.id}`);
            return <tbody key={group.key}>
              <tr role="row" className="journal-day-row"><th scope="rowgroup" colSpan={5} role="rowheader">
                <button type="button" className="journal-day-head" aria-expanded={open} aria-controls={ids.join(' ')} onClick={() => toggleDay(group.key)}>
                  <ChevronDown size={16} aria-hidden="true" className={open ? 'journal-day-chevron open' : 'journal-day-chevron'}/>
                  <strong>{date(group.items[0].createdAt)}</strong><span>{t('journal.count', { count: number(group.items.length) })}</span>
                </button>
              </th></tr>
              {group.items.map((item, index) => <JournalEntry key={item.id} id={ids[index]} kind={kind} item={item} hidden={!open}/>)}
            </tbody>;
          })}
        </table>
      </div> : data && <EmptyState text={t('journal.empty')}/>}
      {data && data.total > pageSize && <div className="journal-pager"><button className="table-action" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>← {t('pager.prev')}</button><span>{t('pager.range', { from: number(from), to: number(to), total: number(data.total) })}</span><button className="table-action" disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>{t('pager.next')} →</button></div>}
    </section>
  </>;
}

// «поле: было → стало» одной строкой; без «было» — только новое значение.
const changeText = line => `${line.label}: ${[line.hasBefore ? line.before : null, line.hasAfter ? line.after : null].filter(value => value !== null).join(' → ')}`;
const ChangeValue = ({ line }) => <>{line.hasBefore && <del>{line.before}</del>}{line.hasBefore && line.hasAfter && ' → '}{line.hasAfter && <ins>{line.after}</ins>}</>;

// Одна запись журнала — одна строка таблицы; все поля — в строке под ней по «ещё N».
function JournalEntry({ id, kind, item, hidden }) {
  const text = useText();
  const { t, dateTime, time } = text;
  const [expanded, setExpanded] = useState(false);
  const row = journalRow(text, kind, item);
  const moreId = `${id}-more`;
  return <>
    <tr id={id} role="row" className="journal-entry" hidden={hidden}>
      <td role="cell" className="jt-time"><time dateTime={item.createdAt} title={dateTime(item.createdAt)}>{time(item.createdAt)}</time></td>
      <td role="cell" className="jt-who"><span className="jt-cut" title={row.who}>{row.who}</span></td>
      <td role="cell" className="jt-action"><span className="jt-cut" title={row.action}>{row.action}</span></td>
      <td role="cell" className="jt-object"><span className="jt-cut" title={row.object}>{row.object || '—'}</span></td>
      <td role="cell" className="jt-details"><div className="jt-line">
        <span className="jt-cut" title={row.lines.map(changeText).join('\n')}>{row.shown.length ? row.shown.map((line, index) => <span className="jt-field" key={line.key}>{index > 0 && ' · '}<span className="jt-label">{line.label}:</span> <ChangeValue line={line}/></span>) : '—'}</span>
        {row.more > 0 && <button type="button" className="jt-more" aria-expanded={expanded} aria-controls={moreId} onClick={() => setExpanded(value => !value)}>{expanded ? t('journal.less') : t('journal.more', { count: row.more })}</button>}
      </div></td>
    </tr>
    {row.more > 0 && <tr id={moreId} role="row" className="journal-more-row" hidden={hidden || !expanded}><td role="cell" colSpan={5}><div className="diff-lines">{row.lines.map(line => <div className="diff-line" key={line.key}><span>{line.label}</span><ChangeValue line={line}/></div>)}</div></td></tr>}
  </>;
}

const SETTING_KEYS = ['environment', 'database', 'uploads', 'adminEmail'];
function SettingsPage() {
  const { t } = useText();
  const [data, setData] = useState(null); const [error, setError] = useState('');
  useEffect(() => { api('/settings').then(setData).catch(e => setError(e.message)); }, []);
  const value = (key, raw) => (raw === 'configured' ? t('settings.configured') : raw === 'missing' ? t('settings.missing') : raw);
  return <><PageIntro title={t('nav.settings')} description={t('settings.text')}/>{error && <InlineError text={error}/>}{data && <section className="admin-card settings-list">{SETTING_KEYS.filter(key => key in data.settings).map(key => <div key={key}><span>{t(`settings.${key}`)}</span><strong>{value(key, data.settings[key])}</strong></div>)}</section>}<SearchSettingCard/><IpAllowlistCard/><TwoFactorCard/></>;
}

// Список разрешённых IP для админки (D50): по одному адресу или подсети в строке.
const allowlistError = (t, code, extra) => { const text = t(`settings.ipErr.${code}`, extra); return text === `settings.ipErr.${code}` ? code : text; };
function IpAllowlistCard() {
  const { t } = useText();
  const [state, setState] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/settings/ip-allowlist').then(body => { setState(body); setDraft(body.list.join('\n')); }).catch(e => setError(allowlistError(t, e.message))); }, []);
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try {
      const response = await fetch('/api/admin/settings/ip-allowlist', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ list: draft.split(/\r?\n/) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(body.error || `HTTP_${response.status}`), { extra: { entry: body.entry || '', ip: body.currentIp || '' } });
      setState(body); setDraft(body.list.join('\n')); setSaved(true);
    } catch (e) { setError(allowlistError(t, e.message, e.extra)); }
    finally { setBusy(false); }
  }
  return <section className="admin-card mfa-card"><CardHead title={t('settings.ipTitle')} description={t('settings.ipText')}/>
    {error && <InlineError text={error}/>}
    {state && <>
      <p className="adm-hint">{t('settings.ipCurrent', { ip: state.currentIp || '—' })}</p>
      {state.switchedOff && <p className="adm-hint">{t('settings.ipSwitchedOff')}</p>}
      <textarea className="adm-ip-list" rows={5} value={draft} onChange={e => { setDraft(e.target.value); setSaved(false); }} disabled={busy || !state.available} aria-label={t('settings.ipTitle')} placeholder={t('settings.ipPlaceholder')}/>
      <div className="admin-page-actions"><button type="button" className="primary-button" disabled={busy || !state.available} onClick={save}>{t('settings.ipSave')}</button>{draft.trim() && state.currentIp && <button type="button" className="table-action" disabled={busy} onClick={() => setDraft(draft.split(/\r?\n/).concat(state.currentIp).filter((v, i, all) => v.trim() && all.indexOf(v) === i).join('\n'))}>{t('settings.ipAddMine')}</button>}</div>
      <p className="adm-hint">{state.list.length ? t('settings.ipOn', { count: state.list.length }) : t('settings.ipOff')}</p>
      {saved && <p className="adm-hint" role="status">{t('settings.ipSaved')}</p>}
      <p className="adm-hint">{t('settings.ipProxyNote')}</p>
      {!state.available && <p className="adm-hint">{t('settings.searchNeedsMigration')}</p>}
    </>}
  </section>;
}

// Переключатель поиска людей во всех деревьях (только сверка совпадений).
function SearchSettingCard() {
  const { t } = useText();
  const [flag, setFlag] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/settings/flags').then(body => setFlag(body.searchTreePersons)).catch(e => setError(e.message)); }, []);
  async function toggle(event) {
    const next = event.target.checked;
    setBusy(true); setError('');
    try { const body = await api('/settings/flags', { method: 'PATCH', body: JSON.stringify({ searchTreePersons: next }) }); setFlag(body.searchTreePersons); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section className="admin-card mfa-card"><CardHead title={t('settings.searchTitle')} description={t('settings.searchText')}/>
    {error && <InlineError text={error}/>}
    {flag && <label className="adm-switch"><input type="checkbox" checked={Boolean(flag.value)} disabled={busy || !flag.available} onChange={toggle}/><span>{flag.value ? t('settings.searchOn') : t('settings.searchOff')}</span></label>}
    {flag && !flag.available && <p className="adm-hint">{t('settings.searchNeedsMigration')}</p>}
  </section>;
}
export function PageIntro({ title, description, actions }) { return <div className="admin-page-intro"><div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="admin-page-actions">{actions}</div>}</div>; }
export function CardHead({ title, description, action }) { return <div className="card-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>; }
function Status({ status = 'active' }) { const { t } = useText(); return <span className={`status-pill ${status === 'blocked' ? 'blocked' : 'active'}`}>{status === 'blocked' ? t('users.statusBlocked') : t('users.statusActive')}</span>; }
export function EmptyState({ text }) { return <div className="admin-empty-state">{text}</div>; }
function InlineError({ text, raw }) { const { t } = useText(); return <div className="admin-error">{raw ? text : `${t('common.error')}: ${text}`}</div>; }
function Loading() { const { t } = useText(); return <div className="admin-loading small">{t('common.loading')}</div>; }
