import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNIVERSARY_LIMIT, buildAnniversaries, monthDay, nextOccurrence
} from '../src/anniversaryDates.js';

// Месяц в конструкторе Date с нуля: 15 ноября 2026 — (2026, 10, 15).
const NOV_15_2026 = new Date(2026, 10, 15);
const DEC_20_2026 = new Date(2026, 11, 20);

const person = (extra = {}) => ({
  id: 'p-1', given_name: 'Anna', surname: 'Martens', birth_date: null, death_date: null,
  avatar_document_id: null, open_to_all: false, ...extra
});
const marriage = (extra = {}) => ({
  id: 'r-1', marriage_date: '2000-01-10',
  a_id: 'a-1', a_given: 'Peter', a_surname: 'Martens', a_avatar: 'doc-a',
  b_id: 'b-1', b_given: 'Anna', b_surname: 'Martens', b_avatar: 'doc-b',
  both_open: true, ...extra
});
const build = (over) => buildAnniversaries({
  people: [], marriages: [], isOwner: true, within: 90, today: NOV_15_2026, ...over
});

test('monthDay: годится только настоящая дата (месяц 1–12, день по календарю, 29 февраля допустим)', () => {
  assert.deepEqual(monthDay('2000-02-29'), { year: 2000, month: 2, day: 29 });
  assert.deepEqual(monthDay('29.02.2000'), { year: 2000, month: 2, day: 29 });
  assert.equal(monthDay('1950-00-00'), null);
  assert.equal(monthDay('31.04.1950'), null);
  assert.equal(monthDay('1950-13-01'), null);
  assert.equal(monthDay('1950'), null);
  assert.equal(monthDay(null), null);
});

test('nextOccurrence: ближайшая дата, дни до неё и дата строкой (29 февраля в невисокосный год — 1 марта, как раньше)', () => {
  assert.deepEqual(nextOccurrence(11, 10, NOV_15_2026), { inDays: 360, nextDate: '2027-11-10' });
  assert.deepEqual(nextOccurrence(11, 15, NOV_15_2026), { inDays: 0, nextDate: '2026-11-15' });
  assert.deepEqual(nextOccurrence(2, 29, NOV_15_2026), { inDays: 106, nextDate: '2027-03-01' });
});

test('turns дня рождения считается от года ближайшей даты: родился 10.11.1990, сегодня 15.11.2026 → 37, а не 36', () => {
  const [item] = build({ people: [person({ birth_date: '1990-11-10' })], within: 366 });
  assert.equal(item.type, 'birthday');
  assert.equal(item.turns, 37);
  assert.equal(item.nextDate, '2027-11-10');
});

test('день рождения сегодня: turns без прибавки, inDays 0', () => {
  const [item] = build({ people: [person({ birth_date: '1990-11-15' })] });
  assert.equal(item.turns, 36);
  assert.equal(item.inDays, 0);
});

test('turns годовщины свадьбы: свадьба 10.01.2000, сегодня 20.12.2026 → 27, а не 26', () => {
  const [item] = build({ marriages: [marriage()], today: DEC_20_2026 });
  assert.equal(item.type, 'anniversary');
  assert.equal(item.turns, 27);
  assert.equal(item.nextDate, '2027-01-10');
});

test('свадьба отдаёт обоих людей с фото владельцу; старые поля и имя «A — B» остаются', () => {
  const [item] = build({ marriages: [marriage()], today: DEC_20_2026 });
  assert.equal(item.name, 'Peter Martens — Anna Martens');
  assert.equal(item.relationshipId, 'r-1');
  assert.equal(item.date, '2000-01-10');
  assert.deepEqual(item.people, [
    { id: 'a-1', name: 'Peter Martens', avatarDocumentId: 'doc-a' },
    { id: 'b-1', name: 'Anna Martens', avatarDocumentId: 'doc-b' }
  ]);
});

test('годовщина смерти: владелец видит, день рождения умершего не выдаётся', () => {
  const dead = person({ birth_date: '1930-11-20', death_date: '2006-11-20', avatar_document_id: 'doc-1' });
  const items = build({ people: [dead] });
  assert.deepEqual(items.map(i => i.type), ['death']);
  assert.equal(items[0].turns, 20);
  assert.equal(items[0].date, '2006-11-20');
  assert.equal(items[0].personId, 'p-1');
  assert.deepEqual(items[0].people, [{ id: 'p-1', name: 'Anna Martens', avatarDocumentId: 'doc-1' }]);
});

test('смерть в этом же году: годовщины нет (turns меньше 1)', () => {
  assert.equal(build({ people: [person({ death_date: '2026-11-20' })] }).length, 0);
});

