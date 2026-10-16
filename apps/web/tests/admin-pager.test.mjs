// Расчёт пейджера админки (пользователи, деревья) — без браузера.
// Запуск: node --test apps/web/tests/admin-pager.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { pagerState } from '../src/adminPager.js';

test('одна страница — пейджера нет', () => {
  const s = pagerState({ total: 30, limit: 50, offset: 0, count: 30 });
  assert.equal(s.visible, false);
  assert.equal(s.from, 1);
  assert.equal(s.to, 30);
});

test('пустой список: 0–0, пейджера нет', () => {
  const s = pagerState({ total: 0, limit: 50, offset: 0, count: 0 });
  assert.equal(s.visible, false);
  assert.equal(s.from, 0);
  assert.equal(s.to, 0);
});

test('первая страница из трёх: назад нельзя, вперёд можно', () => {
  const s = pagerState({ total: 120, limit: 50, offset: 0, count: 50 });
  assert.deepEqual([s.visible, s.from, s.to, s.canPrev, s.canNext, s.nextOffset], [true, 1, 50, false, true, 50]);
});

test('последняя неполная страница: 101–120 из 120', () => {
  const s = pagerState({ total: 120, limit: 50, offset: 100, count: 20 });
  assert.deepEqual([s.from, s.to, s.canPrev, s.canNext, s.prevOffset], [101, 120, true, false, 50]);
});

test('ровно по границе: total равен limit — пейджера нет, total = limit + 1 — есть', () => {
  assert.equal(pagerState({ total: 50, limit: 50, offset: 0, count: 50 }).visible, false);
  assert.equal(pagerState({ total: 51, limit: 50, offset: 0, count: 50 }).visible, true);
});

test('записи удалили, пока открыта дальняя страница: пейджер остаётся и ведёт на последнюю', () => {
  const s = pagerState({ total: 60, limit: 50, offset: 100, count: 0 });
  assert.equal(s.visible, true);
  assert.equal(s.outOfRange, true);
  assert.equal(s.lastOffset, 50);
  assert.equal(s.from, 0);
  assert.equal(s.to, 0);
  assert.equal(s.canNext, false);
});

test('total стал 0 на дальней странице: пейджер остаётся, вернуться можно', () => {
  const s = pagerState({ total: 0, limit: 50, offset: 50, count: 0 });
  assert.equal(s.visible, true);
  assert.equal(s.canPrev, true);
  assert.equal(s.prevOffset, 0);
  assert.equal(s.outOfRange, false);
});

test('шаг назад не уходит ниже нуля', () => {
  assert.equal(pagerState({ total: 120, limit: 50, offset: 20, count: 50 }).prevOffset, 0);
});
