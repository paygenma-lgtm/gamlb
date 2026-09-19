// Модуль «История и география»: интерактивная карта мест дерева (Leaflet),
// таймлайн событий с модалкой добавления и страница «История меннонитов».
// Выделен из main.jsx и pages/MennoniteHistoryPage.jsx.
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { Map as MapIcon, Clock, Plus, AlertCircle, X, MapPin, Trash2 } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { PageTitle, Button, EmptyState } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { displayName, yearOf } from '../../shared/people.js';

// Vite не подхватывает пути к иконкам маркеров из CSS Leaflet — задаём явно.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

const EVENT_TYPES = ['birth', 'death', 'marriage', 'baptism', 'immigration', 'residence', 'occupation', 'military', 'education', 'other'];
const EVENT_TYPE_KEYS = { birth: 'ev-birth', death: 'ev-death', marriage: 'ev-marriage', baptism: 'ev-baptism', immigration: 'ev-immigration', residence: 'ev-residence', occupation: 'ev-occupation', military: 'ev-military', education: 'ev-education', other: 'ev-other' };

// ---------------------------------------------------------------------------
// Карта мест дерева
// ---------------------------------------------------------------------------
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


// ---------------------------------------------------------------------------
// Таймлайн событий дерева
// ---------------------------------------------------------------------------
export function TimelineView({ treeId, people }) {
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


// ---------------------------------------------------------------------------
// Страница «История меннонитов»
// ---------------------------------------------------------------------------
// Раздел «История меннонитов».
//
// Читает исторический каталог (place_catalog и связанные таблицы) через
// /api/place-catalog/*. Данные каталога общие для платформы и не связаны
// с деревьями пользователя.
//
// Первый этап раздела — нидерландско-нижненемецкое пространство, разбитое
// на пять рабочих навигационных периодов. Границы периодов не являются
// абсолютными границами существования общин или миграций.

// Пять исторических блоков в утверждённом порядке. Каждый блок знает,
// какой слой каталога показывать: нидерландский раздел фильтруется по
// historical_section, русско-советские — по периоду, потому что они лежат
// в одном слое и различаются именно периодом.
const BLOCKS = [
  {
    id: 'netherlands',
    scope: 'netherlands',
    section: 'netherlands',
    period: null,
    zones: true,
    title: { ru: 'Возникновение меннонитов', de: 'Entstehung der Mennoniten', en: 'Origins of the Mennonites' },
    subtitle: { ru: 'Нидерланды и Нижняя Германия', de: 'Niederlande und Norddeutschland', en: 'The Netherlands and Northern Germany' }
  },
  {
    id: 'prussia',
    scope: 'prussia',
    section: 'prussia',
    period: null,
    zones: false,
    title: { ru: 'Пруссия и Вислинская дельта', de: 'Preußen und Weichseldelta', en: 'Prussia and the Vistula Delta' },
    subtitle: { ru: '', de: '', en: '' }
  },
  {
    id: 'imperial',
    scope: 'imperial_russia_ukraine',
    section: 'imperial-russia-soviet',
    period: 'imperial-russia-ukraine',
    zones: false,
    title: { ru: 'Царская Россия и Украина', de: 'Zarisches Russland und Ukraine', en: 'Imperial Russia and Ukraine' },
    subtitle: { ru: '', de: '', en: '' }
  },
  {
    id: 'soviet',
    scope: 'soviet_russia',
    section: 'imperial-russia-soviet',
    period: 'soviet-period',
    zones: false,
    title: { ru: 'Россия и СССР', de: 'Russland und UdSSR', en: 'Russia and the USSR' },
    subtitle: { ru: '', de: '', en: '' }
  },
  {
    id: 'turkestan',
    scope: 'turkestan',
    section: 'imperial-russia-soviet',
    period: 'turkestan',
    zones: false,
    title: { ru: 'Туркестан', de: 'Turkestan', en: 'Turkestan' },
    subtitle: { ru: '', de: '', en: '' }
  }
];

// Зоны — только группировка интерфейса. Иерархия в базе строится по parent_id
// и с зонами не совпадает: Любек, например, подчинён общему северонемецкому
// пространству, потому что не входил в Гольштейн.
const ZONES = [
  {
    id: 'northern-netherlands',
    title: { ru: 'Северные Нидерланды', de: 'Nördliche Niederlande', en: 'Northern Netherlands' },
    slugs: ['northern-netherlands', 'friesland', 'west-friesland', 'groningen-province', 'ommelanden',
      'noord-holland', 'zeeland', 'witmarsum', 'leeuwarden', 'harlingen', 'amsterdam', 'groningen-city',
      'hoorn', 'enkhuizen', 'alkmaar', 'kampen', 'deventer', 'zwolle', 'sappemeer']
  },
  {
    id: 'southern-netherlands',
    title: { ru: 'Южные Нидерланды и Фландрия', de: 'Südliche Niederlande und Flandern', en: 'Southern Netherlands and Flanders' },
    slugs: ['southern-netherlands', 'flanders', 'brabant', 'gent', 'brugge', 'antwerpen', 'mechelen', 'brussel']
  },
  {
    id: 'ostfriesland',
    title: { ru: 'Восточная Фризия', de: 'Ostfriesland', en: 'East Frisia' },
    slugs: ['ostfriesland', 'emden', 'leer', 'norden', 'grafschaft-oldenburg']
  },
  {
    id: 'lower-germany',
    title: { ru: 'Гольштейн, Нижняя Эльба и Нижний Рейн', de: 'Holstein, Unterelbe und Niederrhein', en: 'Holstein, Lower Elbe and Lower Rhine' },
    slugs: ['low-german-region', 'unterelbe', 'holstein', 'schleswig', 'niederrhein', 'herzogtum-kleve',
      'herzogtum-juelich', 'berg', 'hochstift-muenster', 'hamburg', 'koeln', 'emmerich', 'luebeck',
      'friedrichstadt', 'altona']
  }
];

const TYPE_FILTERS = [
  { id: '', label: { ru: 'Все', de: 'Alle', en: 'All' } },
  { id: 'region', label: { ru: 'Регионы', de: 'Regionen', en: 'Regions' } },
  { id: 'province', label: { ru: 'Провинции', de: 'Provinzen', en: 'Provinces' } },
  { id: 'city', label: { ru: 'Города', de: 'Städte', en: 'Cities' } },
  { id: 'settlement', label: { ru: 'Поселения', de: 'Siedlungen', en: 'Settlements' } }
];

const TYPE_LABELS = {
  region: { ru: 'Регион', de: 'Region', en: 'Region' },
  province: { ru: 'Провинция', de: 'Provinz', en: 'Province' },
  city: { ru: 'Город', de: 'Stadt', en: 'City' },
  settlement: { ru: 'Поселение', de: 'Siedlung', en: 'Settlement' },
  estate: { ru: 'Имение', de: 'Gut', en: 'Estate' },
  farmstead: { ru: 'Хутор', de: 'Chutor', en: 'Farmstead' },
  unknown: { ru: 'Не установлено', de: 'Unbestimmt', en: 'Unknown' }
};

// В интерфейсе хранятся только локализованные подписи. Наборы допустимых
// значений живут в apps/api/src/history/domain.js; сюда они не импортируются,
// потому что apps/web собирается отдельно. Совпадение ключей проверяется тестом.
const HISTORICAL_STATUS_LABELS = {
  continuing: { ru: 'Продолжается', de: 'Besteht fort', en: 'Continuing' },
  ended: { ru: 'Завершено', de: 'Abgeschlossen', en: 'Ended' },
  unknown: { ru: 'Судьба не установлена', de: 'Weiterer Verlauf unbekannt', en: 'Later course unknown' }
};

const PRECISION_LABELS = {
  exact: { ru: 'Точная дата', de: 'Genaues Datum', en: 'Exact date' },
  circa: { ru: 'Приблизительно', de: 'Ungefähr', en: 'Approximate' },
  before: { ru: 'Не позднее', de: 'Nicht später als', en: 'Not later than' },
  after: { ru: 'Не ранее', de: 'Nicht früher als', en: 'Not earlier than' },
  range: { ru: 'Промежуток', de: 'Zeitraum', en: 'Range' },
  unknown: { ru: 'Дата не установлена', de: 'Datum unbekannt', en: 'Date unknown' }
};

const STATUS_LABELS = {
  transition_target: { ru: 'Переходная зона', de: 'Übergangsraum', en: 'Transition area' },
  context_only: { ru: 'Только исторический контекст', de: 'Nur historischer Zusammenhang', en: 'Historical context only' },
  candidate: { ru: 'Кандидат позднего слоя', de: 'Kandidat der späten Schicht', en: 'Late-layer candidate' }
};

const CONFIDENCE_LABELS = {
  primary: { ru: 'Первичный источник', de: 'Primärquelle', en: 'Primary source' },
  secondary: { ru: 'Вторичный источник', de: 'Sekundärquelle', en: 'Secondary source' },
  hypothesis: { ru: 'Предположение', de: 'Annahme', en: 'Hypothesis' }
};

const ROUTE_TYPE_LABELS = {
  religious_migration: { ru: 'Религиозная миграция', de: 'Religiöse Wanderung', en: 'Religious migration' },
  family_network: { ru: 'Семейные связи', de: 'Familiäre Verbindungen', en: 'Family network' },
  church_network: { ru: 'Церковные связи', de: 'Kirchliche Verbindungen', en: 'Church network' },
  language_culture: { ru: 'Язык и культура', de: 'Sprache und Kultur', en: 'Language and culture' },
  publication_network: { ru: 'Книжные связи', de: 'Buchbezogene Verbindungen', en: 'Publishing network' },
  economic_network: { ru: 'Хозяйственные связи', de: 'Wirtschaftliche Verbindungen', en: 'Economic network' },
  other: { ru: 'Прочее', de: 'Sonstiges', en: 'Other' }
};

const ROLE_LABELS = {
  origin: { ru: 'Исход', de: 'Ausgang', en: 'Origin' },
  waypoint: { ru: 'Промежуточная точка', de: 'Zwischenpunkt', en: 'Waypoint' },
  destination: { ru: 'Назначение', de: 'Ziel', en: 'Destination' },
  node: { ru: 'Узел связи', de: 'Knoten', en: 'Node' }
};

const UI = {
  title: { ru: 'История меннонитов', de: 'Geschichte der Mennoniten', en: 'Mennonite History' },
  intro: {
    ru: 'Исторический каталог мест, связанных с возникновением и развитием движения. Периоды ниже — рабочая навигация по разделу, а не абсолютные границы существования общин и миграций.',
    de: 'Historischer Katalog der Orte, die mit Entstehung und Entwicklung der Bewegung verbunden sind. Die Zeiträume unten sind eine Arbeitsnavigation, keine absoluten Grenzen von Gemeinden und Wanderungen.',
    en: 'A historical catalogue of places connected with the rise and development of the movement. The periods below are working navigation, not absolute boundaries of congregations or migrations.'
  },
  linksTitle: { ru: 'Связи с Пруссией и Вислинской дельтой', de: 'Verbindungen zu Preußen und zum Weichseldelta', en: 'Links with Prussia and the Vistula Delta' },
  linksNote: {
    ru: 'Нидерландские, северогерманские и вислинско-прусские общины поддерживали длительные и меняющиеся миграционные, церковные, семейные, языковые и культурные связи.',
    de: 'Niederländische, norddeutsche und weichselpreußische Gemeinden unterhielten langfristige und wandelbare migratorische, kirchliche, familiäre, sprachliche und kulturelle Verbindungen.',
    en: 'Dutch, North German and Vistula-Prussian congregations maintained long-lasting and changing migratory, ecclesiastical, family, linguistic and cultural ties.'
  },
  timeline: { ru: 'Временная шкала', de: 'Zeitleiste', en: 'Timeline' },
  present: { ru: 'настоящее время', de: 'heute', en: 'the present' },
  linesTitle: { ru: 'Две исторические линии', de: 'Zwei historische Linien', en: 'Two historical lines' },
  lineDutch: { ru: 'Нидерландские меннонитские общины', de: 'Niederländische mennonitische Gemeinden', en: 'Dutch Mennonite congregations' },
  lineDutchYears: { ru: 'около 1525 — настоящее время', de: 'um 1525 bis heute', en: 'c. 1525 to the present' },
  lineDutchText: {
    ru: 'Общины в нидерландских землях складываются в 1530–1540-х годах и существуют до настоящего времени. 1525 год — начало раннего анабаптистского движения, а не дата основания меннонитской церкви.',
    de: 'Die Gemeinden in den niederländischen Ländern bilden sich in den 1530er und 1540er Jahren heraus und bestehen bis heute. Das Jahr 1525 ist der Beginn der frühen Täuferbewegung, kein Gründungsdatum einer mennonitischen Kirche.',
    en: 'Congregations in the Dutch lands take shape in the 1530s and 1540s and continue to the present day. The year 1525 marks the beginning of the early Anabaptist movement, not the founding of a Mennonite church.'
  },
  lineMigration: { ru: 'Миграционная линия', de: 'Wanderungslinie', en: 'Migration line' },
  lineMigrationYears: { ru: 'XVI век — 1956', de: '16. Jahrhundert – 1956', en: '16th century – 1956' },
  lineMigrationPath: {
    ru: 'Нидерланды и Северная Германия → Вислинская дельта и Пруссия → Российская империя → СССР и Туркестан',
    de: 'Niederlande und Norddeutschland → Weichseldelta und Preußen → Russisches Reich → UdSSR und Turkestan',
    en: 'The Netherlands and Northern Germany → Vistula delta and Prussia → Russian Empire → USSR and Turkestan'
  },
  lineMigrationText: {
    ru: 'Отдельная линия генеалогического охвата, доведённая до 1956 года. Рубеж 1956 года относится только к русско-советской и туркестанской части и не является концом нидерландской истории.',
    de: 'Eine eigene Linie der genealogischen Erfassung, geführt bis 1956. Die Grenze 1956 betrifft nur den russisch-sowjetischen und turkestanischen Teil und ist nicht das Ende der niederländischen Geschichte.',
    en: 'A separate line of genealogical coverage carried down to 1956. The 1956 boundary applies only to the Russian, Soviet and Turkestan part and is not the end of the Dutch history.'
  },
  linesNote: {
    ru: 'Линии параллельны и связаны между собой. Переселение в Пруссию не прекращает историю нидерландских общин: уходила часть людей, а общины на местах продолжали существовать.',
    de: 'Die Linien verlaufen parallel und sind miteinander verbunden. Die Auswanderung nach Preußen beendet die Geschichte der niederländischen Gemeinden nicht: Es ging ein Teil der Menschen fort, die Gemeinden vor Ort bestanden weiter.',
    en: 'The two lines run in parallel and are connected. The migration to Prussia does not end the history of the Dutch congregations: part of the people left, while the congregations on the ground continued.'
  },
  zones: { ru: 'Зоны', de: 'Räume', en: 'Areas' },
  catalog: { ru: 'Каталог мест', de: 'Ortskatalog', en: 'Catalogue of places' },
  sources: { ru: 'Источники', de: 'Quellen', en: 'Sources' },
  method: { ru: 'О методике', de: 'Zur Methode', en: 'On method' },
  methodText: {
    ru: 'Описания написаны самостоятельно по проверяемым фактам, тексты справочников не воспроизводятся. Утверждения без достаточного подтверждения помечены как вторичные или предположительные, а пробелы фиксируются в рабочем отчёте. Принадлежность конкретной семьи к какому-либо месту подтверждается документами по этому роду, а не общей исторической схемой.',
    de: 'Die Beschreibungen sind eigenständig nach überprüfbaren Angaben verfasst; Texte von Nachschlagewerken werden nicht wiedergegeben. Aussagen ohne ausreichenden Beleg sind als sekundär oder als Annahme gekennzeichnet, Lücken werden im Arbeitsbericht festgehalten. Die Zugehörigkeit einer bestimmten Familie zu einem Ort wird durch Dokumente zu dieser Familie belegt, nicht durch das allgemeine historische Schema.',
    en: 'Descriptions are written independently from verifiable facts; the texts of reference works are not reproduced. Statements without sufficient support are marked as secondary or hypothetical, and gaps are recorded in the working report. A particular family\u2019s connection to a place is established by documents on that family, not by the general historical outline.'
  },
  search: { ru: 'Поиск по названию', de: 'Suche nach Namen', en: 'Search by name' },
  filters: { ru: 'Фильтры', de: 'Filter', en: 'Filters' },
  onlyWithSource: { ru: 'Только с источником', de: 'Nur mit Quelle', en: 'With a source only' },
  statusFilter: { ru: 'Историческая судьба', de: 'Historischer Verlauf', en: 'Historical status' },
  statusAny: { ru: 'Любая', de: 'Beliebig', en: 'Any' },
  clear: { ru: 'Очистить', de: 'Zurücksetzen', en: 'Clear' },
  nothing: { ru: 'Ничего не найдено', de: 'Nichts gefunden', en: 'Nothing found' },
  empty: {
    ru: 'Каталог пока пуст. Данные загружаются вручную скриптом seed-place-catalog.js.',
    de: 'Der Katalog ist noch leer. Die Daten werden manuell mit dem Skript seed-place-catalog.js geladen.',
    en: 'The catalogue is still empty. Data is loaded manually with the seed-place-catalog.js script.'
  },
  loading: { ru: 'Загрузка…', de: 'Wird geladen…', en: 'Loading…' },
  error: { ru: 'Не удалось загрузить каталог', de: 'Der Katalog konnte nicht geladen werden', en: 'The catalogue could not be loaded' },
  close: { ru: 'Закрыть', de: 'Schließen', en: 'Close' },
  partOf: { ru: 'Входит в', de: 'Teil von', en: 'Part of' },
  children: { ru: 'Входящие места', de: 'Untergeordnete Orte', en: 'Places within' },
  names: { ru: 'Варианты названий', de: 'Namensformen', en: 'Name forms' },
  confessions: { ru: 'Конфессии', de: 'Konfessionen', en: 'Confessions' },
  periods: { ru: 'Периоды', de: 'Zeiträume', en: 'Periods' },
  noDescription: {
    ru: 'Проверенного описания пока нет. Пробел зафиксирован в рабочем отчёте.',
    de: 'Eine geprüfte Beschreibung liegt noch nicht vor. Die Lücke ist im Arbeitsbericht vermerkt.',
    en: 'No verified description yet. The gap is recorded in the working report.'
  },
  noSources: { ru: 'Источники не привязаны', de: 'Keine Quellen zugeordnet', en: 'No sources attached' },
  allPeriods: { ru: 'Все периоды', de: 'Alle Zeiträume', en: 'All periods' },
  blocks: { ru: 'Разделы', de: 'Abschnitte', en: 'Sections' },
  notFilled: {
    ru: 'Этот раздел ещё не наполнен. Данные загружаются вручную скриптом seed-place-catalog.js.',
    de: 'Dieser Abschnitt ist noch nicht befüllt. Die Daten werden manuell mit dem Skript seed-place-catalog.js geladen.',
    en: 'This section is not populated yet. Data is loaded manually with the seed-place-catalog.js script.'
  },
  ungrouped: { ru: 'Прочие места', de: 'Weitere Orte', en: 'Other places' }
};

function pick(map, lang) {
  if (!map) return '';
  return map[lang] || map.ru || '';
}

function localized(row, field, lang) {
  if (!row) return '';
  return row[field + '_' + lang] || row[field + '_ru'] || '';
}

// Открытый конец (year_to = null) означает «продолжается», а не «нет данных»:
// нидерландские общины существуют до настоящего времени.
function yearRange(row, lang) {
  if (!row) return '';
  const from = row.year_from;
  const to = row.year_to;
  const continuing = row.historical_status === 'continuing';
  const prefix = row.date_precision === 'circa' ? (lang === 'ru' ? 'около ' : lang === 'de' ? 'um ' : 'c. ') : '';
  if (from && to && from !== to) return prefix + from + '–' + to;
  if (from && continuing) return prefix + from + ' — ' + pick(UI.present, lang);
  if (from) return prefix + String(from);
  if (to) return String(to);
  return '';
}

async function fetchJson(path) {
  const res = await fetch('/api' + path, { credentials: 'include' });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    const error = new Error((data && data.error) || 'REQUEST_FAILED');
    error.status = res.status;
    throw error;
  }
  return data;
}

