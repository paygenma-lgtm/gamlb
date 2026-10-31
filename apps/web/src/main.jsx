// Перехватчик CSRF подключается раньше остального кода: он оборачивает fetch,
// поэтому должен встать до первого запроса к API.
import '../csrf.js';
import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, useNavigate, NavLink } from 'react-router-dom';
import {
  Archive, CalendarDays, FileText, GitBranch, LayoutDashboard, Plus, Search,
  Users, X, Download, Settings2, CheckSquare, Link2,
  FileJson, User, FolderOpen, Layers, ChevronRight, Trash2, AlertCircle
} from 'lucide-react';
import SearchPage from './SearchPage.jsx';
import LandingPage from './LandingPage.jsx';
import AdminApp from './admin.jsx';
import { AdminAuthGate } from './google-auth.jsx';
import MapView, { TimelineView, MennoniteHistoryPage } from "./features/history-map/HistoryMapView.jsx";
import ImportGedcomView from "./features/gedcom/GedcomView.jsx";
import MemberPage from "./features/members/MemberPage.jsx";
import CabinetView, { ProfileView, PrivacyView, MessagesView, MembersView, ActivityView } from "./features/cabinet/CabinetView.jsx";
import { PersonsView, AddPersonModal } from "./features/tree/TreeView.jsx";
import PhotosView, { SourcesView } from "./features/sources-gallery/SourcesGalleryView.jsx";
import DnaWorkspace from "./features/dna/DnaWorkspace.jsx";
import ForumView, { ColonyTopNav, ColonyTopNavCollapsed, SuggestSettlementModal } from "./features/forum/ForumView.jsx";
import { apiFetch } from "./shared/api.js";
import { safeHref } from "./safeHref.js";
import { countUnread } from "./shared/unread.js";
import { displayName, yearOf, initialsOf } from "./shared/people.js";
import { PageTitle, Button, EmptyState } from "./shared/ui.jsx";
import { LangProvider, LangSwitcher, useLang } from './i18n.jsx';
import './styles.css';
import './history.css';


// Горизонтальное подменю кабинета: только разделы, которых нет в верхнем меню сайта.
const navDefs = [
  ['overview',  'nav-overview',   LayoutDashboard],
  ['import',    'nav-import',     FileJson],
  ['backup',    'nav-backup',     Archive],
  ['manage',    'nav-manage',     Settings2],
  ['experts',   'nav-experts',    User],
  // Страница «Кабинет»: личные разделы и панель администрирования под
  // переключателем. В меню её нет — вход по кнопке «Кабинет» в шапке.
  ['cabinet',   'nav-cabinet',    User],
];

// Верхнее меню читается из общего файла menu.js — того же, что подключает
// index.html. Список ведётся в одном месте, обе страницы получают его целиком.
const sharedMenu = (typeof window !== 'undefined' && window.GAMLB_MENU) || [];

// Подпись пункта на текущем языке; menu.js хранит подписи сам, потому что
// словари кабинета и главной страницы разные.
function menuLabel(entry, lang) {
  return (entry.labels && (entry.labels[lang] || entry.labels.ru)) || entry.id;
}

// Разделы кабинета, которые остались доступны только через верхнее меню.
const ALL_SECTIONS = [
  // Разделы из общего меню плюс те, что открываются не из него:
  // «Обзор» — начальный экран, остальные — из меню пользователя.
  ...sharedMenu.flatMap(section => section.items.map(item => item.id)),
  'overview', 'import', 'backup', 'manage', 'experts'
];

// Подпись раздела для хлебных крошек: разделы есть и в подменю, и в верхнем меню.
function sectionLabelKey(id) {
  const inSub = navDefs.find(n => n[0] === id);
  return inSub ? inSub[1] : null;
}

// Подпись раздела для хлебных крошек: своё подменю кабинета либо общее меню.
function breadcrumbLabel(id, t, lang) {
  if (id === 'member') return t('mem-title');
  const key = sectionLabelKey(id);
  if (key) return t(key);
  for (const section of sharedMenu) {
    const hit = section.items.find(i => i.id === id);
    if (hit) return menuLabel(hit, lang);
  }
  return t('nav-overview');
}

/**
 * Шапка кабинета. Разметку строит общий компонент header.js — тот же, что
 * на главной странице. React держит только пустой узел и передаёт состояние:
 * внутрь этого узла он не заглядывает, поэтому согласование не конфликтует
 * с прямыми изменениями DOM.
 */
function SiteNav({ user, onNavigate, onLogout, active }) {
  const { t, lang, setLang } = useLang();
  const hostRef = useRef(null);
  const handleRef = useRef(null);
  // Колбэки держим в ref: пересоздавать шапку при каждом рендере не нужно.
  const callbacks = useRef({ onNavigate, onLogout, setLang, t });
  callbacks.current = { onNavigate, onLogout, setLang, t };

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !window.GAMLB_HEADER) return undefined;

    handleRef.current = window.GAMLB_HEADER.mount(host, {
      lang,
      user,
      menu: window.GAMLB_MENU,
      activeSection: active,
      // Кнопки входа нужны только гостю на главной: в кабинет без входа
      // попасть нельзя.
      showAuthButtons: false,
      translate: key => callbacks.current.t(key),
      onNavigate: id => callbacks.current.onNavigate(id),
      onLangChange: code => callbacks.current.setLang(code),
      onLogout: () => callbacks.current.onLogout(),
      onOpenMessages: () => callbacks.current.onNavigate('messages')
    });

    return () => {
      if (handleRef.current) handleRef.current.destroy();
      handleRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (handleRef.current) handleRef.current.update({ lang });
  }, [lang]);

  useEffect(() => {
    if (handleRef.current) handleRef.current.update({ user });
  }, [user]);

  // Непрочитанные письма для значка в шапке: при входе, смене раздела, возврате
  // на вкладку и после прочтения или отправки письма (событие gamlb:messages-changed).
  useEffect(() => {
    if (!user) {
      if (handleRef.current) handleRef.current.update({ unreadCount: 0 });
      return undefined;
    }
    let cancelled = false;
    const refresh = () => {
      apiFetch('/messages')
        .then(body => { if (!cancelled && handleRef.current) handleRef.current.update({ unreadCount: countUnread(body.messages) }); })
        // Сбой сети не меняет прежнее число: значок обновится при следующей попытке.
        .catch(() => {});
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('gamlb:messages-changed', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('gamlb:messages-changed', refresh);
    };
  }, [user, active]);

  useEffect(() => {
    if (handleRef.current) handleRef.current.update({ activeSection: active });
  }, [active]);

  return <div ref={hostRef} className="cab-topnav-host" />;
}

