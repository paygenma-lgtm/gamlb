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

test('предел: не больше 200 записей после сортировки, total — сколько было', () => {
  assert.equal(ANNIVERSARY_LIMIT, 200);
  const people = Array.from({ length: 250 }, (_, i) => person({
    id: 'p' + i, given_name: 'N' + String(i).padStart(3, '0'), birth_date: '1990-11-20'
  }));
  const result = buildAnniversaries({ people, marriages: [], isOwner: true, within: 90, today: NOV_15_2026, withTotal: true });
  assert.equal(result.items.length, 200);
  assert.equal(result.total, 250);
});
