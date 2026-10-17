// Страницы списков админки (пользователи, деревья) — разбор параметров без базы данных.
// Запуск: node --test apps/api/tests/admin-paging.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { adminPageQuery, adminUsersQuery, escapeLike, DEFAULT_LIMIT, MAX_LIMIT, MAX_OFFSET } from '../src/adminPaging.js';

test('по умолчанию 50 записей с нуля', () => {
  assert.deepEqual(adminPageQuery.parse({}), { limit: DEFAULT_LIMIT, offset: 0 });
  assert.equal(DEFAULT_LIMIT, 50);
  assert.deepEqual(adminPageQuery.parse({ limit: '', offset: '' }), { limit: 50, offset: 0 });
});

test('limit больше 200 урезается до 200', () => {
  assert.equal(MAX_LIMIT, 200);
  assert.equal(adminPageQuery.parse({ limit: '201' }).limit, 200);
  assert.equal(adminPageQuery.parse({ limit: '1000000' }).limit, 200);
  assert.equal(adminPageQuery.parse({ limit: '200' }).limit, 200);
  assert.equal(adminPageQuery.parse({ limit: '1' }).limit, 1);
});

test('limit 0, отрицательный, нечисло и дробное — ошибка (400), а не молчаливая замена', () => {
  for (const bad of ['0', '-1', '-50', 'abc', '1.5', ' ', 'NaN']) {
    assert.equal(adminPageQuery.safeParse({ limit: bad }).success, false, `limit=${bad}`);
  }
  // Повторяющийся параметр приходит массивом.
  assert.equal(adminPageQuery.safeParse({ limit: ['1', '2'] }).success, false);
});

test('offset: 0…1 000 000, иначе ошибка', () => {
  assert.equal(MAX_OFFSET, 1_000_000);
  assert.equal(adminPageQuery.parse({ offset: '1000000' }).offset, 1_000_000);
  for (const bad of ['1000001', '-1', '1e300', 'abc', '2.5']) {
    assert.equal(adminPageQuery.safeParse({ offset: bad }).success, false, `offset=${bad}`);
  }
});

test('пользователи: пустые q и status — фильтра нет, q обрезается по краям', () => {
  assert.deepEqual(adminUsersQuery.parse({ q: '', status: '' }), { limit: 50, offset: 0 });
  assert.equal(adminUsersQuery.parse({ q: '  Иван ' }).q, 'Иван');
  assert.equal(adminUsersQuery.parse({ q: '   ' }).q, undefined);
});

test('пользователи: status только active или blocked, q не длиннее 200 и не массив', () => {
  assert.equal(adminUsersQuery.parse({ status: 'blocked' }).status, 'blocked');
  assert.equal(adminUsersQuery.safeParse({ status: 'deleted' }).success, false);
  assert.equal(adminUsersQuery.safeParse({ q: 'a'.repeat(201) }).success, false);
  assert.equal(adminUsersQuery.safeParse({ q: 'a'.repeat(200) }).success, true);
  assert.equal(adminUsersQuery.safeParse({ q: ['a', 'b'] }).success, false);
});

test('escapeLike экранирует обратную косую, % и _ и ничего больше', () => {
  assert.equal(escapeLike('100%_x'), '100\\%\\_x');
  assert.equal(escapeLike('a\\b'), 'a\\\\b');
  assert.equal(escapeLike('\\%'), '\\\\\\%');
  assert.equal(escapeLike("o'brien"), "o'brien");
  assert.equal(escapeLike('Иван'), 'Иван');
});
