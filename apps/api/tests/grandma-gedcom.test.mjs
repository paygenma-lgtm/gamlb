// Разбор выгрузки GRanDMA для импорта (apps/api/src/grandmaGedcom.js).
//
// Решение владельца 11.10.2026, правила, раздел 51: значения переносятся как
// лежат в файле. Поводом стала ошибка прежнего импорта: дата записи об
// источнике («3 DATE 15 FEB 2025») ложилась на смерть человека.
//
// Запуск: node --test apps/api/tests/grandma-gedcom.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateFrom,
  dateKey,
  decodeGedcom,
  diffEvents,
  firstToken,
  isFullDate,
  normName,
  parseGrandma,
  precisionOf,
  sameDate,
  splitName
} from '../src/grandmaGedcom.js';

const SAMPLE = [
  '0 HEAD',
  '1 CHAR ANSI',
  '0 @I500019@ INDI',
  '1 NAME Heinrich Jacob /Martens/',
  '2 SOUR @S7@',
  '3 PAGE Liebenau',
  '1 SEX M',
  '1 BIRT',
  '2 DATE 28 JAN 1869',
  '2 PLAC Wernersdorf, Molotschna, South Russia',
  '1 DEAT',
  '2 DATE 18 OCT 1942',
  '2 PLAC M\xfchlhausen',
  '1 SOUR @S7@',
  '2 PAGE Heinrich Jacob Martens',
  '2 DATA',
  '3 DATE 15 FEB 2025',
  '3 TEXT Smart Match',
  '1 REFN 160he',
  '1 REFN 500019',
  '1 NOTE Erste Zeile',
  '2 CONT zweite Zeile',
  '2 CONC  und weiter',
  '1 _FGRAVE 147246771',
  '1 OCCU Farming',
  '2 SOUR @S8@',
  '1 BAPM',
  '2 DATE 1870',
  '2 NOTE Taufnotiz',
  '1 CHAN',
  '2 DATE  1 OCT 2026',
  '1 FAMS @F1@',
  '0 @I500020@ INDI',
  '1 NAME Susanna /Boese/',
  '1 SEX F',
  '0 @F1@ FAM',
  '1 HUSB @I500019@',
  '1 WIFE @I500020@',
  '1 CHIL @I3@',
  '2 _FREL Adopted',
  '2 _MREL Adopted',
  '1 MARR',
  '2 DATE 14 DEC 1868',
  '2 SOUR @S7@',
  '3 PAGE 12',
  '1 DIV',
  '2 DATE 1880',
  '0 @S7@ SOUR',
  '1 ABBR Kurz',
  '1 TITL Langer Titel',
  '1 AUTH Penner',
  '1 PUBL Verlag, 1955',
  '1 TEXT Auszug',
  '1 NOTE Hinweis',
  '1 REPO @R1@',
  '1 _ITALIC Y',
  '0 @R1@ REPO',
  '1 NAME Archiv',
  '0 TRLR'
].join('\r\n');

const parsed = parseGrandma(Buffer.from(SAMPLE, 'latin1'));
const heinrich = parsed.people.find((p) => p.gm === '500019');

test('дата записи об источнике не попадает на смерть (замечание владельца 11.10)', () => {
  const death = heinrich.events.find((e) => e.type === 'death');
  assert.equal(death.date, '18 OCT 1942');
  assert.ok(!heinrich.events.some((e) => e.date === '15 FEB 2025'), 'дата источника не стала датой события');
  assert.equal(heinrich.events.find((e) => e.type === 'birth').date, '28 JAN 1869');
});

test('кодировка ANSI читается как Windows-1252: умлаут не портится', () => {
  assert.equal(heinrich.events.find((e) => e.type === 'death').place, 'Mühlhausen');
  assert.equal(decodeGedcom(Buffer.from('1 CHAR UTF-8\n1 X ü', 'utf8')).includes('ü'), true);
  assert.equal(decodeGedcom(Buffer.from([0x31, 0x20, 0x80])).charCodeAt(2), 0x20ac, 'байт 0x80 — знак евро, а не управляющий символ');
  assert.equal(decodeGedcom(Buffer.from([0x93, 0x41, 0x94, 0x96])), '“A”–', 'кавычки и тире Windows-1252');
});

