// Перехватчик CSRF подключается раньше остального кода: он оборачивает fetch,
// поэтому должен встать до первого запроса к API.
import '../csrf.js';
import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, useNavigate, NavLink } from 'react-router-dom';
import {
  Archive, BookOpen, CalendarDays, ChevronDown, FileText, GitBranch,
  Globe2, LayoutDashboard, Menu, Plus, Search, Settings, ShieldCheck,
  Sparkles, Upload, Users, X, Download, Map as MapIcon, Settings2, CheckSquare,
  Clock, MapPin, Link2, FileJson, Dna, MessageCircle, LogOut,
  User, Lock, RefreshCw, Image, FolderOpen, Layers, Share2, Activity,
  ChevronRight, Eye, EyeOff, Trash2, Pencil, AlertCircle,
  UserPlus, Heart, Baby, Mail, Keyboard, Check, Move, ZoomIn, ZoomOut, Minus, Scissors,
  Paperclip, Flame, ChevronLeft
} from 'lucide-react';
import SearchPage from './SearchPage.jsx';
import LandingPage from './LandingPage.jsx';
import AdminApp from './admin.jsx';
import { AdminAuthGate } from './google-auth.jsx';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import MennoniteHistoryPage from './pages/MennoniteHistoryPage.jsx';
import { LangProvider, LangSwitcher, useLang } from './i18n.jsx';
import {
  FORUM_SECTION_IDS, FORUM_CONFESSION_IDS,
  forumSectionKey, forumSectionDescKey, forumConfessionKey
} from './forumSections.js';
import { colonyHeadingKey } from './colonyHeadings.js';
import './styles.css';
import './history.css';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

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

  useEffect(() => {
    if (handleRef.current) handleRef.current.update({ activeSection: active });
  }, [active]);

  return <div ref={hostRef} className="cab-topnav-host" />;
}

// Разделы, доступные по адресу /app?section=…&tab=… (ссылки из верхнего меню сайта).
const ROUTABLE_SECTIONS = new Set([
  ...ALL_SECTIONS,
  'access', 'activity', 'profile', 'privacy', 'cabinet'
]);
function readRoute() {
  try {
    const p = new URLSearchParams(window.location.search);
    const section = p.get('section');
    // Прежний раздел «Колонии» заменён разделом «История меннонитов».
    // Сохранившиеся ссылки ?section=colonies продолжают работать.
    const resolved = section === 'colonies' ? 'history' : section;
    return { section: resolved && ROUTABLE_SECTIONS.has(resolved) ? resolved : null, tab: p.get('tab') };
  } catch { return { section: null, tab: null }; }
}

// ==================== API ====================
async function apiFetch(path, options = {}) {
  const res = await fetch('/api' + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (res.status === 401) {
    window.location.href = '/';
    throw new Error('UNAUTHENTICATED');
  }
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || ('HTTP_' + res.status));
    err.body = body;
    throw err;
  }
  return body;
}

async function apiUpload(path, file, extraFields = {}) {
  const form = new FormData();
  form.append('file', file);
  Object.entries(extraFields).forEach(([k, v]) => { if (v != null) form.append(k, v); });
  const res = await fetch('/api' + path, { method: 'POST', credentials: 'include', body: form });
  if (res.status === 401) { window.location.href = '/'; throw new Error('UNAUTHENTICATED'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || ('HTTP_' + res.status)); err.body = body; throw err; }
  return body;
}

const displayName = person => [person.given_name, person.surname].filter(Boolean).join(' ') || '';
const yearOf = dateStr => { const m = String(dateStr || '').match(/(\d{4})/); return m ? m[1] : null; };
const initialsOf = name => (name || '?').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);

function computeGenerations(people, relationships) {
  const childrenOf = new Map();
  const parentsOf = new Map();
  relationships.filter(r => r.relation_type === 'parent').forEach(r => {
    if (!childrenOf.has(r.from_person_id)) childrenOf.set(r.from_person_id, []);
    childrenOf.get(r.from_person_id).push(r.to_person_id);
    if (!parentsOf.has(r.to_person_id)) parentsOf.set(r.to_person_id, []);
    parentsOf.get(r.to_person_id).push(r.from_person_id);
  });
  const generation = new Map();
  const roots = people.filter(p => !parentsOf.has(p.id));
  const queue = roots.map(p => p.id);
  roots.forEach(p => generation.set(p.id, 0));
  let i = 0;
  while (i < queue.length) {
    const id = queue[i++];
    const gen = generation.get(id);
    (childrenOf.get(id) || []).forEach(childId => {
      if (!generation.has(childId) || generation.get(childId) < gen + 1) {
        generation.set(childId, gen + 1);
        queue.push(childId);
      }
    });
  }
  people.forEach(p => { if (!generation.has(p.id)) generation.set(p.id, 0); });
  return generation;
}

function computeSpouseMap(relationships) {
  const map = new Map();
  relationships.filter(r => r.relation_type === 'spouse').forEach(r => {
    if (!map.has(r.from_person_id)) map.set(r.from_person_id, new Set());
    if (!map.has(r.to_person_id)) map.set(r.to_person_id, new Set());
    map.get(r.from_person_id).add(r.to_person_id);
    map.get(r.to_person_id).add(r.from_person_id);
  });
  return map;
}

// Разбивает ряд поколения на кластеры супругов, чтобы визуально сблизить пары
// и оставить обычный интервал между разными семьями. Кластер собирается по связям,
// а не по соседству в массиве: муж и жена окажутся рядом независимо от порядка
// добавления и от числа людей в поколении.
function buildSpouseClusters(list, spouseMap) {
  const clusters = [];
  const used = new Set();
  const byId = new Map(list.map(p => [p.id, p]));
  list.forEach(p => {
    if (used.has(p.id)) return;
    // Обход в ширину по супружеским связям: подхватывает и повторные браки,
    // чтобы блок семьи не разрывался.
    const cluster = [];
    const queue = [p.id];
    used.add(p.id);
    while (queue.length) {
      const cur = byId.get(queue.shift());
      if (!cur) continue;
      cluster.push(cur);
      (spouseMap.get(cur.id) || new Set()).forEach(sid => {
        if (used.has(sid) || !byId.has(sid)) return;
        used.add(sid);
        queue.push(sid);
      });
    }
    clusters.push(cluster);
  });
  return clusters;
}

// Группирует людей внутри поколения так, чтобы супруги оказались рядом друг с другом.
function groupSpouses(list, spouseMap) {
  const result = [];
  const used = new Set();
  list.forEach(p => {
    if (used.has(p.id)) return;
    result.push(p);
    used.add(p.id);
    const spouses = spouseMap.get(p.id);
    if (spouses) {
      spouses.forEach(sid => {
        if (used.has(sid)) return;
        const sp = list.find(x => x.id === sid);
        if (sp) { result.push(sp); used.add(sid); }
      });
    }
  });
  return result;
}

// Полный список связей конкретного человека (для панели профиля).
function relationsOf(personId, relationships, people) {
  const byId = new Map(people.map(p => [p.id, p]));
  const parents = [], children = [], spouses = [], siblings = [];
  relationships.forEach(r => {
    if (r.relation_type === 'parent') {
      if (r.to_person_id === personId && byId.has(r.from_person_id)) parents.push({ relId: r.id, person: byId.get(r.from_person_id) });
      if (r.from_person_id === personId && byId.has(r.to_person_id)) children.push({ relId: r.id, person: byId.get(r.to_person_id) });
    } else if (r.relation_type === 'spouse') {
      if (r.from_person_id === personId && byId.has(r.to_person_id)) spouses.push({ relId: r.id, person: byId.get(r.to_person_id), marriageDate: r.marriage_date, marriagePlace: r.marriage_place, status: r.status });
      if (r.to_person_id === personId && byId.has(r.from_person_id)) spouses.push({ relId: r.id, person: byId.get(r.from_person_id), marriageDate: r.marriage_date, marriagePlace: r.marriage_place, status: r.status });
    } else if (r.relation_type === 'sibling') {
      if (r.from_person_id === personId && byId.has(r.to_person_id)) siblings.push({ relId: r.id, person: byId.get(r.to_person_id) });
      if (r.to_person_id === personId && byId.has(r.from_person_id)) siblings.push({ relId: r.id, person: byId.get(r.from_person_id) });
    }
  });
  return { parents, children, spouses, siblings };
}

// otherId становится <kind>-ом для anchorId (kind: parent | child | spouse | sibling)
async function linkRelation(treeId, anchorId, otherId, kind) {
  let fromPersonId, toPersonId, relationType;
  if (kind === 'parent') { fromPersonId = otherId; toPersonId = anchorId; relationType = 'parent'; }
  else if (kind === 'child') { fromPersonId = anchorId; toPersonId = otherId; relationType = 'parent'; }
  else if (kind === 'spouse') { fromPersonId = anchorId; toPersonId = otherId; relationType = 'spouse'; }
  else { fromPersonId = anchorId; toPersonId = otherId; relationType = 'sibling'; }
  return apiFetch('/trees/' + treeId + '/relationships', { method: 'POST', body: JSON.stringify({ fromPersonId, toPersonId, relationType }) });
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

function PageTitle({ eyebrow, title, description, action }) { return <div className="page-title"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>; }
function Button({ children, secondary, onClick, disabled }) { return <button className={secondary ? 'button secondary' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>; }
function EmptyState({ icon: Icon, title, text, action }) { return <div className="empty-state-large"><Icon size={48}/><h3>{title}</h3><p>{text}</p>{action}</div>; }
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
        {active === 'timeline'  && <TimelineView treeId={currentTreeId} people={people}/>}
        {active === 'family-map' && <MapView treeId={currentTreeId}/>}
        {active === 'persons'   && <PersonsView people={filteredPeople} search={query} setSearch={setQuery} onAdd={() => setShowAdd(true)} treeId={currentTreeId} onChanged={() => loadTreeData(currentTreeId)}/>}
        {active === 'photos'    && <PhotosView treeId={currentTreeId} people={people}/>}
        {active === 'import'    && <ImportGedcomView treeId={currentTreeId} onImported={() => loadTreeData(currentTreeId)}/>}
        {active === 'backup'    && <BackupView treeId={currentTreeId} tree={currentTree} peopleCount={people.length} documentsHint={people.length === 0}/>}
        {active === 'manage'    && <ManageView tree={currentTree} onChanged={loadTrees} onDelete={() => deleteTree(currentTreeId)}/>}
        {active === 'sources'   && <SourcesView treeId={currentTreeId} people={people}/>}
        {active === 'history'   && <MennoniteHistoryPage/>}
        {active === 'archive'   && <ArchiveCatalogView user={user} initialQuery={archiveQuery}/>}
        {active === 'dna'       && <DnaView treeId={currentTreeId} people={people} initialTab={route.section === 'dna' ? route.tab : null} onNavigate={(section, personId) => { setActive(section); if (personId) setSelectedPersonId(personId); }}/>}
        {active === 'messages'  && <MessagesView user={user}/>}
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
        {active === 'ydna'          && <YDnaView treeId={currentTreeId}/>}
        {active === 'access'    && <MembersView treeId={currentTreeId}/>}
        {active === 'activity'  && <ActivityView treeId={currentTreeId}/>}
        {active === 'profile'   && <ProfileView user={user} plan={plan}/>}
        {active === 'privacy'   && <PrivacyView tree={currentTree} user={user} onChanged={loadTrees}/>}
        {active === 'cabinet'   && <CabinetView user={user} plan={plan} tree={currentTree} treeId={currentTreeId} onTreeChanged={loadTrees} onLogout={onLogout}/>}
      </div>
      <SiteFooter/>
    </main>
    {showAdd && <AddPersonModal treeId={currentTreeId} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); loadTreeData(currentTreeId); }}/>}
    {colonySuggestFor && <SuggestSettlementModal motherColonyId={colonySuggestFor.id} motherColonyName={colonySuggestFor.name}
      onClose={() => setColonySuggestFor(null)}/>}
  </div>;
}

/**
 * Страница «Кабинет» (решение владельца 12.09.2026).
 *
 * Наверху — переключатель Пользователь/Админ; второй режим виден только тому,
 * кого сервер пустит в панель (user.isAdmin считается тем же правилом, что
 * requireAdmin на сервере). При входе всегда режим «Пользователь».
 *
 * Режим «Пользователь»: вкладки с личными разделами — те же экраны, что
 * раньше открывались из списка под аватаром, — и кнопка выхода.
 * Режим «Админ»: на той же странице панель администрирования целиком
 * (компонент AdminApp с собственным меню); её тема — светлая, это её стиль.
 */
const CABINET_TABS = ['profile', 'privacy', 'messages', 'access', 'activity'];

function CabinetView({ user, plan, tree, treeId, onTreeChanged, onLogout }) {
  const { t } = useLang();
  const [mode, setMode] = useState('user');
  const [tab, setTab] = useState('profile');
  const isAdmin = Boolean(user && (user.isAdmin || user.role === 'admin'));

  return <div className="cabinet-view">
    <div className="cabinet-head">
      {isAdmin
        ? <div className="cabinet-switch" role="tablist" aria-label={t('nav-cabinet')}>
            <button type="button" role="tab" aria-selected={mode === 'user'}
              className={mode === 'user' ? 'active' : ''} onClick={() => setMode('user')}>{t('cabinet-mode-user')}</button>
            <button type="button" role="tab" aria-selected={mode === 'admin'}
              className={mode === 'admin' ? 'active' : ''} onClick={() => setMode('admin')}>{t('cabinet-mode-admin')}</button>
          </div>
        : <span/>}
      {mode === 'user' && <button type="button" className="text-button" onClick={onLogout}><LogOut size={16}/> {t('logout')}</button>}
    </div>

    {mode === 'user' && <>
      <div className="dna-tabs cabinet-tabs" role="tablist">
        {CABINET_TABS.map(id => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            className={tab === id ? 'dna-tab active' : 'dna-tab'}
            onClick={() => setTab(id)}>{t('um-' + id)}</button>
        ))}
      </div>
      {tab === 'profile'  && <ProfileView user={user} plan={plan}/>}
      {tab === 'privacy'  && <PrivacyView tree={tree} user={user} onChanged={onTreeChanged}/>}
      {tab === 'messages' && <MessagesView user={user}/>}
      {tab === 'access'   && <MembersView treeId={treeId}/>}
      {tab === 'activity' && <ActivityView treeId={treeId}/>}
    </>}

    {mode === 'admin' && <div className="cabinet-admin-embed"><AdminApp/></div>}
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
        <div className="panel-head"><div><span className="eyebrow">{t('ov-visualization')}</span><h2>{t('ov-family-tree')}</h2></div><a className="text-button" href="/" style={{ textDecoration: 'none' }}>{t('ov-open-tree')}</a></div>
        {people.length === 0
          ? <EmptyState icon={GitBranch} title={t('e-tree')} text={t('et-first')} action={<Button onClick={onAdd}><Plus size={17}/> {t('b-add-person')}</Button>}/>
          : <div className="mini-tree-list">{people.slice(0, 6).map(p => <div key={p.id} className="tree-node node-parent"><span className="avatar portrait">{initialsOf(displayName(p) || t('o-noname'))}</span><small>{displayName(p) || t('o-noname')}</small></div>)}</div>
        }
      </section>
    </div>
  </>;
}
function Stat({ icon: Icon, value, label, tone }) { return <div className="stat-card"><span className={'stat-icon ' + tone}><Icon size={19}/></span><div><strong>{value}</strong><span>{label}</span></div></div>; }

const RELATION_ICON = { parent: UserPlus, spouse: Heart, child: Baby, sibling: Users };

// Единый источник правды по гендерным типам добавления родственника —
// используется и «призраками» на карточке, и контекстным меню, и клавиатурой.
const UI_KINDS = [
  { kind: 'father',   relationType: 'parent',  sex: 'male',   labelKey: 'addrel-father',   ctxKey: 'ctx-add-father',   icon: UserPlus, group: 'top' },
  { kind: 'mother',   relationType: 'parent',  sex: 'female', labelKey: 'addrel-mother',   ctxKey: 'ctx-add-mother',   icon: UserPlus, group: 'top' },
  { kind: 'son',      relationType: 'child',   sex: 'male',   labelKey: 'addrel-son',      ctxKey: 'ctx-add-son',      icon: Baby, group: 'bottom' },
  { kind: 'daughter', relationType: 'child',   sex: 'female', labelKey: 'addrel-daughter', ctxKey: 'ctx-add-daughter', icon: Baby, group: 'bottom' },
  { kind: 'brother',  relationType: 'sibling', sex: 'male',   labelKey: 'addrel-brother',  ctxKey: 'ctx-add-brother',  icon: Users, group: 'left' },
  { kind: 'sister',   relationType: 'sibling', sex: 'female', labelKey: 'addrel-sister',   ctxKey: 'ctx-add-sister',   icon: Users, group: 'left' },
  { kind: 'spouse',   relationType: 'spouse',  sex: null,     labelKey: 'addrel-spouse',   ctxKey: 'ctx-add-spouse',   icon: Heart, group: 'right' },
];
const UI_KIND_MAP = Object.fromEntries(UI_KINDS.map(d => [d.kind, d]));
const GHOST_GROUP_ORDER = ['top', 'bottom', 'left', 'right'];
const REL_LIST_KEY = { parent: 'parents', child: 'children', sibling: 'siblings', spouse: 'spouses' };

function uiKindFilledCount(rel, def) {
  const list = rel[REL_LIST_KEY[def.relationType]];
  return def.sex ? list.filter(x => x.person.sex === def.sex).length : list.length;
}
function firstOpenUiKind(rel, kinds) {
  return kinds.find(k => uiKindFilledCount(rel, UI_KIND_MAP[k]) === 0) || kinds[0];
}
// Пол новой карточки по умолчанию: из самого типа связи (отец→муж и т.д.),
// а для супруга — противоположный полу выбранного человека (если он указан).
function defaultSexForKind(kind, anchor) {
  const def = UI_KIND_MAP[kind];
  if (def.sex) return def.sex;
  if (anchor && anchor.sex === 'male') return 'female';
  if (anchor && anchor.sex === 'female') return 'male';
  return '';
}

