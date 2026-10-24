// Страница «Конфиденциальность» кабинета: пять подстраниц внутри одного пункта (решение владельца
// 18.10.2026: разделы как на образце MyHeritage, дизайн свой; настройки без работающей функции под
// ними не показываются, поэтому нет ни настроек для посетителей без входа, ни разметки людей на
// снимках). Тексты согласий и список cookie требуют проверки юристом.
import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { Button, PageTitle, EmptyState } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { DnaConsentModal, DnaDisclosureModal } from '../dna/DnaView.jsx';
import { PRIVACY_PAGES, COOKIE_ITEMS, PREF_ERROR_KEYS, isInSearch, nextVisibility, nextPreferences, preferencesPatch, nextJoinSettings } from './privacyModel.js';

const PAGE_LABELS = {
  personal: 'cab-priv-personal',
  dna: 'cab-priv-dna',
  cookie: 'cab-priv-cookie',
  'tree-access': 'cab-priv-access',
  'tree-content': 'cab-priv-content'
};
const KIND_LABELS = { cookie: 'cab-ck-kind-cookie', local: 'cab-ck-kind-local', session: 'cab-ck-kind-session' };
const PURPOSE_LABELS = {
  'cab-ck-session': 'cab-ck-session', 'cab-ck-csrf': 'cab-ck-csrf', 'cab-ck-mfa': 'cab-ck-mfa', 'cab-ck-lang': 'cab-ck-lang',
  'cab-ck-lasttree': 'cab-ck-lasttree', 'cab-ck-treesettings': 'cab-ck-treesettings', 'cab-ck-display': 'cab-ck-display',
  'cab-ck-hadsession': 'cab-ck-hadsession', 'cab-ck-activity': 'cab-ck-activity', 'cab-ck-adminseen': 'cab-ck-adminseen',
  'cab-ck-treeview': 'cab-ck-treeview'
};

const ownsTree = (tree) => Boolean(tree && tree.role === 'owner');

// Нет дерева или оно чужое: настройки дерева сервер разрешает только владельцу.
function TreeGate({ tree, children }) {
  const { t } = useLang();
  if (!tree) return <section className="panel settings-card"><p>{t('cab-priv-no-tree')}</p></section>;
  if (!ownsTree(tree)) return <section className="panel settings-card"><p>{t('cab-priv-owner-only')}</p></section>;
  return children;
}

// Видимость моего фото (users.avatar_visibility). Шапка обновляется сразу после сохранения.
export function AvatarVisibilityCard({ user }) {
  const { t } = useLang();
  const [value, setValue] = useState((user && user.avatarVisibility) || 'everyone');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => { setValue((user && user.avatarVisibility) || 'everyone'); }, [user && user.avatarVisibility]);

  async function save() {
    setSaving(true); setSaved(false);
    try {
      const body = await apiFetch('/auth/avatar/visibility', { method: 'PATCH', body: JSON.stringify({ visibility: value }) });
      setSaved(true);
      if (window.gamlbHeader) window.gamlbHeader.update({ user: body.user });
    } catch (e) {
      alert(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel settings-card">
    <h3>{t('f-avatar-vis')}</h3>
    <div className="radio-group">
      <label><input type="radio" name="avatar-vis" checked={value === 'everyone'} onChange={() => setValue('everyone')}/><span>{t('f-avatar-everyone')}</span></label>
      <label><input type="radio" name="avatar-vis" checked={value === 'only_me'} onChange={() => setValue('only_me')}/><span>{t('f-avatar-onlyme')}</span></label>
      <label><input type="radio" name="avatar-vis" checked={value === 'nobody'} onChange={() => setValue('nobody')}/><span>{t('f-avatar-nobody')}</span></label>
    </div>
    <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 8 }}>{t('d-avatar-vis')}</small>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 20 }}>
      <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
      {saved && <span style={{ color: '#2e7d5b' }}>{t('b-saved')}</span>}
    </div>
  </section>;
}