// Разделы, доступные по адресу /app?section=…&tab=… (ссылки из верхнего меню сайта).
const ROUTABLE_SECTIONS = new Set([
  ...ALL_SECTIONS,
  'access', 'activity', 'profile', 'privacy', 'cabinet', 'member'
]);
function readRoute() {
  try {
    const p = new URLSearchParams(window.location.search);
    const section = p.get('section');
    // Прежний раздел «Колонии» заменён разделом «История меннонитов».
    // Сохранившиеся ссылки ?section=colonies продолжают работать.
    const resolved = section === 'colonies' ? 'history' : section === 'dna' && p.get('tab') === 'matches' ? 'dna-matches' : section === 'dna' && p.get('tab') === 'kits' ? 'dna-kits' : section;
    return { section: resolved && ROUTABLE_SECTIONS.has(resolved) ? resolved : null, tab: p.get('tab') };
  } catch { return { section: null, tab: null }; }
}

function CreateTreeScreen({ onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { t } = useLang();

  async function submit() {
    setError('');
    if (!name.trim()) { setError(t('ct-err-name')); return; }
    setBusy(true);
    try {
      const body = await apiFetch('/trees', { method: 'POST', body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined }) });
      onCreated(body.tree);
    } catch (e) {
      setError(t('ct-err-create') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <main className="main" style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 24px 0' }}>
          <LangSwitcher />
        </div>
        <div className="content" style={{ maxWidth: 520, margin: '40px auto 80px' }}>
          <section className="panel settings-card">
            <span className="eyebrow">{t('ct-eyebrow')}</span>
            <h1 style={{ marginBottom: 8 }}>{t('ct-title')}</h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>{t('ct-desc')}</p>
            {error && <div className="form-error"><AlertCircle size={15} /> {error}</div>}
            <label><span>{t('ct-name-label')}</span><input value={name} onChange={e => setName(e.target.value)} placeholder={t('ct-name-placeholder')} autoFocus /></label>
            <label><span>{t('ct-desc-label')}</span><textarea rows="3" value={description} onChange={e => setDescription(e.target.value)} placeholder={t('ct-desc-placeholder')} /></label>
            <button className="button" onClick={submit} disabled={busy}>{busy ? t('ct-submitting') : t('ct-submit')}</button>
          </section>
        </div>
      </main>
    </div>
  );
}

function App({ user, plan, onLogout }) {
  const { t, lang } = useLang();
  const route = useMemo(() => readRoute(), []);
  const [active, setActive] = useState(() => route.section || 'overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  // Единственный экземпляр меню колоний на весь кабинет: раньше один и тот же
  // выбор дублировался в трёх местах (сайдбар форума, выпадающее меню над
  // списком тем, и ещё раз в форме темы) — теперь состояние живёт здесь,
  // в шапке между хлебными крошками и поиском, и форум только читает его.
  const [colonyTree, setColonyTree] = useState(null);
  const [colonyHeading, setColonyHeading] = useState('');
  const [colonyMother, setColonyMother] = useState('');
  const [colonySettlement, setColonySettlement] = useState('');
  const [colonySuggestFor, setColonySuggestFor] = useState(null);

  const loadColonyTree = useCallback(async () => {
    try { setColonyTree((await apiFetch('/forum/colonies')).headings); }
    catch { /* меню колоний просто не появится в шапке; форум работает и без него */ }
  }, []);
  useEffect(() => { loadColonyTree(); }, [loadColonyTree]);
  // Раскрытый раздел верхнего меню: его пункты показываются полосой под меню.
  const [showAdd, setShowAdd] = useState(false);
  const [query, setQuery] = useState('');

  const [trees, setTrees] = useState(null);
  const [currentTreeId, setCurrentTreeId] = useState(() => localStorage.getItem('gamlb_last_tree_id') || null);
  const [treeSwitcherOpen, setTreeSwitcherOpen] = useState(false);
  const [people, setPeople] = useState([]);
  const [relationships, setRelationships] = useState([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState(null);

  // Плавная смена раздела. Браузеры без поддержки переходов вида просто
  // переключают содержимое, как раньше.
  const switchSection = useCallback(id => {
    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => { flushSync(() => setActive(id)); });
      return;
    }
    setActive(id);
  }, []);

  // Адресная строка синхронизирована с открытым разделом: обновление
  // страницы возвращает туда же, откуда обновили, а кнопки браузера
  // «назад»/«вперёд» переключают между уже просмотренными разделами.
  // Эффект реагирует на смену active независимо от того, как она произошла
  // (клик по меню, переход внутри раздела вроде DnaView), а не требует от
  // каждого места, меняющего раздел, отдельно помнить про историю.
  const skipNextHistoryPush = useRef(true);
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('section', active);
    if (['dna', 'dna-matches', 'ydna', 'mtdna', 'dna-tools', 'dna-kits'].includes(active)) url.searchParams.delete('tab');
    if (skipNextHistoryPush.current) {
      // Самая первая отрисовка: адрес уже соответствует разделу (или ещё нет,
      // если раздел выбран по умолчанию) — фиксируем текущее состояние без
      // лишней записи в историю, иначе первый клик «назад» вёл бы в никуда.
      skipNextHistoryPush.current = false;
      window.history.replaceState({ section: active }, '', url);
      return;
    }
    if (window.history.state && window.history.state.section === active) return; // сюда уже попали через popstate — новая запись не нужна
    window.history.pushState({ section: active }, '', url);
  }, [active]);

  useEffect(() => {
    function onPopState(event) {
      const section = (event.state && event.state.section) || readRoute().section || 'overview';
      setActive(section);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [archiveQuery, setArchiveQuery] = useState('');

  const currentTree = trees && trees.find(t => t.id === currentTreeId);

  const loadTrees = useCallback(async () => {
    const body = await apiFetch('/trees');
    setTrees(body.trees);
    if (body.trees.length && !body.trees.find(t => t.id === currentTreeId)) {
      setCurrentTreeId(body.trees[0].id);
    }
    return body.trees;
  }, [currentTreeId]);

  useEffect(() => { loadTrees().catch(() => {}); }, []); // eslint-disable-line

  const loadTreeData = useCallback(async (treeId) => {
    if (!treeId) return;
    setLoadingTree(true);
    try {
      const [peopleBody, relBody] = await Promise.all([
        apiFetch('/trees/' + treeId + '/people'),
        apiFetch('/trees/' + treeId + '/relationships')
      ]);
      setPeople(peopleBody.people);
      setRelationships(relBody.relationships);
    } finally {
      setLoadingTree(false);
    }
  }, []);

  useEffect(() => {
    if (currentTreeId) {
      localStorage.setItem('gamlb_last_tree_id', currentTreeId);
      loadTreeData(currentTreeId).catch(() => {});
    } else {
      setPeople([]); setRelationships([]);
    }
  }, [currentTreeId, loadTreeData]);

  function switchTree(id) { setCurrentTreeId(id); setTreeSwitcherOpen(false); setActive('overview'); }
  // Из кабинета: сделать дерево текущим и открыть его раздел (настройки или обзор).
  function openTreeSection(id, section) { setCurrentTreeId(id); switchSection(section); }

  async function createTree(name) {
    const body = await apiFetch('/trees', { method: 'POST', body: JSON.stringify({ name }) });
    await loadTrees();
    switchTree(body.tree.id);
  }

  async function deleteTree(id) {
    if (!window.confirm(t('c-tree'))) return;
    await apiFetch('/trees/' + id, { method: 'DELETE' });
    const remaining = trees.filter(t => t.id !== id);
    setTrees(remaining);
    if (currentTreeId === id) setCurrentTreeId(remaining[0] ? remaining[0].id : null);
  }


  const filteredPeople = useMemo(
    () => people.filter(p => displayName(p).toLowerCase().includes(query.toLowerCase())),
    [people, query]
  );

  // Разделы, которые есть и на странице сайта, и внутри оболочки кабинета
  // (CabinetView получает эту же функцию как renderSection). Для остальных — null.
  function sectionContent(id) {
    switch (id) {
      case 'timeline': return <TimelineView treeId={currentTreeId} people={people}/>;
      case 'persons': return <PersonsView people={filteredPeople} search={query} setSearch={setQuery} onAdd={() => setShowAdd(true)} treeId={currentTreeId} onChanged={() => loadTreeData(currentTreeId)}/>;
      case 'photos': return <PhotosView treeId={currentTreeId} people={people}/>;
      case 'sources': return <SourcesView treeId={currentTreeId} people={people}/>;
      case 'archive': return <ArchiveCatalogView user={user} initialQuery={archiveQuery}/>;
      case 'messages': return <MessagesView user={user}/>;
      default: return null;
    }
  }

  if (trees === null) {
    return <div className="app-shell"><main className="main" style={{ width: '100%' }}><div className="content" style={{ textAlign: 'center', marginTop: 100, color: 'var(--text-muted)' }}>{t('loading')}</div></main></div>;
  }
  if (trees.length === 0) {
    return <CreateTreeScreen onCreated={async () => { await loadTrees(); }} />;
  }

  return <div className="app-shell no-sidebar">
    <SiteNav user={user} onNavigate={id => { switchSection(id); }} onLogout={onLogout}
      active={active} />

    <main className="main">
      <header className="topbar">
        <div className="breadcrumbs"><span>{currentTree && currentTree.name}</span><b>/</b><strong>{breadcrumbLabel(active, t, lang)}</strong></div>
        {active === 'forum' && <>
          <ColonyTopNav tree={colonyTree} heading={colonyHeading} motherColony={colonyMother} settlement={colonySettlement}
            onSelectHeading={id => { setColonyHeading(id); setColonyMother(''); setColonySettlement(''); }}
            onSelectMother={(hId, mId) => { setColonyHeading(hId); setColonyMother(mId); setColonySettlement(''); }}
            onSelectSettlement={(hId, mId, sId) => { setColonyHeading(hId); setColonyMother(mId); setColonySettlement(sId); }}
            onSuggest={setColonySuggestFor}/>
          <ColonyTopNavCollapsed tree={colonyTree} heading={colonyHeading} motherColony={colonyMother} settlement={colonySettlement}
            onSelectHeading={id => { setColonyHeading(id); setColonyMother(''); setColonySettlement(''); }}
            onSelectMother={(hId, mId) => { setColonyHeading(hId); setColonyMother(mId); setColonySettlement(''); }}
            onSelectSettlement={(hId, mId, sId) => { setColonyHeading(hId); setColonyMother(mId); setColonySettlement(sId); }}
            onSuggest={setColonySuggestFor}/>
        </>}
        <div className="top-actions">
          <div className="global-search"><Search size={16}/><input aria-label={t('search-tree')} placeholder={t('search-tree')} value={query} onChange={e => setQuery(e.target.value)}/><kbd>⌘ K</kbd></div>
        </div>
      </header>
      <div className="content">
        {active === 'overview'  && <Overview people={people} relationships={relationships} user={user} onAdd={() => setShowAdd(true)} onNavigate={switchSection}/>}
        {/* «Моё древо» живёт на главной странице (виджет в index.html), в кабинете не дублируется. */}
        {sectionContent(active)}
        {active === 'family-map' && <MapView treeId={currentTreeId}/>}
        {active === 'import'    && <ImportGedcomView treeId={currentTreeId} treeName={currentTree ? currentTree.name : ''} peopleCount={people.length} onImported={() => loadTreeData(currentTreeId)}/>}
        {active === 'backup'    && <BackupView treeId={currentTreeId} tree={currentTree} peopleCount={people.length} documentsHint={people.length === 0}/>}
        {active === 'manage'    && <ManageView tree={currentTree} onChanged={loadTrees} onDelete={() => deleteTree(currentTreeId)}/>}
        {active === 'history'   && <MennoniteHistoryPage/>}
        {['dna', 'dna-matches', 'ydna', 'mtdna', 'dna-tools', 'dna-kits'].includes(active) && <DnaWorkspace key={currentTreeId} section={active} treeId={currentTreeId} people={people} onNavigate={(section, personId) => { setActive(section); if (personId) setSelectedPersonId(personId); }}/>}
        {active === 'forum'     && <ForumView user={user}
          colonyTree={colonyTree} heading={colonyHeading} motherColony={colonyMother} settlement={colonySettlement}
          onColonyTreeChanged={loadColonyTree}/>}
        {active === 'blog'      && <BlogView user={user}/>}
        {active === 'events'    && <EventsView user={user}/>}
        {active === 'experts'   && <ExpertsView user={user}/>}
        {active === 'anniversaries' && <AnniversariesView treeId={currentTreeId}/>}
        {active === 'consistency'   && <ConsistencyView treeId={currentTreeId}
          onShowInList={(personId, name) => {
            // Переход показывает персону в списке — карточка в кабинете
            // не открывается, отдельного экрана для неё пока нет.
            setSelectedPersonId(personId);
            setQuery(name || '');
            setActive('persons');
          }}/>}
        {active === 'duplicates'    && <DuplicatesView treeId={currentTreeId} onChanged={() => loadTreeData(currentTreeId)}/>}
        {active === 'kinship'       && <KinshipView treeId={currentTreeId} people={people}/>}
        {active === 'tree-stats'    && <TreeStatsView treeId={currentTreeId}/>}
        {active === 'tree-matches'  && <TreeMatchesView treeId={currentTreeId}/>}

        {active === 'access'    && <MembersView treeId={currentTreeId}/>}
        {active === 'activity'  && <ActivityView treeId={currentTreeId}/>}
        {active === 'profile'   && <ProfileView user={user} plan={plan}/>}
        {active === 'member'    && <MemberPage/>}
        {active === 'privacy'   && <PrivacyView tree={currentTree} user={user} onChanged={loadTrees}/>}
        {active === 'cabinet'   && <CabinetView user={user} plan={plan} tree={currentTree} treeId={currentTreeId} trees={trees} onTreeChanged={loadTrees} onOpenTree={openTreeSection} onCreateTree={createTree} renderSection={sectionContent} onLogout={onLogout}/>}
      </div>
      <SiteFooter/>
    </main>
    {showAdd && <AddPersonModal treeId={currentTreeId} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); loadTreeData(currentTreeId); }}/>}
    {colonySuggestFor && <SuggestSettlementModal motherColonyId={colonySuggestFor.id} motherColonyName={colonySuggestFor.name}
      onClose={() => setColonySuggestFor(null)}/>}
  </div>;
}

