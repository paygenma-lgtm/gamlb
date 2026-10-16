// Размер файлов в панели администратора — без браузера.
// Запуск: node --test apps/web/tests/admin-format.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatBytes } from '../src/adminFormat.js';

test('до килобайта — целые байты', () => {
  assert.equal(formatBytes(0), '0 Б');
  assert.equal(formatBytes(1), '1 Б');
  assert.equal(formatBytes(1023), '1023 Б');
});

test('двоичный счёт, как в Проводнике: 1 КБ = 1024 Б, запятая, один знак до 10', () => {
  assert.equal(formatBytes(1024), '1,0 КБ');
  assert.equal(formatBytes(1536), '1,5 КБ');
  assert.equal(formatBytes(10240), '10 КБ');
  assert.equal(formatBytes(1048576), '1,0 МБ');
  assert.equal(formatBytes(5 * 1024 ** 4), '5,0 ТБ');
});

test('округление не показывает 1024 в прежней единице', () => {
  assert.equal(formatBytes(1048575), '1,0 МБ');
  assert.equal(formatBytes(1024 * 1024 - 1), '1,0 МБ');
});

test('нет данных — прочерк, а не ноль', () => {
  for (const bad of [null, undefined, NaN, -1, Infinity, '12']) assert.equal(formatBytes(bad), '—', String(bad));
});