// «Мои личные предпочтения» (миграция 033): публичный профиль, имя и возраст для не членов семьи,
// комментарии и письма о них. Все по умолчанию выключены; зависимые пункты недоступны, пока не включено главное.
// Дата рождения нужна для профиля и возраста; другим показывается только диапазон, дата — никому.
export function PersonalPrefsCard({ userId }) {
  const { t } = useLang();
  const [loaded, setLoaded] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiFetch('/profile-prefs').then((body) => {
      if (!alive) return;
      const prefs = { ...body.preferences, displayName: body.preferences.displayName || '', birthDate: body.preferences.birthDate || '' };
      setLoaded(prefs); setForm(prefs);
    }).catch((e) => { if (alive) setError(t('x-error') + ((e.body && e.body.error) || e.message)); });
    return () => { alive = false; };
  }, []);

  if (!form) return <section className="panel settings-card">{error ? <div className="form-error"><AlertCircle size={15}/> {error}</div> : <p>{t('b-loading')}</p>}</section>;

  const change = (patch) => { setForm(nextPreferences(form, patch)); setSaved(false); };

  async function save() {
    const patch = preferencesPatch(loaded, form);
    if (Object.keys(patch).length === 0) { setSaved(true); return; }
    setSaving(true); setSaved(false); setError('');
    try {
      const body = await apiFetch('/profile-prefs', { method: 'PATCH', body: JSON.stringify(patch) });
      const prefs = { ...body.preferences, displayName: body.preferences.displayName || '', birthDate: body.preferences.birthDate || '' };
      setLoaded(prefs); setForm(prefs); setSaved(true);
    } catch (e) {
      const key = PREF_ERROR_KEYS[e.body && e.body.error];
      setError(key ? t(key) : t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel settings-card">
    <h3>{t('cab-priv-pp-title')}</h3>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <div className="cp-checks">
      <label className="cp-check">
        <input type="checkbox" checked={form.profilePublic} onChange={e => change({ profilePublic: e.target.checked })}/>
        <span>{t('cab-priv-pp-public')}</span>
      </label>
      <label className="cp-check">
        <input type="checkbox" checked={form.showRealName} onChange={e => change({ showRealName: e.target.checked })}/>
        <span>{t('cab-priv-pp-realname')}</span>
      </label>
      <label className="cp-field cp-indent">
        <span>{t('cab-priv-pp-displayname')}</span>
        <input type="text" value={form.displayName} maxLength={100} disabled={!form.showRealName} onChange={e => change({ displayName: e.target.value })}/>
      </label>
      <label className="cp-field">
        <span>{t('cab-priv-pp-birth')}</span>
        <input type="date" value={form.birthDate} onChange={e => change({ birthDate: e.target.value })}/>
      </label>
      <small className="cp-status">{t('cab-priv-pp-birth-hint')}</small>
      <label className="cp-check">
        <input type="checkbox" checked={form.showAgeRange} disabled={!form.birthDate} onChange={e => change({ showAgeRange: e.target.checked })}/>
        <span>{t('cab-priv-pp-age')}</span>
      </label>
      <label className="cp-check">
        <input type="checkbox" checked={form.allowComments} disabled={!form.profilePublic} onChange={e => change({ allowComments: e.target.checked })}/>
        <span>{t('cab-priv-pp-comments')}</span>
      </label>
      <label className="cp-check">
        <input type="checkbox" checked={form.notifyComments} disabled={!form.allowComments} onChange={e => change({ notifyComments: e.target.checked })}/>
        <span>{t('cab-priv-pp-notify')}</span>
      </label>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
      <Button onClick={save} disabled={saving}>{saving ? t('s-saving') : t('s-save')}</Button>
      {saved && <span style={{ color: '#2e7d5b' }}>{t('b-saved')}</span>}
      <a href="/app?section=member">{t('cab-priv-pp-find')}</a>
      {userId && <a href={'/app?section=member&user=' + userId}>{t('cab-priv-pp-myprofile')}</a>}
    </div>
  </section>;
}

// Видимость дерева тремя значениями (trees.visibility). Только владелец; состояние следует за деревом,
// которое пришло сверху, в том числе после переключателя на странице «Содержание дерева».
export function TreeVisibilityCard({ tree, onChanged }) {
  const { t } = useLang();
  const [visibility, setVisibility] = useState((tree && tree.visibility) || 'private');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setVisibility((tree && tree.visibility) || 'private'); }, [tree && tree.id, tree && tree.visibility]);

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

  return <TreeGate tree={tree}>
    <section className="panel settings-card">
      <h3>{t('f-tree-vis')}</h3>
      <div className="radio-group">
        <label><input type="radio" name="tree-vis" checked={visibility === 'private'} onChange={() => setVisibility('private')}/><span>{t('f-onlyme')}</span></label>
        <label><input type="radio" name="tree-vis" checked={visibility === 'tree_members'} onChange={() => setVisibility('tree_members')}/><span>{t('f-tree-members')}</span></label>
        <label><input type="radio" name="tree-vis" checked={visibility === 'public'} onChange={() => setVisibility('public')}/><span>{t('f-all-reg')}</span></label>
      </div>
      <Button onClick={save} disabled={saving} style={{ marginTop: 20 }}>{saving ? t('s-saving') : t('s-save')}</Button>
    </section>
  </TreeGate>;
}