test('живой без даты смерти годовщины смерти не получает', () => {
  const items = build({ people: [person({ birth_date: '1990-12-01' })] });
  assert.deepEqual(items.map(i => i.type), ['birthday']);
});

test('участнику: годовщина смерти только открытого умершего, фото всегда null, дней рождения нет совсем', () => {
  const open = person({ id: 'p-open', given_name: 'Open', death_date: '2006-11-20', avatar_document_id: 'doc-x', open_to_all: true });
  const hidden = person({ id: 'p-hidden', given_name: 'Geheim', death_date: '2006-11-21', open_to_all: false });
  const living = person({ id: 'p-live', given_name: 'Lebendig', birth_date: '1990-11-20' });
  const items = build({ people: [open, hidden, living], isOwner: false });
  assert.deepEqual(items.map(i => i.personId), ['p-open']);
  assert.deepEqual(items[0].people, [{ id: 'p-open', name: 'Open Martens', avatarDocumentId: null }]);
  assert.doesNotMatch(JSON.stringify(items), /Geheim|Lebendig/);
});

test('участнику: свадьба только если оба открыты, фото обоих null', () => {
  const open = build({ marriages: [marriage()], isOwner: false, today: DEC_20_2026 });
  assert.equal(open.length, 1);
  assert.deepEqual(open[0].people.map(p => p.avatarDocumentId), [null, null]);
  assert.equal(build({ marriages: [marriage({ both_open: false })], isOwner: false, today: DEC_20_2026 }).length, 0);
});

test('невалидные даты пропускаются, окно within соблюдается', () => {
  const items = build({
    people: [
      person({ id: 'a', birth_date: '1950-00-00' }),
      person({ id: 'b', birth_date: '31.04.1950' }),
      person({ id: 'c', birth_date: '1990-11-16' }),
      person({ id: 'd', birth_date: '1990-06-01' })
    ]
  });
  assert.deepEqual(items.map(i => i.personId), ['c']);
});

test('сортировка: по дням, затем по типу, затем по имени', () => {
  const people = [
    person({ id: 'b', given_name: 'Boris', birth_date: '1990-11-20' }),
    person({ id: 'a', given_name: 'Anna', birth_date: '1990-11-20' }),
    person({ id: 'c', given_name: 'Clara', death_date: '2000-11-20' }),
    person({ id: 'z', given_name: 'Zoya', birth_date: '1990-11-16' })
  ];
  assert.deepEqual(build({ people }).map(i => i.personId), ['z', 'a', 'b', 'c']);
});

// Режим «два месяца» (слово владельца 08.11.2026): текущий месяц целиком (с прошедшими днями) и следующий.
const NOV_8_2026 = new Date(2026, 10, 8);
const DEC_1_2026 = new Date(2026, 11, 1);
const JAN_15_2027 = new Date(2027, 0, 15);
const FEB_10_2027 = new Date(2027, 1, 10);
const FEB_10_2028 = new Date(2028, 1, 10);
const months2 = (over) => buildAnniversaries({
  people: [], marriages: [], isOwner: true, within: 60, months: 2, today: NOV_8_2026, ...over
});
const born = (id, birth) => person({ id, given_name: id, birth_date: birth });

test('два месяца, 08.11.2026: окно с 01.11 по 31.12, прошедшие дни ноября остаются, 31.10 и 01.01 нет', () => {
  const items = months2({
    people: [
      born('oct31', '1990-10-31'), born('nov01', '1990-11-01'), born('nov03', '1990-11-03'),
      born('nov30', '1990-11-30'), born('dec31', '1990-12-31'), born('jan01', '1990-01-01')
    ]
  });
  assert.deepEqual(items.map(i => i.personId), ['nov01', 'nov03', 'nov30', 'dec31']);
  assert.deepEqual(items.map(i => i.nextDate), ['2026-11-01', '2026-11-03', '2026-11-30', '2026-12-31']);
  assert.equal(items[1].inDays, -5);
  assert.equal(items[1].turns, 36);
});

test('два месяца, 01.12.2026: окно декабрь 2026 + январь 2027, ноябрь пропал, turns от года самой даты', () => {
  const items = months2({
    today: DEC_1_2026,
    people: [born('nov30', '1990-11-30'), born('dec01', '1990-12-01'), born('jan10', '1990-01-10'), born('feb01', '1990-02-01')]
  });
  assert.deepEqual(items.map(i => i.personId), ['dec01', 'jan10']);
  assert.equal(items[1].nextDate, '2027-01-10');
  assert.equal(items[1].turns, 37);
  assert.equal(items[0].turns, 36);
});

