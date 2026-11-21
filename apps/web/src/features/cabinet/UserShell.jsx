// Оболочка режима «Пользователь» кабинета: та же, что у панели администратора
// (D48) — тёмная боковая панель, светлая рабочая область, верхняя полоса.
// Классы и размеры берутся из admin.css; здесь только состав меню и поведение.
import React, { useEffect, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight, LogOut, Maximize, Menu, Minimize, Zap } from 'lucide-react';
import { ModeSwitch, useIsMobile, useText } from '../../admin.jsx';
import { useLang } from '../../i18n.jsx';
import './cabinet-user.css';

/**
 * groups: [{ label, items: [{ id, label, icon }] }]; active — id открытой
 * страницы; onSelect(item) решает, что делать с пунктом (страница кабинета,
 * переход в раздел сайта или ссылка). trees/treeId/onSwitchTree — выбор дерева.
 */
export default function UserShell({
  groups, active, onSelect, user, isAdmin, onSwitchToAdmin,
  trees, treeId, onSwitchTree, onLogout, noSidebar, children
}) {
  const { t } = useLang();
  const { t: at } = useText();
  const isMobile = useIsMobile();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1000);
  const [fullscreen, setFullscreen] = useState(false);
  const shell = useRef(null);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  // Окно сжимается и расширяется (слово владельца 22.11.2026): при переходе через 1000 px левое меню
  // само сворачивается в узкую полосу или раскрывается; ручной выбор между переходами сохраняется.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(max-width: 999px)');
    const onChange = event => setCollapsed(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  useEffect(() => { if (!isMobile) setDrawer(false); }, [isMobile]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = event => { if (event.key === 'Escape' && !event.defaultPrevented) setDrawer(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  const toggleMenu = () => (isMobile ? setDrawer(value => !value) : setCollapsed(value => !value));
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };
  const choose = item => { setDrawer(false); onSelect(item); };
  const navButton = item => {
    const Icon = item.icon;
    return <button key={item.id} type="button" title={item.label} aria-label={item.label}
      aria-current={active === item.id ? 'page' : undefined}
      className={active === item.id ? 'admin-nav-item active' : 'admin-nav-item'} onClick={() => choose(item)}>
      <Icon size={18}/><span className="lbl">{item.label}</span>
    </button>;
  };
  const name = (user && (user.name || [user.firstName, user.lastName].filter(Boolean).join(' '))) || (user && user.email) || '';

  return <div ref={shell} className={`${collapsed ? 'admin-shell collapsed' : 'admin-shell'} cabinet-user${noSidebar ? ' cu-page' : ''}`}>
    {/* noSidebar: отдельная страница (сообщения) в том же светлом виде, но без левого меню и верхней полосы кабинета. */}
    {!noSidebar && <aside id="user-sidebar" className={drawer ? 'admin-sidebar open' : 'admin-sidebar'} aria-label={t('cab-nav-aria')}>
      <div className="admin-brand">
        <ModeSwitch current="user" onSwitchToAdmin={isAdmin ? onSwitchToAdmin : undefined}/>
        {!isMobile && <button type="button" className="admin-collapse" aria-label={collapsed ? at('nav.expand') : at('nav.collapse')}
          aria-expanded={!collapsed} aria-controls="user-sidebar" onClick={toggleMenu}>{collapsed ? <ChevronsRight size={16}/> : <ChevronsLeft size={16}/>}</button>}
      </div>
      {groups.map(group => <React.Fragment key={group.label}>
        <div className="admin-context-label">{group.label}</div>
        <nav className="admin-nav">{group.items.map(navButton)}</nav>
      </React.Fragment>)}
      <div className="admin-side-footer">
        <button type="button" className="adm-portal" title={at('nav.portal')} aria-label={at('nav.portal')} onClick={() => { window.location.href = '/'; }}><Zap size={16}/><span className="lbl">{at('nav.portal')}</span></button>
        <button type="button" className="adm-portal" title={t('logout')} aria-label={t('logout')} onClick={onLogout}><LogOut size={16}/><span className="lbl">{t('logout')}</span></button>
      </div>
    </aside>}
    {drawer && <button type="button" className="admin-scrim" aria-label={at('nav.closeMenu')} onClick={() => setDrawer(false)}/>}
    <main className="admin-main">
      {!noSidebar && <header className="admin-topbar">
        {isMobile && !noSidebar && <button type="button" className="admin-icon-button" aria-label={at('nav.menu')} aria-expanded={drawer} aria-controls="user-sidebar" onClick={toggleMenu}><Menu size={20}/></button>}
        {trees && trees.length > 0 && <label className="cu-tree">
          <span>{t('cab-tree-label')}</span>
          <select value={treeId || ''} onChange={event => onSwitchTree(event.target.value)}>
            {trees.map(tr => <option key={tr.id} value={tr.id}>{tr.name}</option>)}
          </select>
        </label>}
        <div className="admin-topbar-right">
          {document.fullscreenEnabled && <button type="button" className="admin-icon-button" aria-label={fullscreen ? at('top.exitFullscreen') : at('top.fullscreen')} title={fullscreen ? at('top.exitFullscreen') : at('top.fullscreen')} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={18}/> : <Maximize size={18}/>}</button>}
          <div className="admin-user"><span className="admin-avatar">{(name || '?').trim().charAt(0).toUpperCase()}</span>
            <span className="admin-user-text"><strong>{name}</strong>{user && user.email && name !== user.email && <small>{user.email}</small>}</span></div>
        </div>
      </header>}
      <div className="admin-content">{children}</div>
    </main>
  </div>;
}