// Запросы на присоединение к дереву (миграция 034): две настройки владельца и список ожидающих запросов.
// Принятый участник получает доступ только на чтение. Письма доступны только при включённом приёме.
export function JoinRequestsCard({ tree }) {
  const { t, lang } = useLang();
  const [loaded, setLoaded] = useState(null);
  const [form, setForm] = useState(null);
  const [requests, setRequests] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, r] = await Promise.all([
        apiFetch('/trees/' + tree.id + '/access-settings'),
        apiFetch('/trees/' + tree.id + '/join-requests')
      ]);
      setLoaded(s.settings); setForm(s.settings); setRequests(r.requests || []); setError('');
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }, [tree.id]);
  useEffect(() => { setLoaded(null); setForm(null); load(); }, [load]);

  async function save() {
    setSaving(true); setSaved(false); setError('');
    try {
      const body = await apiFetch('/trees/' + tree.id + '/access-settings', { method: 'PATCH', body: JSON.stringify(form) });
      setLoaded(body.settings); setForm(body.settings); setSaved(true);
    } catch (e) {
      const code = e.body && e.body.error;
      setError(code === 'REQUESTS_NOT_ALLOWED' ? t('cab-priv-jr-err-notify') : t('x-save') + (code || e.message));
    } finally {
      setSaving(false);
    }
  }

  async function decide(id, action) {
    setError('');
    try {
      await apiFetch('/trees/' + tree.id + '/join-requests/' + id + '/' + action, { method: 'POST', body: JSON.stringify({}) });
      await load();
    } catch (e) {
      setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }

  const dateFmt = (iso) => new Date(iso).toLocaleDateString(lang === 'de' ? 'de-DE' : lang === 'en' ? 'en-GB' : 'ru-RU');

  return <section className="panel settings-card">
    <h3>{t('cab-priv-jr-title')}</h3>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {!form ? <p>{t('b-loading')}</p> : <>
      <div className="cp-checks">
        <label className="cp-check">
          <input type="checkbox" checked={form.allowJoinRequests} onChange={e => { setForm(nextJoinSettings(form, { allowJoinRequests: e.target.checked })); setSaved(false); }}/>
          <span>{t('cab-priv-jr-allow')}</span>
        </label>
        <label className="cp-check">
          <input type="checkbox" checked={form.notifyJoinRequests} disabled={!form.allowJoinRequests} onChange={e => { setForm(nextJoinSettings(form, { notifyJoinRequests: e.target.checked })); setSaved(false); }}/>
          <span>{t('cab-priv-jr-notify')}</span>
        </label>
      </div>
      <small className="cp-status">{t('cab-priv-jr-hint')}</small>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
        <Button onClick={save} disabled={saving || JSON.stringify(form) === JSON.stringify(loaded)}>{saving ? t('s-saving') : t('s-save')}</Button>
        {saved && <span style={{ color: '#2e7d5b' }}>{t('b-saved')}</span>}
      </div>
      <h4 style={{ marginTop: 22 }}>{t('cab-priv-jr-list')}</h4>
      {requests.length === 0
        ? <p className="cp-status">{t('cab-priv-jr-none')}</p>
        : <ul className="cp-requests">
          {requests.map(r => <li key={r.id}>
            <div><strong>{r.name}</strong> · {dateFmt(r.createdAt)}</div>
            {r.message && <p className="cp-request-msg">{r.message}</p>}
            <div className="cp-request-actions">
              <Button onClick={() => decide(r.id, 'accept')}>{t('cab-priv-jr-accept')}</Button>
              <Button onClick={() => decide(r.id, 'decline')}>{t('cab-priv-jr-decline')}</Button>
            </div>
          </li>)}
        </ul>}
      <small className="cp-status">{t('cab-priv-jr-name-note')}</small>
    </>}
  </section>;
}

