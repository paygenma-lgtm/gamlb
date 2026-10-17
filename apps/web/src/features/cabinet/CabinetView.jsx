// Модуль «Кабинет»: переключатель Пользователь/Админ, личные вкладки
// (профиль, приватность, сообщения, доступ, активность) и удаление аккаунта.
// Выделен из main.jsx.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ShieldCheck, X, AlertCircle, Activity, MessageCircle, Plus, Download, Settings, TreePine, Users,
  LayoutDashboard, CalendarClock, Image as ImageIcon, BookOpen, Search, User, CreditCard
} from 'lucide-react';
import { apiFetch, apiUpload } from '../../shared/api.js';
import { Button, PageTitle, EmptyState } from '../../shared/ui.jsx';
import { initialsOf } from '../../shared/people.js';
import { useLang, LangSwitcher } from '../../i18n.jsx';
import AdminApp, { AdminTextScope } from '../../admin.jsx';
import UserShell from './UserShell.jsx';
import UserDashboard from './UserDashboard.jsx';
import { ACTIVITY_LABELS } from './activityLabels.js';


// ---------------------------------------------------------------------------
// Кабинет
// ---------------------------------------------------------------------------

/**
 * Страница «Кабинет» (решение владельца 12.09.2026).
 *
 * Выбор Пользователь/Админ — в блоке с логотипом боковой панели; второй режим
 * виден только тому, кого сервер пустит в панель (user.isAdmin считается тем же
 * правилом, что requireAdmin на сервере). При входе всегда режим «Пользователь».
 *
 * Режим «Пользователь»: оболочка как у панели администратора (D48, решение
 * владельца 17.10.2026): боковое меню, верхняя полоса, светлая рабочая область.
 * Первая страница — «Панель» (UserDashboard). Меню «Рабочее место» ведёт в
 * готовые разделы сайта; меню «Профиль и настройки» — прежние вкладки
 * кабинета в порядке, одобренном владельцем 02.10.2026 (CABINET_TABS):
 * учётная запись, конфиденциальность, мои деревья, деревья с доступом,
 * предпочтения и «Тариф и использование» — последней.
 * Режим «Админ»: на той же странице панель администрирования целиком
 * (компонент AdminApp с собственным меню).
 */
const CABINET_TABS = ['account', 'privacy', 'trees', 'shared', 'prefs', 'plan'];

// Пункты «Рабочего места»: href — обычная ссылка (к ней добавляется id дерева);
// section — раздел сайта, который открывается внутри оболочки через renderSection
// из main.jsx; без обоих пункт — страница кабинета.
const WORK_ITEMS = [
  { id: 'dashboard', labelKey: 'cab-dashboard', icon: LayoutDashboard },
  { id: 'tree', labelKey: 'nav-my-tree', icon: TreePine, href: '/tree/' }, // к адресу добавляется id выбранного дерева
  { id: 'persons', labelKey: 'nav-persons', icon: Users, section: 'persons' },
  { id: 'timeline', labelKey: 'nav-timeline', icon: CalendarClock, section: 'timeline' },
  { id: 'photos', labelKey: 'nav-photos', icon: ImageIcon, section: 'photos' },
  { id: 'sources', labelKey: 'nav-sources', icon: BookOpen, section: 'sources' },
  { id: 'archive', labelKey: 'nav-archive', icon: Search, section: 'archive' },
  { id: 'messages', labelKey: 'nav-messages', icon: MessageCircle, section: 'messages' }
];
const TAB_ICONS = { account: User, privacy: ShieldCheck, trees: TreePine, shared: Users, prefs: Settings, plan: CreditCard };

