// Поиск людей в панели админа отдаёт годы, а не полные даты — без настоящей базы.
// Запуск: node --test apps/api/tests/admin-search.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { searchTreePersons, yearOnly } from '../src/adminSearch.js';

test('год — первая группа ровно из четырёх цифр', () => {
  assert.equal(yearOnly('1850'), '1850');
  assert.equal(yearOnly('15 FEB 2025'), '2025');
  assert.equal(yearOnly('ABT 1804'), '1804');
  assert.equal(yearOnly('BET 1840 AND 1850'), '1840');
  assert.equal(yearOnly('1850/51'), '1850');
  assert.equal(yearOnly('MAR 1850'), '1850');
  assert.equal(yearOnly('1850-03-12'), '1850');
});

test('нет года — null: пусто, пробелы, месяц, три цифры, пять цифр', () => {
  for (const value of [null, undefined, '', '   ', 'MAR', '950', '12345', '18500']) {
    assert.equal(yearOnly(value), null, String(value));
  }
});

test('полная дата в ответ не попадает', async () => {
  const db = { query: async () => ({ rows: [{
    id: 'p1', givenName: 'Anna', surname: 'Test', birthRaw: '15 FEB 2025', deathRaw: 'ABT 1999-07-01',
    treeName: 'Тестовое дерево', ownerName: 'Владелец' }] }) };
  const [person] = await searchTreePersons(db, '%anna%');
  assert.equal(person.birth, '2025');
  assert.equal(person.death, '1999');
  assert.equal('birthRaw' in person, false);
  assert.equal('deathRaw' in person, false);
  assert.doesNotMatch(JSON.stringify(person), /FEB|ABT|07-01/);
});

test('человек без дат — birth и death null', async () => {
  const db = { query: async () => ({ rows: [{ id: 'p2', givenName: 'Bob', surname: 'Test', birthRaw: null, deathRaw: null }] }) };
  const [person] = await searchTreePersons(db, '%bob%');
  assert.equal(person.birth, null);
  assert.equal(person.death, null);
});

test('запрос берёт одно основное имя и детерминированный порядок событий', async () => {
  let sql = '';
  const db = { query: async (text) => { sql = text; return { rows: [] }; } };
  await searchTreePersons(db, '%x%');
  assert.match(sql, /join lateral/);
  assert.match(sql, /order by pn\.id limit 1/);
  assert.match(sql, /order by e\.date_from nulls last, e\.id limit 1/);
  assert.doesNotMatch(sql, /order by e\.id limit 1/);
});
