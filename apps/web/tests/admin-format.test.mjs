// Размер файлов в панели администратора — без браузера.
// Запуск: node --test apps/web/tests/admin-format.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatBytes, countOpenReports, badgeText } from '../src/adminFormat.js';

test('открытые жалобы: новые и в работе; без статуса — новая; нет данных — null', () => {
  assert.equal(countOpenReports(null), null);
  assert.equal(countOpenReports(undefined), null);
  assert.equal(countOpenReports([]), 0);
  const reports = [{ status: 'new' }, { status: 'reviewing' }, { status: 'resolved' }, { status: 'rejected' }, {}, null];
  assert.equal(countOpenReports(reports), 3);
});

test('бейдж меню: пусто при нуле и без данных, 99+ при большом числе', () => {
  assert.equal(badgeText(null), null);
  assert.equal(badgeText(0), null);
  assert.equal(badgeText(7), '7');
  assert.equal(badgeText(99), '99');
  assert.equal(badgeText(100), '99+');
});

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

test('единицы и десятичный знак — на языке сайта', () => {
  assert.equal(formatBytes(1536, 'de'), '1,5 KB');
  assert.equal(formatBytes(1536, 'en'), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 ** 4, 'en'), '5.0 TB');
  assert.equal(formatBytes(512, 'de'), '512 B');
  assert.equal(formatBytes(1536, 'xx'), '1,5 КБ');
});

test('нет данных — прочерк, а не ноль', () => {
  for (const bad of [null, undefined, NaN, -1, Infinity, '12']) assert.equal(formatBytes(bad), '—', String(bad));
});