// Одна галочка: дерево в поиске и в совпадениях персон между деревьями = visibility 'public'.
function TreeContentCard({ tree, onChanged }) {
  const { t } = useLang();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function toggle(checked) {
    const next = nextVisibility(checked, tree.visibility);
    if (!next) return;
    setSaving(true); setError('');
    try {
      await apiFetch('/trees/' + tree.id, { method: 'PATCH', body: JSON.stringify({ visibility: next }) });
      await onChanged();
    } catch (e) {
      setError(t('x-save') + ((e.body && e.body.error) || e.message));
    } finally {
      setSaving(false);
    }
  }

  return <TreeGate tree={tree}>
    <section className="panel settings-card">
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      <label className="cp-check">
        <input type="checkbox" checked={isInSearch(tree && tree.visibility)} disabled={saving} onChange={e => toggle(e.target.checked)}/>
        <span>{t('cab-priv-content-search')}</span>
      </label>
      <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 8 }}>{t('cab-priv-content-hint')}</small>
    </section>
  </TreeGate>;
}

const kitLabel = (p) => [p.testing_company, p.kit_reference, [p.given_name, p.surname].filter(Boolean).join(' ')]
  .filter(Boolean).join(' · ').slice(0, 70);

// Предпочтения по выбранному набору ДНК: поиск совпадений и раскрытие профиля — два отдельных
// согласия, через те же окна и маршруты, что в разделе «ДНК».
function DnaPrefsCard({ tree }) {
  const { t } = useLang();
  const [profiles, setProfiles] = useState(null);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');
  const [consentFor, setConsentFor] = useState(null);
  const [disclosureFor, setDisclosureFor] = useState(null);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/trees/' + tree.id + '/dna/profiles');
      setProfiles(body.profiles || []); setError('');
    } catch (e) {
      setProfiles([]); setError(t('x-error') + ((e.body && e.body.error) || e.message));
    }
  }, [tree.id]);
  useEffect(() => { setProfiles(null); setChosen(''); load(); }, [load]);

  const profile = (profiles || []).find(p => p.id === chosen);

  async function toggleSearch(enabled) {
    if (enabled) { setConsentFor(profile); return; }
    try {
      await apiFetch('/trees/' + tree.id + '/dna/profiles/' + profile.id + '/consent', { method: 'DELETE' });
      await load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }
  async function toggleDisclosure(enabled) {
    if (enabled) { setDisclosureFor(profile); return; }
    try {
      await apiFetch('/trees/' + tree.id + '/dna/profiles/' + profile.id + '/grants/disclosure', { method: 'DELETE' });
      await load();
    } catch (e) { setError(t('x-error') + ((e.body && e.body.error) || e.message)); }
  }

  return <section className="panel settings-card">
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {profiles === null ? <p>{t('b-loading')}</p>
      : profiles.length === 0 ? <p>{t('cab-priv-dna-none')}</p>
      : <>
        <label className="cp-field">
          <span>{t('cab-priv-dna-kit')}</span>
          <select value={chosen} onChange={e => setChosen(e.target.value)}>
            <option value="">{t('cab-priv-dna-choose')}</option>
            {profiles.map(p => <option key={p.id} value={p.id}>{kitLabel(p)}</option>)}
          </select>
        </label>
        {profile && <div className="cp-checks">
          <label className="cp-check">
            <input type="checkbox" checked={!!(profile.consent_active && profile.share_for_matching)} onChange={e => toggleSearch(e.target.checked)}/>
            <span>{t('cab-priv-dna-search')}</span>
          </label>
          <label className="cp-check">
            <input type="checkbox" checked={!!profile.disclosure_active} onChange={e => toggleDisclosure(e.target.checked)}/>
            <span>{t('dna-disclosure-label')}</span>
          </label>
          <small className="cp-status">{t('cab-priv-dna-rights')}: {profile.rights_active ? t('cab-priv-yes') : t('cab-priv-no')}</small>
          <small className="cp-status">{t('cab-priv-dna-storage')}: {profile.storage_active ? t('cab-priv-yes') : t('cab-priv-no')}</small>
        </div>}
        <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 12 }}>{t('cab-priv-dna-tree-note')}</small>
      </>}
    {consentFor && <DnaConsentModal treeId={tree.id} profile={consentFor} onClose={() => setConsentFor(null)} onGiven={() => { setConsentFor(null); load(); }}/>}
    {disclosureFor && <DnaDisclosureModal treeId={tree.id} profile={disclosureFor} onClose={() => setDisclosureFor(null)} onGiven={() => { setDisclosureFor(null); load(); }}/>}
  </section>;
}