function Overview({ people, relationships, user, onAdd, onNavigate }) {
  const { t } = useLang();
  const firstName = (user && user.firstName) || ((user && user.name) || '').split(' ')[0] || '';
  return <>
    <PageTitle eyebrow={t('ov-eyebrow')} title={t('ov-welcome').replace(/,\s*$/, '') + (firstName ? ', ' + firstName : '')} description={t('ov-continue')} action={<Button onClick={onAdd}><Plus size={17}/> {t('ov-add-person')}</Button>}/>
    <div className="stats-grid">
      <Stat icon={Users} value={String(people.length)} label={t('ov-people-count')} tone="blue"/>
      <Stat icon={GitBranch} value={String(relationships.length)} label={t('ov-relations-count')} tone="gold"/>
    </div>
    <div className="dashboard-grid">
      <section className="panel tree-preview">
        <div className="panel-head"><div><span className="eyebrow">{t('ov-visualization')}</span><h2>{t('ov-family-tree')}</h2></div><a className="text-button" href="/tree/" style={{ textDecoration: 'none' }}>{t('ov-open-tree')}</a></div>
        {people.length === 0
          ? <EmptyState icon={GitBranch} title={t('e-tree')} text={t('et-first')} action={<Button onClick={onAdd}><Plus size={17}/> {t('b-add-person')}</Button>}/>
          : <div className="mini-tree-list">{people.slice(0, 6).map(p => <div key={p.id} className="tree-node node-parent"><span className="avatar portrait">{initialsOf(displayName(p) || t('o-noname'))}</span><small>{displayName(p) || t('o-noname')}</small></div>)}</div>
        }
      </section>
    </div>
  </>;
}
function Stat({ icon: Icon, value, label, tone }) { return <div className="stat-card"><span className={'stat-icon ' + tone}><Icon size={19}/></span><div><strong>{value}</strong><span>{label}</span></div></div>; }

