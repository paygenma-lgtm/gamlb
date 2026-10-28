// F30: POST /user/plan/select — самостоятельно выбирается только активный бесплатный тариф.
// Без базы: проверяется правило isSelfServicePlan и его подключение в маршруте.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { isSelfServicePlan } from '../src/plans.js';

const plansSource = await fs.readFile(fileURLToPath(new URL('../src/plans.js', import.meta.url)), 'utf8');

test('бесплатный активный тариф разрешён (price приходит строкой из pg)', () => {
  assert.equal(isSelfServicePlan({ price: '0', is_active: true }), true);
  assert.equal(isSelfServicePlan({ price: '0.00', is_active: true }), true);
  assert.equal(isSelfServicePlan({ price: 0, is_active: true }), true);
});

test('платный тариф не выбирается самостоятельно', () => {
  for (const price of ['49', '99', '10.5', '0.001', 49]) {
    assert.equal(isSelfServicePlan({ price, is_active: true }), false, `price=${price}`);
  }
});

test('неактивный тариф не выбирается, даже бесплатный', () => {
  assert.equal(isSelfServicePlan({ price: '0', is_active: false }), false);
  assert.equal(isSelfServicePlan({ price: '0', is_active: null }), false);
  assert.equal(isSelfServicePlan({ price: '0' }), false);
});

test('пустая или некорректная цена не считается нулём', () => {
  for (const price of [null, undefined, '', '  ', 'abc']) {
    assert.equal(isSelfServicePlan({ price, is_active: true }), false, `price=${JSON.stringify(price)}`);
  }
  assert.equal(isSelfServicePlan(null), false);
});

test('маршрут select проверяет тариф после 404 и отвечает 403 PLAN_NOT_AVAILABLE', () => {
  const route = plansSource.slice(plansSource.indexOf("router.post('/user/plan/select'"));
  const notFound = route.indexOf("'PLAN_NOT_FOUND'");
  const check = route.indexOf('isSelfServicePlan(plan)');
  const assign = route.indexOf('assignPlanToUser(');
  assert.ok(notFound > 0 && check > notFound, 'проверка тарифа должна идти после 404');
  assert.ok(assign > check, 'назначение тарифа должно идти после проверки');
  assert.match(route, /status\(403\)\.json\(\{ error: 'PLAN_NOT_AVAILABLE' \}\)/);
});