function ConfidenceBadge({ level, lang }) {
  if (!level) return null;
  return <span className={'hist-badge hist-badge-' + level}>{pick(CONFIDENCE_LABELS[level], lang)}</span>;
}

function PlaceCard({ place, lang, onOpen }) {
  const statusLabel = STATUS_LABELS[place.catalog_status] ? pick(STATUS_LABELS[place.catalog_status], lang) : '';
  const years = yearRange(place, lang);
  return (
    <button type="button" className="hist-card" onClick={() => onOpen(place.id)}>
      <div className="hist-card-type">{pick(TYPE_LABELS[place.place_type], lang)}</div>
      <div className="hist-card-name">{localized(place, 'name', lang)}</div>
      <div className="hist-card-alt">
        {[place.name_ru, place.name_de, place.name_en]
          .filter((value, index, list) => value && list.indexOf(value) === index)
          .join(' · ')}
      </div>
      {place.parent_name_ru && (
        <div className="hist-card-parent">{pick(UI.partOf, lang)}: {place.parent_name_ru}</div>
      )}
      {years && <div className="hist-card-years">{years}</div>}
      <div className="hist-card-foot">
        <ConfidenceBadge level={place.confidence_level} lang={lang} />
        {place.historical_status && place.historical_status !== 'unknown' && (
          <span className={'hist-badge hist-badge-hs-' + place.historical_status}>
            {pick(HISTORICAL_STATUS_LABELS[place.historical_status], lang)}
          </span>
        )}
        {statusLabel && <span className="hist-badge hist-badge-status">{statusLabel}</span>}
        <span className="hist-card-sources">
          {pick(UI.sources, lang)}: {place.source_count || 0}
        </span>
      </div>
    </button>
  );
}

