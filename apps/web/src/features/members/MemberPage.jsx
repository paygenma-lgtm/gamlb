// Участники: поиск людей с публичным профилем и страница профиля с комментариями (миграция 033,
// слова владельца 18.10.2026). Открывается по /app?section=member[&user=<id>]; нового пункта меню нет (D15).
// Показываются только те данные, которые отдаёт сервер по настройкам человека: имя, диапазон возраста,
// фото по его видимости. Дата рождения сюда не приходит.
import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { Button, PageTitle } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { JOIN_ERROR_KEYS } from '../cabinet/privacyModel.js';
import './members.css';

const COMMENT_ERRORS = { INVALID_COMMENT: 'mem-err-comment', TOO_MANY_COMMENTS: 'mem-err-many', COMMENTS_DISABLED: 'mem-err-disabled', CANNOT_COMMENT_SELF: 'mem-err-comment', AUTHOR_NOT_ADULT: 'mem-err-author' };

function readUserParam() {
  try { return new URLSearchParams(window.location.search).get('user') || ''; } catch { return ''; }
}

function writeUserParam(id) {
  try {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('user', id); else url.searchParams.delete('user');
    window.history.replaceState(window.history.state, '', url);
  } catch { /* адрес не обязателен для работы страницы */ }
}

function Avatar({ name, url }) {
  const letter = Array.from(String(name || '?'))[0] || '?';
  return url
    ? <img className="mem-avatar" src={url} alt="" width="48" height="48"/>
    : <span className="mem-avatar mem-avatar-letter" aria-hidden="true">{letter}</span>;
}

function SearchBox({ onOpen }) {
  const { t } = useLang();
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = await apiFetch('/members/search?q=' + encodeURIComponent(q.trim()));
      setFound(body.members || []);
    } catch (err) {
      setFound(null);
      setError(err.body && err.body.error === 'TOO_MANY_REQUESTS' ? t('mem-err-many') : t('mem-err-search'));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-card">
    <form onSubmit={search} className="mem-search">
      <label className="mem-field">
        <span>{t('mem-search-label')}</span>
        <input type="search" value={q} maxLength={60} placeholder={t('mem-search-ph')} onChange={e => setQ(e.target.value)}/>
      </label>
      <Button type="submit" disabled={busy || Array.from(q.trim()).length < 2}>{t('mem-search-btn')}</Button>
    </form>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {found && found.length === 0 && <p className="mem-hint">{t('mem-none')}</p>}
    {found && found.length > 0 && <ul className="mem-list">
      {found.map(m => <li key={m.id}>
        <button type="button" className="mem-item" onClick={() => onOpen(m.id)}>
          <Avatar name={m.name} url={m.avatarUrl}/>
          <span>{m.name}</span>
        </button>
      </li>)}
    </ul>}
    <small className="mem-hint">{t('mem-search-note')}</small>
  </section>;
}