function CabinetView({ user, plan, tree, treeId, trees, onTreeChanged, onOpenTree, onCreateTree, renderSection, onLogout }) {
  const { t } = useLang();
  const [mode, setMode] = useState('user');
  const [page, setPage] = useState('dashboard');
  const isAdmin = Boolean(user && (user.isAdmin || user.role === 'admin'));
  const ownsTree = Boolean(tree && tree.role === 'owner');

  const groups = [
    { label: t('cab-group-work'), items: WORK_ITEMS.map(item => ({ ...item, label: t(item.labelKey) })) },
    { label: t('cab-group-account'), items: CABINET_TABS.map(id => ({ id, label: t('cab-tab-' + id), icon: TAB_ICONS[id] })) }
  ];
  const allItems = groups.flatMap(group => group.items);
  const select = item => {
    if (item.href) { window.location.href = item.href + (treeId || ''); return; }
    setPage(item.id);
  };
  // Разделы сайта открываются внутри оболочки кабинета (renderSection из main.jsx).
  const openSection = section => setPage(section);
  const sectionBody = renderSection ? renderSection(page) : null;

  if (mode === 'admin') {
    return <div className="cabinet-view">
      <div className="cabinet-admin-embed"><AdminApp onSwitchToUser={() => setMode('user')}/></div>
    </div>;
  }

  return <div className="cabinet-view">
    <AdminTextScope>
      <div className="cabinet-admin-embed">
        <UserShell groups={groups} active={allItems.some(item => item.id === page) ? page : 'dashboard'} onSelect={select}
          user={user} isAdmin={isAdmin} onSwitchToAdmin={() => setMode('admin')}
          trees={trees} treeId={treeId} onSwitchTree={id => onOpenTree(id, 'cabinet')} onLogout={onLogout}>
          {page === 'dashboard' && <UserDashboard user={user} tree={tree} treeId={treeId} ownsTree={ownsTree} onNavigate={openSection}/>}
          {page !== 'dashboard' && <div className="cu-legacy">
            {sectionBody}
            {page === 'account' && <ProfileView user={user} plan={plan} showPlan={false}/>}
            {page === 'privacy' && <>
              <PrivacyView tree={tree} user={user} onChanged={onTreeChanged}/>
              {/* Участников и приглашения сервер отдаёт только владельцу дерева. */}
              {ownsTree && <MembersView treeId={treeId}/>}
            </>}
            {/* Лента текущего дерева — на вкладке, к которой дерево относится:
                своё — «Мои деревья», чужое — «Деревья с доступом». */}
            {page === 'trees'   && <>
              <MyTreesView trees={trees} onOpenTree={onOpenTree} onCreateTree={onCreateTree} onTreeChanged={onTreeChanged}/>
              {ownsTree && <ActivityView treeId={treeId}/>}
            </>}
            {page === 'shared'  && <>
              <SharedTreesView trees={trees} onOpenTree={onOpenTree}/>
              {tree && !ownsTree && <ActivityView treeId={treeId}/>}
            </>}
            {page === 'prefs'   && <PreferencesView/>}
            {page === 'plan'    && <PlanView plan={plan}/>}
          </div>}
        </UserShell>
      </div>
    </AdminTextScope>
  </div>;
}

// ---------------------------------------------------------------------------
// Активность и доступ
// ---------------------------------------------------------------------------

