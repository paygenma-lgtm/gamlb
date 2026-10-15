// Границы страниц и дат журналов (changeLog.js). Чистые функции, БД не нужна.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { clampPage, upperBound, MAX_OFFSET, DATE_FILTER_MIN, DATE_FILTER_MAX } from '../src/changeLog.js';

test('limit: пустой, нулевой и отрицательный дают 50, большой режется до 200', () => {
  assert.equal(clampPage({}).limit, 50);
  assert.equal(clampPage({ limit: 0 }).limit, 50);
  assert.equal(clampPage({ limit: -5 }).limit, 50);
  assert.equal(clampPage({ limit: 120 }).limit, 120);
  assert.equal(clampPage({ limit: 100000 }).limit, 200);
});

test('offset: отрицательный и нечисло дают 0, огромный режется до MAX_OFFSET', () => {
  assert.equal(MAX_OFFSET, 100000);
  assert.equal(clampPage({ offset: -1 }).offset, 0);
  assert.equal(clampPage({ offset: NaN }).offset, 0);
  assert.equal(clampPage({ offset: 40 }).offset, 40);
  assert.equal(clampPage({ offset: 1e300 }).offset, MAX_OFFSET);
  assert.equal(clampPage({ offset: Infinity }).offset, 0);
});

test('граничные даты фильтров: диапазон 1970-01-01 — 9999-01-01', () => {
  assert.equal(DATE_FILTER_MIN, Date.parse('1970-01-01T00:00:00Z'));
  assert.equal(DATE_FILTER_MAX, Date.parse('9999-01-01T00:00:00Z'));
});

test('upperBound: дата без времени включает весь день, строка со временем — точная граница', () => {
  assert.deepEqual(upperBound('2026-02-28'), { sql: '<', value: '2026-03-01T00:00:00.000Z' });
  assert.deepEqual(upperBound('2026-10-14T10:00:00Z'), { sql: '<=', value: '2026-10-14T10:00:00.000Z' });
});

test('upperBound на верхней допустимой дате остаётся в пределах четырёхзначного года', () => {
  const bound = upperBound('9998-12-31');
  assert.equal(bound.value, '9999-01-01T00:00:00.000Z');
});