test('номер GRanDMA берётся из REFN, равного номеру записи; другой код — отдельно', () => {
  assert.equal(heinrich.grandmaNumber, '500019');
  assert.deepEqual(heinrich.refn, ['160he']);
});

test('заметка собирается из CONT и CONC без потерь', () => {
  assert.equal(heinrich.notes[0].body, 'Erste Zeile\nzweite Zeile und weiter');
});

test('все события разобраны: рождение, смерть, крещение, профессия; значение и заметка события сохранены', () => {
  const types = heinrich.events.map((e) => e.type);
  for (const type of ['birth', 'death', 'baptism', 'occupation']) assert.ok(types.includes(type), `нет события ${type}`);
  assert.equal(heinrich.events.find((e) => e.type === 'occupation').value, 'Farming');
  assert.deepEqual(heinrich.events.find((e) => e.type === 'baptism').notes, ['Taufnotiz']);
});

test('неизвестные теги человека не теряются: _FGRAVE уходит в extras как есть', () => {
  assert.deepEqual(heinrich.extras, [{ tag: 'fgrave', value: '147246771' }]);
});

test('источники: у человека, у имени и у события — со страницами', () => {
  assert.deepEqual(heinrich.sources, [{ ref: 'S7', page: 'Heinrich Jacob Martens' }]);
  assert.deepEqual(heinrich.nameSources, [{ ref: 'S7', page: 'Liebenau' }]);
  assert.deepEqual(heinrich.events.find((e) => e.type === 'occupation').sources, [{ ref: 'S8', page: null }]);
});

test('дата последнего изменения читается без лишнего пробела', () => {
  assert.equal(heinrich.changed, '1 OCT 2026');
});

test('семья: супруги, ребёнок «Adopted», брак и развод', () => {
  const family = parsed.families[0];
  assert.equal(family.husband, 'I500019');
  assert.equal(family.wife, 'I500020');
  assert.deepEqual(family.children, [{ id: 'I3', adopted: true }]);
  assert.equal(family.events.find((e) => e.type === 'marriage').date, '14 DEC 1868');
  assert.deepEqual(family.events.find((e) => e.type === 'marriage').sources, [{ ref: 'S7', page: '12' }]);
  assert.equal(family.events.find((e) => e.type === 'divorce').date, '1880');
});

test('источник и архив: поля как в файле, неизвестные теги видны', () => {
  const source = parsed.sources.get('S7');
  assert.equal(source.title, 'Langer Titel');
  assert.equal(source.abbreviation, 'Kurz');
  assert.equal(source.author, 'Penner');
  assert.equal(source.publication, 'Verlag, 1955');
  assert.equal(source.text, 'Auszug');
  assert.equal(source.note, 'Hinweis');
  assert.equal(source.repo, 'R1');
  assert.deepEqual(source.ignoredTags, ['_ITALIC']);
  assert.equal(parsed.repos.get('R1').name, 'Archiv');
});

test('пол: M → male, F → female, иначе пусто', () => {
  assert.equal(heinrich.sex, 'male');
  assert.equal(parsed.people.find((p) => p.gm === '500020').sex, 'female');
});

test('имя разделяется как у прежнего импорта', () => {
  assert.deepEqual(splitName('Cornelius /Martens/'), { given: 'Cornelius', surname: 'Martens', suffix: '' });
  assert.deepEqual(splitName('Anna //'), { given: 'Anna', surname: '', suffix: '' });
});

test('даты для сравнения: «13 DEC 1939», «04.09.1992», год, приблизительные', () => {
  assert.deepEqual(dateKey('13 DEC 1939'), { y: 1939, m: 12, d: 13, approx: false });
  assert.deepEqual(dateKey('04.09.1992'), { y: 1992, m: 9, d: 4, approx: false });
  assert.deepEqual(dateKey('1869'), { y: 1869, m: null, d: null, approx: false });
  assert.equal(dateKey('ABT 1814').approx, true);
  assert.equal(dateKey('BET 1985 AND 1989').approx, true);
  assert.equal(dateKey(''), null);
  assert.ok(sameDate(dateKey('27 AUG 1966'), dateKey('27.08.1966')), 'ручная запись и GRanDMA — одна дата');
  assert.ok(!sameDate(dateKey('1966'), dateKey('27 AUG 1966')), 'год и полная дата — не одна дата');
  assert.ok(isFullDate(dateKey('27 AUG 1966')) && !isFullDate(dateKey('1966')));
});