// Информационный перечень: все cookie и записи браузера, которые использует сайт. Переключателей нет:
// все они нужны для работы сайта.
function CookieCard() {
  const { t } = useLang();
  return <section className="panel settings-card">
    <p>{t('cab-ck-intro')}</p>
    <p className="cp-status">{t('cab-ck-browser')}</p>
    <div className="cp-cookie-list">
      <div className="cp-cookie-row cp-cookie-head">
        <span>{t('cab-ck-h-name')}</span><span>{t('cab-ck-h-type')}</span><span>{t('cab-ck-h-purpose')}</span>
      </div>
      {COOKIE_ITEMS.map(item => (
        <div className="cp-cookie-row" key={item.name}>
          <code>{item.name}</code>
          <span>{t(KIND_LABELS[item.kind])}</span>
          <span>{t(PURPOSE_LABELS[item.purposeKey])}</span>
        </div>
      ))}
    </div>
  </section>;
}

// membersSlot — «Участники и приглашения» (живут в CabinetView.jsx, откуда и передаются без обратного импорта).
export default function PrivacyPage({ tree, user, onChanged, membersSlot }) {
  const { t } = useLang();
  const [page, setPage] = useState(PRIVACY_PAGES[0]);
  return <>
    <PageTitle eyebrow={t('p-privacy')} title={t('cab-tab-privacy')} description={t('cab-priv-intro')}/>
    <div className="dna-tabs cp-tabs" role="tablist">
      {PRIVACY_PAGES.map(id => (
        <button key={id} role="tab" aria-selected={page === id}
          className={page === id ? 'dna-tab active' : 'dna-tab'}
          onClick={() => setPage(id)}>{t(PAGE_LABELS[id])}</button>
      ))}
    </div>
    {page === 'personal' && <>
      <PersonalPrefsCard userId={user && user.id}/>
      <AvatarVisibilityCard user={user}/>
    </>}
    {page === 'dna' && <TreeGate tree={tree}><DnaPrefsCard tree={tree}/></TreeGate>}
    {page === 'cookie' && <CookieCard/>}
    {(page === 'tree-access' || page === 'tree-content') && tree && <h2 className="cp-tree-title">{tree.name} — {t(PAGE_LABELS[page])}</h2>}
    {page === 'tree-access' && <>
      <TreeVisibilityCard tree={tree} onChanged={onChanged}/>
      {ownsTree(tree) && <small className="cp-status">{t('cab-priv-access-note')}</small>}
      {ownsTree(tree) && <JoinRequestsCard tree={tree}/>}
      {ownsTree(tree) && membersSlot}
    </>}
    {page === 'tree-content' && <TreeContentCard tree={tree} onChanged={onChanged}/>}
  </>;
}