// Запрос на присоединение к деревьям владельца профиля (миграция 034). Только название дерева; доступ выдаёт
// владелец дерева, и только на чтение.
function JoinBlock({ trees, viewerAdult, onDone }) {
  const { t } = useLang();
  const [openId, setOpenId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function send(treeId) {
    setBusy(true); setError(''); setSent(false);
    try {
      await apiFetch('/trees/' + treeId + '/join-requests', { method: 'POST', body: JSON.stringify({ message: message.trim() || null }) });
      setOpenId(''); setMessage(''); setSent(true);
      await onDone();
    } catch (err) {
      const key = JOIN_ERROR_KEYS[err.body && err.body.error];
      setError(key ? t(key) : t('x-error') + ((err.body && err.body.error) || err.message));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-card">
    <h3>{t('mem-join-title')}</h3>
    <p className="mem-hint">{t('mem-join-intro')}</p>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {sent && <p style={{ color: '#2e7d5b' }}>{t('mem-join-sent')}</p>}
    {!viewerAdult && <p className="mem-hint">{t('mem-need-birth')} <a href="/app?section=cabinet">{t('mem-need-birth-link')}</a></p>}
    <ul className="mem-comments">
      {trees.map(tr => <li key={tr.id}>
        <div className="mem-comment-meta"><strong>{tr.name}</strong></div>
        {tr.pending
          ? <p className="mem-hint">{t('mem-join-pending')}</p>
          : openId === tr.id
            ? <div className="mem-comment-form">
              <textarea value={message} rows={3} maxLength={300} placeholder={t('mem-join-msg-ph')} onChange={e => setMessage(e.target.value)}/>
              <div style={{ display: 'flex', gap: 10 }}>
                <Button onClick={() => send(tr.id)} disabled={busy}>{t('mem-join-send')}</Button>
                <Button onClick={() => { setOpenId(''); setMessage(''); }}>{t('mem-join-cancel')}</Button>
              </div>
            </div>
            : <Button onClick={() => { setOpenId(tr.id); setError(''); setSent(false); }} disabled={!viewerAdult}>{t('mem-join-btn')}</Button>}
      </li>)}
    </ul>
  </section>;
}

function Profile({ id, onBack }) {
  const { t, lang } = useLang();
  const [profile, setProfile] = useState(undefined);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const body = await apiFetch('/members/' + id);
      setProfile(body.profile);
    } catch (err) {
      // «Не найден» — только ответ 404; сбой сети или лимит показываются как ошибка загрузки.
      setProfile(err.body && err.body.error === 'PROFILE_NOT_FOUND' ? null : 'error');
    }
  }, [id]);
  useEffect(() => { setProfile(undefined); load(); }, [load]);

  async function send(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await apiFetch('/members/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body: text }) });
      setText('');
      await load();
    } catch (err) {
      const key = COMMENT_ERRORS[err.body && err.body.error];
      setError(key ? t(key) : t('x-error') + ((err.body && err.body.error) || err.message));
    } finally {
      setBusy(false);
    }
  }

  async function remove(commentId) {
    setError('');
    try {
      await apiFetch('/members/comments/' + commentId, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(t('x-error') + ((err.body && err.body.error) || err.message));
    }
  }

  if (profile === undefined) return <section className="panel settings-card"><p>{t('b-loading')}</p></section>;
  if (profile === 'error') return <section className="panel settings-card">
    <div className="form-error"><AlertCircle size={15}/> {t('mem-err-load')}</div>
    <Button onClick={() => { setProfile(undefined); load(); }}>{t('mem-retry')}</Button>
    <Button onClick={onBack}>{t('mem-back')}</Button>
  </section>;
  if (profile === null) return <section className="panel settings-card">
    <p>{t('mem-not-found')}</p>
    <Button onClick={onBack}>{t('mem-back')}</Button>
  </section>;

  const dateFmt = (iso) => new Date(iso).toLocaleDateString(lang === 'de' ? 'de-DE' : lang === 'en' ? 'en-GB' : 'ru-RU');

  return <>
    <section className="panel settings-card">
      <div className="mem-head">
        <Avatar name={profile.name} url={profile.avatarUrl}/>
        <div>
          <h3 className="mem-name">{profile.name}</h3>
          {profile.isFamily && <small className="mem-hint">{t('mem-family')}</small>}
          {profile.ageRange && <div>{t('mem-age')}: {profile.ageRange}</div>}
        </div>
      </div>
      {profile.isSelf && <small className="mem-hint">{t('mem-self-note')}{profile.profilePublic ? '' : ' ' + t('mem-self-private')}</small>}
      <div style={{ marginTop: 16 }}><Button onClick={onBack}>{t('mem-back')}</Button></div>
    </section>

    {profile.joinableTrees && profile.joinableTrees.length > 0 && <JoinBlock trees={profile.joinableTrees} viewerAdult={profile.viewerAdult} onDone={load}/>}

    <section className="panel settings-card">
      <h3>{t('mem-comments')}</h3>
      {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
      {profile.commentsAllowed && <form onSubmit={send} className="mem-comment-form">
        <textarea value={text} rows={3} placeholder={t('mem-comment-ph')} onChange={e => setText(e.target.value)}/>
        <Button type="submit" disabled={busy || Array.from(text.trim()).length < 1 || Array.from(text.trim()).length > 1000}>{t('mem-comment-send')}</Button>
      </form>}
      {profile.needsBirthDate && <p className="mem-hint">{t('mem-need-birth')} <a href="/app?section=cabinet">{t('mem-need-birth-link')}</a></p>}
      {!profile.commentsAllowed && !profile.needsBirthDate && !profile.isSelf && <p className="mem-hint">{t('mem-comments-off')}</p>}
      {profile.comments.length === 0
        ? <p className="mem-hint">{t('mem-comments-none')}</p>
        : <ul className="mem-comments">
          {profile.comments.map(c => <li key={c.id}>
            <div className="mem-comment-meta"><strong>{c.authorName}</strong> · {dateFmt(c.createdAt)}
              {c.canDelete && <button type="button" className="mem-del" onClick={() => remove(c.id)}>{t('mem-comment-delete')}</button>}
            </div>
            <p className="mem-comment-body">{c.body}</p>
          </li>)}
        </ul>}
    </section>
  </>;
}

export default function MemberPage() {
  const { t } = useLang();
  const [userId, setUserId] = useState(readUserParam);
  const open = (id) => { writeUserParam(id); setUserId(id || ''); };
  return <>
    <PageTitle eyebrow={t('p-privacy')} title={t('mem-title')} description={t('mem-intro')}/>
    {userId ? <Profile id={userId} onBack={() => open('')}/> : <SearchBox onOpen={open}/>}
  </>;
}