test('точность и дата для базы — как в прежнем импорте', () => {
  assert.equal(precisionOf('ABT 1814'), 'approx');
  assert.equal(precisionOf('bef 1819'), 'before');
  assert.equal(precisionOf('AFT 1900'), 'after');
  assert.equal(precisionOf('13 DEC 1939'), 'exact');
  assert.equal(dateFrom('bef 1819'), '1819-01-01');
  assert.equal(dateFrom('без даты'), null);
});

const dbEvent = (id, event_type, date_original, description = null) => ({ id, event_type, date_original, description });
const fileEvent = (type, date, place = null) => ({ type, date, place, value: null, notes: [], sources: [] });

test('найденный человек: дата и место заменяются значениями GRanDMA, было → стало (решение владельца 11.10)', () => {
  const { updates, add, conflicts } = diffEvents(
    [dbEvent('e1', 'death', '16 AUG 2025', 'Halbstadt')],
    [fileEvent('death', 'ABT 1903', 'Gnadenfeld')]
  );
  assert.deepEqual(updates, [{ id: 'e1', type: 'death', before: { date: '16 AUG 2025', place: 'Halbstadt' }, after: { date: 'ABT 1903', place: 'Gnadenfeld' } }]);
  assert.deepEqual([add, conflicts], [[], []]);
});

test('та же дата в другой записи («27.08.1966» и «27 AUG 1966», «ABT» и «Abt») не заменяется', () => {
  assert.deepEqual(diffEvents([dbEvent('e1', 'birth', '27.08.1966')], [fileEvent('birth', '27 AUG 1966')]).updates, []);
  assert.deepEqual(diffEvents([dbEvent('e1', 'death', 'ABT 1804')], [fileEvent('death', 'Abt 1804')]).updates, []);
});

test('если дата совпала, а место записано иначе — заменяется только место', () => {
  const { updates } = diffEvents(
    [dbEvent('e1', 'death', '8 AUG 2019', 'Hülhorst, Deutschland')],
    [fileEvent('death', '8 AUG 2019', 'Rhaden, Minden-Lübbeke, D.')]
  );
  assert.deepEqual(updates[0].after, { place: 'Rhaden, Minden-Lübbeke, D.' });
});

test('если в GRanDMA даты нет, существующая дата не стирается — расхождение в отчёт', () => {
  const { updates, conflicts } = diffEvents([dbEvent('e1', 'death', '26 NOV 1942')], [fileEvent('death', null)]);
  assert.deepEqual(updates, []);
  assert.deepEqual(conflicts, [{ type: 'death', inTree: '26 NOV 1942', inGrandma: null }]);
});

test('у человека нет смерти в GRanDMA вовсе (Heinrich #908489): ничего не стирается и не добавляется', () => {
  const result = diffEvents(
    [dbEvent('e0', 'birth', '28 JAN 1869'), dbEvent('e1', 'death', '15 FEB 2025')],
    [fileEvent('birth', '28 JAN 1869')]
  );
  assert.deepEqual([result.updates, result.add, result.conflicts], [[], [], []]);
});

test('пустая дата в древе заполняется значением GRanDMA; нового события для того же типа не создаётся', () => {
  const { updates, add } = diffEvents([dbEvent('e1', 'birth', null, 'Wernersdorf')], [fileEvent('birth', '28 JAN 1869')]);
  assert.deepEqual(updates[0].after, { date: '28 JAN 1869' });
  assert.deepEqual(add, []);
});

test('события, которых нет в древе, добавляются; повторяющиеся (место жительства) — отдельной записью', () => {
  assert.equal(diffEvents([], [fileEvent('baptism', '1870', 'Liebenau')]).add.length, 1);
  assert.equal(diffEvents([dbEvent('e1', 'residence', '1900', 'A')], [fileEvent('residence', '1910', 'B')]).add.length, 1);
  assert.equal(diffEvents([dbEvent('e1', 'residence', '1900', 'A')], [fileEvent('residence', '1900', 'A')]).add.length, 0, 'уже есть — не дублируется');
});

test('сопоставление имён: регистр, кавычки, первое имя', () => {
  assert.equal(normName('Johann "Ivan" Peter'), 'johann ivan peter');
  assert.equal(firstToken('Johann Peter'), 'johann');
});
