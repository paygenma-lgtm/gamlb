// Объём документов деревьев для /api/admin/overview — без настоящей базы.
// Запуск: node --test apps/api/tests/admin-media.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readMediaStats } from '../src/adminMedia.js';

const dbReturning = (row) => ({ query: async () => ({ rows: [row] }) });

test('число файлов и байты приходят числами', async () => {
  const stats = await readMediaStats(dbReturning({ files: 12, bytes: '50331648' }));
  assert.deepEqual(stats, { files: 12, bytes: 50331648 });
});

test('пустая таблица — нули, а не null', async () => {
  assert.deepEqual(await readMediaStats(dbReturning({ files: 0, bytes: '0' })), { files: 0, bytes: 0 });
});

test('пять терабайт укладываются в целое число JavaScript', async () => {
  const bytes = String(5 * 1024 ** 4);
  assert.deepEqual(await readMediaStats(dbReturning({ files: 1, bytes })), { files: 1, bytes: 5 * 1024 ** 4 });
});

test('сумма за пределом безопасного целого — bytes null, а не неверное число', async () => {
  const stats = await readMediaStats(dbReturning({ files: 1, bytes: '9007199254740993' }));
  assert.equal(stats.bytes, null);
});

test('источник можно передать функцией; если она бросает (нет DATABASE_URL) — null, а не 500', async () => {
  assert.deepEqual(await readMediaStats(() => dbReturning({ files: 3, bytes: '10' })), { files: 3, bytes: 10 });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(await readMediaStats(() => { throw new Error('DATABASE_URL is not set'); }), null);
  } finally {
    console.error = originalError;
  }
});

test('сбой запроса — null целиком и без исключения', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const db = { query: async () => { throw new Error('boom'); } };
    assert.equal(await readMediaStats(db), null);
  } finally {
    console.error = originalError;
  }
});