function PlaceDetails({ placeId, lang, onClose, onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    fetchJson('/place-catalog/places/' + placeId)
      .then(result => { if (!cancelled) setData(result); })
      .catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [placeId]);

  if (error) return <div className="hist-details hist-details-error">{pick(UI.error, lang)}</div>;
  if (!data) return <div className="hist-details">{pick(UI.loading, lang)}</div>;

  const { place, children, names, confessions, periods, sources, routes } = data;
  const description = localized(place, 'description', lang);
  const years = yearRange(place, lang);

  return (
    <div className="hist-details">
      <div className="hist-details-head">
        <div>
          <div className="hist-card-type">{pick(TYPE_LABELS[place.place_type], lang)}</div>
          <h3>{localized(place, 'name', lang)}</h3>
          <div className="hist-card-alt">{place.name_ru} · {place.name_de} · {place.name_en}</div>
        </div>
        <button type="button" className="hist-close" onClick={onClose}>{pick(UI.close, lang)}</button>
      </div>

      <div className="hist-details-meta">
        <ConfidenceBadge level={place.confidence_level} lang={lang} />
        {place.historical_status && (
          <span className={'hist-badge hist-badge-hs-' + place.historical_status}>
            {pick(HISTORICAL_STATUS_LABELS[place.historical_status], lang)}
          </span>
        )}
        {place.date_precision && place.date_precision !== 'unknown' && (
          <span className="hist-meta-item">{pick(PRECISION_LABELS[place.date_precision], lang)}</span>
        )}
        {STATUS_LABELS[place.catalog_status] && (
          <span className="hist-badge hist-badge-status">{pick(STATUS_LABELS[place.catalog_status], lang)}</span>
        )}
        {years && <span className="hist-meta-item">{years}</span>}
        {place.parent_name_ru && (
          <span className="hist-meta-item">{pick(UI.partOf, lang)}: {localized(place, 'parent_name', lang) || place.parent_name_ru}</span>
        )}
      </div>

      <p className={description ? 'hist-desc' : 'hist-desc hist-desc-missing'}>
        {description || pick(UI.noDescription, lang)}
      </p>

      {periods.length > 0 && (
        <div className="hist-block">
          <h4>{pick(UI.periods, lang)}</h4>
          <ul className="hist-list">
            {periods.map(p => (
              <li key={p.id}>{localized(p, 'title', lang)} · {yearRange(p, lang)}</li>
            ))}
          </ul>
        </div>
      )}

      {names.length > 0 && (
        <div className="hist-block">
          <h4>{pick(UI.names, lang)}</h4>
          <ul className="hist-list">
            {names.map(n => <li key={n.id}>{n.name} <span className="hist-dim">({n.lang}, {n.name_kind})</span></li>)}
          </ul>
        </div>
      )}

      {confessions.length > 0 && (
        <div className="hist-block">
          <h4>{pick(UI.confessions, lang)}</h4>
          <ul className="hist-list">
            {confessions.map(c => (
              <li key={c.id}>
                {c.confession} <span className="hist-dim">({c.role}{yearRange(c, lang) ? ', ' + yearRange(c, lang) : ''})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {children.length > 0 && (
        <div className="hist-block">
          <h4>{pick(UI.children, lang)}</h4>
          <div className="hist-chiprow">
            {children.map(c => (
              <button type="button" key={c.id} className="hist-chip" onClick={() => onOpen(c.id)}>
                {localized(c, 'name', lang)}
              </button>
            ))}
          </div>
        </div>
      )}

      {routes.length > 0 && (
        <div className="hist-block">
          <h4>{pick(UI.linksTitle, lang)}</h4>
          <ul className="hist-list">
            {routes.map(r => (
              <li key={r.id + r.role}>
                {localized(r, 'title', lang)} <span className="hist-dim">({pick(ROLE_LABELS[r.role], lang)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="hist-block">
        <h4>{pick(UI.sources, lang)}</h4>
        {sources.length === 0 ? (
          <p className="hist-dim">{pick(UI.noSources, lang)}</p>
        ) : (
          <ul className="hist-list">
            {sources.map(s => (
              <li key={s.id}>
                {s.url
                  ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a>
                  : s.title}
                {s.publication ? <span className="hist-dim"> · {s.publication}</span> : null}
                {s.detail ? <span className="hist-dim"> · {s.detail}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function MennoniteHistoryPage() {
  const { lang } = useLang();

  const [activeBlock, setActiveBlock] = useState(BLOCKS[0].id);
  const [periods, setPeriods] = useState([]);
  const [activePeriod, setActivePeriod] = useState('');
  const [places, setPlaces] = useState([]);
  const [events, setEvents] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [sources, setSources] = useState([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [onlyWithSource, setOnlyWithSource] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openPlaceId, setOpenPlaceId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const block = BLOCKS.find(b => b.id === activeBlock) || BLOCKS[0];

  useEffect(() => {
    let cancelled = false;
    setActivePeriod('');
    fetchJson('/place-catalog/periods?scope=' + block.scope)
      .then(result => { if (!cancelled) setPeriods(result.periods || []); })
      .catch(() => { if (!cancelled) setFailed(true); });
    fetchJson('/place-catalog/sources')
      .then(result => { if (!cancelled) setSources(result.sources || []); })
      .catch(() => { /* источники не критичны для отрисовки раздела */ });
    return () => { cancelled = true; };
  }, [block.scope]);

  const loadForPeriod = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const periodSlug = activePeriod || block.period || '';
    const suffix = periodSlug ? '&period=' + encodeURIComponent(periodSlug) : '';
    const eventSuffix = periodSlug ? '?period=' + encodeURIComponent(periodSlug) : '';
    Promise.all([
      fetchJson('/place-catalog/places?section=' + block.section + suffix),
      fetchJson('/place-catalog/events' + eventSuffix),
      fetchJson('/place-catalog/routes' + eventSuffix)
    ])
      .then(([placeResult, eventResult, routeResult]) => {
        if (cancelled) return;
        setPlaces(placeResult.places || []);
        setEvents(eventResult.events || []);
        setRoutes(routeResult.routes || []);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [activePeriod, block.section, block.period]);

  useEffect(() => loadForPeriod(), [loadForPeriod]);

  const visiblePlaces = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return places.filter(place => {
      if (typeFilter && place.place_type !== typeFilter) return false;
      if (statusFilter && place.historical_status !== statusFilter) return false;
      if (onlyWithSource && !(place.source_count > 0)) return false;
      if (!needle) return true;
      const haystack = [place.name_ru, place.name_de, place.name_en, place.modern_name, place.slug]
        .filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }, [places, query, typeFilter, statusFilter, onlyWithSource]);

  const zoneGroups = useMemo(() => {
    if (!block.zones) {
      const byParent = new Map();
      for (const place of visiblePlaces) {
        const key = place.parent_name_ru || '';
        if (!byParent.has(key)) byParent.set(key, []);
        byParent.get(key).push(place);
      }
      const groups = [...byParent.entries()].map(([name, items]) => ({
        zone: { id: name || 'ungrouped', title: name ? { ru: name, de: name, en: name } : UI.ungrouped },
        items
      }));
      return { groups, rest: [] };
    }
    const bySlug = new Map(visiblePlaces.map(place => [place.slug, place]));
    const used = new Set();
    const groups = ZONES.map(zone => {
      const items = [];
      for (const slug of zone.slugs) {
        const place = bySlug.get(slug);
        if (place) { items.push(place); used.add(slug); }
      }
      return { zone, items };
    });
    const rest = visiblePlaces.filter(place => !used.has(place.slug));
    return { groups, rest };
  }, [visiblePlaces, block.zones]);

  const activePeriodRow = periods.find(p => p.slug === activePeriod) || null;
  const hasFilters = Boolean(query || typeFilter || statusFilter || onlyWithSource);

  return (
    <div className="hist-page">
      <header className="hist-hero">
        <div className="hist-eyebrow">GAMLB</div>
        <h2>{pick(UI.title, lang)}</h2>
        <p className="hist-intro">{pick(UI.intro, lang)}</p>
      </header>

      <nav className="hist-blocks" aria-label={pick(UI.blocks, lang)}>
        {BLOCKS.map((item, index) => (
          <button
            type="button"
            key={item.id}
            className={'hist-block-tab' + (item.id === activeBlock ? ' is-active' : '')}
            onClick={() => setActiveBlock(item.id)}
          >
            <span className="hist-block-num">{index + 1}</span>
            <span className="hist-block-name">{pick(item.title, lang)}</span>
            {pick(item.subtitle, lang) && (
              <span className="hist-block-sub">{pick(item.subtitle, lang)}</span>
            )}
          </button>
        ))}
      </nav>

      {block.zones && <section className="hist-lines">
        <h3>{pick(UI.linesTitle, lang)}</h3>
        <div className="hist-lines-grid">
          <div className="hist-line">
            <div className="hist-line-years">{pick(UI.lineDutchYears, lang)}</div>
            <div className="hist-line-title">{pick(UI.lineDutch, lang)}</div>
            <p>{pick(UI.lineDutchText, lang)}</p>
          </div>
          <div className="hist-line">
            <div className="hist-line-years">{pick(UI.lineMigrationYears, lang)}</div>
            <div className="hist-line-title">{pick(UI.lineMigration, lang)}</div>
            <div className="hist-line-path">{pick(UI.lineMigrationPath, lang)}</div>
            <p>{pick(UI.lineMigrationText, lang)}</p>
          </div>
        </div>
        <p className="hist-note">{pick(UI.linesNote, lang)}</p>
      </section>}

      <nav className="hist-periods" aria-label={pick(UI.periods, lang)}>
        <button
          type="button"
          className={'hist-period' + (activePeriod === '' ? ' is-active' : '')}
          onClick={() => setActivePeriod('')}
        >
          <span className="hist-period-title">{pick(UI.allPeriods, lang)}</span>
        </button>
        {periods.map(period => (
          <button
            type="button"
            key={period.id}
            className={'hist-period' + (activePeriod === period.slug ? ' is-active' : '')}
            onClick={() => setActivePeriod(period.slug)}
          >
            <span className="hist-period-years">{yearRange(period, lang)}</span>
            <span className="hist-period-title">{localized(period, 'title', lang)}</span>
          </button>
        ))}
      </nav>

      {activePeriodRow && (
        <section className="hist-period-intro">
          {localized(activePeriodRow, 'subtitle', lang) && (
            <div className="hist-period-subtitle">{localized(activePeriodRow, 'subtitle', lang)}</div>
          )}
          <p>{localized(activePeriodRow, 'summary', lang)}</p>
        </section>
      )}

      {failed && <div className="hist-alert">{pick(UI.error, lang)}</div>}

      {events.length > 0 && (
        <section className="hist-section">
          <h3>{pick(UI.timeline, lang)}</h3>
          <ol className="hist-timeline">
            {events.map(event => (
              <li key={event.id}>
                <div className="hist-timeline-year">{yearRange(event, lang)}</div>
                <div className="hist-timeline-body">
                  <div className="hist-timeline-title">{localized(event, 'title', lang)}</div>
                  <p>{localized(event, 'description', lang)}</p>
                  <div className="hist-timeline-meta">
                    <ConfidenceBadge level={event.confidence_level} lang={lang} />
                    {(event.sources || []).map(source => (
                      source.url
                        ? <a key={source.id} className="hist-src-link" href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a>
                        : <span key={source.id} className="hist-dim">{source.title}</span>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="hist-section">
        <div className="hist-toolbar">
          <input
            type="search"
            className="hist-search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={pick(UI.search, lang)}
            aria-label={pick(UI.search, lang)}
          />
          <button
            type="button"
            className="hist-filter-btn"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(open => !open)}
          >
            {pick(UI.filters, lang)}
          </button>
          {hasFilters && (
            <button
              type="button"
              className="hist-clear-btn"
              onClick={() => { setQuery(''); setTypeFilter(''); setStatusFilter(''); setOnlyWithSource(false); }}
            >
              {pick(UI.clear, lang)}
            </button>
          )}
        </div>

        {filtersOpen && (
          <div className="hist-filters">
            <div className="hist-chiprow">
              {TYPE_FILTERS.map(filter => (
                <button
                  type="button"
                  key={filter.id || 'all'}
                  className={'hist-chip' + (typeFilter === filter.id ? ' is-active' : '')}
                  onClick={() => setTypeFilter(filter.id)}
                >
                  {pick(filter.label, lang)}
                </button>
              ))}
            </div>
            <label className="hist-checkbox">
              {pick(UI.statusFilter, lang)}
              <select
                className="hist-select"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
              >
                <option value="">{pick(UI.statusAny, lang)}</option>
                {Object.keys(HISTORICAL_STATUS_LABELS).map(value => (
                  <option key={value} value={value}>{pick(HISTORICAL_STATUS_LABELS[value], lang)}</option>
                ))}
              </select>
            </label>
            <label className="hist-checkbox">
              <input type="checkbox" checked={onlyWithSource} onChange={e => setOnlyWithSource(e.target.checked)} />
              {pick(UI.onlyWithSource, lang)}
            </label>
          </div>
        )}

        <h3>{pick(UI.catalog, lang)}</h3>

        {loading && <div className="hist-dim">{pick(UI.loading, lang)}</div>}

        {!loading && places.length === 0 && !failed && (
          <div className="hist-empty">{pick(UI.notFilled, lang)}</div>
        )}

        {!loading && places.length > 0 && visiblePlaces.length === 0 && (
          <div className="hist-empty">{pick(UI.nothing, lang)}</div>
        )}

        {!loading && zoneGroups.groups.map(({ zone, items }) => (
          items.length === 0 ? null : (
            <div className="hist-zone" key={zone.id}>
              <h4>{pick(zone.title, lang)}</h4>
              <div className="hist-grid">
                {items.map(place => <PlaceCard key={place.id} place={place} lang={lang} onOpen={setOpenPlaceId} />)}
              </div>
            </div>
          )
        ))}

        {!loading && zoneGroups.rest.length > 0 && (
          <div className="hist-zone">
            <h4>{pick(UI.zones, lang)}</h4>
            <div className="hist-grid">
              {zoneGroups.rest.map(place => <PlaceCard key={place.id} place={place} lang={lang} onOpen={setOpenPlaceId} />)}
            </div>
          </div>
        )}
      </section>

      {openPlaceId && (
        <PlaceDetails
          placeId={openPlaceId}
          lang={lang}
          onClose={() => setOpenPlaceId(null)}
          onOpen={setOpenPlaceId}
        />
      )}

      <section className="hist-section">
        <h3>{pick(UI.linksTitle, lang)}</h3>
        <p className="hist-note">{pick(UI.linksNote, lang)}</p>
        {routes.length === 0 ? (
          <p className="hist-dim">{pick(UI.nothing, lang)}</p>
        ) : (
          <ul className="hist-routes">
            {routes.map(route => (
              <li key={route.id}>
                <div className="hist-route-title">{localized(route, 'title', lang)}</div>
                <div className="hist-route-meta">
                  <span className="hist-meta-item">{yearRange(route, lang)}</span>
                  {(route.types || []).map(type => (
                    <span key={type} className="hist-badge hist-badge-type">{pick(ROUTE_TYPE_LABELS[type], lang)}</span>
                  ))}
                  <ConfidenceBadge level={route.confidence_level} lang={lang} />
                </div>
                <p>{localized(route, 'description', lang)}</p>
                <div className="hist-chiprow">
                  {(route.places || []).map(item => (
                    <span key={item.placeId + item.role} className="hist-chip hist-chip-static">
                      {item[lang === 'de' ? 'nameDe' : lang === 'en' ? 'nameEn' : 'nameRu']}
                      <span className="hist-dim"> · {pick(ROLE_LABELS[item.role], lang)}</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hist-section">
        <h3>{pick(UI.sources, lang)}</h3>
        {sources.length === 0 ? (
          <p className="hist-dim">{pick(UI.noSources, lang)}</p>
        ) : (
          <ul className="hist-list">
            {sources.map(source => (
              <li key={source.id}>
                {source.url
                  ? <a href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a>
                  : source.title}
                {source.publication ? <span className="hist-dim"> · {source.publication}</span> : null}
                {source.note ? <div className="hist-dim">{source.note}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hist-section">
        <h3>{pick(UI.method, lang)}</h3>
        <p className="hist-note">{pick(UI.methodText, lang)}</p>
      </section>
    </div>
  );
}

export default MapView;
