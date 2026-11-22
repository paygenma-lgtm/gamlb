// Модуль персон: список людей дерева и модалка добавления персоны.
// Выделен из main.jsx. Старый экран «Моё древо» (MyTreeView) удалён как
// мёртвый код: древо живёт виджетом на главной странице.
import React, { useState } from 'react';
import { Search, Plus, Trash2, Users, AlertCircle, X } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { Button, EmptyState } from '../../shared/ui.jsx';
import { displayName, yearOf } from '../../shared/people.js';
import { useLang } from '../../i18n.jsx';

// Больше стольких людей в списке — группировать по первой букве имени.
const GROUP_AFTER = 15;

// Группы по первой букве имени: буквы по алфавиту языка, внутри группы порядок списка не меняется.
// Имя без буквы в начале («—», цифра) уходит в группу «#» в конце.
function groupByFirstLetter(people, nameOf, lang) {
  const groups = new Map();
  people.forEach(p => {
    const first = (nameOf(p).trim().match(/\p{L}/u) || ['#'])[0].toLocaleUpperCase(lang);
    if (!groups.has(first)) groups.set(first, []);
    groups.get(first).push(p);
  });
  const collator = new Intl.Collator(lang);
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : collator.compare(a, b)))
    .map(([letter, items]) => ({ letter, items }));
}

export function PersonsView({ people, search, setSearch, onAdd, treeId, onChanged }) {
  const { t, lang } = useLang();
  const nameOf = p => displayName(p) || t('o-noname');
  const groups = people.length > GROUP_AFTER ? groupByFirstLetter(people, nameOf, lang) : null;
  const row = p => (
    <tr key={p.id}>
      <td><strong>{nameOf(p)}</strong></td>
      <td>{yearOf(p.birth_date) || '—'}</td>
      <td>{p.birth_place || '—'}</td>
      <td><button className="text-button" onClick={() => handleDelete(p.id)}><Trash2 size={14}/></button></td>
    </tr>
  );
  async function handleDelete(id) {
    if (!window.confirm(t('c-person'))) return;
    await apiFetch('/trees/' + treeId + '/people/' + id, { method: 'DELETE' });
    onChanged();
  }
  return <div className="persons-page">
    <div className="page-title"><div><h1>{t('h-all-rel')}</h1></div></div>
    <section className="panel">
      <div className="search-bar" style={{marginBottom: 20}}>
        <Search size={16}/><input placeholder={t('ph-name')} value={search} onChange={e => setSearch(e.target.value)}/>
      </div>
      {people.length === 0 ? <EmptyState icon={Users} title={t('e-nobody')} text={t('et-persons')} action={<Button onClick={onAdd}><Plus size={17}/> {t('s-add')}</Button>}/> :
      <table className="persons-table">
        <thead><tr><th>{t('f-firstname')}</th><th>{t('f-birthyear')}</th><th>{t('f-birthplace')}</th><th></th></tr></thead>
        {groups
          ? groups.map(g => (
            <tbody key={g.letter}>
              <tr className="persons-group"><th scope="colgroup" colSpan={4}>{g.letter}<span className="persons-group-count">{g.items.length}</span></th></tr>
              {g.items.map(row)}
            </tbody>
          ))
          : <tbody>{people.map(row)}</tbody>}
      </table>}
    </section>
  </div>;
}

export function AddPersonModal({ treeId, onClose, onCreated }) {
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
