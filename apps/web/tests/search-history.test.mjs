import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  clearSearchHistory,
  readSearchHistory,
  saveSearchHistory,
  SEARCH_HISTORY_LIMIT,
} from '../src/searchHistory.js';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
    values,
  };
}

test('search history is account-scoped and stores at most four parameter sets', () => {
  const storage = createStorage();
  for (let index = 1; index <= 5; index += 1) {
    assert.equal(saveSearchHistory(storage, 'user-1', { firstName: `Name ${index}` }), true);
  }

  const history = readSearchHistory(storage, 'user-1');
  assert.equal(SEARCH_HISTORY_LIMIT, 4);
  assert.equal(history.items.length, 4);
  assert.equal(history.items[0].params.firstName, 'Name 5');
  assert.equal(history.items.at(-1).params.firstName, 'Name 2');
  assert.deepEqual(readSearchHistory(storage, 'user-2').items, []);
});

test('duplicate queries move to the front without adding another entry', () => {
  const storage = createStorage();
  saveSearchHistory(storage, 'user-1', { firstName: ' Anna  Maria ', lastName: 'Meyer' });
  saveSearchHistory(storage, 'user-1', { firstName: 'Peter', lastName: 'Meyer' });
  saveSearchHistory(storage, 'user-1', { firstName: 'anna maria', lastName: 'meyer' });

  const { items } = readSearchHistory(storage, 'user-1');
  assert.equal(items.length, 2);
  assert.equal(items[0].params.firstName, 'anna maria');
});

test('invalid history data is reported unavailable without throwing', () => {
  const storage = createStorage({ 'gamlb_search_history:user-1': '{bad json' });
  assert.deepEqual(readSearchHistory(storage, 'user-1'), { items: [], available: false });

  const throwingStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
  assert.equal(readSearchHistory(throwingStorage, 'user-1').available, false);
  assert.equal(saveSearchHistory(throwingStorage, 'user-1', { firstName: 'Anna' }), false);
  assert.equal(clearSearchHistory(throwingStorage, 'user-1'), false);
});

test('history stores only allowed, non-empty search parameters and clears per account', () => {
  const storage = createStorage();
  saveSearchHistory(storage, 'user-1', {
    firstName: 'Anna',
    result: { id: 'person-1' },
    birthPlace: '  ',
    exact: true,
  });
  const { items } = readSearchHistory(storage, 'user-1');
  assert.deepEqual(items[0].params, { firstName: 'Anna', exact: true });

  assert.equal(clearSearchHistory(storage, 'user-1'), true);
  assert.deepEqual(readSearchHistory(storage, 'user-1').items, []);
});

test('empty/default form does not create a recent search', () => {
  const storage = createStorage();
  saveSearchHistory(storage, 'user-1', {
    type: 'all',
    gender: 'any',
    period: 'all',
    exact: false,
  });
  assert.deepEqual(readSearchHistory(storage, 'user-1').items, []);
});
