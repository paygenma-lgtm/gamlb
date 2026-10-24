// Части вкладки «Учётная запись»: смена пароля кодом на почту и выход на всех устройствах.
// Оба действия работают на готовых маршрутах сервера; новых функций здесь нет.
import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { Button } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { validNewPassword, passwordErrorKey, validEmailInput, emailErrorKey } from './accountModel.js';

// Пароль меняется тем же путём, что «Забыли пароль»: код приходит на адрес аккаунта (30 минут),
// после смены сервер завершает все сессии, поэтому после успеха нужен новый вход.
export function PasswordChange({ email, canChange = true }) {
  const { t } = useLang();
  const [step, setStep] = useState('idle');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fail = (e) => {
    const apiCode = (e.body && e.body.error) || e.message;
    const key = passwordErrorKey(apiCode);
    setError(key ? t(key) : t('x-save') + apiCode);
  };

  async function sendCode() {
    setBusy(true); setError('');
    try {
      await apiFetch('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setStep('code');
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  async function savePassword() {
    setError('');
    if (!validNewPassword(password)) { setError(t('cab-acc-pw-short')); return; }
    setBusy(true);
    try {
      await apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code: code.trim(), newPassword: password }) });
      setStep('done');
      // Сервер уже завершил все сессии; куку стираем явным выходом и ведём на вход.
      apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
      setTimeout(() => { window.location.href = '/'; }, 2500);
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  }

  if (!canChange) return <small style={{ color: 'var(--text-muted)', display: 'block' }}>{t('cab-acc-pw-google')}</small>;
  if (step === 'done') return <p style={{ color: '#2e7d5b' }}>{t('cab-acc-pw-done')}</p>;
  return <div className="cp-account-block">
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {step === 'idle' && <>
      <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{t('cab-acc-pw-intro')}</small>
      <Button secondary onClick={sendCode} disabled={busy || !email}>{t('cab-acc-pw-send')}</Button>
    </>}
    {step === 'code' && <>
      <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{t('cab-acc-pw-sent')}</small>
      <label className="cp-field"><span>{t('cab-acc-pw-code')}</span>
        <input value={code} inputMode="numeric" maxLength={6} autoComplete="one-time-code" onChange={e => setCode(e.target.value)}/>
      </label>
      <label className="cp-field"><span>{t('cab-acc-pw-new')}</span>
        <input type="password" value={password} autoComplete="new-password" onChange={e => setPassword(e.target.value)}/>
      </label>
      <Button onClick={savePassword} disabled={busy || code.trim().length !== 6 || !validNewPassword(password)}>{t(busy ? 's-saving' : 'cab-acc-pw-save')}</Button>
    </>}
  </div>;
}

// Смена адреса электронной почты с подтверждением: новый адрес и текущий пароль → код на НОВЫЙ адрес → ввод кода.
// Сервер меняет адрес только после кода, отзывает другие сессии, а эту оставляет; после успеха страница
// перезагружается, чтобы везде показался новый адрес. Только для аккаунта с паролем.
export function EmailChange({ canChange = true }) {
  const { t } = useLang();
  const [step, setStep] = useState('idle');
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!canChange) return null;

  const fail = (e, where) => {
    const apiCode = (e.body && e.body.error) || e.message;
    const key = emailErrorKey(apiCode, where);
    setError(key ? t(key) : t('x-save') + apiCode);
  };

  async function sendCode() {
    setError('');
    if (!validEmailInput(newEmail)) { setError(t('cab-acc-em-invalid')); return; }
    setBusy(true);
    try {
      await apiFetch('/auth/email-change/request', { method: 'POST', body: JSON.stringify({ newEmail: newEmail.trim(), password }) });
      setPassword('');
      setStep('code');
    } catch (e) { fail(e, 'form'); }
    finally { setBusy(false); }
  }

  async function confirm() {
    setError('');
    setBusy(true);
    try {
      const body = await apiFetch('/auth/email-change/confirm', { method: 'POST', body: JSON.stringify({ code: code.trim() }) });
      if (window.gamlbHeader && body && body.user) window.gamlbHeader.update({ user: body.user });
      setStep('done');
      setTimeout(() => { window.location.reload(); }, 1800);
    } catch (e) { fail(e, 'code'); }
    finally { setBusy(false); }
  }

  if (step === 'done') return <p style={{ color: '#2e7d5b' }}>{t('cab-acc-em-done')}</p>;
  return <div className="cp-account-block">
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    {step === 'idle' && <Button secondary onClick={() => setStep('form')}>{t('cab-acc-em-change')}</Button>}
    {step === 'form' && <>
      <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{t('cab-acc-em-intro')}</small>
      <label className="cp-field"><span>{t('cab-acc-em-new')}</span>
        <input type="email" value={newEmail} maxLength={254} autoComplete="email" onChange={e => setNewEmail(e.target.value)}/>
      </label>
      <label className="cp-field"><span>{t('cab-acc-em-pass')}</span>
        <input type="password" value={password} autoComplete="current-password" onChange={e => setPassword(e.target.value)}/>
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button onClick={sendCode} disabled={busy || !newEmail.trim() || !password}>{t('cab-acc-em-send')}</Button>
        <Button secondary onClick={() => { setStep('idle'); setError(''); }} disabled={busy}>{t('b-cancel')}</Button>
      </div>
    </>}
    {step === 'code' && <>
      <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{t('cab-acc-em-sent')}</small>
      <label className="cp-field"><span>{t('cab-acc-em-code')}</span>
        <input value={code} inputMode="numeric" maxLength={6} autoComplete="one-time-code" onChange={e => setCode(e.target.value)}/>
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button onClick={confirm} disabled={busy || code.trim().length !== 6}>{t('cab-acc-em-confirm')}</Button>
        <Button secondary onClick={() => { setStep('idle'); setCode(''); setError(''); }} disabled={busy}>{t('b-cancel')}</Button>
      </div>
    </>}
  </div>;
}
// «Выйти на всех устройствах»: увеличивает версию сессий пользователя на сервере и стирает куку.
export function SignOutAll() {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (!window.confirm(t('cab-acc-signout-confirm'))) return;
    setBusy(true); setError('');
    try {
      await apiFetch('/auth/logout-all', { method: 'POST' });
      window.location.href = '/';
    } catch (e) {
      setError(t('x-save') + ((e.body && e.body.error) || e.message));
      setBusy(false);
    }
  }

  return <div className="cp-account-block">
    <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{t('cab-acc-signout-desc')}</small>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <Button secondary onClick={run} disabled={busy}>{t('cab-acc-signout')}</Button>
  </div>;
}