const RECORD_TYPE_KEYS = { church_book: 'st-church', family_list: 'st-family', household_list: 'st-household', census: 'st-census', other: 'ev-other' };

// ==================== БЛОГ ====================
function BlogView({ user }) {
  const { t } = useLang();
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [openPostId, setOpenPostId] = useState(null);
  const isAdmin = user && user.role === 'admin';

  const load = useCallback(async () => {
    try { const body = await apiFetch('/blog'); setPosts(body.posts); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (openPostId) {
    const post = posts.find(p => p.id === openPostId);
    return <>
      <button className="text-button" onClick={() => setOpenPostId(null)} style={{ marginBottom: 16 }}>← Назад к блогу</button>
      <PageTitle eyebrow={t('p-blog')} title={post.title} description={t('o-author-p') + (post.author_name || '—') + ' · ' + new Date(post.created_at).toLocaleDateString('ru-RU')}/>
      <section className="panel"><p style={{ whiteSpace: 'pre-wrap' }}>{post.body}</p></section>
    </>;
  }

  return <>
    <PageTitle eyebrow={t('p-blog')} title={t('h-news')} description={t('d-blog')} action={isAdmin ? <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-article')}</Button> : null}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {posts === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       posts.length === 0 ? <EmptyState icon={FileText} title={t('e-posts')} text={isAdmin ? t('o-firstpost') : t('o-later')} action={isAdmin ? <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-article')}</Button> : null}/> :
       <div className="members-list">{posts.map(p => (
         <div className="member-row" key={p.id} style={{ cursor: 'pointer' }} onClick={() => setOpenPostId(p.id)}>
           <div><strong>{p.title}{!p.published && ' (черновик)'}</strong><small>{p.author_name || '—'} · {new Date(p.created_at).toLocaleDateString('ru-RU')}</small></div>
         </div>
       ))}</div>
      }
    </section>
    {showAdd && <AddBlogPostModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

function AddBlogPostModal({ onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!title.trim() || !body.trim()) { setError(t('v-title-text')); return; }
    setBusy(true);
    try {
      await apiFetch('/blog', { method: 'POST', body: JSON.stringify({ title: title.trim(), body: body.trim() }) });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 640 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-article')}</span>
      <h2>{t('b-write-blog')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-heading')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)}/></label>
      <label>{t('f-text')}<textarea rows="10" value={body} onChange={e => setBody(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-publishing') : t('s-publish')}</Button></div>
    </div>
  </div>;
}

// ==================== СОБЫТИЯ ====================
function EventsView({ user }) {
  const { t } = useLang();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const load = useCallback(async () => {
    try { const body = await apiFetch('/events'); setEvents(body.events); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-event'))) return;
    await apiFetch('/events/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-community')} title={t('h-events')} description={t('d-events')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-event')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {events === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       events.length === 0 ? <EmptyState icon={CalendarDays} title={t('e-events')} text={t('et-events2')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-event')}</Button>}/> :
       <div className="members-list">{events.map(ev => (
         <div className="member-row" key={ev.id}>
           <div>
             <strong>{ev.title}</strong>
             <small>{ev.event_date ? new Date(ev.event_date).toLocaleDateString('ru-RU') + ' · ' : ''}{ev.location || t('o-online')}</small>
             {ev.description && <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>{ev.description}</p>}
             {safeHref(ev.url) && <a href={safeHref(ev.url)} target="_blank" rel="noreferrer" className="text-button-inline">{t('b-more')}</a>}
           </div>
           {(ev.created_by === (user && user.id) || (user && user.role === 'admin')) && <button className="member-action" onClick={() => handleDelete(ev.id)}>{t('b-delete')}</button>}
         </div>
       ))}</div>
      }
    </section>
    {showAdd && <AddEventCommunityModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

function AddEventCommunityModal({ onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-event')); return; }
    setBusy(true);
    try {
      await apiFetch('/events', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), eventDate: eventDate || undefined, location: location.trim() || undefined, url: url.trim() || undefined, description: description.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-event')}</span>
      <h2>{t('b-add-event')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-title')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)}/></label>
      <div className="form-grid">
        <label>{t('f-date')}<input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)}/></label>
        <label>{t('f-place')}<input value={location} onChange={e => setLocation(e.target.value)} placeholder={t('ph-online')}/></label>
      </div>
      <label>{t('f-link')}<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      <label>{t('f-desc')}<textarea rows="3" value={description} onChange={e => setDescription(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

// ==================== ЭКСПЕРТЫ ====================
function ExpertsView({ user }) {
  const { t } = useLang();
  const [experts, setExperts] = useState(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const load = useCallback(async () => {
    try { const body = await apiFetch('/experts'); setExperts(body.experts); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-record'))) return;
    await apiFetch('/experts/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-community')} title={t('h-experts')} description={t('d-experts')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-expert')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {experts === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       experts.length === 0 ? <EmptyState icon={User} title={t('e-list')} text={t('et-experts')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('s-add')}</Button>}/> :
       <div className="source-grid">{experts.map(ex => (
         <article className="source-card" key={ex.id}>
           <div className="source-icon"><User size={20}/></div>
           <div>
             <span className="source-type">{ex.specialization || t('st-genealogy')}{ex.region ? ' · ' + ex.region : ''}</span>
             <h3>{ex.name}</h3>
             {ex.bio && <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '4px 0' }}>{ex.bio}</p>}
             {ex.contact_email && <a href={'mailto:' + ex.contact_email} className="text-button-inline">{ex.contact_email}</a>}
             {safeHref(ex.contact_url) && <a href={safeHref(ex.contact_url)} target="_blank" rel="noreferrer" className="text-button-inline" style={{ display: 'block' }}>{t('b-link-arrow')}</a>}
           </div>
           {(ex.created_by === (user && user.id) || (user && user.role === 'admin')) && <button className="text-button" onClick={() => handleDelete(ex.id)}><Trash2 size={14}/></button>}
         </article>
       ))}</div>
      }
    </section>
    {showAdd && <AddExpertModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

function AddExpertModal({ onClose, onCreated }) {
  const { t } = useLang();
  const [name, setName] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [region, setRegion] = useState('');
  const [bio, setBio] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactUrl, setContactUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!name.trim()) { setError(t('v-name')); return; }
    setBusy(true);
    try {
      await apiFetch('/experts', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), specialization: specialization.trim() || undefined, region: region.trim() || undefined, bio: bio.trim() || undefined, contactEmail: contactEmail.trim() || undefined, contactUrl: contactUrl.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-record')}</span>
      <h2>{t('b-add-expert')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-firstname')}<input autoFocus value={name} onChange={e => setName(e.target.value)}/></label>
      <div className="form-grid">
        <label>{t('f-speciality')}<input value={specialization} onChange={e => setSpecialization(e.target.value)} placeholder={t('ph-volga-germans')}/></label>
        <label>{t('f-region')}<input value={region} onChange={e => setRegion(e.target.value)}/></label>
      </div>
      <label>{t('f-about')}<textarea rows="3" value={bio} onChange={e => setBio(e.target.value)}/></label>
      <div className="form-grid">
        <label>Email<input value={contactEmail} onChange={e => setContactEmail(e.target.value)}/></label>
        <label>{t('f-link')}<input value={contactUrl} onChange={e => setContactUrl(e.target.value)}/></label>
      </div>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function ArchiveCatalogView({ user, initialQuery }) {
  const { t } = useLang();
  const [records, setRecords] = useState(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [filters, setFilters] = useState({ recordType: '', settlement: '', region: '', q: initialQuery || '' });
  useEffect(() => { if (initialQuery) setFilters(f => ({ ...f, q: initialQuery })); }, [initialQuery]);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const body = await apiFetch('/archive?' + params.toString());
      setRecords(body.records);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [filters]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-catalog'))) return;
    await apiFetch('/archive/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-archive')} title={t('h-catalog')} description={t('d-archive')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-archive')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      <div className="form-grid" style={{ marginBottom: 16 }}>
        <label>{t('b-search')}<input value={filters.q} onChange={e => setFilters({ ...filters, q: e.target.value })} placeholder={t('ph-title-note')}/></label>
        <label>Тип
          <select value={filters.recordType} onChange={e => setFilters({ ...filters, recordType: e.target.value })}>
            <option value="">— все —</option>
            {RECORD_TYPES.map(rt => <option key={rt} value={rt}>{t(RECORD_TYPE_KEYS[rt])}</option>)}
          </select>
        </label>
        <label>{t('f-settlement')}<input value={filters.settlement} onChange={e => setFilters({ ...filters, settlement: e.target.value })} placeholder={t('ph-odessa')}/></label>
        <label>{t('f-region')}<input value={filters.region} onChange={e => setFilters({ ...filters, region: e.target.value })} placeholder={t('ph-volga')}/></label>
      </div>
      {records === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       records.length === 0 ? <EmptyState icon={Archive} title={t('e-records')} text={t('et-catalog')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-archive')}</Button>}/> :
       <div className="source-grid">{records.map(r => (
         <article className="source-card" key={r.id}>
           <div className="source-icon"><Archive size={20}/></div>
           <div>
             <span className="source-type">{t(RECORD_TYPE_KEYS[r.record_type] || 'ev-other')}{r.year_from ? ' · ' + r.year_from + (r.year_to && r.year_to !== r.year_from ? '–' + r.year_to : '') : ''}</span>
             <h3>{r.title}</h3>
             <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{[r.settlement, r.region].filter(Boolean).join(', ') || '—'}{r.repository ? ' · ' + r.repository : ''}</span>
             {safeHref(r.url) && <a href={safeHref(r.url)} target="_blank" rel="noreferrer" className="text-button-inline" style={{ display: 'block', marginTop: 6 }}>{t('b-open-source')}</a>}
           </div>
           {(r.created_by === (user && user.id) || (user && user.role === 'admin')) && <button className="text-button" onClick={() => handleDelete(r.id)}><Trash2 size={14}/></button>}
         </article>
       ))}</div>
      }
    </section>
    {showAdd && <AddArchiveRecordModal onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

const RECORD_TYPES = ['church_book', 'family_list', 'household_list', 'census', 'other'];

function AddArchiveRecordModal({ onClose, onCreated }) {
  const { t } = useLang();
  const [recordType, setRecordType] = useState('church_book');
  const [title, setTitle] = useState('');
  const [settlement, setSettlement] = useState('');
  const [region, setRegion] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [repository, setRepository] = useState('');
  const [confession, setConfession] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-title')); return; }
    setBusy(true);
    try {
      await apiFetch('/archive', {
        method: 'POST',
        body: JSON.stringify({
          recordType, title: title.trim(), settlement: settlement.trim() || undefined, region: region.trim() || undefined,
          yearFrom: yearFrom ? Number(yearFrom) : undefined, yearTo: yearTo ? Number(yearTo) : undefined,
          repository: repository.trim() || undefined, confession: confession.trim() || undefined,
          url: url.trim() || undefined, notes: notes.trim() || undefined
        })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 560 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-catalog')}</span>
      <h2>{t('b-add-archive')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-title')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ph-stmary')}/></label>
      <label>{t('f-type')}<select value={recordType} onChange={e => setRecordType(e.target.value)}>{RECORD_TYPES.map(rt => <option key={rt} value={rt}>{t(RECORD_TYPE_KEYS[rt])}</option>)}</select></label>
      <div className="form-grid">
        <label>{t('f-settlement')}<input value={settlement} onChange={e => setSettlement(e.target.value)}/></label>
        <label>{t('f-region')}<input value={region} onChange={e => setRegion(e.target.value)}/></label>
      </div>
      <div className="form-grid">
        <label>{t('f-yearfrom')}<input value={yearFrom} onChange={e => setYearFrom(e.target.value)} placeholder="1880"/></label>
        <label>{t('f-yearto')}<input value={yearTo} onChange={e => setYearTo(e.target.value)} placeholder="1920"/></label>
      </div>
      <div className="form-grid">
        <label>{t('f-repo')}<input value={repository} onChange={e => setRepository(e.target.value)}/></label>
        <label>{t('f-confession')}<input value={confession} onChange={e => setConfession(e.target.value)} placeholder={t('ph-lutherans')}/></label>
      </div>
      <label>{t('f-link-digital')}<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      <label>{t('f-note')}<textarea rows="3" value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

// ==================== Инструменты по древу ====================

const CONSISTENCY_LABELS = {
  'death-before-birth': 'chk-death-before-birth',
  'birth-in-future': 'chk-birth-future',
  'too-old': 'chk-too-old',
  'no-death': 'chk-no-death',
  'no-name': 'chk-no-name',
  'child-before-parent': 'chk-child-before-parent',
  'parent-too-young': 'chk-parent-young',
  'parent-too-old': 'chk-parent-old',
  'born-after-parent-death': 'chk-after-death',
  'too-many-parents': 'chk-many-parents'
};

function ConsistencyView({ treeId, onShowInList }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // Фильтр и поиск работают по уже полученному ответу: повторных
  // запросов к /consistency не делается.
  const [typeFilter, setTypeFilter] = useState('all');
  const [nameQuery, setNameQuery] = useState('');
  const [collapsed, setCollapsed] = useState({});

  useEffect(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/consistency').then(setData)
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  // Порядок групп повторяет порядок кодов в CONSISTENCY_LABELS, поэтому
  // список не переставляется от запуска к запуску.
  const groups = useMemo(() => {
    if (!data) return [];
    const query = nameQuery.trim().toLowerCase();
    const byCode = new Map();
    for (const issue of data.issues) {
      if (typeFilter !== 'all' && issue.code !== typeFilter) continue;
      if (query && !String(issue.name || '').toLowerCase().includes(query)) continue;
      if (!byCode.has(issue.code)) byCode.set(issue.code, []);
      byCode.get(issue.code).push(issue);
    }
    const order = Object.keys(CONSISTENCY_LABELS);
    return [...byCode.entries()]
      .sort((a, b) => {
        const ai = order.indexOf(a[0]);
        const bi = order.indexOf(b[0]);
        return (ai === -1 ? order.length : ai) - (bi === -1 ? order.length : bi);
      })
      .map(([code, items]) => ({ code, items }));
  }, [data, typeFilter, nameQuery]);

  // В выпадающий список попадают только те типы, что реально встретились.
  const availableCodes = useMemo(() => {
    if (!data) return [];
    const seen = [];
    for (const issue of data.issues) {
      if (!seen.includes(issue.code)) seen.push(issue.code);
    }
    return seen;
  }, [data]);

  const shown = groups.reduce((sum, g) => sum + g.items.length, 0);

  function toggle(code) {
    setCollapsed(prev => ({ ...prev, [code]: !prev[code] }));
  }

  return <>
    <PageTitle eyebrow={t('nav-consistency')} title={t('h-consistency')} description={t('d-consistency')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {!data ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       data.issues.length === 0 ? <EmptyState icon={CheckSquare} title={t('e-consistency')} text={t('et-consistency')}/> :
       <>
         <div className="chk-toolbar">
           <label className="chk-filter">
             <span>{t('chk-filter-label')}</span>
             <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
               <option value="all">{t('chk-filter-all')}</option>
               {availableCodes.map(code => (
                 <option key={code} value={code}>{t(CONSISTENCY_LABELS[code] || 'chk-other')}</option>
               ))}
             </select>
           </label>
           <div className="search-bar chk-search">
             <Search size={16}/>
             <input placeholder={t('chk-search')} value={nameQuery}
                    onChange={e => setNameQuery(e.target.value)}/>
           </div>
         </div>

         <p className="dna-match-count">
           {t('chk-found')} {data.issues.length} · {t('chk-checked')} {data.checked}
           {shown !== data.issues.length ? ' · ' + t('chk-shown') + ' ' + shown : ''}
         </p>

         {groups.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>{t('chk-empty-filter')}</p> :
          groups.map(group => (
            <div className="chk-group" key={group.code}>
              <button type="button" className="chk-group-head"
                      aria-expanded={!collapsed[group.code]}
                      title={t('chk-group-collapse')}
                      onClick={() => toggle(group.code)}>
                <ChevronRight size={16} className={collapsed[group.code] ? '' : 'chk-chevron-open'}/>
                <strong>{t(CONSISTENCY_LABELS[group.code] || 'chk-other')}</strong>
                <span className="chk-count">{group.items.length}</span>
              </button>
              {!collapsed[group.code] && (
                <div className="members-list">
                  {group.items.map((issue, k) => (
                    <div className="member-row chk-row" key={group.code + k}
                         role="button" tabIndex={0}
                         aria-label={t('chk-open') + ': ' + issue.name}
                         title={t('chk-open')}
                         onClick={() => onShowInList && onShowInList(issue.personId, issue.name)}
                         onKeyDown={e => {
                           if (e.key === 'Enter' || e.key === ' ') {
                             e.preventDefault();
                             if (onShowInList) onShowInList(issue.personId, issue.name);
                           }
                         }}>
                      <div>
                        <strong>{issue.name}</strong>
                        <small>{issue.detail || ''}</small>
                      </div>
                      <span className="chk-open">{t('chk-open')} ›</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
       </>}
    </section>
  </>;
}

function DuplicatesView({ treeId, onChanged }) {
  const { t } = useLang();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/duplicates').then(b => setItems(b.duplicates))
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  async function merge(keepId, removeId, key) {
    if (!window.confirm(t('c-merge'))) return;
    setBusy(key); setError('');
    try {
      await apiFetch('/trees/' + treeId + '/duplicates/merge', { method: 'POST', body: JSON.stringify({ keepId, removeId }) });
      load();
      if (onChanged) onChanged();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
    finally { setBusy(''); }
  }

  return <>
    <PageTitle eyebrow={t('nav-duplicates')} title={t('h-duplicates')} description={t('d-duplicates')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {!items ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       items.length === 0 ? <EmptyState icon={Users} title={t('e-duplicates')} text={t('et-duplicates')}/> :
       <div className="members-list">{items.map((d, k) => (
         <div className="member-row" key={k}>
           <div>
             <strong>{d.a.name} · {d.b.name}</strong>
             <small>{d.a.birth || '—'} · {d.b.birth || '—'} · {t('dup-confidence')} {d.score}%</small>
           </div>
           <button className="member-action" disabled={busy === 'a' + k} onClick={() => merge(d.a.id, d.b.id, 'a' + k)}>{t('dup-keep-first')}</button>
           <button className="member-action" disabled={busy === 'b' + k} onClick={() => merge(d.b.id, d.a.id, 'b' + k)}>{t('dup-keep-second')}</button>
         </div>
       ))}</div>}
    </section>
  </>;
}

function KinshipView({ treeId, people }) {
  const { t } = useLang();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function compute() {
    setError(''); setResult(null);
    if (!from || !to) { setError(t('v-required')); return; }
    try {
      setResult(await apiFetch('/trees/' + treeId + '/kinship?from=' + from + '&to=' + to));
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  const stepLabel = kind => t(kind === 'up' ? 'kin-up' : kind === 'down' ? 'kin-down' : 'kin-spouse');

  return <>
    <PageTitle eyebrow={t('nav-kinship')} title={t('h-kinship')} description={t('d-kinship')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      <div className="dna-match-tools">
        <select value={from} onChange={e => setFrom(e.target.value)}>
          <option value="">{t('kin-person-a')}</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
        </select>
        <select value={to} onChange={e => setTo(e.target.value)}>
          <option value="">{t('kin-person-b')}</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
        </select>
        <Button onClick={compute}>{t('kin-compute')}</Button>
      </div>
      {result && (result.path === null
        ? <EmptyState icon={Link2} title={t('kin-none')} text={t('kin-none-t')}/>
        : <div className="members-list" style={{ marginTop: 16 }}>
            <p className="dna-match-count">
              {t('kin-steps')} {result.path.length} · {t('kin-up-n')} {result.up} · {t('kin-down-n')} {result.down} · {t('kin-spouse-n')} {result.spouse}
            </p>
            <div className="member-row"><div><strong>{result.start.name}</strong><small>{t('kin-start')}</small></div></div>
            {result.path.map((s, i) => (
              <div className="member-row" key={i}>
                <div><strong>{s.name}</strong><small>{stepLabel(s.kind)}</small></div>
              </div>
            ))}
          </div>)}
    </section>
  </>;
}

function TreeStatsView({ treeId }) {
  const { t } = useLang();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/stats').then(setS)
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  return <>
    <PageTitle eyebrow={t('nav-stats')} title={t('h-stats')} description={t('d-stats')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {!s ? <section className="panel"><p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p></section> : <>
      <div className="stats-grid">
        <Stat icon={Users} tone="blue" value={s.people} label={t('st-people')}/>
        <Stat icon={Link2} tone="gold" value={s.relationships} label={t('st-relations')}/>
        <Stat icon={Layers} tone="green" value={s.generations} label={t('st-generations')}/>
        <Stat icon={FolderOpen} tone="violet" value={s.documents} label={t('st-documents')}/>
      </div>
      <section className="panel">
        <h3>{t('st-breakdown')}</h3>
        <div className="members-list">
          <div className="member-row"><div><strong>{s.living} / {s.deceased}</strong><small>{t('st-living-dead')}</small></div></div>
          <div className="member-row"><div><strong>{s.male} / {s.female}</strong><small>{t('st-male-female')}</small></div></div>
          <div className="member-row"><div><strong>{s.averageLifespan != null ? s.averageLifespan : '—'}</strong><small>{t('st-lifespan')}</small></div></div>
          <div className="member-row"><div><strong>{s.earliestBirth || '—'} — {s.latestBirth || '—'}</strong><small>{t('st-span')}</small></div></div>
        </div>
      </section>
      <section className="panel">
        <h3>{t('st-surnames')}</h3>
        {s.topSurnames.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>—</p> :
         <div className="members-list">{s.topSurnames.map(x => (
           <div className="member-row" key={x.name}><div><strong>{x.name}</strong><small>{x.count}</small></div></div>
         ))}</div>}
      </section>
    </>}
  </>;
}

function TreeMatchesView({ treeId }) {
  const { t } = useLang();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/tree-matches').then(b => setItems(b.matches))
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  return <>
    <PageTitle eyebrow={t('nav-tree-matches')} title={t('h-tree-matches')} description={t('d-tree-matches')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {!items ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       items.length === 0 ? <EmptyState icon={GitBranch} title={t('e-tree-matches')} text={t('et-tree-matches')}/> :
       <div className="members-list">{items.map((m, k) => (
         <div className="member-row" key={k}>
           <div>
             <strong>{m.name}</strong>
             <small>{m.birth || '—'} → {m.match.name} · {m.match.birth || '—'} · {t('tm-in-tree')} «{m.match.treeName}» ({m.match.ownerName})</small>
           </div>
           <span className="ann-when">{m.confidence}%</span>
         </div>
       ))}</div>}
    </section>
  </>;
}

// ==================== Главное: лента, участники, даты, сообщения ====================

function AnniversariesView({ treeId }) {
  const { t } = useLang();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/anniversaries?days=90')
      .then(b => setItems(b.anniversaries))
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  return <>
    <PageTitle eyebrow={t('nav-anniversaries')} title={t('h-anniversaries')} description={t('d-anniversaries')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {items === null ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       items.length === 0 ? <EmptyState icon={CalendarDays} title={t('e-anniversaries')} text={t('et-anniversaries')}/> :
       <div className="members-list">{items.map((a, i) => (
         <div className="member-row" key={i}>
           <div>
             <strong>{a.name}</strong>
             <small>{t(a.type === 'birthday' ? 'ann-birthday' : 'ann-wedding')} · {a.date}</small>
           </div>
           <span className="ann-when">{a.inDays === 0 ? t('ann-today') : t('ann-in') + ' ' + a.inDays + ' ' + t('ann-days')}</span>
         </div>
       ))}</div>}
    </section>
  </>;
}

function BackupView({ treeId, tree }) {
  const { t } = useLang();
  return <>
    <PageTitle eyebrow={t('p-backup')} title={t('h-download')} description={t('d-backup')}/>
    <section className="panel settings-card">
      <h3>{tree ? tree.name : t('st-tree')}</h3>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 20 }}>
        В архив войдут: <code>data.json</code> (все данные дерева машиночитаемо), <code>tree.ged</code> (стандартный формат GEDCOM для других программ) и папка <code>documents/</code> со всеми загруженными фотографиями и сканами.
      </p>
      <a className="button" href={'/api/trees/' + treeId + '/backup'} download style={{ textDecoration: 'none', display: 'inline-flex' }}>
        <Download size={17}/> Скачать резервную копию
      </a>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 16 }}>
        Файл формируется на сервере в момент скачивания — всегда содержит актуальные данные на момент запроса.
      </p>
    </section>
  </>;
}

function ManageView({ tree, onChanged, onDelete }) {
  const { t } = useLang();
  const [name, setName] = useState((tree && tree.name) || '');
  const [description, setDescription] = useState((tree && tree.description) || '');
  const [visibility, setVisibility] = useState((tree && tree.visibility) || 'private');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setName((tree && tree.name) || ''); setDescription((tree && tree.description) || ''); setVisibility((tree && tree.visibility) || 'private'); }, [tree && tree.id]);

  async function save() {
    setSaving(true);
    try {
      await apiFetch('/trees/' + tree.id, { method: 'PATCH', body: JSON.stringify({ name, description, visibility }) });
      await onChanged();
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('p-manage')} title={t('h-tree-params')} description={t('d-manage')}/>
    <section className="panel settings-card">
      <h3>{t('f-main')}</h3>
      <label><span>{t('f-treename')}</span><input value={name} onChange={e => setName(e.target.value)}/></label>
      <label><span>{t('f-desc')}</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows="3"/></label>
      <h3 style={{marginTop: '24px'}}>{t('f-visibility')}</h3>
      <div className="radio-group">
        <label><input type="radio" name="visibility" checked={visibility === 'private'} onChange={() => setVisibility('private')}/><span>{t('f-private')}</span></label>
        <label><input type="radio" name="visibility" checked={visibility === 'tree_members'} onChange={() => setVisibility('tree_members')}/><span>{t('f-members')}</span></label>
        <label><input type="radio" name="visibility" checked={visibility === 'public'} onChange={() => setVisibility('public')}/><span>{t('f-public')}</span></label>
      </div>
      <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
    </section>
    <section className="panel settings-card">
      <h3>{t('f-danger')}</h3>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 12 }}>{t('f-danger-t')}</p>
      <button className="detail-btn secondary" onClick={onDelete}><Trash2 size={14}/> {t('b-del-tree')}</button>
    </section>
  </>;
}

/**
 * Подвал с правовыми ссылками. Impressum и Datenschutz должны быть доступны
 * с любой страницы, а не только с главной; заодно он закрывает низ страницы,
 * который до этого обрывался пустотой.
 */
function SiteFooter() {
  const { t } = useLang();
  // Порядок тот же, что на главной: строка прав справа, ссылки под ней
  // по центру — иначе подвалы двух частей сайта выглядели бы по-разному.
  // Одна строка, как на главной: сетка 1fr auto 1fr держит ссылки ровно
  // по центру независимо от длины строки прав и ширины окна.
  return <footer className="site-footer">
    <span aria-hidden="true"/>
    <nav className="site-footer-links" aria-label={t('foot-legal')}>
      <a href="/legal/datenschutz.html">{t('foot-privacy')}</a>
      <a href="/legal/nutzungsbedingungen.html">{t('foot-terms')}</a>
      <a href="/legal/impressum.html">{t('foot-imprint')}</a>
      <a href="/legal/kontakt.html">{t('foot-contact')}</a>
    </nav>
    <p>© 2026 GAMLB — {t('foot-rights')}</p>
  </footer>;
}

/**
 * Уводит на форму входа. Она живёт на главной и открывается сама, если
 * сессии нет, поэтому отдельного адреса у неё нет.
 */
function goToLogin() {
  window.location.replace('/');
}

function AuthenticatedApp() {
  const { t } = useLang();
  const [state, setState] = useState('loading');
  const [user, setUser] = useState(null);
  const [plan, setPlan] = useState(null);

  useEffect(() => {
    apiFetch('/auth/me')
      .then(body => { setUser(body.user); setPlan(body.plan); setState('ready'); })
      .catch(() => { goToLogin(); });
  }, []);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    window.location.href = '/';
  }

  if (state === 'loading') return <div className="app-shell"><main className="main" style={{ width: '100%' }}><div className="content" style={{ textAlign: 'center', marginTop: 100, color: 'var(--text-muted)' }}>{t('b-loading')}</div></main></div>;
  // Состояние 'error' больше не наступает: при отказе мы уже ушли на форму
  // входа. Пустой экран оставлен на случай мгновения между вызовом replace
  // и сменой адреса.
  if (state === 'error') return null;
  return <App user={user} plan={plan} onLogout={handleLogout} />;
}

function Root() {
  if (window.location.pathname.startsWith('/admin')) {
    return <LangProvider><AdminAuthGate><AdminApp/></AdminAuthGate></LangProvider>;
  }
  return (
    <LangProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/search" element={<AppShellSearch />} />
          <Route path="/app/*" element={<AuthenticatedApp />} />
          <Route path="*" element={<AuthenticatedApp />} />
        </Routes>
      </BrowserRouter>
    </LangProvider>
  );
}

function AppShellSearch() {
  const [user, setUser] = useState(null);
  const { t } = useLang();
  useEffect(() => { apiFetch('/auth/me').then(b => setUser(b.user)).catch(() => { goToLogin(); }); }, []);
  return (
    <div className="app-shell no-sidebar">
      {/* Та же шапка, что на главной и в кабинете: полосы подменю больше нет,
          разделы раскрываются выпадающим меню внутри самой шапки. */}
      <SiteNav user={user} onNavigate={id => { window.location.href = '/app?section=' + id; }}
        onLogout={() => { window.location.href = '/'; }} active="search" />
      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs"><span>{t('b-research')}</span><b>/</b><strong>{t('b-search-all')}</strong></div>
        </header>
        <div className="content" style={{ padding: 0, maxWidth: '100%' }}>
          <SearchPage />
        </div>
        <SiteFooter/>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Root />);
