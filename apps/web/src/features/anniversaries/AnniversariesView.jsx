// Экран «Дни рождения»: календарь напоминаний по месяцам. Карточка короткая и
// одного размера: плашка даты и окно фото (у свадьбы два) одного размера 45×45, значок вида
// события и один абзац «имя — N-й день рождения» / «имя — имя — N-я годовщина свадьбы» /
// «имя — N-я годовщина смерти»: одна строка, а если не помещается — две.
// Родство не подписывается: календарь только напоминает дату. Данные даёт
// GET /trees/:id/anniversaries?months=2: текущий месяц целиком и следующий, список не
// обрезается; с 1-го числа старый месяц пропадает, следующий добавляется сам (при открытии).
import React, { useEffect, useState } from 'react';
import { AlertCircle, Cake, CalendarDays, Flower2, HeartHandshake, User } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { PageTitle, EmptyState } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { dateBadge, groupByMonth, kindText, thumbnailUrl } from './anniversaryText.js';
import './anniversaries.css';

const KIND_ICON = { birthday: Cake, anniversary: HeartHandshake, death: Flower2 };

// Окно фото 45×45. Нет фото или оно не загрузилось (у участника дерева фото
// не отдаётся) — человечек, размер окна не меняется.
function Photo({ treeId, person, mourning }) {
  const [failed, setFailed] = useState(false);
  const url = person && !failed ? thumbnailUrl(treeId, person.avatarDocumentId) : null;
  return (
    <span className={'ann-photo' + (mourning ? ' mourning' : '') + (url ? '' : ' empty')}>
      {url
        ? <img src={url} alt={person.name || ''} width={45} height={45} loading="lazy" decoding="async" onError={() => setFailed(true)}/>
        : <User size={26} aria-hidden="true"/>}
    </span>
  );
}

function Card({ item, treeId, lang }) {
  const badge = dateBadge(lang, item.nextDate);
  const people = item.people || [];
  const pair = item.type === 'anniversary';
  const names = pair ? [people[0] && people[0].name, people[1] && people[1].name] : [(people[0] && people[0].name) || item.name];
  const lines = names.map(name => name || '—');
  const kind = kindText(lang, item.type, item.turns);
  const Icon = KIND_ICON[item.type] || CalendarDays;
  return (
    <li className="ann-card" title={[...lines, kind].join(' — ')}>
      <time className="ann-date" dateTime={item.nextDate}>
        <span className="ann-weekday">{badge.weekday}</span>
        <span className="ann-day">{badge.day}</span>
        <span className="ann-mon">{badge.month}</span>
      </time>
      <div className={'ann-media' + (pair ? ' pair' : '')}>
        <Photo treeId={treeId} person={people[0]} mourning={item.type === 'death'}/>
        <span className="ann-kind"><Icon size={18} aria-hidden="true"/></span>
        {pair && <Photo treeId={treeId} person={people[1]}/>}
      </div>
      <div className="ann-text">
        <p className="ann-p">
          <span className="ann-name">{lines.join(' — ')}</span>{' — '}{kind}
        </p>
      </div>
    </li>
  );
}

export default function AnniversariesView({ treeId }) {
  const { t, lang } = useLang();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!treeId) return;
    setItems(null);
    setError('');
    apiFetch('/trees/' + treeId + '/anniversaries?months=2')
      .then(body => setItems(body.anniversaries))
      .catch(e => setError(t('x-error') + ((e.body && e.body.error) || e.message)));
  }, [treeId]);

  const groups = items ? groupByMonth(items, lang) : [];
  return <>
    <PageTitle eyebrow={t('nav-anniversaries')} title={t('h-anniversaries')} description={t('d-anniversaries')}/>
    {error && <div className="form-error"><AlertCircle size={15}/> {error}</div>}
    <section className="panel ann-panel">
      {items === null ? <p style={{ color: 'var(--text-muted)' }}>{t('b-loading')}</p>
        : items.length === 0 ? <EmptyState icon={CalendarDays} title={t('e-anniversaries')} text={t('et-anniversaries')}/>
        : groups.map(group => (
          <section className="ann-month" key={group.key}>
            <h3 className="ann-month-title">{group.label}</h3>
            <ul className="ann-list">
              {group.items.map((item, index) => <Card key={`${item.type}-${item.personId || item.relationshipId}-${index}`} item={item} treeId={treeId} lang={lang}/>)}
            </ul>
          </section>
        ))}
    </section>
  </>;
}
