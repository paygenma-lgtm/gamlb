// Тесты чистой логики API — без базы данных.
// Запуск: node --test apps/api/tests/pure.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { clampGenerations, MAX_GENERATIONS, DEFAULT_GENERATIONS } from '../src/pedigree.js';
import { clampCount, clampOffset, buildPageLinks, MAX_COUNT } from '../src/peopleList.js';
import { maskPerson, pickFields, parseFields, isLiving, visibilityCondition } from '../src/privacy.js';

test('глубина родословной ограничена сверху и снизу', () => {
  assert.equal(clampGenerations(4), 4);
  assert.equal(clampGenerations(0), DEFAULT_GENERATIONS);
  assert.equal(clampGenerations(-3), DEFAULT_GENERATIONS);
  assert.equal(clampGenerations('abc'), DEFAULT_GENERATIONS);
  assert.equal(clampGenerations(undefined), DEFAULT_GENERATIONS);
  assert.equal(clampGenerations(1000), MAX_GENERATIONS);
  assert.equal(clampGenerations('9'), 9);
});

test('размер страницы ограничен, смещение не бывает отрицательным', () => {
  assert.equal(clampCount(25), 25);
  assert.equal(clampCount(0), 25);
  assert.equal(clampCount(1000000), MAX_COUNT);
  assert.equal(clampOffset(-5), 0);
  assert.equal(clampOffset('40'), 40);
  assert.equal(clampOffset(undefined), 0);
});

test('живой человек скрыт от чужого, но не от владельца', () => {
  const person = {
    id: 'p1', sex: 'male', givenName: 'Gennadi', surname: 'Martens',
    patronymic: 'Petrowitsch', maidenName: 'Wiebe', avatarDocumentId: 'doc1',
    birthYear: 1966, birthPlace: 'Sowjetskoe', deathYear: null,
    living: true, parentsCount: 2, childrenCount: 4
  };

  const forOwner = maskPerson(person, true);
  assert.equal(forOwner.birthYear, 1966);
  assert.equal(forOwner.birthPlace, 'Sowjetskoe');
  assert.equal(forOwner.givenName, 'Gennadi');

  const forGuest = maskPerson(person, false);
  assert.equal(forGuest.birthYear, undefined, 'год рождения живого скрыт');
  assert.equal(forGuest.birthPlace, undefined, 'место рождения живого скрыто');
  // Решение владельца 02.10 (образец Ancestry): «<Private> Фамилия (девичья)».
  assert.equal(forGuest.givenName, undefined, 'имя живого скрыто');
  assert.equal(forGuest.patronymic, undefined, 'отчество живого скрыто');
  assert.equal(forGuest.sex, undefined, 'пол живого скрыт');
  assert.equal(forGuest.avatarDocumentId, undefined, 'фото живого скрыто');
  assert.equal(forGuest.surname, 'Martens', 'фамилия остаётся');
  assert.equal(forGuest.maidenName, 'Wiebe', 'девичья фамилия остаётся');
  assert.equal(forGuest.living, true);
  assert.equal(forGuest.privacyMasked, true, 'факт скрытия помечен явно');
  assert.equal(forGuest.parentsCount, 2, 'счётчики связей не скрываются');

  // Исходный объект не изменён: один и тот же ряд может попасть
  // в несколько мест ответа.
  assert.equal(person.birthYear, 1966);
});

test('умерший человек не маскируется', () => {
  const person = {
    id: 'p2', givenName: 'Johann', surname: 'Martens',
    birthYear: 1939, deathYear: 2024, birthPlace: 'Tragheimerweide', living: false
  };
  const forGuest = maskPerson(person, false);
  assert.equal(forGuest.birthYear, 1939);
  assert.equal(forGuest.deathYear, 2024);
  assert.equal(forGuest.birthPlace, 'Tragheimerweide');
  assert.equal(forGuest.privacyMasked, undefined);
});

test('признак «жив» считается по статусу и дате смерти', () => {
  assert.equal(isLiving({ living_status: 'living', death_date: null }), true);
  assert.equal(isLiving({ living_status: 'unknown', death_date: null }), true);
  assert.equal(isLiving({ living_status: 'deceased', death_date: null }), false);
  assert.equal(isLiving({ living_status: 'unknown', death_date: '1942' }), false);
});

test('выбор полей отдаёт только запрошенное, но всегда с идентификатором', () => {
  const person = { id: 'p1', surname: 'Martens', givenName: 'Gennadi', birthYear: 1966 };

  assert.deepEqual(pickFields(person, ['surname']), { id: 'p1', surname: 'Martens' });
  assert.deepEqual(pickFields(person, ['id']), { id: 'p1' });
  assert.deepEqual(pickFields(person, null), person, 'без списка возвращается всё');
  assert.deepEqual(pickFields(person, ['неизвестное']), { id: 'p1' }, 'неизвестное поле игнорируется');

  const masked = { id: 'p2', surname: 'M', privacyMasked: true };
  assert.equal(pickFields(masked, ['surname']).privacyMasked, true,
    'пометка о скрытии не теряется при выборе полей');
});

test('разбор списка полей', () => {
  assert.deepEqual(parseFields('id,surname, birthYear'), ['id', 'surname', 'birthYear']);
  assert.equal(parseFields(''), null);
  assert.equal(parseFields(undefined), null);
  assert.equal(parseFields('  ,  '), null);
});

test('условие видимости подставляет номер параметра, а не значение', () => {
  const cond = visibilityCondition('p', 3);
  assert.ok(cond.includes('$3::boolean'), 'владелец передаётся параметром');
  assert.ok(cond.includes("privacy_status <> 'private'"));
  // В условии не должно быть ничего, что приходит от клиента.
  assert.ok(!cond.includes('undefined'));
});

test('ссылки на страницы сохраняют параметры поиска', () => {
  const links = buildPageLinks('/api/trees/T/people-list',
    { 'q.surname': 'Martens', 'f.sex': 'male' }, 25, 25, 120);

  assert.ok(links.first.includes('offset=0'));
  assert.ok(links.prev.includes('offset=0'));
  assert.ok(links.next.includes('offset=50'));
  assert.ok(links.next.includes('q.surname=Martens'), 'условие поиска переносится');
  assert.ok(links.next.includes('f.sex=male'));
  assert.ok(links.next.includes('count=25'));
});

test('на первой странице нет ссылки назад, на последней — вперёд', () => {
  const firstPage = buildPageLinks('/x', {}, 25, 0, 100);
  assert.equal(firstPage.prev, undefined);
  assert.ok(firstPage.next);

  const lastPage = buildPageLinks('/x', {}, 25, 75, 100);
  assert.ok(lastPage.prev);
  assert.equal(lastPage.next, undefined);

  const single = buildPageLinks('/x', {}, 25, 0, 10);
  assert.equal(single.prev, undefined);
  assert.equal(single.next, undefined);
});
