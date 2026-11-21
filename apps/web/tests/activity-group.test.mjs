// Лента обновлений древа: подряд идущие записи одного пользователя и одного типа сворачиваются в одну карточку.
// Запуск: node --test apps/web/tests/activity-group.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupActivity, ACTIVITY_GROUP_WINDOW_MS } from '../src/features/cabinet/activityLabels.js';

const at = (minutes) => new Date(Date.UTC(2026, 10, 21, 12, 0) - minutes * 60 * 1000).toISOString();
const item = (id, minutesAgo, over = {}) => ({
  id, action: 'create', entity_type: 'person', summary: 'Person ' + id, user_name: 'Anna', created_at: at(minutesAgo), ...over
});

test('четыре добавления одним человеком за несколько минут — одна карточка с числом', () => {
  const groups = groupActivity([item(1, 0), item(2, 5), item(3, 9), item(4, 20)]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 4);
  assert.equal(groups[0].id, 1);
  assert.equal(groups[0].created_at, at(0), 'показывается время самой новой записи');
});

test('другой пользователь или другой тип действия разрывают группу, порядок сохраняется', () => {
  const groups = groupActivity([item(1, 0), item(2, 1, { user_name: 'Boris' }), item(3, 2, { action: 'update' }), item(4, 3)]);
  assert.deepEqual(groups.map((g) => g.id), [1, 2, 3, 4]);
  assert.ok(groups.every((g) => g.count === 1));
});

test('пауза больше окна разрывает группу, ровно окно — не разрывает', () => {
  const windowMin = ACTIVITY_GROUP_WINDOW_MS / 60000;
  assert.equal(groupActivity([item(1, 0), item(2, windowMin)]).length, 1);
  assert.equal(groupActivity([item(1, 0), item(2, windowMin + 1)]).length, 2);
});

test('окно считается между соседними записями, а не от самой новой', () => {
  const groups = groupActivity([item(1, 0), item(2, 50), item(3, 100)]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 3);
});

test('записи без имени пользователя не группируются', () => {
  const groups = groupActivity([item(1, 0, { user_name: null }), item(2, 1, { user_name: null })]);
  assert.equal(groups.length, 2);
});

test('подпись: до трёх разных имён, остальное числом; пустые подписи пропускаются', () => {
  const many = groupActivity([1, 2, 3, 4, 5].map((n) => item(n, n)))[0];
  assert.equal(many.summary, 'Person 1, Person 2, Person 3 +2');
  const dup = groupActivity([item(1, 0, { summary: 'X' }), item(2, 1, { summary: 'X' }), item(3, 2, { summary: null })])[0];
  assert.equal(dup.summary, 'X');
  assert.equal(dup.count, 3);
});

test('одиночная запись остаётся как была', () => {
  const [one] = groupActivity([item(7, 0)]);
  assert.equal(one.count, 1);
  assert.equal(one.summary, 'Person 7');
  assert.deepEqual(groupActivity([]), []);
});
