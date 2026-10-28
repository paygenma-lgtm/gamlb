// Страница тарифов на вкладке «Тариф и использование» (D76): форматирование данных тарифов,
// сопоставление текущего тарифа, отсутствие оплаты и записи. Тест читает исходники и сами форматтеры,
// как cabinet-tabs.test.mjs. Запуск: node --test apps/web/tests/cabinet-plans.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  featureKeys, formatCount, formatExpiry, formatLimit, formatPrice, isCurrentPlan, isPaidPlan
} from '../src/features/cabinet/plansFormat.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');
const NBSP = ' ';

test('цена: pg отдаёт строки, целое без копеек', () => {
  assert.equal(formatPrice('49', 'EUR', 'ru'), `49${NBSP}€`);
  assert.equal(formatPrice('49.00', 'EUR', 'de'), `49${NBSP}€`);
  assert.equal(formatPrice('79', 'EUR', 'en'), '€79');
});

test('цена: дробная — два знака и разделитель по языку', () => {
  assert.equal(formatPrice('49.5', 'EUR', 'ru'), `49,50${NBSP}€`);
  assert.equal(formatPrice('49.5', 'EUR', 'en'), '€49.50');
});

test('цена: ноль — null (подпись «Бесплатно» берётся из словаря), мусор — «—»', () => {
  assert.equal(formatPrice('0', 'EUR', 'ru'), null);
  assert.equal(formatPrice('0.00', 'EUR', 'ru'), null);
  for (const bad of [null, undefined, '', 'abc', '-5']) assert.equal(formatPrice(bad, 'EUR', 'ru'), '—');
});

test('цена: другая валюта — код вместо знака', () => {
  assert.equal(formatPrice('10', 'usd', 'ru'), `10${NBSP}USD`);
});

test('число: разделитель тысяч по языку', () => {
  assert.equal(formatCount(1500, 'ru'), `1${NBSP}500`);
  assert.equal(formatCount(1500, 'de'), '1.500');
  assert.equal(formatCount(1500, 'en'), '1,500');
  assert.equal(formatCount(500, 'ru'), '500');
});

test('лимит: null — «без ограничений», а 0 остаётся нулём', () => {
  assert.equal(formatLimit(null, 'ru', 'без ограничений'), 'без ограничений');
  assert.equal(formatLimit(undefined, 'ru', 'без ограничений'), 'без ограничений');
  assert.equal(formatLimit(0, 'ru', 'без ограничений'), '0');
  assert.equal(formatLimit(1500, 'ru', 'без ограничений'), `1${NBSP}500`);
});

test('возможности: только известные, без повторов, не массив — пусто', () => {
  assert.deepEqual(featureKeys(['export', 'forum', 'forum', 'unlimited', 'xyz']), ['forum', 'export']);
  assert.deepEqual(featureKeys(null), []);
  assert.deepEqual(featureKeys('forum'), []);
  assert.deepEqual(featureKeys([]), []);
});

test('платный ли тариф', () => {
  assert.equal(isPaidPlan({ price: '49' }), true);
  assert.equal(isPaidPlan({ price: '0' }), false);
  assert.equal(isPaidPlan({ price: null }), false);
  assert.equal(isPaidPlan(null), false);
});

test('текущий тариф: по planId, по имени, без подписки — бесплатный', () => {
  const free = { id: 'a', name: 'Free', price: '0' };
  const pro = { id: 'b', name: 'Pro', price: '49' };
  assert.equal(isCurrentPlan(pro, { planId: 'b', plan_name: 'Pro' }), true);
  assert.equal(isCurrentPlan(free, { planId: 'b', plan_name: 'Pro' }), false);
  assert.equal(isCurrentPlan(pro, { plan_name: 'Pro' }), true);
  assert.equal(isCurrentPlan(free, null), true);
  assert.equal(isCurrentPlan(pro, null), false);
  assert.equal(isCurrentPlan(null, null), false);
});

test('срок: только корректная дата, формат по языку', () => {
  assert.equal(formatExpiry('2027-04-26T00:00:00.000Z', 'ru'), '26.04.2027');
  assert.equal(formatExpiry('2027-04-26', 'en'), '26/04/2027');
  for (const bad of [null, undefined, '', 'завтра', '2027-13-01', '2027-04-32', 20270426]) {
    assert.equal(formatExpiry(bad, 'ru'), null);
  }
});

test('форматтеры не зависят от Intl и toLocaleString', async () => {
  const text = await read('features/cabinet/plansFormat.js');
  assert.doesNotMatch(text, /Intl\.|toLocaleString/);
});

test('новые ключи есть во всех трёх словарях ровно по разу', async () => {
  const i18n = await read('i18n.jsx');
  const keys = [
    'cab-plans-current', 'cab-plans-soon', 'cab-plans-active', 'cab-plans-free-status', 'cab-plans-people',
    'cab-plans-trees', 'cab-plans-unlimited', 'cab-plans-until', 'cab-plans-includes', 'cab-plans-empty',
    'plan-feat-forum', 'plan-feat-search', 'plan-feat-archive', 'plan-feat-export', 'plan-feat-dna'
  ];
  for (const key of keys) {
    assert.equal(i18n.split(`'${key}':`).length - 1, 3, `ключ ${key} должен быть в DE, EN и RU`);
  }
});

test('ключи блока «Использование» удалены из словарей', async () => {
  const i18n = await read('i18n.jsx');
  assert.doesNotMatch(i18n, /'cab-usage-/);
});

test('вкладка тарифа показывает страницу тарифов, без блока использования', async () => {
  const view = await read('features/cabinet/CabinetView.jsx');
  assert.match(view, /import PlansGrid from '\.\/PlansGrid\.jsx'/);
  const planView = view.slice(view.indexOf('function PlanView'));
  assert.match(planView, /<PlansGrid plan=\{plan\}\/>/);
  assert.doesNotMatch(view, /UsageBlock/);
});

test('страница тарифов только читает /plans, без оплаты, выбора и записи', async () => {
  const grid = await read('features/cabinet/PlansGrid.jsx');
  assert.match(grid, /apiFetch\('\/plans'\)/);
  assert.doesNotMatch(grid, /method\s*:/, 'страница тарифов только читает');
  assert.doesNotMatch(grid, /<button|onClick|plan\/select|plan\/cancel/, 'кнопок выбора и оплаты нет (D15)');
  assert.doesNotMatch(grid, /import .*CabinetView/, 'нет циклического импорта кабинета');
});

test('цены, лимиты и названия тарифов в код не вшиты', async () => {
  const grid = await read('features/cabinet/PlansGrid.jsx');
  assert.doesNotMatch(grid, /\b(49|79|99|1500|500)\b/);
  assert.doesNotMatch(grid, /'(Free|Pro|Max)'/);
});

test('карточка тарифа профиля не менялась: PlanCard по-прежнему получает только plan', async () => {
  const view = await read('features/cabinet/CabinetView.jsx');
  assert.match(view, /function PlanCard\(\{ plan \}\)/);
});

test('сетка: три колонки, ниже 1010 px одна колонка', async () => {
  const css = await read('features/cabinet/cabinet-user.css');
  assert.match(css, /\.plans-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width:1010px\)\{[^}]*\.plans-grid\{grid-template-columns:1fr\}/);
});
