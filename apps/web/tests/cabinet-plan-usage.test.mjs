// Блок «Использование» на вкладке «Тариф и использование» (решение владельца 24.10.2026):
// счётчики аккаунта и занятое место в МБ с одним знаком; запрос только на чтение.
// Тест читает исходники и сам форматтер, как cabinet-tabs.test.mjs.
// Запуск: node --test apps/web/tests/cabinet-plan-usage.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatMegabytes } from '../src/features/cabinet/usageFormat.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');

test('место: пустой архив и один байт — «0,0 МБ»', () => {
  assert.equal(formatMegabytes(0, 'ru'), '0,0 МБ');
  assert.equal(formatMegabytes(1, 'ru'), '0,0 МБ');
});

test('место: границы округления до одного знака', () => {
  assert.equal(formatMegabytes(52428, 'ru'), '0,0 МБ');
  assert.equal(formatMegabytes(52429, 'ru'), '0,1 МБ');
  assert.equal(formatMegabytes(1048575, 'ru'), '1,0 МБ');
  assert.equal(formatMegabytes(1048576, 'ru'), '1,0 МБ');
  assert.equal(formatMegabytes(1572864, 'ru'), '1,5 МБ');
});

test('место: гигабайт остаётся в МБ без перехода в ГБ', () => {
  assert.equal(formatMegabytes(1073741824, 'ru'), '1024,0 МБ');
});

test('место: разделитель и единица по языку', () => {
  assert.equal(formatMegabytes(1572864, 'de'), '1,5 MB');
  assert.equal(formatMegabytes(1572864, 'en'), '1.5 MB');
  assert.equal(formatMegabytes(0, 'en'), '0.0 MB');
});

test('место: нет данных — «—», а не «0,0 МБ»', () => {
  for (const value of [null, undefined, NaN, Infinity, -1, '1048576']) {
    assert.equal(formatMegabytes(value, 'ru'), '—');
  }
});

test('форматтер не зависит от Intl и toLocaleString', async () => {
  const text = await read('features/cabinet/usageFormat.js');
  assert.doesNotMatch(text, /Intl\.|toLocaleString/);
});

test('новые ключи есть во всех трёх словарях ровно по разу', async () => {
  const i18n = await read('i18n.jsx');
  for (const key of ['cab-usage-title', 'cab-usage-desc', 'cab-usage-trees', 'cab-usage-persons', 'cab-usage-files', 'cab-usage-space']) {
    assert.equal(i18n.split(`'${key}':`).length - 1, 3, `ключ ${key} должен быть в DE, EN и RU`);
  }
});

test('вкладка тарифа показывает блок, блок читает /user/usage и ничего не пишет', async () => {
  const view = await read('features/cabinet/CabinetView.jsx');
  assert.match(view, /import UsageBlock from '\.\/UsageBlock\.jsx'/);
  const planView = view.slice(view.indexOf('function PlanView'));
  assert.match(planView, /<UsageBlock\/>/);
  const block = await read('features/cabinet/UsageBlock.jsx');
  assert.match(block, /apiFetch\('\/user\/usage'\)/);
  assert.doesNotMatch(block, /method\s*:/, 'блок использования только читает');
  assert.doesNotMatch(block, /import .*CabinetView/, 'нет циклического импорта кабинета');
});

test('карточка тарифа не менялась: PlanCard по-прежнему получает только plan', async () => {
  const view = await read('features/cabinet/CabinetView.jsx');
  assert.match(view, /function PlanCard\(\{ plan \}\)/);
});