function MyTreeView({ people, relationships, loading, onAdd, selectedPersonId, setSelectedPersonId, treeId, onChanged, onSearchArchive }) {
  const { t } = useLang();
  const [scale, setScale] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [contextMenu, setContextMenu] = useState(null); // {x,y,personId}
  const [relativeFlow, setRelativeFlow] = useState(null); // {anchorId, kind}
  const [relationPicker, setRelationPicker] = useState(null); // {sourceId, targetId}
  const [editingPersonId, setEditingPersonId] = useState(null);
  const [avatarCropper, setAvatarCropper] = useState(null); // {personId, documentId, initial:{offsetX,offsetY,scale}}
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [toast, setToast] = useState(null); // {text, kind}
  // Кто из людей древа имеет загруженный/заведённый ДНК-тест — для значка на карточке.
  const [dnaPersonIds, setDnaPersonIds] = useState(() => new Set());

  useEffect(() => {
    if (!treeId) return;
    let cancelled = false;
    apiFetch('/trees/' + treeId + '/dna/profiles')
      .then(body => { if (!cancelled) setDnaPersonIds(new Set((body.profiles || []).map(pr => pr.person_id).filter(Boolean))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [treeId, people]);

  const [draggingId, setDraggingId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const photoTargetRef = useRef(null);
  const photoInputRef = useRef(null);
  const cardRefs = useRef(new Map());
  const canvasRef = useRef(null);
  const dragPanRef = useRef(null);
  const toastTimerRef = useRef(null);

  const generations = useMemo(() => computeGenerations(people, relationships), [people, relationships]);
  const spouseMap = useMemo(() => computeSpouseMap(relationships), [relationships]);
  const byGeneration = useMemo(() => {
    const map = new Map();
    people.forEach(p => {
      const g = generations.has(p.id) ? generations.get(p.id) : 0;
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(p);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([gen, list]) => [gen, groupSpouses(list, spouseMap)]);
  }, [people, generations, spouseMap]);
  const flatRows = useMemo(() => byGeneration.map(([, list]) => list), [byGeneration]);
  const selectedRelCounts = useMemo(
    () => selectedPersonId ? relationsOf(selectedPersonId, relationships, people) : null,
    [selectedPersonId, relationships, people]
  );

  function showToast(text, kind) {
    setToast({ text, kind: kind || 'hint' });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), kind === 'success' ? 1400 : 900);
  }

  function scrollCardIntoView(id) {
    requestAnimationFrame(() => {
      const el = cardRefs.current.get(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    });
  }

  function findPosition(id) {
    for (let row = 0; row < flatRows.length; row++) {
      const col = flatRows[row].findIndex(p => p.id === id);
      if (col !== -1) return { row, col };
    }
    return null;
  }

  function moveSelection(key) {
    if (!selectedPersonId) {
      const first = flatRows[0] && flatRows[0][0];
      if (first) { setSelectedPersonId(first.id); scrollCardIntoView(first.id); }
      return;
    }
    const pos = findPosition(selectedPersonId);
    if (!pos) return;
    let { row, col } = pos;
    if (key === 'ArrowLeft') col = Math.max(0, col - 1);
    else if (key === 'ArrowRight') col = Math.min((flatRows[row] || []).length - 1, col + 1);
    else if (key === 'ArrowUp') row = Math.max(0, row - 1);
    else if (key === 'ArrowDown') row = Math.min(flatRows.length - 1, row + 1);
    const targetRow = flatRows[row] || [];
    if (!targetRow.length) return;
    const person = targetRow[Math.min(col, targetRow.length - 1)];
    if (person) { setSelectedPersonId(person.id); scrollCardIntoView(person.id); }
  }

  function centerOnSelected() {
    if (!selectedPersonId) return;
    setPan({ x: 0, y: 0 });
    scrollCardIntoView(selectedPersonId);
    showToast(t('hint-center'));
  }

  function goHome() {
    const home = people.find(p => (generations.get(p.id) || 0) === 0) || people[0];
    if (!home) return;
    setSelectedPersonId(home.id);
    setPan({ x: 0, y: 0 });
    setScale(100);
    scrollCardIntoView(home.id);
    showToast(t('hint-home'));
  }

  function zoomBy(delta) { setScale(s => Math.max(40, Math.min(250, s + delta))); }
  function resetView() { setScale(100); setPan({ x: 0, y: 0 }); }

  async function handleDeletePerson(id) {
    if (!window.confirm(t('c-person'))) return;
    await apiFetch('/trees/' + treeId + '/people/' + id, { method: 'DELETE' });
    if (selectedPersonId === id) setSelectedPersonId(null);
    if (editingPersonId === id) setEditingPersonId(null);
    setContextMenu(null);
    onChanged();
    showToast(t('hint-deleted'), 'success');
  }

  function startRelativeFlow(anchorId, kind) { setContextMenu(null); setRelativeFlow({ anchorId, kind }); }

  async function handleDuplicate(id) {
    const person = people.find(p => p.id === id);
    if (!person) return;
    const created = await apiFetch('/trees/' + treeId + '/people', {
      method: 'POST',
      body: JSON.stringify({ givenName: person.given_name || '?', surname: person.surname || undefined, birthDate: person.birth_date || undefined, birthPlace: person.birth_place || undefined })
    });
    onChanged();
    showToast(t('hint-duplicated'), 'success');
    setRelationPicker({ sourceId: created.person.id, targetId: id });
  }

  function triggerPhotoUpload(personId) {
    setContextMenu(null);
    photoTargetRef.current = personId;
    if (photoInputRef.current) photoInputRef.current.click();
  }
  async function handlePhotoChosen(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || !photoTargetRef.current) return;
    const personId = photoTargetRef.current;
    try {
      const body = await apiUpload('/trees/' + treeId + '/documents', file, { personId });
      setAvatarCropper({ personId, documentId: body.document.id, initial: { offsetX: 50, offsetY: 50, scale: 100 } });
    } catch (e2) {
      showToast(t('x-error') + ((e2.body && e2.body.error) || e2.message));
    }
  }
  function openAvatarCropper(personId) {
    const p = people.find(pp => pp.id === personId);
    if (!p || !p.avatar_document_id) return;
    setAvatarCropper({ personId, documentId: p.avatar_document_id, initial: { offsetX: p.avatar_offset_x || 50, offsetY: p.avatar_offset_y || 50, scale: p.avatar_scale || 100 } });
  }

  function handleSearchArchive(person) {
    setContextMenu(null);
    onSearchArchive(displayName(person) || '');
  }

  // ---- клавиатура ----
  useEffect(() => {
    function isTypingTarget(el) {
      return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    }
    function onKeyDown(e) {
      if (isTypingTarget(e.target)) return;
      if (e.key === 'Escape') {
        if (contextMenu) return setContextMenu(null);
        if (relationPicker) return setRelationPicker(null);
        if (relativeFlow) return setRelativeFlow(null);
        if (editingPersonId) return setEditingPersonId(null);
        if (cheatSheetOpen) return setCheatSheetOpen(false);
        return setSelectedPersonId(null);
      }
      if (selectedPersonId && selectedRelCounts) {
        if (/^[pP]$/.test(e.key)) return startRelativeFlow(selectedPersonId, firstOpenUiKind(selectedRelCounts, ['father', 'mother']));
        if (/^[sS]$/.test(e.key)) return startRelativeFlow(selectedPersonId, 'spouse');
        if (/^[cC]$/.test(e.key)) return startRelativeFlow(selectedPersonId, firstOpenUiKind(selectedRelCounts, ['son', 'daughter']));
        if (/^[bB]$/.test(e.key)) return startRelativeFlow(selectedPersonId, firstOpenUiKind(selectedRelCounts, ['brother', 'sister']));
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoomBy(10); return showToast(t('hint-zoom-in')); }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); zoomBy(-10); return showToast(t('hint-zoom-out')); }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); resetView(); return showToast(t('hint-zoom-reset')); }
      if ((e.ctrlKey || e.metaKey) && /^[dD]$/.test(e.key) && selectedPersonId) { e.preventDefault(); return handleDuplicate(selectedPersonId); }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); return moveSelection(e.key); }
      if (e.key === 'Enter' && selectedPersonId) return setEditingPersonId(selectedPersonId);
      if (e.key === ' ' && selectedPersonId) { e.preventDefault(); return centerOnSelected(); }
      if (e.key === 'Home') { e.preventDefault(); return goHome(); }
      if (/^[eE]$/.test(e.key) && selectedPersonId) return setEditingPersonId(selectedPersonId);
      if (e.key === 'F2' && selectedPersonId) return setEditingPersonId(selectedPersonId);
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPersonId) return handleDeletePerson(selectedPersonId);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPersonId, selectedRelCounts, contextMenu, relationPicker, relativeFlow, editingPersonId, cheatSheetOpen, flatRows]); // eslint-disable-line

  // ---- колесо мыши: масштаб ----
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    function onWheel(e) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 8 : -8); }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- закрытие контекстного меню по клику вне ----
  useEffect(() => {
    if (!contextMenu) return;
    function onClick() { setContextMenu(null); }
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [contextMenu]);

  function onCanvasMouseDown(e) {
    if (e.button !== 0) return;
    if (e.target.closest('.tree-person')) return;
    dragPanRef.current = { startX: e.clientX, startY: e.clientY, startPanX: pan.x, startPanY: pan.y, moved: false };
    setPanning(true);
    window.addEventListener('mousemove', onCanvasMouseMove);
    window.addEventListener('mouseup', onCanvasMouseUp);
  }
  function onCanvasMouseMove(e) {
    if (!dragPanRef.current) return;
    const dx = e.clientX - dragPanRef.current.startX;
    const dy = e.clientY - dragPanRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragPanRef.current.moved = true;
    setPan({ x: dragPanRef.current.startPanX + dx, y: dragPanRef.current.startPanY + dy });
  }
  function onCanvasMouseUp() {
    // Клик по пустому фону (без перетаскивания) снимает выделение — не нужно попадать именно по карточке.
    const wasPlainClick = dragPanRef.current && !dragPanRef.current.moved;
    dragPanRef.current = null;
    setPanning(false);
    window.removeEventListener('mousemove', onCanvasMouseMove);
    window.removeEventListener('mouseup', onCanvasMouseUp);
    if (wasPlainClick) setSelectedPersonId(null);
  }
  function onCanvasDoubleClick(e) {
    if (e.target.closest('.tree-person')) return;
    resetView();
    showToast(t('hint-zoom-reset'));
  }

  return <>
    <PageTitle eyebrow={t('p-mytree')} title={t('h-tree')} description={t('d-tree')} action={<Button onClick={onAdd}><Plus size={17}/> {t('s-add')}</Button>}/>
    <div className="tree-toolbar">
      <button className="tool icon-only" title={t('b-cheatsheet')} onClick={() => setCheatSheetOpen(true)}><Keyboard size={15}/></button>
      <span className="toolbar-spacer"/>
      <button className="tool icon-only" title={t('hk-zoom-out')} onClick={() => zoomBy(-10)}><ZoomOut size={15}/></button>
      <span>{scale}%</span>
      <button className="tool icon-only" title={t('hk-zoom-in')} onClick={() => zoomBy(10)}><ZoomIn size={15}/></button>
      <button className="tool icon-only" title={t('hk-zoom-reset')} onClick={resetView}><Move size={15}/></button>
    </div>
    <section className={'panel large-tree' + (panning ? ' panning' : '')} ref={canvasRef} onMouseDown={onCanvasMouseDown} onDoubleClick={onCanvasDoubleClick}>
      {loading ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       people.length === 0 ? <EmptyState icon={GitBranch} title={t('e-tree')} text={t('et-tree')} action={<Button onClick={onAdd}><Plus size={17}/> {t('b-add-person')}</Button>}/> :
       <div className={'tree-pan-zoom' + (panning ? ' no-transition' : '')} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale / 100})` }}>
        <div className="detailed-tree">
          {selectedPersonId && <div className="tree-focus-dim"/>}
          {byGeneration.map(([gen, list], i) => (
            <React.Fragment key={gen}>
              {i > 0 && <div className="tree-connection" />}
              <div className="gen-row">
                {buildSpouseClusters(list, spouseMap).map((cluster, ci) => (
                  <div className="spouse-cluster" key={ci}>
                    {cluster.map((p, pi) => (
                      <React.Fragment key={p.id}>
                        <TreePersonCard
                          person={p}
                          treeId={treeId}
                          hasDna={dnaPersonIds.has(p.id)}
                          selected={selectedPersonId === p.id}
                          dragging={draggingId === p.id}
                          dragOver={dragOverId === p.id}
                          registerRef={el => { if (el) cardRefs.current.set(p.id, el); else cardRefs.current.delete(p.id); }}
                          onClick={() => setSelectedPersonId(selectedPersonId === p.id ? null : p.id)}
                          onDoubleClick={() => setEditingPersonId(p.id)}
                          onContextMenu={e => { e.preventDefault(); setSelectedPersonId(p.id); setContextMenu({ x: e.clientX, y: e.clientY, personId: p.id }); }}
                          onEdit={() => setEditingPersonId(p.id)}
                          onGhostClick={kind => startRelativeFlow(p.id, kind)}
                          ghostCounts={selectedPersonId === p.id ? selectedRelCounts : null}
                          onDelete={() => handleDeletePerson(p.id)}
                          onDragStartPerson={() => setDraggingId(p.id)}
                          onDragEndPerson={() => setDraggingId(null)}
                          onDragOverPerson={() => setDragOverId(p.id)}
                          onDragLeavePerson={() => setDragOverId(cur => cur === p.id ? null : cur)}
                          onDropPerson={sourceId => { setDragOverId(null); if (sourceId && sourceId !== p.id) setRelationPicker({ sourceId, targetId: p.id }); }}
                        />
                        {pi < cluster.length - 1 && <span className="spouse-link" aria-hidden="true"/>}
                      </React.Fragment>
                    ))}
                  </div>
                ))}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
      }
    </section>
    <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handlePhotoChosen}/>

    {contextMenu && (
      <TreeContextMenu
        x={contextMenu.x} y={contextMenu.y}
        person={people.find(p => p.id === contextMenu.personId)}
        relCounts={relationsOf(contextMenu.personId, relationships, people)}
        onEdit={() => setEditingPersonId(contextMenu.personId)}
        onAddKind={kind => startRelativeFlow(contextMenu.personId, kind)}
        onDelete={() => handleDeletePerson(contextMenu.personId)}
        onPhoto={() => triggerPhotoUpload(contextMenu.personId)}
        onSearchArchive={() => handleSearchArchive(people.find(p => p.id === contextMenu.personId))}
      />
    )}

    {relativeFlow && (
      <RelativePersonModal
        treeId={treeId}
        anchor={people.find(p => p.id === relativeFlow.anchorId)}
        kind={relativeFlow.kind}
        onClose={() => setRelativeFlow(null)}
        onCreated={() => { setRelativeFlow(null); onChanged(); showToast(t('hint-linked'), 'success'); }}
      />
    )}

    {relationPicker && (
      <RelationPickerModal
        treeId={treeId}
        source={people.find(p => p.id === relationPicker.sourceId)}
        target={people.find(p => p.id === relationPicker.targetId)}
        onClose={() => setRelationPicker(null)}
        onLinked={() => { setRelationPicker(null); onChanged(); showToast(t('hint-linked'), 'success'); }}
      />
    )}

    {editingPersonId && (
      <EditPersonModal
        treeId={treeId}
        person={people.find(p => p.id === editingPersonId)}
        people={people}
        relationships={relationships}
        onClose={() => setEditingPersonId(null)}
        onSaved={() => { onChanged(); showToast(t('hint-saved'), 'success'); }}
        onChanged={onChanged}
        onDelete={() => handleDeletePerson(editingPersonId)}
        onAddPhoto={() => triggerPhotoUpload(editingPersonId)}
        onCropPhoto={() => openAvatarCropper(editingPersonId)}
        onSelectPerson={id => { setEditingPersonId(null); setSelectedPersonId(id); scrollCardIntoView(id); }}
        showToast={showToast}
      />
    )}

    {avatarCropper && (
      <AvatarCropperModal
        treeId={treeId}
        documentId={avatarCropper.documentId}
        initial={avatarCropper.initial}
        onClose={() => setAvatarCropper(null)}
        onSaved={async (offsetX, offsetY, scale) => {
          await apiFetch('/trees/' + treeId + '/people/' + avatarCropper.personId + '/avatar', {
            method: 'PATCH',
            body: JSON.stringify({ documentId: avatarCropper.documentId, offsetX, offsetY, scale })
          });
          setAvatarCropper(null);
          onChanged();
          showToast(t('hint-photo-added'), 'success');
        }}
      />
    )}

    {cheatSheetOpen && <CheatSheetModal onClose={() => setCheatSheetOpen(false)}/>}

    {toast && <div className={'hotkey-toast' + (toast.kind === 'success' ? ' success' : '')}>{toast.kind === 'success' && <Check size={13}/>}<span>{toast.text}</span></div>}
  </>;
}

// В кружок карточки идёт миниатюра, а не оригинал: дерево масштабируется
// CSS-преобразованием, и полноразмерный снимок при этом всё равно мылится,
// а при уменьшении даёт зернистость. Оригинал остаётся для просмотра документа.
function avatarPhotoUrl(treeId, person) {
  return person && person.avatar_document_id
    ? '/api/trees/' + treeId + '/documents/' + person.avatar_document_id + '/thumbnail'
    : null;
}
// Полноразмерный файл — только там, где фотография открывается целиком.
function avatarFullUrl(treeId, person) {
  return person && person.avatar_document_id
    ? '/api/trees/' + treeId + '/documents/' + person.avatar_document_id + '/file'
    : null;
}
function PersonAvatar({ treeId, person, className }) {
  const url = avatarPhotoUrl(treeId, person);
  if (!url) return <div className={className + ' avatar-silhouette'}><User size={className.includes('large') ? 30 : 22}/></div>;
  // <img> вместо фона: браузер пересчитывает растр изображения при
  // масштабировании полотна, фон же растягивается уже отрисованным слоем.
  //
  // Картинка лежит внутри круга-обёртки с обрезкой, а увеличение применяется
  // к ней самой. Если масштабировать сам <img>, вместе с фотографией
  // растянулся бы и круг.
  const imageStyle = {
    objectPosition: (person.avatar_offset_x || 50) + '% ' + (person.avatar_offset_y || 50) + '%',
    transform: 'scale(' + ((person.avatar_scale || 100) / 100) + ')'
  };
  return (
    <div className={className + ' avatar-photo'}>
      <img src={url} style={imageStyle} alt="" loading="lazy" draggable={false}/>
    </div>
  );
}

function TreePersonCard({ person, treeId, hasDna, selected, dragging, dragOver, registerRef, onClick, onDoubleClick, onContextMenu, onEdit, onGhostClick, ghostCounts, onDelete, onDragStartPerson, onDragEndPerson, onDragOverPerson, onDragLeavePerson, onDropPerson }) {
  const { t } = useLang();
  const name = displayName(person) || t('o-noname');
  const years = [person.birth_date, person.death_date].filter(Boolean).join(' – ');
  return <button
    ref={registerRef}
    className={'tree-person ' + (selected ? 'selected ' : '') + (dragging ? 'dragging ' : '') + (dragOver ? 'drag-over ' : '')}
    onClick={onClick}
    onDoubleClick={onDoubleClick}
    onContextMenu={onContextMenu}
    draggable
    onDragStart={e => { e.dataTransfer.setData('text/plain', person.id); onDragStartPerson(); }}
    onDragEnd={onDragEndPerson}
    onDragOver={e => { e.preventDefault(); onDragOverPerson(); }}
    onDragLeave={onDragLeavePerson}
    onDrop={e => { e.preventDefault(); onDropPerson(e.dataTransfer.getData('text/plain')); }}
  >
    <div className="tree-person-actions" onClick={e => e.stopPropagation()}>
      <button type="button" className="tpa-btn" title={t('b-edit')} onClick={onEdit}><Pencil size={12}/></button>
      <button type="button" className="tpa-btn danger" title={t('ctx-delete')} onClick={onDelete}><Trash2 size={12}/></button>
    </div>
    {hasDna && <span className="tree-person-dna" title={t('dna-badge')}><Dna size={12}/></span>}
    <PersonAvatar treeId={treeId} person={person} className="person-avatar"/>
    <strong>{name.split(' ')[0]}</strong>
    {years && <em>{years}</em>}
    {ghostCounts && GHOST_GROUP_ORDER.map(group => {
      const defs = UI_KINDS.filter(def => def.group === group && uiKindFilledCount(ghostCounts, def) === 0);
      if (!defs.length) return null;
      return <div key={group} className={'tree-ghost-group tree-ghost-group-' + group} onClick={e => e.stopPropagation()}>
        {defs.map(def => (
          <button type="button" key={def.kind} className="tree-ghost-btn" onClick={() => onGhostClick(def.kind)} title={t(def.labelKey)}>
            <span className="tree-ghost-icon"><def.icon size={16}/></span>
            <span className="tree-ghost-text">{t(def.labelKey)}</span>
          </button>
        ))}
      </div>;
    })}
  </button>;
}

function TreeContextMenu({ x, y, person, relCounts, onEdit, onAddKind, onDelete, onPhoto, onSearchArchive }) {
  const { t } = useLang();
  if (!person) return null;
  const maxLeft = typeof window !== 'undefined' ? Math.min(x, window.innerWidth - 240) : x;
  const maxTop = typeof window !== 'undefined' ? Math.min(y, window.innerHeight - 400) : y;
  return <div className="tree-context-menu" style={{ left: maxLeft, top: maxTop }} onMouseDown={e => e.stopPropagation()}>
    <button className="tcm-item" onClick={onEdit}><Pencil size={14}/> {t('ctx-edit')}</button>
    <div className="tcm-sep"/>
    {UI_KINDS.filter(def => uiKindFilledCount(relCounts, def) === 0).map(def => (
      <button key={def.kind} className="tcm-item" onClick={() => onAddKind(def.kind)}><def.icon size={14}/> {t(def.ctxKey)}</button>
    ))}
    <div className="tcm-sep"/>
    <button className="tcm-item" onClick={onPhoto}><Image size={14}/> {t('ctx-photo')}</button>
    <button className="tcm-item" onClick={onSearchArchive}><Search size={14}/> {t('ctx-search-archive')}</button>
    <div className="tcm-sep"/>
    <button className="tcm-item" disabled><Mail size={14}/> {t('ctx-invite')}<b className="new-badge">{t('soon')}</b></button>
    <button className="tcm-item" disabled><Archive size={14}/> {t('ctx-archive-records')}<b className="new-badge">{t('soon')}</b></button>
    <button className="tcm-item" disabled><Layers size={14}/> {t('ctx-matches')}<b className="new-badge">{t('soon')}</b></button>
    <div className="tcm-sep"/>
    <button className="tcm-item" onClick={onDelete} style={{ color: '#c65f5f' }}><Trash2 size={14}/> {t('ctx-delete')}</button>
  </div>;
}

function RelativePersonModal({ treeId, anchor, kind, onClose, onCreated }) {
  const { t } = useLang();
  const def = UI_KIND_MAP[kind];
  const [givenName, setGivenName] = useState('');
  const [surname, setSurname] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthDatePrecision, setBirthDatePrecision] = useState('exact');
  const [birthPlace, setBirthPlace] = useState('');
  const [livingStatus, setLivingStatus] = useState('living');
  const [deathDate, setDeathDate] = useState('');
  const [deathPlace, setDeathPlace] = useState('');
  const [sex, setSex] = useState(() => defaultSexForKind(kind, anchor));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!anchor || !def) return null;

  async function submit() {
    setError('');
    if (!givenName.trim()) { setError(t('v-name')); return; }
    setBusy(true);
    try {
      const created = await apiFetch('/trees/' + treeId + '/people', {
        method: 'POST',
        body: JSON.stringify({
          givenName: givenName.trim(), surname: surname.trim() || undefined, sex: sex || undefined,
          birthDate: birthDate.trim() || undefined, birthDatePrecision, birthPlace: birthPlace.trim() || undefined,
          livingStatus,
          deathDate: livingStatus === 'deceased' ? deathDate.trim() || undefined : undefined,
          deathPlace: livingStatus === 'deceased' ? deathPlace.trim() || undefined : undefined
        })
      });
      await linkRelation(treeId, anchor.id, created.person.id, def.relationType);
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ width: 'min(600px,100%)' }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t(def.labelKey)}</span>
      <h2>{t('addrel-title')} {displayName(anchor) || t('o-noname')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <div className="form-grid">
        <label>{t('f-firstname')}<input autoFocus value={givenName} onChange={e => setGivenName(e.target.value)} placeholder={t('ph-ivan')}/></label>
        <label>{t('f-lastname')}<input value={surname} onChange={e => setSurname(e.target.value)} placeholder={t('ph-martens')}/></label>
      </div>
      <label>{t('f-sex')}
        <div className="sex-toggle">
          <button type="button" className={sex === 'male' ? 'sex-btn active' : 'sex-btn'} onClick={() => setSex('male')}>{t('sex-male')}</button>
          <button type="button" className={sex === 'female' ? 'sex-btn active' : 'sex-btn'} onClick={() => setSex('female')}>{t('sex-female')}</button>
        </div>
      </label>
      <label>{t('f-birthdate')}
        <div className="date-with-precision">
          <input value={birthDate} onChange={e => setBirthDate(e.target.value)} placeholder="1890"/>
          <select value={birthDatePrecision} onChange={e => setBirthDatePrecision(e.target.value)}>
            <option value="exact">{t('date-exact')}</option>
            <option value="approx">{t('date-approx')}</option>
          </select>
        </div>
      </label>
      <label>{t('f-birthplace')}<input value={birthPlace} onChange={e => setBirthPlace(e.target.value)} placeholder={t('ph-city')}/></label>
      <label>{t('living-status')}
        <div className="sex-toggle">
          <button type="button" className={livingStatus === 'living' ? 'sex-btn active' : 'sex-btn'} onClick={() => setLivingStatus('living')}>{t('living-alive')}</button>
          <button type="button" className={livingStatus === 'deceased' ? 'sex-btn active' : 'sex-btn'} onClick={() => setLivingStatus('deceased')}>{t('living-deceased')}</button>
        </div>
      </label>
      {livingStatus === 'deceased' && (
        <div className="form-grid">
          <label>{t('f-deathdate')}<input value={deathDate} onChange={e => setDeathDate(e.target.value)} placeholder="1960"/></label>
          <label>{t('f-deathplace')}<input value={deathPlace} onChange={e => setDeathPlace(e.target.value)} placeholder={t('ph-city')}/></label>
        </div>
      )}
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-create-profile')}</Button></div>
    </div>
  </div>;
}

function RelationPickerModal({ treeId, source, target, onClose, onLinked }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!source || !target) return null;
  const choices = [
    ['parent', t('relpick-parent')],
    ['spouse', t('relpick-spouse')],
    ['child', t('relpick-child')],
    ['sibling', t('relpick-sibling')],
  ];
  async function choose(kind) {
    setBusy(true); setError('');
    try {
      await linkRelation(treeId, target.id, source.id, kind);
      onLinked();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
      setBusy(false);
    }
  }
  return <div className="addrel-popup" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="addrel-box">
      <h4>{t('relpick-title')}: {displayName(source) || t('o-noname')} — {displayName(target) || t('o-noname')}</h4>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <div style={{ display: 'grid', gap: 8 }}>
        {choices.map(([kind, label]) => {
          const Icon = RELATION_ICON[kind];
          return <button key={kind} className="addrel-choice" style={{ flexDirection: 'row', justifyContent: 'flex-start' }} disabled={busy} onClick={() => choose(kind)}>
            <Icon size={16}/><span>{(displayName(source) || t('o-noname')) + ' ' + label + ' ' + (displayName(target) || t('o-noname'))}</span>
          </button>;
        })}
      </div>
    </div>
  </div>;
}

function EditPersonModal({ treeId, person, people, relationships, onClose, onSaved, onChanged, onDelete, onAddPhoto, onCropPhoto, onSelectPerson, showToast }) {
  const { t } = useLang();
  const [givenName, setGivenName] = useState(person ? person.given_name || '' : '');
  const [surname, setSurname] = useState(person ? person.surname || '' : '');
  const [sex, setSex] = useState(person ? person.sex || '' : '');
  const [livingStatus, setLivingStatus] = useState(person ? (person.living_status === 'deceased' || person.death_date ? 'deceased' : 'living') : 'living');
  const [birthDate, setBirthDate] = useState(person ? person.birth_date || '' : '');
  const [birthDatePrecision, setBirthDatePrecision] = useState(person ? person.birth_date_precision || 'exact' : 'exact');
  const [birthPlace, setBirthPlace] = useState(person ? person.birth_place || '' : '');
  const [deathDate, setDeathDate] = useState(person ? person.death_date || '' : '');
  const [deathPlace, setDeathPlace] = useState(person ? person.death_place || '' : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rel = useMemo(() => person ? relationsOf(person.id, relationships, people) : null, [person, relationships, people]);
  if (!person) return null;

  async function submit() {
    setError('');
    if (!givenName.trim()) { setError(t('v-name')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/people/' + person.id, {
        method: 'PATCH',
        body: JSON.stringify({
          givenName: givenName.trim(), surname: surname.trim(), sex: sex || null, livingStatus,
          birthDate: birthDate.trim(), birthDatePrecision, birthPlace: birthPlace.trim(),
          deathDate: livingStatus === 'deceased' ? deathDate.trim() : '',
          deathPlace: livingStatus === 'deceased' ? deathPlace.trim() : ''
        })
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  async function unlink(relId) {
    if (!window.confirm(t('c-relationship'))) return;
    await apiFetch('/trees/' + treeId + '/relationships/' + relId, { method: 'DELETE' });
    onChanged();
    showToast(t('hint-unlinked'), 'success');
  }

  function Group({ title, items }) {
    if (!items.length) return null;
    return <div className="relations-section">
      <h4>{title}</h4>
      {items.map(({ relId, person: rp }) => (
        <div className="relation-chip" key={relId}>
          <span className="avatar small">{initialsOf(displayName(rp) || t('o-noname'))}</span>
          <button type="button" style={{ background: 'transparent', border: 0, color: '#31546c', cursor: 'pointer', fontSize: 12, textAlign: 'left' }} onClick={() => onSelectPerson(rp.id)}>{displayName(rp) || t('o-noname')}</button>
          <button type="button" title={t('b-unlink')} onClick={() => unlink(relId)}><X size={13}/></button>
        </div>
      ))}
    </div>;
  }

  function SpouseGroup({ items }) {
    if (!items.length) return null;
    return <div className="relations-section">
      <h4>{t('rel-spouses')}</h4>
      {items.map(item => (
        <SpouseChipRow key={item.relId} treeId={treeId} item={item} onSelectPerson={onSelectPerson} onUnlink={() => unlink(item.relId)} onChanged={onChanged} showToast={showToast}/>
      ))}
    </div>;
  }

  const hasAnyRelation = rel && (rel.parents.length || rel.children.length || rel.spouses.length || rel.siblings.length);

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ width: 'min(600px,100%)', maxHeight: '90vh', overflowY: 'auto' }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('p-mytree')}</span>
      <h2>{t('edit-person-title')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <div className="edit-flyout-avatar-row">
        <PersonAvatar treeId={treeId} person={person} className="person-avatar large"/>
        <div className="edit-flyout-avatar-actions">
          <button type="button" className="detail-btn" onClick={onAddPhoto}><Image size={13}/> {t('b-add-photo')}</button>
          {person.avatar_document_id && <button type="button" className="detail-btn" onClick={onCropPhoto}><Scissors size={13}/> {t('b-crop-photo')}</button>}
        </div>
      </div>
      <div className="form-grid">
        <label>{t('f-firstname')}<input autoFocus value={givenName} onChange={e => setGivenName(e.target.value)} placeholder={t('ph-ivan')}/></label>
        <label>{t('f-lastname')}<input value={surname} onChange={e => setSurname(e.target.value)} placeholder={t('ph-martens')}/></label>
      </div>
      <label>{t('f-sex')}
        <div className="sex-toggle">
          <button type="button" className={sex === 'male' ? 'sex-btn active' : 'sex-btn'} onClick={() => setSex('male')}>{t('sex-male')}</button>
          <button type="button" className={sex === 'female' ? 'sex-btn active' : 'sex-btn'} onClick={() => setSex('female')}>{t('sex-female')}</button>
        </div>
      </label>
      <div className="form-grid">
        <label>{t('f-birthdate')}
          <div className="date-with-precision">
            <input value={birthDate} onChange={e => setBirthDate(e.target.value)} placeholder="1890"/>
            <select value={birthDatePrecision} onChange={e => setBirthDatePrecision(e.target.value)}>
              <option value="exact">{t('date-exact')}</option>
              <option value="approx">{t('date-approx')}</option>
            </select>
          </div>
        </label>
        <label>{t('f-birthplace')}<input value={birthPlace} onChange={e => setBirthPlace(e.target.value)} placeholder={t('ph-city')}/></label>
      </div>
      <label>{t('living-status')}
        <div className="sex-toggle">
          <button type="button" className={livingStatus === 'living' ? 'sex-btn active' : 'sex-btn'} onClick={() => setLivingStatus('living')}>{t('living-alive')}</button>
          <button type="button" className={livingStatus === 'deceased' ? 'sex-btn active' : 'sex-btn'} onClick={() => setLivingStatus('deceased')}>{t('living-deceased')}</button>
        </div>
      </label>
      {livingStatus === 'deceased' && (
        <div className="form-grid">
          <label>{t('f-deathdate')}<input value={deathDate} onChange={e => setDeathDate(e.target.value)} placeholder="1960"/></label>
          <label>{t('f-deathplace')}<input value={deathPlace} onChange={e => setDeathPlace(e.target.value)} placeholder={t('ph-city')}/></label>
        </div>
      )}
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('hint-saved')}</Button></div>

      {hasAnyRelation ? <>
        <Group title={t('rel-parents')} items={rel.parents}/>
        <SpouseGroup items={rel.spouses}/>
        <Group title={t('rel-children')} items={rel.children}/>
        <Group title={t('rel-siblings')} items={rel.siblings}/>
      </> : <p style={{ color: 'var(--text-muted, #8c9ca4)', fontSize: 11, margin: '14px 0 4px' }}>{t('rel-none')}</p>}
      <div className="detail-actions-row" style={{ marginTop: 14 }}>
        <button className="detail-btn secondary" onClick={onDelete}><Trash2 size={13}/> {t('b-delete2')}</button>
      </div>
    </div>
  </div>;
}

function SpouseChipRow({ treeId, item, onSelectPerson, onUnlink, onChanged, showToast }) {
  const { t } = useLang();
  const [marriageDate, setMarriageDate] = useState(item.marriageDate || '');
  const [marriagePlace, setMarriagePlace] = useState(item.marriagePlace || '');
  const [status, setStatus] = useState(item.status || '');

  async function saveField(patch) {
    try {
      await apiFetch('/trees/' + treeId + '/relationships/' + item.relId, { method: 'PATCH', body: JSON.stringify(patch) });
      onChanged();
    } catch (e) {
      showToast(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }

  return <div className="spouse-chip">
    <div className="relation-chip">
      <span className="avatar small">{initialsOf(displayName(item.person) || t('o-noname'))}</span>
      <button type="button" style={{ background: 'transparent', border: 0, color: '#31546c', cursor: 'pointer', fontSize: 12, textAlign: 'left' }} onClick={() => onSelectPerson(item.person.id)}>{displayName(item.person) || t('o-noname')}</button>
      <button type="button" title={t('b-unlink')} onClick={onUnlink}><X size={13}/></button>
    </div>
    <div className="spouse-marriage-fields">
      <input placeholder={t('marriage-date')} value={marriageDate} onChange={e => setMarriageDate(e.target.value)} onBlur={() => saveField({ marriageDate })}/>
      <input placeholder={t('marriage-place')} value={marriagePlace} onChange={e => setMarriagePlace(e.target.value)} onBlur={() => saveField({ marriagePlace })}/>
      <select value={status} onChange={e => { setStatus(e.target.value); saveField({ status: e.target.value || null }); }}>
        <option value="">{t('marriage-status-none')}</option>
        <option value="married">{t('marriage-status-married')}</option>
        <option value="divorced">{t('marriage-status-divorced')}</option>
        <option value="widowed">{t('marriage-status-widowed')}</option>
      </select>
    </div>
  </div>;
}

function AvatarCropperModal({ treeId, documentId, initial, onClose, onSaved }) {
  const { t } = useLang();
  const [offsetX, setOffsetX] = useState(initial.offsetX);
  const [offsetY, setOffsetY] = useState(initial.offsetY);
  const [scale, setScale] = useState(initial.scale);
  const [busy, setBusy] = useState(false);
  const boxRef = useRef(null);
  const dragRef = useRef(null);

  function onBoxMouseDown(e) {
    dragRef.current = { startX: e.clientX, startY: e.clientY, startOX: offsetX, startOY: offsetY };
    window.addEventListener('mousemove', onBoxMouseMove);
    window.addEventListener('mouseup', onBoxMouseUp);
  }
  function onBoxMouseMove(e) {
    if (!dragRef.current || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.startX) / rect.width * 100;
    const dy = (e.clientY - dragRef.current.startY) / rect.height * 100;
    // Тянем фото за курсором: сдвигаем окно просмотра в обратную сторону.
    setOffsetX(Math.max(0, Math.min(100, dragRef.current.startOX - dx)));
    setOffsetY(Math.max(0, Math.min(100, dragRef.current.startOY - dy)));
  }
  function onBoxMouseUp() {
    dragRef.current = null;
    window.removeEventListener('mousemove', onBoxMouseMove);
    window.removeEventListener('mouseup', onBoxMouseUp);
  }
  function zoomBy(delta) { setScale(s => Math.max(100, Math.min(300, s + delta))); }

  async function save() {
    setBusy(true);
    try {
      await onSaved(offsetX, offsetY, scale);
    } finally {
      setBusy(false);
    }
  }

  const fileUrl = '/api/trees/' + treeId + '/documents/' + documentId + '/file';

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ width: 'min(380px,100%)' }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('p-mytree')}</span>
      <h2>{t('crop-title')}</h2>
      <div
        ref={boxRef}
        className="avatar-crop-box"
        onMouseDown={onBoxMouseDown}
        style={{ backgroundImage: 'url(' + fileUrl + ')', backgroundSize: scale + '%', backgroundPosition: offsetX + '% ' + offsetY + '%' }}
      />
      <div className="avatar-crop-controls">
        <button type="button" className="tool icon-only" onClick={() => zoomBy(-10)}><Minus size={15}/></button>
        <span>{scale}%</span>
        <button type="button" className="tool icon-only" onClick={() => zoomBy(10)}><ZoomIn size={15}/></button>
      </div>
      <p className="avatar-crop-hint">{t('crop-hint')}</p>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={save} disabled={busy}>{busy ? t('s-creating') : t('hint-saved')}</Button></div>
    </div>
  </div>;
}

function CheatSheetModal({ onClose }) {
  const { t } = useLang();
  const cols = [
    [t('cheatsheet-global'), [['Ctrl/⌘ + / −', t('hk-zoom-in') + ' / ' + t('hk-zoom-out')], ['Ctrl/⌘ + 0', t('hk-zoom-reset')], ['Esc', t('hk-esc')]]],
    [t('cheatsheet-nav'), [['↑ ↓ ← →', t('hk-arrows')], ['Space', t('hk-space')], ['Home', t('hk-home')]]],
    [t('cheatsheet-edit'), [['E / F2 / Enter', t('hk-e')], ['Delete', t('hk-delete')], ['Ctrl/⌘ + D', t('hk-ctrld')]]],
    [t('cheatsheet-add'), [['P S C B', t('hk-psbc')]]],
  ];
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ width: 'min(640px,100%)' }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow"><Keyboard size={13} style={{ verticalAlign: -2 }}/> {t('b-cheatsheet')}</span>
      <h2>{t('cheatsheet-title')}</h2>
      <div className="cheatsheet-grid">
        {cols.map(([title, rows]) => (
          <div className="cheatsheet-col" key={title}>
            <h5>{title}</h5>
            {rows.map(([combo, desc]) => <div className="cheatsheet-row" key={combo}><span>{desc}</span><kbd>{combo}</kbd></div>)}
          </div>
        ))}
      </div>
    </div>
  </div>;
}

function PersonsView({ people, search, setSearch, onAdd, treeId, onChanged }) {
  const { t } = useLang();
  async function handleDelete(id) {
    if (!window.confirm(t('c-person'))) return;
    await apiFetch('/trees/' + treeId + '/people/' + id, { method: 'DELETE' });
    onChanged();
  }
  return <>
    <PageTitle eyebrow={t('p-persons')} title={t('h-all-rel')} description={t('d-persons')} action={<Button onClick={onAdd}><Plus size={17}/> {t('s-add')}</Button>}/>
    <section className="panel">
      <div className="search-bar" style={{marginBottom: 20}}>
        <Search size={16}/><input placeholder={t('ph-name')} value={search} onChange={e => setSearch(e.target.value)}/>
      </div>
      {people.length === 0 ? <EmptyState icon={Users} title={t('e-nobody')} text={t('et-persons')} action={<Button onClick={onAdd}><Plus size={17}/> {t('s-add')}</Button>}/> :
      <table className="persons-table">
        <thead><tr><th>{t('f-firstname')}</th><th>{t('f-birthyear')}</th><th>{t('f-birthplace')}</th><th></th></tr></thead>
        <tbody>{people.map(p => (
          <tr key={p.id}>
            <td><strong>{displayName(p) || t('o-noname')}</strong></td>
            <td>{yearOf(p.birth_date) || '—'}</td>
            <td>{p.birth_place || '—'}</td>
            <td><button className="text-button" onClick={() => handleDelete(p.id)}><Trash2 size={14}/></button></td>
          </tr>
        ))}</tbody>
      </table>}
    </section>
  </>;
}

function MapView({ treeId }) {
  const { t } = useLang();
  const [places, setPlaces] = useState(null);
  const [error, setError] = useState('');
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    apiFetch('/trees/' + treeId + '/map')
      .then(body => setPlaces(body.places))
      .catch(e => setError(t('x-upload') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  useEffect(() => {
    if (!places || !mapContainerRef.current) return;
    if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }

    const center = places.length ? [places[0].latitude, places[0].longitude] : [51.1657, 10.4515]; // центр Германии по умолчанию
    const map = L.map(mapContainerRef.current).setView(center, places.length ? 5 : 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);

    const markers = [];
    places.forEach(place => {
      const marker = L.marker([place.latitude, place.longitude]).addTo(map);
      const eventsHtml = place.events.map(ev =>
        '<div style="margin-bottom:4px"><strong>' + (EVENT_TYPE_KEYS[ev.eventType] ? t(EVENT_TYPE_KEYS[ev.eventType]) : ev.eventType) + '</strong>' +
        (ev.date ? ' · ' + ev.date : '') + '<br/><small>' + (ev.personName || '—') + '</small></div>'
      ).join('');
      marker.bindPopup('<strong>' + place.name + '</strong><hr style="margin:6px 0"/>' + eventsHtml);
      markers.push(marker);
    });
    if (markers.length > 1) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.2));

    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, [places]);

  return <>
    <PageTitle eyebrow={t('p-map')} title={t('h-geo')} description={t('d-map')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
      {places === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>{t('b-loading')}</p> :
       places.length === 0 ? <div style={{ padding: 24 }}><EmptyState icon={MapIcon} title={t('e-map')} text={t('et-map')} /></div> :
       <div ref={mapContainerRef} style={{ height: 560, width: '100%' }}/>
      }
    </section>
    {places && places.length > 0 && <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 12 }}>{t('f-geo-note')}</p>}
  </>;
}

const EVENT_TYPES = ['birth', 'death', 'marriage', 'baptism', 'immigration', 'residence', 'occupation', 'military', 'education', 'other'];
const EVENT_TYPE_KEYS = { birth: 'ev-birth', death: 'ev-death', marriage: 'ev-marriage', baptism: 'ev-baptism', immigration: 'ev-immigration', residence: 'ev-residence', occupation: 'ev-occupation', military: 'ev-military', education: 'ev-education', other: 'ev-other' };

function TimelineView({ treeId, people }) {
  const { t } = useLang();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [filterPersonId, setFilterPersonId] = useState('');

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/events');
      setEvents(body.events);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId]);

  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-event'))) return;
    await apiFetch('/trees/' + treeId + '/events/' + id, { method: 'DELETE' });
    load();
  }

  const filtered = useMemo(() => (events || []).filter(e => !filterPersonId || e.person_id === filterPersonId), [events, filterPersonId]);

  return <>
    <PageTitle eyebrow={t('p-timeline')} title={t('h-events-feed')} description={t('d-timeline')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-event')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      <div className="form-grid timeline-filter" style={{ marginBottom: 20, maxWidth: 320 }}>
        <label>Фильтр по человеку
          <select value={filterPersonId} onChange={e => setFilterPersonId(e.target.value)}>
            <option value="">— все —</option>
            {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
          </select>
        </label>
      </div>
      {events === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       filtered.length === 0 ? <EmptyState icon={Clock} title={t('e-events')} text={t('et-events')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-event')}</Button>}/> :
       <div className="timeline-list">{filtered.map(ev => (
         <div className="timeline-item" key={ev.id}>
           <div className="timeline-dot"/>
           <div className="timeline-body">
             <span className="timeline-year">{yearOf(ev.date_original) || (ev.date_from ? String(ev.date_from).slice(0,4) : '—')}</span>
             <strong>{EVENT_TYPE_KEYS[ev.event_type] ? t(EVENT_TYPE_KEYS[ev.event_type]) : ev.event_type}</strong>
             <span className="timeline-person">{[ev.given_name, ev.surname].filter(Boolean).join(' ') || '—'}</span>
             {ev.place_name && <span className="timeline-place"><MapPin size={12}/> {ev.place_name}</span>}
             {ev.description && <p>{ev.description}</p>}
             <button className="text-button" onClick={() => handleDelete(ev.id)}><Trash2 size={13}/> {t('b-delete2')}</button>
           </div>
         </div>
       ))}</div>
      }
    </section>
    {showAdd && <AddEventModal treeId={treeId} people={people} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

function AddEventModal({ treeId, people, onClose, onCreated }) {
  const { t } = useLang();
  const [personId, setPersonId] = useState(people[0] ? people[0].id : '');
  const [eventType, setEventType] = useState('other');
  const [dateOriginal, setDateOriginal] = useState('');
  const [place, setPlace] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!personId) { setError(t('v-person')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/events', {
        method: 'POST',
        body: JSON.stringify({ personId, eventType, dateOriginal: dateOriginal.trim() || undefined, place: place.trim() || undefined, description: description.trim() || undefined })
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
      <label>Человек
        <select value={personId} onChange={e => setPersonId(e.target.value)}>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <label>Тип события
        <select value={eventType} onChange={e => setEventType(e.target.value)}>
          {EVENT_TYPES.map(et => <option key={et} value={et}>{t(EVENT_TYPE_KEYS[et])}</option>)}
        </select>
      </label>
      <div className="form-grid">
        <label>{t('f-date')}<input value={dateOriginal} onChange={e => setDateOriginal(e.target.value)} placeholder="1925 или 12.06.1925"/></label>
        <label>{t('f-place')}<input value={place} onChange={e => setPlace(e.target.value)} placeholder={t('ph-odessa-full')}/></label>
      </div>
      <label>{t('f-desc')}<textarea rows="3" value={description} onChange={e => setDescription(e.target.value)} placeholder={t('f-optional-det')}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function ImportGedcomView({ treeId, onImported }) {
  const { t } = useLang();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function handleFile(file) {
    if (!file) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const body = await apiUpload('/trees/' + treeId + '/import/gedcom', file);
      setResult(body.imported);
      onImported();
    } catch (e) {
      setError(t('x-import') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('p-import')} title={t('h-gedcom')} description={t('d-import')}/>
    <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:24}}>
      <section className="panel">
        <h3 style={{marginBottom:16}}><Upload size={18} style={{verticalAlign:'middle', marginRight:8}}/>{t('b-import')}</h3>
        <input ref={fileRef} type="file" accept=".ged,.gedx" style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])}/>
        <div className="import-area" onClick={() => fileRef.current && fileRef.current.click()} style={{ cursor: 'pointer' }}>
          <FileJson size={52}/><h3>{busy ? t('s-importing') : t('o-drop')}</h3><p>{t('b-or')}<button className="text-button-inline" type="button">{t('b-click-select')}</button></p><small>{t('b-formats')}</small>
        </div>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        {result && <div className="history-item"><span className="history-icon">✓</span><div><strong>{t('b-imported')}</strong><small>{result.people} человек · {result.relationships} связей</small></div></div>}
      </section>
      <section className="panel">
        <h3 style={{marginBottom:16}}><Download size={18} style={{verticalAlign:'middle', marginRight:8}}/>{t('b-export')}</h3>
        <p style={{color:'var(--text-muted)', marginBottom:20, fontSize:'0.9rem'}}>{t('d-export')}</p>
        <a className="button" href={'/api/trees/' + treeId + '/export/gedcom'} download style={{ textDecoration: 'none', display: 'inline-flex' }}><Download size={17}/> {t('b-dl-gedcom')}</a>
      </section>
    </div>
  </>;
}

// Значения сохраняются в БД как есть (русские) — менять их нельзя,
// иначе уже сохранённые источники перестанут совпадать. Переводится только подпись.
const SOURCE_TYPES = ['Документ', 'Архив', 'Церковная книга', 'Метрическая книга', 'Перепись', 'Медиа', 'Публикация', 'Другое'];
const SOURCE_TYPE_KEYS = { 'Документ': 'st-document', 'Архив': 'st-archive', 'Церковная книга': 'st-church', 'Метрическая книга': 'st-metric', 'Перепись': 'st-census', 'Медиа': 'st-media', 'Публикация': 'st-publication', 'Другое': 'ev-other' };

function PhotosView({ treeId, people }) {
  const { t } = useLang();
  const [documents, setDocuments] = useState(null);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [openDoc, setOpenDoc] = useState(null);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents');
      setDocuments(body.documents);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId]);

  useEffect(() => { load(); }, [load]);

  async function handleFiles(fileList) {
    setError('');
    setUploading(true);
    try {
      for (const file of fileList) {
        await apiUpload('/trees/' + treeId + '/documents', file);
      }
      await load();
    } catch (e) {
      const msgs = { UNSUPPORTED_FILE_TYPE: t('v-filetype'), FILE_TOO_LARGE: t('v-filesize') };
      setError(msgs[(e.body && e.body.error)] || (t('x-upload') + ((e.body && e.body.error) || e.message)));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('c-file'))) return;
    await apiFetch('/trees/' + treeId + '/documents/' + id, { method: 'DELETE' });
    setOpenDoc(null);
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-photos')} title={t('h-my-photos')} description={t('d-photos')} action={
      <Button onClick={() => fileRef.current && fileRef.current.click()} disabled={uploading}>
        <Upload size={17}/> {uploading ? t('s-uploading') : t('s-upload')}
      </Button>
    }/>
    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,application/pdf" multiple style={{ display: 'none' }} onChange={e => { if (e.target.files.length) handleFiles(e.target.files); e.target.value = ''; }}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {documents === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       documents.length === 0 ? <EmptyState icon={Image} title={t('e-nothing')} text={t('et-photos')} action={<Button onClick={() => fileRef.current && fileRef.current.click()}><Upload size={17}/> {t('s-upload2')}</Button>}/> :
       <div className="photo-grid">{documents.map(d => (
         <button key={d.id} className="photo-tile" onClick={() => setOpenDoc(d)}>
           {d.mime_type.startsWith('image/')
             ? <img src={'/api/trees/' + treeId + '/documents/' + d.id + '/file'} alt={d.description || d.original_name} loading="lazy"/>
             : <div className="photo-tile-pdf"><FileText size={28}/><span>PDF</span></div>
           }
           <div className="photo-tile-caption">
             <small>{d.description || d.original_name}</small>
             {d.given_name && <em>{[d.given_name, d.surname].filter(Boolean).join(' ')}</em>}
           </div>
         </button>
       ))}</div>
      }
    </section>
    {openDoc && <PhotoDetailModal treeId={treeId} doc={openDoc} people={people} onClose={() => setOpenDoc(null)} onDelete={() => handleDelete(openDoc.id)} onChanged={async d => { await load(); setOpenDoc(d); }}/>}
  </>;
}

function PhotoDetailModal({ treeId, doc, people, onClose, onDelete, onChanged }) {
  const { t } = useLang();
  const [description, setDescription] = useState(doc.description || '');
  const [takenDate, setTakenDate] = useState(doc.taken_date || '');
  const [personId, setPersonId] = useState(doc.person_id || '');
  const [saving, setSaving] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrText, setOcrText] = useState(doc.ocr_text || '');
  const [ocrError, setOcrError] = useState('');

  async function runOcr() {
    setOcrRunning(true); setOcrError('');
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents/' + doc.id + '/ocr', { method: 'POST' });
      setOcrText(body.ocrText);
    } catch (e) {
      const msgs = { OCR_ONLY_FOR_IMAGES: t('v-ocr-pdf') };
      setOcrError(msgs[(e.body && e.body.error)] || (t('x-ocr') + ((e.body && e.body.error) || e.message)));
    } finally {
      setOcrRunning(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const body = await apiFetch('/trees/' + treeId + '/documents/' + doc.id, {
        method: 'PATCH',
        body: JSON.stringify({ description, takenDate: takenDate || undefined, personId: personId || null })
      });
      onChanged(body.document);
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 560 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      {doc.mime_type.startsWith('image/')
        ? <img src={'/api/trees/' + treeId + '/documents/' + doc.id + '/file'} alt={doc.description || doc.original_name} style={{ width: '100%', borderRadius: 10, marginBottom: 16 }}/>
        : <a className="button secondary" href={'/api/trees/' + treeId + '/documents/' + doc.id + '/file'} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', display: 'inline-flex', marginBottom: 16 }}><FileText size={17}/> {t('b-open-pdf')}</a>
      }
      <label>{t('f-caption')}<input value={description} onChange={e => setDescription(e.target.value)} placeholder={t('ph-wedding')}/></label>
      <div className="form-grid">
        <label>{t('f-photodate')}<input value={takenDate} onChange={e => setTakenDate(e.target.value)} placeholder="1952"/></label>
        <label>Человек
          <select value={personId} onChange={e => setPersonId(e.target.value)}>
            <option value="">— не привязано —</option>
            {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
          </select>
        </label>
      </div>
      {doc.mime_type.startsWith('image/') && <div style={{ marginBottom: 16 }}>
        <Button secondary onClick={runOcr} disabled={ocrRunning}><Sparkles size={15}/> {ocrRunning ? t('s-ocr-running') : (ocrText ? t('s-ocr-again') : t('s-ocr'))}</Button>
        {ocrError && <div className="form-error" style={{ marginTop: 10 }}><AlertCircle size={15}/> {ocrError}</div>}
        {ocrText && <textarea readOnly rows="5" value={ocrText} style={{ width: '100%', marginTop: 10, fontSize: '0.82rem' }}/>}
      </div>}
      <div className="modal-actions">
        <button className="detail-btn secondary" onClick={onDelete}><Trash2 size={14}/> {t('b-delete2')}</button>
        <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
      </div>
    </div>
  </div>;
}

const RECORD_TYPE_KEYS = { church_book: 'st-church', family_list: 'st-family', household_list: 'st-household', census: 'st-census', other: 'ev-other' };

// ==================== ФОРУМ ====================
// Слева — семь региональных разделов, они же ось навигации. Конфессия висит
// на теме отдельным необязательным тегом и работает как фильтр поверх раздела:
// одну и ту же тему видно и «по региону», и «по вере».

const FORUM_ACCEPT = '.jpg,.jpeg,.png,.pdf,.doc,.docx';
const FORUM_MAX_FILE_BYTES = 10 * 1024 * 1024;
// Расширение проверяется и здесь, и на сервере. Клиентская проверка нужна,
// чтобы не гнать заведомо негодный файл по сети; решение принимает сервер.
const FORUM_ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx'];

function forumFileProblem(file, t) {
  const dot = file.name.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  if (!FORUM_ALLOWED_EXTENSIONS.includes(extension)) return t('forum-file-type') + file.name;
  if (file.size > FORUM_MAX_FILE_BYTES) return t('forum-file-too-large') + file.name;
  return null;
}

/**
 * Отправляет файлы к уже созданному сообщению. Своя функция, а не apiUpload:
 * там одно поле file, здесь несколько файлов одним запросом.
 */
async function uploadForumFiles(postId, files) {
  const form = new FormData();
  for (const file of files) form.append('files', file);
  const res = await fetch('/api/forum/posts/' + postId + '/attachments', {
    method: 'POST', credentials: 'include', body: form
  });
  if (res.status === 401) { window.location.href = '/'; throw new Error('UNAUTHENTICATED'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || ('HTTP_' + res.status)); err.body = body; throw err; }
  return body;
}

const forumIsImage = mimeType => typeof mimeType === 'string' && mimeType.startsWith('image/');

// Порог «горячей темы»: столько ответов должно набраться, чтобы у темы
// появился значок пламени, как в списке тем на wolgadeutsche.
const FORUM_HOT_REPLIES = 20;

const FORUM_LOCALES = { ru: 'ru-RU', de: 'de-DE', en: 'en-GB' };

/** Дата и время сообщения на языке интерфейса. */
function forumDate(value, lang) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(FORUM_LOCALES[lang] || FORUM_LOCALES.ru) + ', ' +
    date.toLocaleTimeString(FORUM_LOCALES[lang] || FORUM_LOCALES.ru, { hour: '2-digit', minute: '2-digit' });
}

/** Выбор файлов с проверкой и показом уже выбранного списка. */
function ForumFilePicker({ files, onChange, error }) {
  const { t } = useLang();
  const inputRef = useRef(null);

  function pick(event) {
    const picked = Array.from(event.target.files || []);
    onChange(files.concat(picked));
    // Сброс значения: иначе повторный выбор того же файла не вызовет change.
    if (inputRef.current) inputRef.current.value = '';
  }

  return <div className="forum-picker">
    <input ref={inputRef} type="file" multiple accept={FORUM_ACCEPT} onChange={pick} style={{ display: 'none' }}/>
    <button type="button" className="forum-attach-button" onClick={() => inputRef.current && inputRef.current.click()}>
      <Paperclip size={15}/> {t('forum-attach')}
    </button>
    <small className="forum-attach-hint">{t('forum-attach-hint')}</small>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {files.length > 0 && <ul className="forum-picked">
      {files.map((file, index) => (
        <li key={file.name + index}>
          <FileText size={14}/> <span>{file.name}</span>
          <button type="button" className="member-action" onClick={() => onChange(files.filter((_, i) => i !== index))}>
            {t('b-delete')}
          </button>
        </li>
      ))}
    </ul>}
  </div>;
}

/** Вложения одного сообщения: картинки миниатюрами, документы строками. */
function ForumAttachments({ attachments, canDelete, onDeleted }) {
  const { t } = useLang();
  if (!attachments || attachments.length === 0) return null;

  async function remove(id) {
    if (!window.confirm(t('c-attachment'))) return;
    await apiFetch('/forum/attachments/' + id, { method: 'DELETE' });
    onDeleted();
  }

  return <div className="forum-attach-list">
    {attachments.map(attachment => (
      <div className="forum-attach-item" key={attachment.id}>
        {forumIsImage(attachment.mime_type) && attachment.has_thumbnail
          ? <img src={'/api/forum/attachments/' + attachment.id + '/thumbnail'} alt={attachment.original_name}/>
          : <span className="forum-attach-icon"><FileText size={20}/></span>}
        <div className="forum-attach-meta">
          <strong>{attachment.original_name}</strong>
          <a href={'/api/forum/attachments/' + attachment.id + '/file'}>
            <Download size={13}/> {t('forum-download')}
          </a>
        </div>
        {canDelete && <button className="member-action" onClick={() => remove(attachment.id)}>{t('b-delete')}</button>}
      </div>
    ))}
  </div>;
}

function ForumView({ user, colonyTree, heading, motherColony, settlement, onColonyTreeChanged }) {
  const { t, lang } = useLang();
  const [sections, setSections] = useState(null);
  const [topics, setTopics] = useState(null);
  const [paging, setPaging] = useState({ total: 0, page: 1, pageCount: 1 });
  const [page, setPage] = useState(1);
  const [section, setSection] = useState('');
  const [confession, setConfession] = useState('');
  const [showModeration, setShowModeration] = useState(false);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [openTopicId, setOpenTopicId] = useState(null);

  const loadSections = useCallback(async () => {
    try { setSections(await apiFetch('/forum/sections')); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);

  const loadTopics = useCallback(async () => {
    const query = ['page=' + page];
    if (section) query.push('category=' + encodeURIComponent(section));
    if (confession) query.push('confession=' + encodeURIComponent(confession));
    if (settlement) query.push('settlement=' + encodeURIComponent(settlement));
    else if (motherColony) query.push('mother=' + encodeURIComponent(motherColony));
    else if (heading) query.push('heading=' + encodeURIComponent(heading));
    try {
      const body = await apiFetch('/forum/topics?' + query.join('&'));
      setTopics(body.topics);
      setPaging({ total: body.total_count, page: body.page, pageCount: body.total_pages });
    } catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [section, confession, heading, motherColony, settlement, page]);

  useEffect(() => { loadSections(); }, [loadSections]);
  useEffect(() => { loadTopics(); }, [loadTopics]);
  // Смена фильтра возвращает на первую страницу: третьей страницы
  // в только что выбранном разделе может не быть вовсе. Колония теперь
  // выбирается в шапке (App), но страница списка тем всё равно должна
  // сброситься при её смене — heading/motherColony/settlement пришли
  // пропсами и остаются в зависимостях.
  useEffect(() => { setPage(1); }, [section, confession, heading, motherColony, settlement]);

  function reload() { loadSections(); loadTopics(); }

  if (openTopicId) {
    return <ForumTopicView topicId={openTopicId} user={user}
      onBack={() => { setOpenTopicId(null); reload(); }}/>;
  }


  return <>
    <PageTitle eyebrow={t('p-community')} title={t('h-forum')} description={t('d-forum')}
      action={<div style={{ display: 'flex', gap: 10 }}>
        {user && user.role === 'admin' && <Button secondary onClick={() => setShowModeration(true)}>
          {t('colony-suggestions-pending')}
        </Button>}
        <Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-topic2')}</Button>
      </div>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <div className="forum-layout">
      <section className="panel forum-topics">
        <header className="forum-section-head">
          <span className="forum-total">{paging.total + ' ' + t('forum-topics-total')}</span>

        </header>
        {topics === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
         topics.length === 0 ? <EmptyState icon={MessageCircle} title={t('e-topics')} text={t('et-topics')}
           action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-new-topic2')}</Button>}/> :
         <><table className="persons-table forum-table">
           <thead><tr>
             <th>{t('forum-col-topic')}</th>
             <th className="forum-num">{t('forum-col-answers')}</th>
             <th className="forum-num">{t('forum-col-views')}</th>
             <th className="forum-last">{t('forum-col-last')}</th>
           </tr></thead>
           <tbody>{topics.map(topic => (
             <tr key={topic.id} className="forum-topic-row" onClick={() => setOpenTopicId(topic.id)}>
               <td>
                 <div className="forum-topic-title">
                   {topic.post_count >= FORUM_HOT_REPLIES && <Flame size={14} className="forum-hot" aria-hidden="true"/>}
                   <strong>{topic.title}</strong>
                 </div>
                 <small>{(topic.created_by_name || '—') + ' · ' + forumDate(topic.created_at, lang)}</small>
                 <div className="forum-badges">
                   <span className="forum-badge">{t(forumSectionKey(topic.category))}</span>
                   {topic.confession && <span className="forum-badge muted">
                     {t(forumConfessionKey(topic.confession))}
                   </span>}
                 </div>
               </td>
               <td className="forum-num">{topic.post_count}</td>
               <td className="forum-num">{topic.views_count}</td>
               <td className="forum-last">
                 {topic.last_activity
                   ? <><strong>{topic.last_author_name || '—'}</strong><small>{forumDate(topic.last_activity, lang)}</small></>
                   : <small>—</small>}
               </td>
             </tr>
           ))}</tbody>
         </table>
         {paging.pageCount > 1 && <nav className="forum-pager">
           <button className="forum-page" disabled={paging.page <= 1} onClick={() => setPage(paging.page - 1)}>
             <ChevronLeft size={15}/>
           </button>
           {Array.from({ length: paging.pageCount }, (_, i) => i + 1).map(number => (
             <button key={number} className={'forum-page' + (number === paging.page ? ' active' : '')}
               onClick={() => setPage(number)}>{number}</button>
           ))}
           <button className="forum-page" disabled={paging.page >= paging.pageCount} onClick={() => setPage(paging.page + 1)}>
             <ChevronRight size={15}/>
           </button>
         </nav>}</>
        }
      </section>
    </div>
    {showAdd && <AddForumTopicModal defaultSection={section} defaultConfession={confession}
      defaultSettlementId={settlement || null}
      onClose={() => setShowAdd(false)}
      onCreated={id => { setShowAdd(false); reload(); setOpenTopicId(id); }}/>}
    {showModeration && <ColonySuggestionsModeration
      onClose={() => setShowModeration(false)}
      onChanged={onColonyTreeChanged}/>}
  </>;
}

function ColonySuggestionsModeration({ onClose, onChanged }) {
  const { t } = useLang();
  const [suggestions, setSuggestions] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setSuggestions((await apiFetch('/forum/colony-suggestions')).suggestions); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function decide(id, action) {
    try {
      await apiFetch('/forum/colony-suggestions/' + id + '/' + action, { method: 'POST' });
      load();
      if (action === 'accept') onChanged();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <h2>{t('colony-suggestions-pending')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {!suggestions ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       suggestions.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>—</p> :
       <div className="members-list">{suggestions.map(s => (
         <div className="member-row" key={s.id}>
           <div>
             <strong>{[s.name_de, s.name_ru].filter(Boolean).join(' / ')}</strong>
             <small>{s.mother_colony_name} · {s.proposed_by_name || '—'}{s.founded_year ? ' · ' + s.founded_year : ''}</small>
             {s.note && <small>{s.note}</small>}
           </div>
           <div style={{ display: 'flex', gap: 8 }}>
             <button className="member-action" onClick={() => decide(s.id, 'accept')}>{t('colony-suggest-accept')}</button>
             <button className="member-action" onClick={() => decide(s.id, 'reject')}>{t('colony-suggest-reject')}</button>
           </div>
         </div>
       ))}</div>}
    </div>
  </div>;
}

function SuggestSettlementModal({ motherColonyId, motherColonyName, onClose }) {
  const { t } = useLang();
  const [nameDe, setNameDe] = useState('');
  const [nameRu, setNameRu] = useState('');
  const [year, setYear] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!nameDe.trim() && !nameRu.trim()) { setError(t('colony-suggest-need-name')); return; }
    setBusy(true);
    try {
      await apiFetch('/forum/colony-suggestions', {
        method: 'POST',
        body: JSON.stringify({
          motherColonyId,
          nameDe: nameDe.trim() || undefined,
          nameRu: nameRu.trim() || undefined,
          foundedYear: year.trim() ? Number(year.trim()) : undefined,
          note: note.trim() || undefined
        })
      });
      setSent(true);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{motherColonyName}</span>
      <h2>{t('colony-suggest-settlement')}</h2>
      {sent ? <p>{t('colony-suggest-sent')}</p> : <>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        <label>{t('colony-suggest-name-de')}<input value={nameDe} onChange={e => setNameDe(e.target.value)}/></label>
        <label>{t('colony-suggest-name-ru')}<input value={nameRu} onChange={e => setNameRu(e.target.value)}/></label>
        <label>{t('colony-suggest-year')}<input type="number" value={year} onChange={e => setYear(e.target.value)}/></label>
        <label>{t('colony-suggest-note')}<textarea rows="3" value={note} onChange={e => setNote(e.target.value)}/></label>
        <div className="modal-actions">
          <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
          <Button onClick={submit} disabled={busy}>{busy ? t('s-sending') : t('s-create')}</Button>
        </div>
      </>}
    </div>
  </div>;
}

/**
 * Выпадающее меню меню колоний: заголовок → материнская колония → село,
 * той же разметкой, что верхнее меню кабинета (.cab-menu-drop) — не отдельный
 * остров стиля. Клик по строке одновременно выбирает этот уровень фильтром
 * и раскрывает вложенный список; повторный клик по раскрытой строке
 * сворачивает список, не снимая фильтр.
 */
/**
 * Все 12 заголовков колоний — постоянно видимые пункты одной строки между
 * хлебными крошками и полем поиска (тот же паттерн cab-menu-item/cab-menu-btn/
 * cab-menu-drop, что у верхнего меню кабинета). Каждый заголовок — отдельная
 * кнопка со своим выпадающим деревом «материнская колония → село», а не общая
 * кнопка «Колонии» со всеми заголовками внутри одного списка. Открыт не более
 * одного выпадающего списка сразу: клик по другому заголовку закрывает
 * предыдущий, как в обычном горизонтальном меню.
 */
function ColonyTopNav({ tree, heading, motherColony, settlement, onSelectHeading, onSelectMother, onSelectSettlement, onSuggest }) {
  const { t } = useLang();
  const [openHeadingId, setOpenHeadingId] = useState(null);
  const [expandedMother, setExpandedMother] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!openHeadingId) return;
    function onOutside(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpenHeadingId(null); }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openHeadingId]);

  function pickHeading(h) {
    onSelectHeading(h.id);
    setOpenHeadingId(prev => prev === h.id ? null : h.id);
    setExpandedMother(null);
  }
  function pickMother(h, m) {
    onSelectMother(h.id, m.id);
    setExpandedMother(prev => prev === m.id ? null : m.id);
  }
  function pickSettlement(h, m, st) {
    onSelectSettlement(h.id, m.id, st.id);
    setOpenHeadingId(null);
  }

  return <nav className="forum-colony-topnav" ref={rootRef}>
    {(tree || []).map(h => <div key={h.id} className="cab-menu-item">
      <button type="button"
        className={'cab-menu-btn' + (openHeadingId === h.id ? ' open' : '') + (heading === h.id ? ' current' : '')}
        onClick={() => pickHeading(h)}>
        {t(colonyHeadingKey(h.id))}<ChevronRight size={11} className="cab-menu-caret"/>
      </button>
      <div className={'cab-menu-drop' + (openHeadingId === h.id ? ' open' : '')}>
        {h.motherColonies.map(m => <div key={m.id}>
          <button className={motherColony === m.id && settlement === '' ? 'current' : ''} onClick={() => pickMother(h, m)}>
            {expandedMother === m.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {m.name}
          </button>
          {expandedMother === m.id && <>
            {m.settlements.map(st => (
              <button key={st.id} style={{ paddingLeft: 26 }} className={settlement === st.id ? 'current' : ''}
                onClick={() => pickSettlement(h, m, st)}>
                {(st.name_de || st.name_ru) + (st.name_de && st.name_ru ? ' / ' + st.name_ru : '')}
                {st.status === 'needs_verification' ? ' (' + t('colony-needs-verification') + ')' : ''}
              </button>
            ))}
            <button style={{ paddingLeft: 26, color: '#d9a441' }} onClick={() => { onSuggest({ id: m.id, name: m.name }); setOpenHeadingId(null); }}>
              <Plus size={12}/> {t('colony-suggest-settlement')}
            </button>
          </>}
        </div>)}
      </div>
    </div>)}
  </nav>;
}

/**
 * Свёрнутая версия того же меню — на узких экранах, где 12 отдельных
 * пунктов не помещаются в строку, они собираются в один пункт «Колонии»
 * с тем же деревом внутри. Показывается и прячется медиа-запросом
 * (см. .forum-colony-topnav-wide/-collapsed в styles.css), а не измерением
 * ширины в JS: и надёжнее при масштабировании страницы, и не мигает при
 * изменении размера окна.
 */
function ColonyTopNavCollapsed({ tree, heading, motherColony, settlement, onSelectHeading, onSelectMother, onSelectSettlement, onSuggest }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [expandedHeading, setExpandedHeading] = useState(null);
  const [expandedMother, setExpandedMother] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const headingRow = tree && heading ? tree.find(h => h.id === heading) : null;
  const motherRow = headingRow ? headingRow.motherColonies.find(m => m.id === motherColony) : null;
  const settlementRow = motherRow ? motherRow.settlements.find(s => s.id === settlement) : null;
  let label = t('colony-menu-title');
  if (settlementRow) label = settlementRow.name_de || settlementRow.name_ru;
  else if (motherRow) label = motherRow.name;
  else if (headingRow) label = t(colonyHeadingKey(headingRow.id));

  function pickHeading(h) {
    onSelectHeading(h.id);
    setExpandedHeading(prev => prev === h.id ? null : h.id);
    setExpandedMother(null);
  }
  function pickMother(h, m) {
    onSelectMother(h.id, m.id);
    setExpandedMother(prev => prev === m.id ? null : m.id);
  }
  function pickSettlement(h, m, st) {
    onSelectSettlement(h.id, m.id, st.id);
    setOpen(false);
  }

  return <div className="cab-menu-item forum-colony-topnav-collapsed" ref={rootRef}>
    <button type="button" className={'cab-menu-btn' + (open ? ' open' : '') + (heading ? ' current' : '')}
      onClick={() => setOpen(o => !o)}>
      {label}<ChevronRight size={12} className="cab-menu-caret"/>
    </button>
    <div className={'cab-menu-drop' + (open ? ' open' : '')}>
      {(tree || []).map(h => <div key={h.id}>
        <button className={heading === h.id && motherColony === '' ? 'current' : ''} onClick={() => pickHeading(h)}>
          {expandedHeading === h.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {t(colonyHeadingKey(h.id))}
        </button>
        {expandedHeading === h.id && h.motherColonies.map(m => <div key={m.id}>
          <button style={{ paddingLeft: 26 }} className={motherColony === m.id && settlement === '' ? 'current' : ''}
            onClick={() => pickMother(h, m)}>
            {expandedMother === m.id ? <ChevronDown size={12}/> : <ChevronRight size={12}/>} {m.name}
          </button>
          {expandedMother === m.id && <>
            {m.settlements.map(st => (
              <button key={st.id} style={{ paddingLeft: 40 }} className={settlement === st.id ? 'current' : ''}
                onClick={() => pickSettlement(h, m, st)}>
                {(st.name_de || st.name_ru) + (st.name_de && st.name_ru ? ' / ' + st.name_ru : '')}
                {st.status === 'needs_verification' ? ' (' + t('colony-needs-verification') + ')' : ''}
              </button>
            ))}
            <button style={{ paddingLeft: 40, color: '#d9a441' }} onClick={() => { onSuggest({ id: m.id, name: m.name }); setOpen(false); }}>
              <Plus size={12}/> {t('colony-suggest-settlement')}
            </button>
          </>}
        </div>)}
      </div>)}
    </div>
  </div>;
}

function AddForumTopicModal({ defaultSection, defaultConfession, defaultSettlementId, onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [section, setSection] = useState(defaultSection || '');
  const [confession, setConfession] = useState(defaultConfession || '');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function changeFiles(next) {
    for (const file of next) {
      const problem = forumFileProblem(file, t);
      if (problem) { setFileError(problem); return; }
    }
    setFileError('');
    setFiles(next);
  }

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-topic')); return; }
    if (!section) { setError(t('v-section')); return; }
    setBusy(true);
    try {
      const created = await apiFetch('/forum/topics', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), category: section, confession: confession || null,
          settlementId: defaultSettlementId || null
        })
      });
      // Файлы прикладываются к сообщению, поэтому без первого сообщения
      // их прикладывать некуда: тема создаётся, файлы остаются у человека.
      if (body.trim()) {
        const post = await apiFetch('/forum/topics/' + created.topic.id + '/posts', {
          method: 'POST', body: JSON.stringify({ body: body.trim() })
        });
        if (files.length > 0) await uploadForumFiles(post.post.id, files);
      }
      onCreated(created.topic.id);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-topic')}</span>
      <h2>{t('b-new-topic')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-heading')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ph-searching')}/></label>
      <label>{t('forum-section')}
        <select className="forum-select" value={section} onChange={e => setSection(e.target.value)}>
          <option value="">{t('forum-section-pick')}</option>
          {FORUM_SECTION_IDS.map(id => (
            <option key={id} value={id}>{t(forumSectionKey(id))}</option>
          ))}
        </select>
      </label>
      <label>{t('forum-confession')}
        <select className="forum-select" value={confession} onChange={e => setConfession(e.target.value)}>
          <option value="">{t('forum-confession-none')}</option>
          {FORUM_CONFESSION_IDS.map(id => (
            <option key={id} value={id}>{t(forumConfessionKey(id))}</option>
          ))}
        </select>
      </label>
      <label>{t('f-firstmsg')}<textarea rows="4" value={body} onChange={e => setBody(e.target.value)}/></label>
      {body.trim() !== '' && <ForumFilePicker files={files} onChange={changeFiles} error={fileError}/>}
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-create')}</Button>
      </div>
    </div>
  </div>;
}

function ForumTopicView({ topicId, user, onBack }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [reply, setReply] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await apiFetch('/forum/topics/' + topicId)); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [topicId]);
  useEffect(() => { load(); }, [load]);

  function changeFiles(next) {
    for (const file of next) {
      const problem = forumFileProblem(file, t);
      if (problem) { setFileError(problem); return; }
    }
    setFileError('');
    setFiles(next);
  }

  async function submitReply() {
    if (!reply.trim()) return;
    setBusy(true);
    try {
      const created = await apiFetch('/forum/topics/' + topicId + '/posts', {
        method: 'POST', body: JSON.stringify({ body: reply.trim() })
      });
      if (files.length > 0) await uploadForumFiles(created.post.id, files);
      setReply('');
      setFiles([]);
      load();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(id) {
    if (!window.confirm(t('c-message'))) return;
    await apiFetch('/forum/posts/' + id, { method: 'DELETE' });
    load();
  }

  const canManage = post => post.author_id === (user && user.id) || (user && user.role === 'admin');

  return <>
    <button className="text-button" onClick={onBack} style={{ marginBottom: 16 }}>{t('forum-back')}</button>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {!data ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> : <>
      <PageTitle eyebrow={t('p-topic')} title={data.topic.title} description={t('o-author-p') + (data.topic.created_by_name || '—')}/>
      <div className="forum-breadcrumb">
        <span className="forum-badge">{t(forumSectionKey(data.topic.category))}</span>
        {data.topic.confession && <span className="forum-badge muted">
          {t(forumConfessionKey(data.topic.confession))}
        </span>}
      </div>
      <section className="panel">
        {data.posts.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>{t('et-replies')}</p> :
         <div className="members-list">{data.posts.map(p => (
           <div className="member-row forum-post-row" key={p.id}>
             <div>
               <strong>{p.author_name || '—'}</strong>
               <small style={{ whiteSpace: 'pre-wrap' }}>{p.body}</small>
               <ForumAttachments attachments={p.attachments} canDelete={canManage(p)} onDeleted={load}/>
             </div>
             {canManage(p) && <button className="member-action" onClick={() => deletePost(p.id)}>{t('b-delete')}</button>}
           </div>
         ))}</div>
        }
        <div style={{ marginTop: 20 }}>
          <textarea rows="3" value={reply} onChange={e => setReply(e.target.value)} placeholder={t('ph-reply')} style={{ width: '100%', marginBottom: 12 }}/>
          <ForumFilePicker files={files} onChange={changeFiles} error={fileError}/>
          <Button onClick={submitReply} disabled={busy || !reply.trim()}>{busy ? t('s-sending') : t('s-reply')}</Button>
        </div>
      </section>
    </>}
  </>;
}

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
             {ev.url && <a href={ev.url} target="_blank" rel="noreferrer" className="text-button-inline">{t('b-more')}</a>}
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
             {ex.contact_url && <a href={ex.contact_url} target="_blank" rel="noreferrer" className="text-button-inline" style={{ display: 'block' }}>{t('b-link-arrow')}</a>}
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
             {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="text-button-inline" style={{ display: 'block', marginTop: 6 }}>{t('b-open-source')}</a>}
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

function SourcesView({ treeId, people }) {
  const { t } = useLang();
  const [sources, setSources] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [openSourceId, setOpenSourceId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/sources');
      setSources(body.sources);
    } catch (e) {
      setError(t('x-upload') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId]);

  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-source'))) return;
    await apiFetch('/trees/' + treeId + '/sources/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('p-sources')} title={t('h-sources')} description={t('d-sources')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-source')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {sources === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       sources.length === 0 ? <EmptyState icon={BookOpen} title={t('e-sources')} text={t('et-sources')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-source')}</Button>}/> :
       <div className="source-grid">{sources.map(s => (
         <article className="source-card" key={s.id} style={{ cursor: 'pointer' }} onClick={() => setOpenSourceId(s.id)}>
           <div className="source-icon"><FileText size={20}/></div>
           <div>
             <span className="source-type">{s.source_type}{s.publication_date ? ' · ' + s.publication_date : ''}</span>
             <h3>{s.title}</h3>
             <span className={s.citation_count > 0 ? 'status good' : 'status warning'}>{s.citation_count > 0 ? s.citation_count + ' цитат' : t('o-nocit')}</span>
           </div>
           <button className="text-button" onClick={e => { e.stopPropagation(); handleDelete(s.id); }}><Trash2 size={14}/></button>
         </article>
       ))}</div>
      }
    </section>
    {showAdd && <AddSourceModal treeId={treeId} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
    {openSourceId && <SourceDetailModal treeId={treeId} sourceId={openSourceId} people={people} onClose={() => setOpenSourceId(null)} onChanged={load}/>}
  </>;
}

function AddSourceModal({ treeId, onClose, onCreated }) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState(SOURCE_TYPES[0]);
  const [repository, setRepository] = useState('');
  const [author, setAuthor] = useState('');
  const [publicationDate, setPublicationDate] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!title.trim()) { setError(t('v-source')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/sources', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), sourceType, repository: repository.trim() || undefined, author: author.trim() || undefined, publicationDate: publicationDate.trim() || undefined, url: url.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-source-title">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-source')}</span>
      <h2 id="add-source-title">{t('b-add-source')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-title')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ph-metric')}/></label>
      <label>{t('f-type')}<select value={sourceType} onChange={e => setSourceType(e.target.value)}>{SOURCE_TYPES.map(st => <option key={st} value={st}>{t(SOURCE_TYPE_KEYS[st] || 'ev-other')}</option>)}</select></label>
      <div className="form-grid">
        <label>{t('f-repo')}<input value={repository} onChange={e => setRepository(e.target.value)} placeholder={t('ph-gako')}/></label>
        <label>{t('f-author')}<input value={author} onChange={e => setAuthor(e.target.value)} placeholder={t('f-optional')}/></label>
      </div>
      <div className="form-grid">
        <label>{t('f-pubdate')}<input value={publicationDate} onChange={e => setPublicationDate(e.target.value)} placeholder="1880"/></label>
        <label>{t('f-url')}<input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      </div>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function SourceDetailModal({ treeId, sourceId, people, onClose, onChanged }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [showAddCitation, setShowAddCitation] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/sources/' + sourceId);
      setData(body);
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }, [treeId, sourceId]);

  useEffect(() => { load(); }, [load]);

  async function handleDeleteCitation(id) {
    if (!window.confirm(t('c-citation'))) return;
    await apiFetch('/trees/' + treeId + '/citations/' + id, { method: 'DELETE' });
    load();
    onChanged();
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 620 }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {!data ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> : <>
        <span className="eyebrow">{data.source.source_type}</span>
        <h2>{data.source.title}</h2>
        <div className="detail-row"><span>{t('f-archive-c')}</span><strong>{data.source.repository || '—'}</strong></div>
        <div className="detail-row"><span>{t('f-author-c')}</span><strong>{data.source.author || '—'}</strong></div>
        <div className="detail-row"><span>{t('f-date-c')}</span><strong>{data.source.publication_date || '—'}</strong></div>
        {data.source.url && <div className="detail-row"><span>{t('f-link-c')}</span><strong><a href={data.source.url} target="_blank" rel="noreferrer">{data.source.url}</a></strong></div>}

        <h3 style={{ marginTop: 24 }}>Цитаты ({data.citations.length})</h3>
        {data.citations.length === 0
          ? <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t('et-citations')}</p>
          : <div className="members-list">{data.citations.map(c => (
              <div key={c.id} className="member-row">
                <div>
                  <strong>{c.given_name ? [c.given_name, c.surname].filter(Boolean).join(' ') : t('o-noperson')}</strong>
                  <small>{[c.page && (t('o-page-p') + c.page), c.record_number && ('№ ' + c.record_number)].filter(Boolean).join(' · ') || c.quote || '—'}</small>
                </div>
                <button className="member-action" onClick={() => handleDeleteCitation(c.id)}>{t('b-delete')}</button>
              </div>
            ))}</div>
        }
        <Button secondary onClick={() => setShowAddCitation(true)} style={{ marginTop: 16 }}><Plus size={16}/> {t('b-add-citation')}</Button>
      </>}
    </div>
    {showAddCitation && <AddCitationModal treeId={treeId} sourceId={sourceId} people={people} onClose={() => setShowAddCitation(false)} onCreated={() => { setShowAddCitation(false); load(); onChanged(); }}/>}
  </div>;
}

function AddCitationModal({ treeId, sourceId, people, onClose, onCreated }) {
  const { t } = useLang();
  const [personId, setPersonId] = useState('');
  const [page, setPage] = useState('');
  const [recordNumber, setRecordNumber] = useState('');
  const [quote, setQuote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/sources/' + sourceId + '/citations', {
        method: 'POST',
        body: JSON.stringify({ personId: personId || undefined, page: page.trim() || undefined, recordNumber: recordNumber.trim() || undefined, quote: quote.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()} style={{ zIndex: 11 }}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-citation')}</span>
      <h2>{t('b-link-person')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>Человек (необязательно)
        <select value={personId} onChange={e => setPersonId(e.target.value)}>
          <option value="">— не привязывать —</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <div className="form-grid">
        <label>{t('f-page')}<input value={page} onChange={e => setPage(e.target.value)} placeholder="12"/></label>
        <label>{t('f-recordno')}<input value={recordNumber} onChange={e => setRecordNumber(e.target.value)} placeholder="45"/></label>
      </div>
      <label>{t('f-citation')}<textarea rows="3" value={quote} onChange={e => setQuote(e.target.value)} placeholder={t('f-exact')}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

const DNA_TABS = ['overview', 'matches', 'kits'];
const DNA_RAW_LABELS = {
  Y_READY: 'dna-raw-ready', NO_Y_DATA: 'dna-raw-no-y', Y_TOO_SPARSE: 'dna-raw-sparse',
  UNRECOGNIZED: 'dna-raw-unknown', PARSE_FAILED: 'dna-raw-failed', RAR_UNSUPPORTED: 'dna-raw-rar'
};

// Строка о загруженном сыром файле: компания, число маркеров, пригодность для расчёта.
// Доля общей ДНК считается от 7085 сМ — полной длины обеих копий аутосом.
// Та же база, что у крупных сервисов: 3536 сМ у родителя с ребёнком дают 49,9%.
const FULL_GENOME_CM = 7085;
function sharedPercent(cm) {
  if (cm == null) return '—';
  const pct = (Number(cm) / FULL_GENOME_CM) * 100;
  return (pct >= 10 ? pct.toFixed(1) : pct.toFixed(2)) + '%';
}

// Подпись степени родства: у рассчитанных совпадений приходит ключ перевода,
// у внесённых вручную — свободный текст пользователя.
function relationLabel(match, t) {
  if (match.estimated_relationship) return match.estimated_relationship;
  if (match.relationship_key) return t(match.relationship_key);
  return '—';
}

function DnaRawSummary({ profile, t }) {
  if (!profile.raw_file_document_id) return <span className="dna-raw none">{t('dna-raw-none')}</span>;
  if (!profile.raw_status) return <span className="dna-raw">{t('dna-raw-pending')}</span>;
  const cls = profile.raw_status === 'Y_READY' ? 'dna-raw ok' : 'dna-raw warn';
  const counts = profile.raw_snp_count
    ? ' · ' + profile.raw_snp_count.toLocaleString() + ' ' + t('dna-markers') +
      (profile.raw_y_called_count ? ', Y — ' + profile.raw_y_called_count.toLocaleString() : '')
    : '';
  return <span className={cls}>
    {(profile.raw_vendor || t('dna-raw-vendor-unknown')) + counts + ' · ' + t(DNA_RAW_LABELS[profile.raw_status] || 'dna-raw-failed')}
  </span>;
}


function DnaView({ treeId, people, initialTab, onNavigate }) {
  const { t } = useLang();
  const [tab, setTab] = useState(DNA_TABS.includes(initialTab) ? initialTab : 'overview');
  const [profiles, setProfiles] = useState(null);
  const [matches, setMatches] = useState([]);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [openProfile, setOpenProfile] = useState(null);
  const [editHaplo, setEditHaplo] = useState(null);
  const [addMatchFor, setAddMatchFor] = useState(null);
  const [rawFile, setRawFile] = useState(null);
  const [rawPersonId, setRawPersonId] = useState('');
  const [rawUploading, setRawUploading] = useState(false);
  const [rawError, setRawError] = useState('');
  const [matchQuery, setMatchQuery] = useState('');
  const [matchSort, setMatchSort] = useState('cm');
  const [matchRel, setMatchRel] = useState('all');
  const [matchDetail, setMatchDetail] = useState(null);

  // Профили + совпадения по каждому из них (наборов у пользователя единицы, не сотни).
  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + treeId + '/dna/profiles');
      setProfiles(body.profiles);
      const lists = await Promise.all(body.profiles.map(async pr => {
        try {
          const r = await apiFetch('/trees/' + treeId + '/dna/profiles/' + pr.id + '/matches');
          return r.matches.map(m => ({ ...m, profile: pr }));
        } catch { return []; }
      }));
      // Рассчитанное совпадение записывается с обеих сторон, чтобы его видел и
      // владелец второго теста. Когда оба набора в одном древе, обе записи попадают
      // в один список — зеркальную строку убираем, запомнив её id для удаления пары.
      // Имя Map занято иконкой из lucide-react, поэтому ключи держим в обычном объекте.
      const flat = lists.flat();
      const byKey = Object.create(null);
      const kept = [];
      for (const m of flat) {
        if (!m.is_auto || !m.matched_profile_id) { kept.push(m); continue; }
        const key = [m.profile.id, m.matched_profile_id].sort().join('|');
        if (byKey[key]) { byKey[key].mirrorId = m.id; continue; }
        byKey[key] = m;
        kept.push(m);
      }
      setMatches(kept);
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  // Включение согласия сразу ставит набор в очередь сравнения на сервере.
  async function toggleSharing(profile, enabled) {
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id, {
        method: 'PATCH', body: JSON.stringify({ shareForMatching: enabled })
      });
      await load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  async function handleDeleteProfile(id) {
    if (!window.confirm(t('c-dna'))) return;
    await apiFetch('/trees/' + treeId + '/dna/profiles/' + id, { method: 'DELETE' });
    load();
  }
  // Звёздочка и отметка «просмотрено» — как на карточке MyHeritage.
  async function toggleFavorite(m) {
    try {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, {
        method: 'PATCH', body: JSON.stringify({ isFavorite: !m.is_favorite })
      });
      load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  // Открытие совпадения снимает пометку «новое».
  async function openMatch(m) {
    setMatchDetail(m);
    if (!m.viewed_at) {
      await apiFetch('/trees/' + treeId + '/dna/matches/' + m.id, {
        method: 'PATCH', body: JSON.stringify({ viewed: true })
      }).catch(() => {});
      load();
    }
  }

  async function handleDeleteMatch(id, mirrorId) {
    if (!window.confirm(t('c-match'))) return;
    await apiFetch('/trees/' + treeId + '/dna/matches/' + id, { method: 'DELETE' });
    // Пару удаляем целиком, иначе скрытая зеркальная запись всплывёт в списке.
    if (mirrorId) await apiFetch('/trees/' + treeId + '/dna/matches/' + mirrorId, { method: 'DELETE' }).catch(() => {});
    load();
  }

  // «Сохранить» на вкладке «Обзор»: создаёт новый набор, привязывает его к выбранному
  // человеку, загружает сырой файл (zip/rar/gz/txt/csv) и очищает форму под следующий тест.
  async function saveRaw() {
    if (!rawFile) return;
    setRawError('');
    setRawUploading(true);
    try {
      const created = await apiFetch('/trees/' + treeId + '/dna/profiles', {
        method: 'POST',
        body: JSON.stringify({ testingCompany: t('dna-raw-vendor-unknown'), personId: rawPersonId || undefined })
      });
      const target = created.profile;
      const body = await apiUpload('/trees/' + treeId + '/dna/profiles/' + target.id + '/file', rawFile);
      if (body && body.report && body.report.vendor) {
        await apiFetch('/trees/' + treeId + '/dna/profiles/' + target.id, {
          method: 'PATCH', body: JSON.stringify({ testingCompany: body.report.vendor })
        }).catch(() => {});
      }
      setRawFile(null);
      setRawPersonId('');
      await load();
    } catch (e) {
      setRawError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setRawUploading(false);
    }
  }

  if (openProfile) return <DnaProfileView treeId={treeId} profile={openProfile} onBack={() => { setOpenProfile(null); load(); }}/>;

  const loading = profiles === null;
  const list = profiles || [];
  const relationKeys = [...new Set(matches.map(m => m.relationship_key).filter(Boolean))];
  const sortedMatches = matches
    .filter(m => !matchQuery || (m.matched_name || '').toLowerCase().includes(matchQuery.toLowerCase()))
    .filter(m => matchRel === 'all' || m.relationship_key === matchRel)
    .sort((a, b) => {
      if (matchSort === 'name') return (a.matched_name || '').localeCompare(b.matched_name || '');
      if (matchSort === 'segments') return (Number(b.shared_segments) || 0) - (Number(a.shared_segments) || 0);
      return (Number(b.shared_cm) || 0) - (Number(a.shared_cm) || 0);
    });

  return <>
    <PageTitle eyebrow={t('ph-dna')} title={t('h-dna')} description={t('d-dna')}
      action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-dna')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}

    <div className="dna-tabs" role="tablist">
      {DNA_TABS.map(id => (
        <button key={id} role="tab" aria-selected={tab === id}
          className={tab === id ? 'dna-tab active' : 'dna-tab'}
          onClick={() => setTab(id)}>{t('dna-tab-' + id)}</button>
      ))}
    </div>

    {!loading && tab === 'overview' && <>
    <section className="panel dna-raw-panel">
      <h3 style={{ marginBottom: 6 }}>{t('dna-raw-title')}</h3>
      <p className="dna-raw-privacy">{t('dna-raw-privacy')}</p>
      <div className="dna-raw-actions">
        <label className={rawUploading ? 'button secondary disabled' : 'button secondary'} style={{ cursor: rawUploading ? 'default' : 'pointer' }}>
          <Upload size={16}/> {t('dna-raw-choose')}
          <input type="file" accept=".zip,.rar,.gz,.txt,.csv" style={{ display: 'none' }} disabled={rawUploading}
            onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { setRawFile(f); setRawError(''); } }}/>
        </label>
        <span className="dna-raw-hint">{rawFile ? rawFile.name : t('dna-raw-nofile')}</span>
      </div>
      <label className="dna-raw-kit">
        <span>{t('dna-raw-person')}</span>
        <select value={rawPersonId} onChange={e => setRawPersonId(e.target.value)}>
          <option value="">{t('dna-raw-person-none')}</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <div className="dna-raw-actions">
        <Button onClick={saveRaw} disabled={!rawFile || rawUploading}>
          {rawUploading ? t('dna-raw-uploading') : t('s-save')}
        </Button>
      </div>
      <p className="dna-raw-formats">{t('dna-raw-formats')}</p>
      {rawError && <div className="form-error"><AlertCircle size={15}/> {rawError}</div>}
    </section>
    </>}

    {loading ? <section className="panel"><p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p></section> :
     list.length === 0 ? <section className="panel">
       <EmptyState icon={Dna} title={t('e-dna-tests')} text={t('et-dna')}
         action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-dna')}</Button>}/>
     </section> : <>

      {tab === 'overview' && <>
        <div className="dna-stats">
          <div className="dna-stat"><span>{t('dna-stat-kits')}</span><strong>{list.length}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-matches')}</span><strong>{matches.length}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-closest')}</span>
            <strong>{sortedMatches[0] && sortedMatches[0].shared_cm != null ? sortedMatches[0].shared_cm + ' ' + t('dna-cm') : '—'}</strong></div>
          <div className="dna-stat"><span>{t('dna-stat-haplo')}</span>
            <strong>{list.filter(p => p.y_haplogroup).length} / {list.length}</strong></div>
        </div>
        <section className="panel">
          <h3 style={{ marginBottom: 10 }}>{t('dna-top-matches')}</h3>
          {sortedMatches.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>{t('et-match')}</p> :
           <table className="persons-table">
             <thead><tr><th>{t('f-match-name')}</th><th>{t('f-relation')}</th><th>{t('f-shared-cm')}</th><th>{t('dna-kit')}</th></tr></thead>
             <tbody>{sortedMatches.slice(0, 5).map(m => (
               <tr key={m.id}>
                 <td><strong>{m.matched_name}</strong></td>
                 <td>{relationLabel(m, t)}</td>
                 <td>{m.shared_cm != null ? m.shared_cm + ' ' + t('dna-cm') : '—'}</td>
                 <td>{m.profile.testing_company}</td>
               </tr>
             ))}</tbody>
           </table>}
        </section>
      </>}

      {tab === 'matches' && <section className="panel">
        <div className="dna-panel-head">
          <h3>{t('dna-tab-matches')}</h3>
          <Button onClick={() => setAddMatchFor(list[0].id)}><Plus size={17}/> {t('b-add-match')}</Button>
        </div>
        {sortedMatches.length === 0 ? <EmptyState icon={Dna} title={t('e-matches')} text={t('et-match')}/> : <>
          <div className="dna-match-tools">
            <input type="search" className="dna-match-search" placeholder={t('dna-search-match')}
              value={matchQuery} onChange={e => setMatchQuery(e.target.value)}/>
            <select value={matchRel} onChange={e => setMatchRel(e.target.value)}>
              <option value="all">{t('dna-filter-all')}</option>
              {relationKeys.map(k => <option key={k} value={k}>{t(k)}</option>)}
            </select>
            <select value={matchSort} onChange={e => setMatchSort(e.target.value)}>
              <option value="cm">{t('dna-sort-cm')}</option>
              <option value="segments">{t('dna-sort-segments')}</option>
              <option value="name">{t('dna-sort-name')}</option>
            </select>
          </div>
          <p className="dna-match-count">{t('dna-found-prefix')} {sortedMatches.length}</p>
          <div className="dna-match-list">{sortedMatches.map(m => (
            <article className={m.is_new ? 'dna-match-card is-new' : 'dna-match-card'} key={m.id}>
              <div className="dna-match-side">
                <button className={m.is_favorite ? 'dna-star on' : 'dna-star'} title={t('dna-favorite')}
                  onClick={() => toggleFavorite(m)}>★</button>
                {m.avatar_document_id
                  ? <img className="dna-match-photo" alt=""
                      src={'/api/trees/' + treeId + '/documents/' + m.avatar_document_id + '/file'}/>
                  : <div className="dna-match-avatar"><User size={26}/></div>}
              </div>
              <div className="dna-match-main">
                <strong>{m.matched_name}</strong>
                {m.is_new && <span className="dna-new-badge">{t('dna-new')}</span>}
                {m.age_range && <span className="dna-match-kit">{t('dna-age-from')} {m.age_range.from} {t('dna-age-to')} {m.age_range.to}</span>}
                <span className="dna-match-kit">{m.profile.testing_company}{m.profile.kit_reference ? ' · ' + m.profile.kit_reference : ''}</span>
                {m.in_my_tree && <span className="dna-match-note">{t('dna-in-your-tree')}</span>}
                {m.matched_tree_name && !m.in_my_tree &&
                  <span className="dna-match-note">{t('tm-in-tree')} «{m.matched_tree_name}» ({m.matched_owner_name})</span>}
                {m.shared_surnames && m.shared_surnames.length > 0 &&
                  <span className="dna-match-note">{t('dna-shared-surnames')} {m.shared_surnames.join(', ')}</span>}
                {m.notes && <span className="dna-match-note">{m.notes}</span>}
              </div>
              <div className="dna-match-rel">
                <span className="dna-match-label">{t('dna-probable-rel')}</span>
                <strong>{m.relation_word_key ? t(m.relation_word_key) : relationLabel(m, t)}</strong>
                {m.relation_word_key && <span className="dna-match-kit">{relationLabel(m, t)}</span>}
              </div>
              <div className="dna-match-figures">
                <span className="dna-match-label">{t('dna-quality')}</span>
                <span>{t('dna-shared-dna')}: <strong>{sharedPercent(m.shared_cm)}</strong>{m.shared_cm != null ? ' (' + m.shared_cm + ' ' + t('dna-cm') + ')' : ''}</span>
                <span>{t('dna-shared-segments')}: <strong>{m.shared_segments != null ? m.shared_segments : '—'}</strong></span>
                <span>{t('dna-largest-segment')}: <strong>{m.largest_segment_cm != null ? m.largest_segment_cm + ' ' + t('dna-cm') : '—'}</strong></span>
              </div>
              <div className="dna-match-actions">
                <Button onClick={() => openMatch(m)}>{t('dna-open-match')}</Button>
                {m.in_my_tree && m.matched_person_id &&
                  <Button secondary onClick={() => onNavigate && onNavigate('persons', m.matched_person_id)}>{t('dna-goto-tree')}</Button>}
              </div>
              <button className="dna-match-delete" title={t('b-delete')} onClick={() => handleDeleteMatch(m.id, m.mirrorId)}><Trash2 size={15}/></button>
            </article>
          ))}</div>
        </>}
      </section>}

      {tab === 'kits' && <section className="panel">
        <div className="members-list">{list.map(p => (
          <div className="member-row" key={p.id} style={{ cursor: 'pointer' }} onClick={() => setOpenProfile(p)}>
            <div>
              <strong>{p.testing_company}{p.kit_reference ? ' · ' + p.kit_reference : ''}</strong>
              <small>{p.given_name ? [p.given_name, p.surname].filter(Boolean).join(' ') + ' · ' : ''}{p.match_count} {t('dna-matches-short')}{p.tested_at ? ' · ' + p.tested_at : ''}</small>
            </div>
            <label className="dna-share" onClick={e => e.stopPropagation()} title={t('dna-share-hint')}>
              <input type="checkbox" checked={!!p.share_for_matching}
                onChange={e => toggleSharing(p, e.target.checked)}/>
              <span>{t('dna-share')}</span>
            </label>
            {p.raw_file_document_id && (
              <a className="member-action" style={{ color: '#31546c' }} onClick={e => e.stopPropagation()}
                 href={'/api/trees/' + treeId + '/documents/' + p.raw_file_document_id + '/file'} download>{t('dna-raw-download')}</a>
            )}
            <button className="member-action" onClick={e => { e.stopPropagation(); handleDeleteProfile(p.id); }}>{t('b-delete')}</button>
          </div>
        ))}</div>
      </section>}
    </>}

    {showAdd && <AddDnaProfileModal treeId={treeId} people={people} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
    {editHaplo && <EditHaplogroupModal treeId={treeId} profile={editHaplo} onClose={() => setEditHaplo(null)} onSaved={() => { setEditHaplo(null); load(); }}/>}
    {matchDetail && <DnaMatchDetail match={matchDetail} onClose={() => setMatchDetail(null)}/>}
    {addMatchFor && <AddDnaMatchModal treeId={treeId} profileId={addMatchFor} profiles={list} onProfileChange={setAddMatchFor}
      onClose={() => setAddMatchFor(null)} onCreated={() => { setAddMatchFor(null); load(); }}/>}
  </>;
}





// Окно одного совпадения: те же цифры крупнее плюс сведения о человеке.
function DnaMatchDetail({ match, onClose }) {
  const { t } = useLang();
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" style={{ width: 'min(560px, 100%)' }}>
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('dna-tab-matches')}</span>
      <h2>{match.matched_name}</h2>
      <div className="members-list">
        <div className="member-row"><div>
          <strong>{sharedPercent(match.shared_cm)}{match.shared_cm != null ? ' · ' + match.shared_cm + ' ' + t('dna-cm') : ''}</strong>
          <small>{t('dna-shared-dna')}</small></div></div>
        <div className="member-row"><div>
          <strong>{match.shared_segments != null ? match.shared_segments : '—'}</strong>
          <small>{t('dna-shared-segments')}</small></div></div>
        <div className="member-row"><div>
          <strong>{match.largest_segment_cm != null ? match.largest_segment_cm + ' ' + t('dna-cm') : '—'}</strong>
          <small>{t('dna-largest-segment')}</small></div></div>
        <div className="member-row"><div>
          <strong>{match.relation_word_key ? t(match.relation_word_key) : relationLabel(match, t)}</strong>
          <small>{t('dna-probable-rel')}</small></div></div>
        {match.age_range && <div className="member-row"><div>
          <strong>{t('dna-age-from')} {match.age_range.from} {t('dna-age-to')} {match.age_range.to}</strong>
          <small>{t('dna-age')}</small></div></div>}
        {match.shared_surnames && match.shared_surnames.length > 0 && <div className="member-row"><div>
          <strong>{match.shared_surnames.join(', ')}</strong>
          <small>{t('dna-shared-surnames')}</small></div></div>}
        {match.matched_tree_name && <div className="member-row"><div>
          <strong>{match.matched_tree_name}</strong>
          <small>{match.in_my_tree ? t('dna-in-your-tree') : match.matched_owner_name}</small></div></div>}
      </div>
    </div>
  </div>;
}

// ==================== Y-ДНК: отцовская линия ====================

function YDnaView({ treeId }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/ydna').then(setData)
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  return <>
    <PageTitle eyebrow={t('nav-ydna')} title={t('h-ydna')} description={t('d-ydna')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {!data ? <section className="panel"><p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p></section> :
     data.profiles.length === 0 ? <section className="panel">
       <EmptyState icon={Dna} title={t('e-ydna')} text={t('et-ydna')}/>
     </section> : <>
      {data.profiles.map(p => (
        <section className="panel" key={p.id}>
          <div className="dna-panel-head">
            <div>
              <span className="eyebrow">{p.person || p.testingCompany}</span>
              <h3 style={{ margin: '6px 0 0' }}>{p.haplogroup}</h3>
            </div>
            <Button secondary onClick={() => setEditing(p)}>{t('b-edit')}</Button>
          </div>
          <div className="ydna-chain">
            {p.chain.map((step, i) => (
              <span key={step} className={i === p.chain.length - 1 ? 'ydna-step last' : 'ydna-step'}>{step}</span>
            ))}
          </div>
          {p.branchKey && <p className="ydna-branch-text">{t(p.branchKey)}</p>}
          {p.branchAgeKya && <p className="dna-match-count">{t('ydna-age')} {p.branchAgeKya} {t('ydna-kya')}</p>}
          {!p.sharing && <p className="dna-raw-hint">{t('ydna-not-shared')}</p>}
        </section>
      ))}
      <section className="panel">
        <h3>{t('ydna-matches')}</h3>
        {data.matches.length === 0
          ? <EmptyState icon={Users} title={t('e-ydna-matches')} text={t('et-ydna-matches')}/>
          : <div className="members-list">{data.matches.map((m, k) => (
              <div className="member-row" key={k}>
                <div>
                  <strong>{m.person || m.ownerName}</strong>
                  <small>{m.haplogroup} · {t('tm-in-tree')} «{m.treeName}» ({m.ownerName})</small>
                </div>
                <span className="ann-when">{m.closeness}%</span>
              </div>
            ))}</div>}
      </section>
    </>}
    {editing && <EditHaplogroupModal treeId={treeId} profile={{ id: editing.id, y_haplogroup: editing.haplogroup }}
      onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}/>}
  </>;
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

const ACTIVITY_LABELS = {
  'create:person': 'act-person-add', 'update:person': 'act-person-edit', 'delete:person': 'act-person-del',
  'create:relationship': 'act-rel-add', 'delete:relationship': 'act-rel-del',
  'invite:member': 'act-invite'
};

function ActivityView({ treeId }) {
  const { t } = useLang();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/activity')
      .then(b => setItems(b.activity))
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  return <>
    <PageTitle eyebrow={t('nav-activity')} title={t('h-activity')} description={t('d-activity')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      {items === null ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       items.length === 0 ? <EmptyState icon={Activity} title={t('e-activity')} text={t('et-activity')}/> :
       <div className="activity-list">{items.map(a => (
         <div className="activity-item" key={a.id}>
           <span className="event-dot dot-0"/>
           <div>
             <strong>{t(ACTIVITY_LABELS[a.action + ':' + a.entity_type] || 'act-other')}</strong>
             {a.summary && <p>{a.summary}</p>}
             <small>{a.user_name || '—'} · {new Date(a.created_at).toLocaleString()}</small>
           </div>
         </div>
       ))}</div>}
    </section>
  </>;
}

function MembersView({ treeId }) {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!treeId) return;
    apiFetch('/trees/' + treeId + '/members')
      .then(setData)
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);
  useEffect(() => { load(); }, [load]);

  async function invite() {
    if (!email.trim()) return;
    setError(''); setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/invitations', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
      setEmail('');
      load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
    finally { setBusy(false); }
  }

  async function revokeMember(userId) {
    await apiFetch('/trees/' + treeId + '/access/' + userId, { method: 'DELETE' });
    load();
  }
  async function revokeInvite(id) {
    await apiFetch('/trees/' + treeId + '/invitations/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <PageTitle eyebrow={t('nav-members')} title={t('h-members')} description={t('d-members')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel">
      <div className="members-invite">
        <input type="email" placeholder={t('f-invite-email')} value={email} onChange={e => setEmail(e.target.value)}/>
        <Button onClick={invite} disabled={busy}>{busy ? t('s-adding') : t('b-invite')}</Button>
      </div>
      {data && <div className="members-list" style={{ marginTop: 18 }}>
        <div className="member-row">
          <div><strong>{data.owner && data.owner.name}</strong><small>{data.owner && data.owner.email} · {t('role-owner')}</small></div>
        </div>
        {data.members.map(m => (
          <div className="member-row" key={m.user_id}>
            <div><strong>{m.name}</strong><small>{m.email} · {t('role-viewer')}</small></div>
            <button className="member-action" onClick={() => revokeMember(m.user_id)}>{t('b-revoke')}</button>
          </div>
        ))}
        {data.invitations.map(i => (
          <div className="member-row" key={i.id}>
            <div><strong>{i.email}</strong><small>{t('invite-pending')}</small></div>
            <button className="member-action" onClick={() => revokeInvite(i.id)}>{t('b-cancel-invite')}</button>
          </div>
        ))}
      </div>}
    </section>
  </>;
}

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

function MessagesView({ user }) {
  const { t } = useLang();
  const [tab, setTab] = useState('inbox');
  const [inbox, setInbox] = useState([]);
  const [sent, setSent] = useState([]);
  const [compose, setCompose] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const a = await apiFetch('/messages');
      setInbox(a.messages);
      const b = await apiFetch('/messages/sent');
      setSent(b.messages);
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function markRead(id) {
    await apiFetch('/messages/' + id + '/read', { method: 'PATCH' }).catch(() => {});
    load();
  }

  const list = tab === 'inbox' ? inbox : sent;
  return <>
    <PageTitle eyebrow={t('nav-messages')} title={t('h-messages')} description={t('d-messages')}
      action={<Button onClick={() => setCompose(true)}><Plus size={17}/> {t('b-new-message')}</Button>}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <div className="dna-tabs" role="tablist">
      <button role="tab" className={tab === 'inbox' ? 'dna-tab active' : 'dna-tab'} onClick={() => setTab('inbox')}>{t('msg-inbox')}</button>
      <button role="tab" className={tab === 'sent' ? 'dna-tab active' : 'dna-tab'} onClick={() => setTab('sent')}>{t('msg-sent')}</button>
    </div>
    <section className="panel">
      {list.length === 0 ? <EmptyState icon={MessageCircle} title={t('e-messages')} text={t('et-messages')}/> :
       <div className="members-list">{list.map(m => (
         <div className="member-row" key={m.id} onClick={() => tab === 'inbox' && !m.read_at && markRead(m.id)}
           style={{ cursor: tab === 'inbox' && !m.read_at ? 'pointer' : 'default' }}>
           <div>
             <strong>{m.title}{tab === 'inbox' && !m.read_at ? ' •' : ''}</strong>
             <small>{tab === 'inbox' ? (m.sender_name || t('msg-system')) : m.recipient_name} · {new Date(m.created_at).toLocaleString()}</small>
             {m.body && <p style={{ margin: '7px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{m.body}</p>}
           </div>
         </div>
       ))}</div>}
    </section>
    {compose && <ComposeMessageModal onClose={() => setCompose(false)} onSent={() => { setCompose(false); load(); }}/>}
  </>;
}

function ComposeMessageModal({ onClose, onSent }) {
  const { t } = useLang();
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!email.trim() || !title.trim() || !body.trim()) { setError(t('v-required')); return; }
    setBusy(true);
    try {
      await apiFetch('/messages', { method: 'POST', body: JSON.stringify({ email: email.trim(), title: title.trim(), body: body.trim() }) });
      onSent();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
    finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <h2>{t('b-new-message')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-invite-email')}<input autoFocus type="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
      <label>{t('f-msg-title')}<input value={title} onChange={e => setTitle(e.target.value)}/></label>
      <label>{t('f-msg-body')}<textarea rows="5" value={body} onChange={e => setBody(e.target.value)}/></label>
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('b-send')}</Button>
      </div>
    </div>
  </div>;
}

function EditHaplogroupModal({ treeId, profile, onClose, onSaved }) {
  const { t } = useLang();
  const [value, setValue] = useState(profile.y_haplogroup || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id, {
        method: 'PATCH',
        body: JSON.stringify({ yHaplogroup: value.trim() })
      });
      onSaved();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{profile.testing_company}</span>
      <h2>{t('dna-haplogroup')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('dna-haplogroup')}
        <input autoFocus value={value} onChange={e => setValue(e.target.value)} placeholder="R1a-M458"/>
      </label>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{t('dna-haplo-hint')}</p>
      <div className="modal-actions">
        <Button secondary onClick={onClose}>{t('b-cancel')}</Button>
        <Button onClick={submit} disabled={busy}>{busy ? t('s-saving') : t('s-save')}</Button>
      </div>
    </div>
  </div>;
}

function AddDnaProfileModal({ treeId, people, onClose, onCreated }) {
  const { t } = useLang();
  const [testingCompany, setTestingCompany] = useState('');
  const [kitReference, setKitReference] = useState('');
  const [testedAt, setTestedAt] = useState('');
  const [personId, setPersonId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!testingCompany.trim()) { setError(t('v-company')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles', {
        method: 'POST',
        body: JSON.stringify({ testingCompany: testingCompany.trim(), kitReference: kitReference.trim() || undefined, testedAt: testedAt || undefined, personId: personId || undefined, notes: notes.trim() || undefined })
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
      <span className="eyebrow">{t('nf-test')}</span>
      <h2>{t('b-add-dna')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-company')}<input autoFocus value={testingCompany} onChange={e => setTestingCompany(e.target.value)} placeholder="23andMe, MyHeritage, FamilyTreeDNA…"/></label>
      <div className="form-grid">
        <label>{t('f-kit')}<input value={kitReference} onChange={e => setKitReference(e.target.value)}/></label>
        <label>{t('f-test-date')}<input type="date" value={testedAt} onChange={e => setTestedAt(e.target.value)}/></label>
      </div>
      <label>Чей это тест
        <select value={personId} onChange={e => setPersonId(e.target.value)}>
          <option value="">— не привязано —</option>
          {people.map(p => <option key={p.id} value={p.id}>{displayName(p) || t('o-noname')}</option>)}
        </select>
      </label>
      <label>{t('f-note')}<textarea rows="3" value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
}

function DnaProfileView({ treeId, profile, onBack }) {
  const { t } = useLang();
  const [matches, setMatches] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState('');
  const [rawFileDocId, setRawFileDocId] = useState(profile.raw_file_document_id || null);
  const [raw, setRaw] = useState(profile);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  async function handleFileChange(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const body = await apiUpload('/trees/' + treeId + '/dna/profiles/' + profile.id + '/file', file);
      setRawFileDocId(body.documentId);
      if (body.report) setRaw(r => ({ ...r, raw_file_document_id: body.documentId, raw_status: body.report.status,
        raw_vendor: body.report.vendor, raw_snp_count: body.report.totalSnps, raw_y_snp_count: body.report.ySnps,
        raw_y_called_count: body.report.yCalled }));
    } catch (err) {
      setError(t('x-upload') + ((err.body && err.body.error) || err.message));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  const load = useCallback(async () => {
    try { const body = await apiFetch('/trees/' + treeId + '/dna/profiles/' + profile.id + '/matches'); setMatches(body.matches); }
    catch (e) { setError(t('x-upload') + ((e.body && e.body.error) || e.message)); }
  }, [treeId, profile.id]);
  useEffect(() => { load(); }, [load]);

  async function handleDelete(id) {
    if (!window.confirm(t('c-match'))) return;
    await apiFetch('/trees/' + treeId + '/dna/matches/' + id, { method: 'DELETE' });
    load();
  }

  return <>
    <button className="text-button" onClick={onBack} style={{ marginBottom: 16 }}>← Назад к тестам</button>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <PageTitle eyebrow={t('p-dna')} title={profile.testing_company} description={profile.kit_reference ? t('o-kit-p') + profile.kit_reference : t('o-matches-found')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('b-add-match')}</Button>}/>
    <section className="panel" style={{ marginBottom: 16 }}>
      <h3 style={{ marginBottom: 10 }}>{t('dna-raw-file')}</h3>
      <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleFileChange}/>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {rawFileDocId && (
          <a className="button secondary" style={{ textDecoration: 'none' }}
             href={'/api/trees/' + treeId + '/documents/' + rawFileDocId + '/file'} download>
            <Download size={15}/> Скачать файл
          </a>
        )}
        <Button secondary onClick={() => fileInputRef.current && fileInputRef.current.click()} disabled={uploading}>
          {uploading ? t('s-adding') : (rawFileDocId ? 'Заменить файл' : 'Загрузить файл теста')}
        </Button>
      </div>
      <p style={{ marginTop: 12 }}><DnaRawSummary profile={{ ...raw, raw_file_document_id: rawFileDocId }} t={t}/></p>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: 10 }}>{t('dna-raw-hint')}</p>
    </section>
    <section className="panel">
      {matches === null ? <p style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{t('b-loading')}</p> :
       matches.length === 0 ? <EmptyState icon={Dna} title={t('e-matches')} text={t('et-match')} action={<Button onClick={() => setShowAdd(true)}><Plus size={17}/> {t('s-add')}</Button>}/> :
       <table className="persons-table">
         <thead><tr><th>{t('f-firstname')}</th><th>{t('f-relation')}</th><th>{t('f-shared-cm')}</th><th></th></tr></thead>
         <tbody>{matches.map(m => (
           <tr key={m.id}>
             <td><strong>{m.matched_name}</strong>{m.notes && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{m.notes}</div>}</td>
             <td>{relationLabel(m, t)}</td>
             <td>{m.shared_cm != null ? m.shared_cm + ' сМ' : '—'}{m.shared_segments != null ? ' / ' + m.shared_segments + ' сегм.' : ''}</td>
             <td><button className="text-button" onClick={() => handleDelete(m.id)}><Trash2 size={14}/></button></td>
           </tr>
         ))}</tbody>
       </table>
      }
    </section>
    {showAdd && <AddDnaMatchModal treeId={treeId} profileId={profile.id} onClose={() => setShowAdd(false)} onCreated={() => { setShowAdd(false); load(); }}/>}
  </>;
}

function AddDnaMatchModal({ treeId, profileId, profiles, onProfileChange, onClose, onCreated }) {
  const { t } = useLang();
  const [matchedName, setMatchedName] = useState('');
  const [estimatedRelationship, setEstimatedRelationship] = useState('');
  const [sharedCm, setSharedCm] = useState('');
  const [sharedSegments, setSharedSegments] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!matchedName.trim()) { setError(t('v-match')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/dna/profiles/' + profileId + '/matches', {
        method: 'POST',
        body: JSON.stringify({
          matchedName: matchedName.trim(), estimatedRelationship: estimatedRelationship.trim() || undefined,
          sharedCm: sharedCm ? Number(sharedCm) : undefined, sharedSegments: sharedSegments ? Number(sharedSegments) : undefined,
          notes: notes.trim() || undefined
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
    <div className="modal-card" role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-match')}</span>
      <h2>{t('b-add-match')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {profiles && profiles.length > 1 && <label>{t('dna-kit')}
        <select value={profileId} onChange={e => onProfileChange && onProfileChange(e.target.value)}>
          {profiles.map(p => <option key={p.id} value={p.id}>{p.testing_company}{p.kit_reference ? ' · ' + p.kit_reference : ''}</option>)}
        </select>
      </label>}
      <label>{t('f-match-name')}<input autoFocus value={matchedName} onChange={e => setMatchedName(e.target.value)}/></label>
      <label>{t('f-est-rel')}<input value={estimatedRelationship} onChange={e => setEstimatedRelationship(e.target.value)} placeholder={t('f-cousin')}/></label>
      <div className="form-grid">
        <label>{t('f-shared-cm-full')}<input value={sharedCm} onChange={e => setSharedCm(e.target.value)} placeholder="250"/></label>
        <label>{t('f-segments')}<input value={sharedSegments} onChange={e => setSharedSegments(e.target.value)} placeholder="12"/></label>
      </div>
      <label>{t('f-note')}<textarea rows="3" value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-adding') : t('s-add')}</Button></div>
    </div>
  </div>;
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

function ProfileView({ user, plan }) {
  const { t } = useLang();
  const [avatar, setAvatar] = useState((user && user.avatar) || null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const fileRef = useRef(null);
  const [lastName, setLastName] = useState((user && user.lastName) || '');
  const [firstName, setFirstName] = useState((user && user.firstName) || '');
  const [patronymic, setPatronymic] = useState((user && user.patronymic) || '');
  const [address, setAddress] = useState((user && user.address) || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function uploadAvatar(file) {
    if (!file) return;
    setAvatarBusy(true); setAvatarError('');
    try {
      const body = await apiUpload('/auth/avatar', file);
      const url = (body.user && body.user.avatar) || null;
      setAvatar(url);
      // Шапка обновляется сразу, чтобы фотография не появлялась только
      // после перезагрузки страницы.
      if (window.gamlbHeader) window.gamlbHeader.update({ user: body.user });
    } catch (e) {
      const code = (e.body && e.body.error) || e.message;
      setAvatarError(code === 'FILE_TOO_LARGE' ? t('av-too-large')
        : code === 'UNSUPPORTED_FILE_TYPE' ? t('av-bad-type')
        : t('x-save') + code);
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true); setAvatarError('');
    try {
      const body = await apiFetch('/auth/avatar', { method: 'DELETE' });
      setAvatar(null);
      if (window.gamlbHeader) window.gamlbHeader.update({ user: body.user });
    } catch (e) {
      setAvatarError(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function save() {
    setSaving(true); setSaved(false);
    try {
      await apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ lastName, firstName, patronymic: patronymic || undefined, address }) });
      setSaved(true);
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('p-profile')} title={t('h-personal')} description={t('d-profile')}/>
    <section className="panel settings-card">
      <div style={{display:'flex', gap:20, alignItems:'center', marginBottom:24}}>
        {avatar
          ? <img src={avatar} alt={(user && user.name) || ''} className="avatar"
                 style={{width:64, height:64, objectFit:'cover', borderRadius:'50%'}}
                 onError={() => setAvatar(null)}/>
          : <div className="avatar" style={{width:64, height:64, fontSize:'1.4rem', background:'#1a3a5c'}}>{initialsOf(user && user.name)}</div>}
        <div style={{flex:1}}>
          <strong style={{fontSize:'1.1rem'}}>{user && user.name}</strong><br/>
          <small style={{color:'var(--text-muted)'}}>{user && user.email}</small>
          {/* Сквозной номер пользователя: им человек называет себя в переписке
              и в обращении в поддержку, uuid для этого не годится. */}
          {user && user.number
            ? <><br/><small style={{color:'var(--text-muted)'}}>{t('p-number')}: {user.number}</small></>
            : null}
          <div style={{display:'flex', gap:8, marginTop:10, flexWrap:'wrap'}}>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
                   style={{display:'none'}}
                   onChange={e => uploadAvatar(e.target.files && e.target.files[0])}/>
            <Button secondary disabled={avatarBusy} onClick={() => fileRef.current && fileRef.current.click()}>
              {avatarBusy ? t('s-saving') : t('av-upload')}
            </Button>
            {avatar && <Button secondary disabled={avatarBusy} onClick={removeAvatar}>{t('av-remove')}</Button>}
          </div>
          <small style={{color:'var(--text-muted)', display:'block', marginTop:6}}>{t('av-hint')}</small>
          {avatarError && <small style={{color:'#c0392b', display:'block', marginTop:6}}>{avatarError}</small>}
        </div>
      </div>
      <label><span>{t('f-lastname')}</span><input value={lastName} onChange={e => setLastName(e.target.value)}/></label>
      <label><span>{t('f-firstname')}</span><input value={firstName} onChange={e => setFirstName(e.target.value)}/></label>
      <label><span>{t('f-patronymic')}</span><input value={patronymic} onChange={e => setPatronymic(e.target.value)}/></label>
      <label><span>{t('f-address')}</span><input value={address} onChange={e => setAddress(e.target.value)}/></label>
      <h3 style={{marginTop:24}}>{t('f-subscription')}</h3>
      <div className="stat-card" style={{marginBottom:16}}><span className="stat-icon gold"><ShieldCheck size={19}/></span><div><strong>{(plan && plan.plan_name) || 'Free'}</strong><span>{(plan && plan.price) ? plan.price + '€' : t('o-free')}{(plan && plan.max_people) ? (' · до ' + plan.max_people + ' персон') : ' · без ограничений'}</span></div></div>
      <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:16, marginTop:8}}>
        <div>
          <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save-changes')}</Button>
          {saved && <span style={{ marginLeft: 12, color: '#2e7d5b' }}>{t('b-saved')}</span>}
        </div>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          style={{background:'transparent', border:'1px solid rgba(232,145,140,.5)', color:'#e8918c',
                  padding:'8px 14px', borderRadius:8, cursor:'pointer', fontSize:'.82rem'}}>
          {t('acc-delete')}
        </button>
      </div>
    </section>
    {deleteOpen && <DeleteAccountDialog onClose={() => setDeleteOpen(false)}/>}
  </>;
}

// Удаление аккаунта в два шага: сперва человек видит, что именно будет
// стёрто, и только ввод пароля запускает удаление. Серверная часть общая
// с главной страницей — маршруты /api/account/deletion-preview и
// DELETE /api/account.
function DeleteAccountDialog({ onClose }) {
  const { t } = useLang();
  const [preview, setPreview] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/account/deletion-preview', { credentials: 'include' })
      .then(response => {
        if (!response.ok) throw new Error('PREVIEW_FAILED');
        return response.json();
      })
      .then(body => { if (!cancelled) setPreview(body); })
      .catch(() => { if (!cancelled) setError(t('acc-del-load-failed')); });
    return () => { cancelled = true; };
  }, []);

  async function confirmDelete() {
    if (!password) { setError(t('acc-del-need-password')); return; }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      if (response.status === 401) { setError(t('acc-del-wrong-password')); setBusy(false); return; }
      if (!response.ok) { setError(t('acc-del-failed')); setBusy(false); return; }
      window.location.replace('/');
    } catch (e) {
      setError(t('acc-del-failed'));
      setBusy(false);
    }
  }

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{position:'fixed', inset:0, background:'rgba(4,10,16,.78)', display:'grid',
              placeItems:'center', zIndex:9000, padding:16}}>
      <div style={{width:'min(520px,100%)', maxHeight:'90vh', overflowY:'auto',
                   background:'#0e2233', border:'1px solid rgba(232,145,140,.45)',
                   borderRadius:14, padding:22, color:'#e6edf3'}}>
        <h3 style={{margin:'0 0 10px', color:'#e8918c', fontSize:'1.05rem'}}>{t('acc-delete')}</h3>
        <p style={{fontSize:'.84rem', lineHeight:1.6, margin:0}}>{t('acc-del-intro')}</p>

        {preview && (
          <div style={{margin:'12px 0', padding:'12px 14px', borderRadius:10,
                       background:'rgba(255,255,255,.04)', fontSize:'.82rem', lineHeight:1.7}}>
            {t('acc-del-trees')}: <strong>{preview.trees}</strong><br/>
            {t('acc-del-persons')}: <strong>{preview.persons}</strong><br/>
            {t('acc-del-documents')}: <strong>{preview.documents}</strong><br/>
            {t('acc-del-dna')}: <strong>{preview.dnaProfiles}</strong>
            {preview.treeNames && preview.treeNames.length > 0 && (
              <div style={{marginTop:8, fontSize:'.78rem', color:'#8fa8bd'}}>
                {preview.treeNames.join(', ')}
              </div>
            )}
          </div>
        )}

        {preview && preview.sharedWith > 0 && (
          <p style={{color:'#e8918c', fontSize:'.8rem', lineHeight:1.5, margin:'10px 0 0'}}>
            {t('acc-del-shared').replace('{n}', String(preview.sharedWith))}
          </p>
        )}

        <label style={{display:'block', marginTop:14, fontSize:'.8rem', color:'#8fa8bd'}}>
          {t('acc-del-password')}
          <input
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={e => setPassword(e.target.value)}
            style={{width:'100%', marginTop:6, padding:'9px 11px', borderRadius:8,
                    border:'1px solid rgba(255,255,255,.16)', background:'rgba(255,255,255,.05)',
                    color:'#e6edf3', fontSize:'.85rem'}}/>
        </label>

        {error && <div style={{color:'#e8918c', fontSize:'.8rem', marginTop:10}}>{error}</div>}

        <div style={{display:'flex', gap:10, justifyContent:'flex-end', marginTop:18}}>
          <button type="button" onClick={onClose}
                  style={{padding:'9px 16px', borderRadius:8, cursor:'pointer', fontSize:'.82rem',
                          background:'transparent', color:'#e6edf3',
                          border:'1px solid rgba(255,255,255,.2)'}}>
            {t('b-cancel')}
          </button>
          <button type="button" onClick={confirmDelete} disabled={busy || !preview}
                  style={{padding:'9px 16px', borderRadius:8, fontSize:'.82rem', border:0,
                          background:'#c0483f', color:'#fff',
                          cursor: (busy || !preview) ? 'default' : 'pointer',
                          opacity: (busy || !preview) ? .5 : 1}}>
            {t('acc-del-confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

function PrivacyView({ tree, user, onChanged }) {
  const { t } = useLang();
  const [visibility, setVisibility] = useState((tree && tree.visibility) || 'private');
  const [avatarVisibility, setAvatarVisibility] = useState((user && user.avatarVisibility) || 'everyone');
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarSaved, setAvatarSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setVisibility((tree && tree.visibility) || 'private'); }, [tree && tree.id]);
  useEffect(() => { setAvatarVisibility((user && user.avatarVisibility) || 'everyone'); }, [user && user.avatarVisibility]);

  async function saveAvatarVisibility() {
    setAvatarSaving(true); setAvatarSaved(false);
    try {
      const body = await apiFetch('/auth/avatar/visibility', {
        method: 'PATCH',
        body: JSON.stringify({ visibility: avatarVisibility })
      });
      setAvatarSaved(true);
      if (window.gamlbHeader) window.gamlbHeader.update({ user: body.user });
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setAvatarSaving(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      await apiFetch('/trees/' + tree.id, { method: 'PATCH', body: JSON.stringify({ visibility }) });
      await onChanged();
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('p-privacy')} title={t('h-visibility')} description={t('d-privacy')}/>
    <section className="panel settings-card">
      <h3>{t('f-tree-vis')}</h3>
      <div className="radio-group">
        <label><input type="radio" name="tree-vis" checked={visibility === 'private'} onChange={() => setVisibility('private')}/><span>{t('f-onlyme')}</span></label>
        <label><input type="radio" name="tree-vis" checked={visibility === 'tree_members'} onChange={() => setVisibility('tree_members')}/><span>{t('f-tree-members')}</span></label>
        <label><input type="radio" name="tree-vis" checked={visibility === 'public'} onChange={() => setVisibility('public')}/><span>{t('f-all-reg')}</span></label>
      </div>
      <Button onClick={save} disabled={saving} style={{marginTop:20}}>{saving ? t('s-saving') : t('s-save')}</Button>
    </section>
    <section className="panel settings-card">
      <h3>{t('f-avatar-vis')}</h3>
      <div className="radio-group">
        <label><input type="radio" name="avatar-vis" checked={avatarVisibility === 'everyone'} onChange={() => setAvatarVisibility('everyone')}/><span>{t('f-avatar-everyone')}</span></label>
        <label><input type="radio" name="avatar-vis" checked={avatarVisibility === 'only_me'} onChange={() => setAvatarVisibility('only_me')}/><span>{t('f-avatar-onlyme')}</span></label>
        <label><input type="radio" name="avatar-vis" checked={avatarVisibility === 'nobody'} onChange={() => setAvatarVisibility('nobody')}/><span>{t('f-avatar-nobody')}</span></label>
      </div>
      <small style={{color:'var(--text-muted)', display:'block', marginTop:8}}>{t('d-avatar-vis')}</small>
      <div style={{display:'flex', alignItems:'center', gap:12, marginTop:20}}>
        <Button onClick={saveAvatarVisibility} disabled={avatarSaving}>{avatarSaving ? t('s-saving') : t('s-save')}</Button>
        {avatarSaved && <span style={{color:'#2e7d5b'}}>{t('b-saved')}</span>}
      </div>
    </section>
  </>;
}

function AddPersonModal({ treeId, onClose, onCreated }) {
  const { t } = useLang();
  const [givenName, setGivenName] = useState('');
  const [surname, setSurname] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!givenName.trim()) { setError(t('v-name')); return; }
    setBusy(true);
    try {
      await apiFetch('/trees/' + treeId + '/people', {
        method: 'POST',
        body: JSON.stringify({ givenName: givenName.trim(), surname: surname.trim() || undefined, birthDate: birthDate.trim() || undefined, birthPlace: birthPlace.trim() || undefined })
      });
      onCreated();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-title">
      <button className="modal-close" onClick={onClose}><X/></button>
      <span className="eyebrow">{t('nf-record')}</span>
      <h2 id="add-title">{t('b-add-person')}</h2>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label>{t('f-firstname')}<input autoFocus value={givenName} onChange={e => setGivenName(e.target.value)} placeholder={t('ph-ivan')}/></label>
      <label>{t('f-lastname')}<input value={surname} onChange={e => setSurname(e.target.value)} placeholder={t('ph-martens')}/></label>
      <div className="form-grid">
        <label>{t('f-birthdate')}<input value={birthDate} onChange={e => setBirthDate(e.target.value)} placeholder="1890"/></label>
        <label>{t('f-birthplace')}<input value={birthPlace} onChange={e => setBirthPlace(e.target.value)} placeholder={t('ph-city')}/></label>
      </div>
      <div className="modal-actions"><Button secondary onClick={onClose}>{t('b-cancel')}</Button><Button onClick={submit} disabled={busy}>{busy ? t('s-creating') : t('s-create-profile')}</Button></div>
    </div>
  </div>;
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
