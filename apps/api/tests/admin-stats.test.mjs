// Расчёты карточек панели администратора — без базы и без диска.
// Запуск: node --test apps/api/tests/admin-stats.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { growthPercent, averageResponseHours, diskUsage } from '../src/adminStats.js';

test('прирост за 30 дней: от числа пользователей 30 дней назад; без базы для сравнения — null', () => {
  assert.equal(growthPercent(150, 120), 25);
  assert.equal(growthPercent(100, 100), 0);
  assert.equal(growthPercent(105, 100), 5);
  assert.equal(growthPercent(1003, 1000), 0.3);
  assert.equal(growthPercent(5, 0), null);
  assert.equal(growthPercent(0, 0), null);
  assert.equal(growthPercent(null, 10), null);
});

test('среднее время решения жалоб в часах: только решённые и отклонённые, без мусора', () => {
  const hour = 3600000;
  const at = (h) => new Date(Date.UTC(2026, 9, 1) + h * hour).toISOString();
  const reports = [
    { status: 'resolved', createdAt: at(0), updatedAt: at(2) },
    { status: 'rejected', createdAt: at(0), updatedAt: at(4) },
    { status: 'new', createdAt: at(0), updatedAt: at(100) },
    { status: 'resolved', createdAt: at(5), updatedAt: at(1) },
    { status: 'resolved', createdAt: 'не дата', updatedAt: at(1) },
    null
  ];
  assert.equal(averageResponseHours(reports), 3);
  assert.equal(averageResponseHours([]), null);
  assert.equal(averageResponseHours(null), null);
});

test('диск: занято и процент как у df (без резерва root), ошибки — null', () => {
  // 100 блоков по 1024: свободно 50, доступно приложению 45.
  const usage = diskUsage({ bsize: 1024, blocks: 100, bfree: 50, bavail: 45 });
  assert.deepEqual(usage, { total: 102400, used: 51200, available: 46080, percent: 52.6 });
  assert.equal(diskUsage(null), null);
  assert.equal(diskUsage({ bsize: 1024, blocks: 0, bfree: 0, bavail: 0 }), null);
  assert.equal(diskUsage({ bsize: 'x', blocks: 10, bfree: 5, bavail: 5 }), null);
});
