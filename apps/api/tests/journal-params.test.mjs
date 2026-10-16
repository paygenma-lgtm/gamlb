// Параметры журнала и снимок для журнала — без базы данных.
// Запуск: node --test apps/api/tests/journal-params.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { journalPageQuery, safeSnapshot, upperBound } from '../src/changeLog.js';

test('offset журнала ограничен сверху: 1e300 — ошибка, а не запрос к базе', () => {
  assert.equal(journalPageQuery.safeParse({ offset: '1e300' }).success, false);
  assert.equal(journalPageQuery.safeParse({ offset: '1000001' }).success, false);
  assert.equal(journalPageQuery.safeParse({ offset: '1000000' }).success, true);
  assert.equal(journalPageQuery.safeParse({ offset: '-1' }).success, false);
});

test('дата журнала ограничена годами 1970–9998: иначе toISOString даёт шестизначный год', () => {
  for (const bad of ['+275760-09-13T00:00:00Z', '9999-12-31', '1969-12-31', 'не дата']) {
    assert.equal(journalPageQuery.safeParse({ from: bad }).success, false, `from=${bad}`);
    assert.equal(journalPageQuery.safeParse({ to: bad }).success, false, `to=${bad}`);
  }
  for (const good of ['2026-10-16', '2026-10-16T12:30:00Z', '1970-01-01', '9998-12-31']) {
    assert.equal(journalPageQuery.safeParse({ from: good }).success, true, `from=${good}`);
    assert.equal(journalPageQuery.safeParse({ to: good }).success, true, `to=${good}`);
  }
  // Граница «до даты» не выходит за 9999 год и остаётся годом из четырёх цифр.
  assert.match(upperBound('9998-12-31').value, /^9999-01-01T/);
});

test('пустые значения в адресе — фильтра нет', () => {
  const r = journalPageQuery.parse({ offset: '', from: '', to: '', actorId: '' });
  assert.equal(r.offset, undefined);
  assert.equal(r.from, undefined);
});

test('сбой снимка для журнала не бросает исключение и даёт null', async () => {
  const broken = { query: async () => { throw new Error('boom'); } };
  const origError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    assert.equal(await safeSnapshot(broken, 'any-id'), null);
  } finally {
    console.error = origError;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /boom/);
});
