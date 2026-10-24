// Поиск людей во всех деревьях (GET /api/admin/search, группа persons) — без настоящей базы.
// По D48 администратор видит только имя, годы, дерево и владельца: полная дата не уходит.
// Запуск: node --test apps/api/tests/admin-search.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { searchTreePersons, yearOnly } from '../src/adminSearch.js';

const row = (id, birth, death) => ({
  id, givenName: 'Anna', surname: 'Martens', treeName: 'Familie', ownerName: 'Owner',
  birthFound: birth !== undefined, birthOriginal: birth?.[0] ?? null, birthYear: birth?.[1] ?? null,
  deathFound: death !== undefined, deathOriginal: death?.[0] ?? null, deathYear: death?.[1] ?? null
});

const fakeDb = (rows) => {
  const calls = [];
  return { calls, query: async (sql, params) => { calls.push({ sql, params }); return { rows }; } };
};

test('в ответе только годы: полная дата рождения и смерти не уходит', async () => {
  const db = fakeDb([
    row('p1', ['12 MAR 1901', '1901'], ['ABT 1950', '1950']),
    row('p2', ['unbekannt', '1850']),
    row('p3', [null, null], [null, '1888']),
    row('p4', ['BET 1840 AND 1850', '1840'], ['0850', '0850'])
  ]);
  const persons = await searchTreePersons(db, '%mart%');
  assert.deepEqual(persons, [
    { id: 'p1', givenName: 'Anna', surname: 'Martens', birth: '1901', death: '1950', treeName: 'Familie', ownerName: 'Owner' },
    { id: 'p2', givenName: 'Anna', surname: 'Martens', birth: '?', death: null, treeName: 'Familie', ownerName: 'Owner' },
    { id: 'p3', givenName: 'Anna', surname: 'Martens', birth: null, death: '1888', treeName: 'Familie', ownerName: 'Owner' },
    { id: 'p4', givenName: 'Anna', surname: 'Martens', birth: '1840', death: '0850', treeName: 'Familie', ownerName: 'Owner' }
  ]);
  const json = JSON.stringify(persons);
  for (const text of ['MAR', 'ABT', 'BET', 'unbekannt']) assert.equal(json.includes(text), false, text);
  assert.deepEqual(db.calls[0].params, ['%mart%']);
});

test('год: исходная запись главнее разобранной даты; нет события или даты — пусто', () => {
  assert.equal(yearOnly(false, null, null), null);
  assert.equal(yearOnly(true, null, null), null);
  assert.equal(yearOnly(true, '  ', '1850'), '1850');
  assert.equal(yearOnly(true, 'unbekannt', '1850'), '?');
  assert.equal(yearOnly(true, 'FEB 1850', null), '1850');
  assert.equal(yearOnly(true, '1700/01', '1700'), '1700');
  assert.equal(yearOnly(true, 'ABT 850', null), '?');
  assert.equal(yearOnly(true, null, '850'), '?');
});

test('событие выбирается по дате, человек не повторяется при нескольких основных именах', async () => {
  const db = fakeDb([]);
  await searchTreePersons(db, '%x%');
  const { sql } = db.calls[0];
  assert.match(sql, /distinct on \(p\.id\)/);
  assert.equal((sql.match(/order by e\.date_from nulls last, e\.id limit 1/g) || []).length, 2);
  assert.doesNotMatch(sql, /order by e\.id limit 1/);
  assert.match(sql, /limit 10/);
});