test('два месяца: ноябрь не показывает январь, январь не показывает декабрь прошлого года', () => {
  assert.equal(months2({ people: [born('jan', '1990-01-10')] }).length, 0);
  const jan = months2({ today: JAN_15_2027, people: [born('dec', '1990-12-20'), born('jan', '1990-01-10'), born('feb', '1990-02-28'), born('mar', '1990-03-01')] });
  assert.deepEqual(jan.map(i => i.personId), ['jan', 'feb']);
});

test('два месяца: 29 февраля в невисокосный год — 1 марта, в окно январь–февраль не входит, в февраль–март входит', () => {
  const leapBorn = born('leap', '2000-02-29');
  assert.equal(months2({ today: JAN_15_2027, people: [leapBorn] }).length, 0);
  const [march] = months2({ today: FEB_10_2027, people: [leapBorn] });
  assert.equal(march.nextDate, '2027-03-01');
  assert.equal(march.turns, 27);
  const [leapYear] = months2({ today: FEB_10_2028, people: [leapBorn] });
  assert.equal(leapYear.nextDate, '2028-02-29');
  assert.equal(leapYear.turns, 28);
});

test('два месяца: событие этого года или будущее (turns меньше 1) не показывается, годовщина смерти и свадьбы считаются', () => {
  const items = months2({
    people: [born('now', '2026-11-20'), born('future', '2027-12-01'), person({ id: 'd', given_name: 'D', death_date: '2006-11-03' })],
    marriages: [marriage({ marriage_date: '2000-12-10' })]
  });
  assert.deepEqual(items.map(i => i.type + ':' + i.nextDate), ['death:2026-11-03', 'anniversary:2026-12-10']);
  assert.deepEqual(items.map(i => i.turns), [20, 26]);
});

test('два месяца: список не обрезается (250 записей остаются, total равен числу записей)', () => {
  const people = Array.from({ length: 250 }, (_, i) => born('p' + String(i).padStart(3, '0'), '1990-11-20'));
  const result = months2({ people, withTotal: true });
  assert.equal(result.items.length, 250);
  assert.equal(result.total, 250);
  // режим «дни» по-прежнему режет по 200
  assert.equal(build({ people, within: 90, withTotal: true }).items.length, 200);
});

test('два месяца: сортировка по дате (прошедшие дни первыми), затем по типу и имени', () => {
  const items = months2({ people: [born('b', '1990-12-02'), born('a', '1990-11-03'), born('c', '1990-11-03')] });
  assert.deepEqual(items.map(i => i.personId), ['a', 'c', 'b']);
});

test('два месяца: участнику дни рождения живых и закрытые не выдаются, фото null, свадьба только если оба открыты', () => {
  const open = person({ id: 'p-open', given_name: 'Open', death_date: '2006-11-20', avatar_document_id: 'doc-x', open_to_all: true });
  const hidden = person({ id: 'p-hidden', given_name: 'Geheim', death_date: '2006-11-21', open_to_all: false });
  const living = person({ id: 'p-live', given_name: 'Lebendig', birth_date: '1990-11-20', avatar_document_id: 'doc-y' });
  const items = months2({
    people: [open, hidden, living], isOwner: false,
    marriages: [marriage({ marriage_date: '2000-12-10' }), marriage({ id: 'r-2', marriage_date: '2000-12-11', both_open: false })]
  });
  assert.deepEqual(items.map(i => i.type), ['death', 'anniversary']);
  assert.deepEqual(items[0].people, [{ id: 'p-open', name: 'Open Martens', avatarDocumentId: null }]);
  assert.deepEqual(items[1].people.map(p => p.avatarDocumentId), [null, null]);
  assert.doesNotMatch(JSON.stringify(items), /Geheim|Lebendig|doc-/);
});

test('два месяца: последний день окна и первый включаются, режим «дни» без параметра months не меняется', () => {
  const edge = months2({ today: new Date(2026, 10, 30), people: [born('first', '1990-11-01'), born('last', '1990-12-31'), born('out', '1990-01-01')] });
  assert.deepEqual(edge.map(i => i.personId), ['first', 'last']);
  assert.equal(build({ people: [born('x', '1990-11-01')] }).length, 0, 'прошедший день в режиме «дни» уходит на следующий год');
});

test('предел: не больше 200 записей после сортировки, total — сколько было', () => {
  assert.equal(ANNIVERSARY_LIMIT, 200);
  const people = Array.from({ length: 250 }, (_, i) => person({
    id: 'p' + i, given_name: 'N' + String(i).padStart(3, '0'), birth_date: '1990-11-20'
  }));
  const result = buildAnniversaries({ people, marriages: [], isOwner: true, within: 90, today: NOV_15_2026, withTotal: true });
  assert.equal(result.items.length, 200);
  assert.equal(result.total, 250);
});