export function ActivityView({ treeId }) {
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

export function MembersView({ treeId }) {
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

// ---------------------------------------------------------------------------
// Сообщения
// ---------------------------------------------------------------------------

export function MessagesView({ user }) {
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
    // Значок сообщений в шапке пересчитывает непрочитанные.
    window.dispatchEvent(new Event('gamlb:messages-changed'));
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

// ---------------------------------------------------------------------------
// Профиль, удаление аккаунта, приватность
// ---------------------------------------------------------------------------

// Карточка тарифа: в «Личных данных» (?section=profile) и на вкладке
// «Тариф и использование» кабинета.
function PlanCard({ plan }) {
  const { t } = useLang();
  return <div className="stat-card" style={{marginBottom:16}}><span className="stat-icon gold"><ShieldCheck size={19}/></span><div><strong>{(plan && plan.plan_name) || 'Free'}</strong><span>{(plan && plan.price) ? plan.price + '€' : t('o-free')}{(plan && plan.max_people) ? (' · до ' + plan.max_people + ' персон') : ' · без ограничений'}</span></div></div>;
}

// showPlan=false — на вкладке «Учётная запись» кабинета: тариф там на
// отдельной вкладке. Раздел ?section=profile показывает его, как раньше.
export function ProfileView({ user, plan, showPlan = true }) {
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
      {showPlan && <>
        <h3 style={{marginTop:24}}>{t('f-subscription')}</h3>
        <PlanCard plan={plan}/>
      </>}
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

export function PrivacyView({ tree, user, onChanged }) {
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

// ---------------------------------------------------------------------------
// Вкладки «Мои деревья», «Деревья с доступом», «Предпочтения», «Тариф»
// ---------------------------------------------------------------------------

const VISIBILITY_LABELS = { private: 'f-private', tree_members: 'f-members', public: 'f-public' };

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : '—';
}

// «Управление семейными деревьями» — вкладка «Мои деревья» по макету,
// одобренному владельцем 02.10 (план работ, этап 3, п. 3, шаг 2; пакет 6,
// 09.10). Таблица своих деревьев: №, название и видимость, людей, последнее
// обновление, действия «Просмотр» (экран древа /tree/<номер>), «Настройки
// дерева», «Экспорт GEDCOM», «Резервная копия». «Удалить» в таблице нет:
// удаление дерева пока полное и безвозвратное (решение владельца 09.10,
// вариант «а») — оно остаётся в настройках дерева, с подтверждением.
// Колонок «Источник», «Языки», «Примечания» нет: этого GAMLB не хранит.
//
// «+ Добавить семейное дерево»: прежде второе дерево создать было негде —
// экран создания появлялся только без деревьев, и импорт GEDCOM владельца
// ушёл в единственное (09.10).
//
// Ниже — выбранное дерево: «Общие сведения» (GET /trees/:id/summary, только
// владельцу) и «О нашем семейном дереве» — описание дерева с «Редактировать».
const EVENT_LABELS = { birth: 'cab-ev-birth', death: 'cab-ev-death', burial: 'cab-ev-burial', marriage: 'cab-ev-marriage' };

function eventLine(t, event) {
  if (!event) return '—';
  const who = [event.given_name, event.surname].filter(Boolean).join(' ');
  return `${t(EVENT_LABELS[event.type] || 'cab-ev-other')} ${who}, ${event.date || ''}`.trim();
}

function MyTreesView({ trees, onOpenTree, onCreateTree, onTreeChanged }) {
  const { t } = useLang();
  const own = (trees || []).filter(tr => tr.role === 'owner');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [editing, setEditing] = useState(false);
  const [about, setAbout] = useState('');
  const [saving, setSaving] = useState(false);

  const selected = own.find(tr => tr.id === selectedId) || own[0] || null;

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setSummary(null); setSummaryError('');
    apiFetch('/trees/' + selected.id + '/summary')
      .then(body => { if (alive) setSummary(body.summary); })
      .catch(e => { if (alive) setSummaryError((e.body && e.body.error) || e.message); });
    return () => { alive = false; };
  }, [selected && selected.id]);

  async function submit() {
    setError('');
    if (!name.trim()) { setError(t('ct-err-name')); return; }
    setBusy(true);
    try {
      await onCreateTree(name.trim());
      setAdding(false); setName('');
    } catch (e) {
      setError(t('ct-err-create') + ((e.body && e.body.error) || e.message));
    } finally {
      setBusy(false);
    }
  }

  async function saveAbout() {
    if (!selected) return;
    setSaving(true);
    try {
      await apiFetch('/trees/' + selected.id, { method: 'PATCH', body: JSON.stringify({ description: about }) });
      setEditing(false);
      if (onTreeChanged) await onTreeChanged();
    } catch (e) {
      setSummaryError((e.body && e.body.error) || e.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageTitle eyebrow={t('cab-tab-trees')} title={t('cab-trees-title')} description={t('cab-trees-desc')}/>
    <section className="panel settings-card">
      <div style={{display:'flex', justifyContent:'flex-end', marginBottom:12}}>
        {!adding && <Button onClick={() => setAdding(true)}><Plus size={14}/> {t('cab-add-tree')}</Button>}
      </div>
      {adding && <div style={{marginBottom:16}}>
        {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
        <label><span>{t('ct-name-label')}</span><input value={name} onChange={e => setName(e.target.value)} placeholder={t('ct-name-placeholder')} autoFocus/></label>
        <div style={{display:'flex', gap:8, marginTop:8}}>
          <Button onClick={submit} disabled={busy}>{busy ? t('ct-submitting') : t('ct-submit')}</Button>
          <Button secondary onClick={() => { setAdding(false); setError(''); }}>{t('b-cancel')}</Button>
        </div>
      </div>}
      {own.length === 0
        ? <EmptyState icon={TreePine} title={t('cab-trees-empty')} text=""/>
        : <table className="persons-table">
            <thead><tr>
              <th>#</th><th>{t('cab-col-tree')}</th><th>{t('cab-col-people')}</th><th>{t('cab-col-updated')}</th><th>{t('cab-col-actions')}</th>
            </tr></thead>
            <tbody>{own.map((tr, index) => (
              <tr key={tr.id} aria-selected={selected && selected.id === tr.id} style={selected && selected.id === tr.id ? {background:'rgba(217,164,65,.08)'} : undefined}>
                <td>{index + 1}</td>
                <td>
                  <button type="button" className="text-button-inline" onClick={() => { setSelectedId(tr.id); setEditing(false); }}><strong>{tr.name}</strong></button>
                  <div><small style={{color:'var(--text-muted)'}}>{t(VISIBILITY_LABELS[tr.visibility] || 'f-private')}</small></div>
                </td>
                <td>{Number(tr.people_count || 0).toLocaleString()}</td>
                <td>{formatDate(tr.last_update || tr.created_at)}</td>
                <td>
                  <div className="cabinet-tree-actions">
                    <a className="button secondary" href={'/tree/' + tr.id}>{t('cab-open-tree')}</a>
                    <Button secondary onClick={() => onOpenTree(tr.id, 'manage')}><Settings size={14}/> {t('cab-open-settings')}</Button>
                    <a className="button secondary" href={'/api/trees/' + tr.id + '/export/gedcom'} download><Download size={14}/> {t('cab-act-gedcom')}</a>
                    <a className="button secondary" href={'/api/trees/' + tr.id + '/backup'} download><Download size={14}/> {t('cab-backup')}</a>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>}
    </section>
    {selected && <section className="panel settings-card">
      <h3 style={{marginBottom:12}}>{t('cab-summary-title')} — {selected.name}</h3>
      {summaryError && <div className="form-error"><AlertCircle size={15}/> {summaryError}</div>}
      {!summary && !summaryError && <p style={{color:'var(--text-muted)'}}>{t('loading')}</p>}
      {summary && <table className="persons-table"><tbody>
        <tr><td>{t('cab-sum-updated')}</td><td>{formatDate(summary.last_update)}</td></tr>
        <tr><td>{t('cab-sum-people')}</td><td>{Number(summary.people).toLocaleString()}</td></tr>
        <tr><td>{t('cab-sum-families')}</td><td>{Number(summary.families).toLocaleString()}</td></tr>
        <tr><td>{t('cab-sum-surnames')}</td><td>{Number(summary.surnames).toLocaleString()}</td></tr>
        <tr><td>{t('cab-sum-events')}</td><td>{Number(summary.events).toLocaleString()}</td></tr>
        <tr><td>{t('cab-sum-sources')}</td><td>{Number(summary.sources).toLocaleString()}</td></tr>
        <tr><td>{t('cab-sum-first')}</td><td>{eventLine(t, summary.first_event)}</td></tr>
        <tr><td>{t('cab-sum-last')}</td><td>{eventLine(t, summary.last_event)}</td></tr>
      </tbody></table>}
    </section>}
    {selected && <section className="panel settings-card">
      <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12}}>
        <h3>{t('cab-about-title')}</h3>
        {!editing && <Button secondary onClick={() => { setAbout(selected.description || ''); setEditing(true); }}>{t('cab-about-edit')}</Button>}
      </div>
      {editing
        ? <>
            <textarea rows="5" value={about} onChange={e => setAbout(e.target.value)} style={{width:'100%'}}/>
            <div style={{display:'flex', gap:8, marginTop:8}}>
              <Button onClick={saveAbout} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
              <Button secondary onClick={() => setEditing(false)}>{t('b-cancel')}</Button>
            </div>
          </>
        : <p style={{whiteSpace:'pre-wrap'}}>{selected.description || <span style={{color:'var(--text-muted)'}}>{t('cab-about-empty')}</span>}</p>}
    </section>}
  </>;
}
// Деревья, куда пользователя пригласили (роль viewer из GET /trees).
// Карточки с участниками и последним визитом — следующий шаг плана.
function SharedTreesView({ trees, onOpenTree }) {
  const { t } = useLang();
  const shared = (trees || []).filter(tr => tr.role !== 'owner');
  return <>
    <PageTitle eyebrow={t('cab-tab-shared')} title={t('cab-shared-title')} description={t('cab-shared-desc')}/>
    <section className="panel settings-card">
      {shared.length === 0
        ? <EmptyState icon={Users} title={t('cab-shared-empty')} text=""/>
        : <div className="cabinet-tree-list">{shared.map(tr => (
            <div className="cabinet-tree-row" key={tr.id}>
              <div className="cabinet-tree-main">
                <strong>{tr.name}</strong>
                {tr.description && <small>{tr.description}</small>}
              </div>
              <div className="cabinet-tree-actions">
                <Button secondary onClick={() => onOpenTree(tr.id, 'overview')}>{t('cab-go-tree')}</Button>
              </div>
            </div>
          ))}</div>}
    </section>
  </>;
}

// Язык — тот же переключатель, что в приложении; часовой пояс, формат дат,
// тема и уведомления — следующий шаг плана.
function PreferencesView() {
  const { t } = useLang();
  return <>
    <PageTitle eyebrow={t('cab-tab-prefs')} title={t('cab-prefs-title')} description={t('cab-prefs-desc')}/>
    <section className="panel settings-card">
      <h3>{t('cab-lang')}</h3>
      <LangSwitcher/>
    </section>
  </>;
}

function PlanView({ plan }) {
  const { t } = useLang();
  return <>
    <PageTitle eyebrow={t('cab-tab-plan')} title={t('cab-plan-title')} description={t('cab-plan-desc')}/>
    <section className="panel settings-card">
      <PlanCard plan={plan}/>
    </section>
  </>;
}

export default CabinetView;
