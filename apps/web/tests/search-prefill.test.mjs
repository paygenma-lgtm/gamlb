import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { prefillFromSearch } from '../src/searchPrefill.js';

test('поля из адреса: имя, фамилия, годы, места, родные', () => {
  const result = prefillFromSearch(
    '?firstName=Peter&lastName=Martens&birthYear=1911&birthPlace=Chortitza&deathYear=1971&deathPlace=Canada&fatherName=Heinrich&motherName=Anna&spouseName=Maria'
  );
  assert.deepEqual(result.filters, {
    firstName: 'Peter',
    lastName: 'Martens',
    birthPlace: 'Chortitza',
    deathPlace: 'Canada',
    fatherName: 'Heinrich',
    motherName: 'Anna',
    spouseName: 'Maria',
    birthYear: '1911',
    deathYear: '1971',
  });
  assert.deepEqual(result.openChips, { father: true, mother: true, spouse: true, death: true });
});

test('кириллица и пробелы чистятся, длина ограничена', () => {
  const result = prefillFromSearch('?firstName=%20%20Иван%20%20Петрович%20&lastName=' + 'A'.repeat(300));
  assert.equal(result.filters.firstName, 'Иван Петрович');
  assert.equal(result.filters.lastName.length, 100);
  assert.deepEqual(result.openChips, {});
});

test('управляющие знаки заменяются пробелом', () => {
  const result = prefillFromSearch('?firstName=A%00B%0AC%1FD');
  assert.equal(result.filters.firstName, 'A B C D');
});

test('год: только четыре цифры в пределах 1400–2100', () => {
  assert.equal(prefillFromSearch('?birthYear=1399&firstName=X').filters.birthYear, undefined);
  assert.equal(prefillFromSearch('?birthYear=2101&firstName=X').filters.birthYear, undefined);
  assert.equal(prefillFromSearch('?birthYear=19x1&firstName=X').filters.birthYear, undefined);
  assert.equal(prefillFromSearch('?birthYear=1400&firstName=X').filters.birthYear, '1400');
  assert.equal(prefillFromSearch('?birthYear=2100&firstName=X').filters.birthYear, '2100');
  assert.equal(prefillFromSearch('?deathYear=%201900%20').filters.deathYear, '1900');
});

test('чужие параметры игнорируются: q, type, sort, page, gender, сам адрес не расширяет запрос', () => {
  assert.equal(prefillFromSearch('?q=secret&type=trees&sort=name_asc&page=9&gender=male&exact=true'), null);
  const result = prefillFromSearch('?firstName=Anna&q=secret&type=trees&gender=female');
  assert.deepEqual(Object.keys(result.filters), ['firstName']);
});

test('пустой адрес, не строка, повторы и странные значения не ломают разбор', () => {
  assert.equal(prefillFromSearch(''), null);
  assert.equal(prefillFromSearch(undefined), null);
  assert.equal(prefillFromSearch(null), null);
  assert.equal(prefillFromSearch(42), null);
  assert.equal(prefillFromSearch('?firstName=&lastName=%20'), null);
  assert.equal(prefillFromSearch('?firstName=A&firstName=B').filters.firstName, 'A');
});

test('SearchPage: поля из адреса читаются при открытии, запрос запускается сам и не пишется в историю', () => {
  const source = readFileSync(new URL('../src/SearchPage.jsx', import.meta.url), 'utf8');
  assert.match(source, /from '\.\/searchPrefill\.js'/);
  assert.match(source, /prefillFromSearch\(window\.location\.search\)/);
  // Автозапуск: LOAD полей и setSearchRequest в одном эффекте; recordSearch в нём не вызывается.
  const effect = source.slice(source.indexOf('prefillFromSearch(window.location.search)'));
  const block = effect.slice(0, effect.indexOf('}, []);') + 7);
  assert.match(block, /dispatch\(\{ type: 'LOAD'/);
  assert.match(block, /setSearchRequest\(request\)/);
  assert.match(block, /setOpenChips\(/);
  assert.doesNotMatch(block, /recordSearch/);
});
