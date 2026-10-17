// Список разрешённых IP для админки (D50) — без базы. Адреса из документационных
// диапазонов (203.0.113.0/24, 198.51.100.0/24, 2001:db8::/32), не настоящие.
// Запуск: node --test apps/api/tests/admin-ip-allowlist.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { normalizeEntry, parseAllowlist, ipAllowed, requireAllowedIp, forgetAllowlist, MAX_ALLOWLIST } from '../src/adminIpAllowlist.js';

test('записи списка: адреса и подсети в единой форме; /0, неверный префикс и мусор — отказ', () => {
  assert.equal(normalizeEntry('203.0.113.5'), '203.0.113.5');
  assert.equal(normalizeEntry(' ::ffff:203.0.113.5 '), '203.0.113.5');
  assert.equal(normalizeEntry('203.0.113.0/24'), '203.0.113.0/24');
  assert.equal(normalizeEntry('203.0.113.5/32'), '203.0.113.5');
  assert.equal(normalizeEntry('2001:DB8::/48'), '2001:db8::/48');
  assert.equal(normalizeEntry('2001:db8::1/128'), '2001:db8::1');
  for (const bad of ['203.0.113.0/0', '203.0.113.0/33', '2001:db8::/129', '2001:db8::/0', '203.0.113.0/', '203.0.113.0/x', '1.2.3.4/8/1', 'мусор', '', null]) assert.equal(normalizeEntry(bad), null, String(bad));
});

test('разбор списка: пустые строки пропускаются, повторы убираются, неверная запись — код с записью, предел 100', () => {
  assert.deepEqual(parseAllowlist(['203.0.113.5', '', '  ', '203.0.113.5', '2001:db8::/48']), { list: ['203.0.113.5', '2001:db8::/48'] });
  assert.deepEqual(parseAllowlist([]), { list: [] });
  assert.deepEqual(parseAllowlist(['203.0.113.5', 'не адрес']), { error: 'INVALID_IP_ENTRY', entry: 'не адрес' });
  assert.deepEqual(parseAllowlist('203.0.113.5'), { error: 'INVALID_ALLOWLIST' });
  assert.equal(MAX_ALLOWLIST, 100);
  const many = Array.from({ length: 101 }, (_v, i) => `198.51.100.${i}`);
  assert.deepEqual(parseAllowlist(many), { error: 'ALLOWLIST_TOO_LONG' });
});

test('проверка адреса: точный адрес, подсеть IPv4 и IPv6, IPv4 внутри IPv6', () => {
  const list = ['203.0.113.5', '198.51.100.0/24', '2001:db8:1::/48'];
  assert.equal(ipAllowed(list, '203.0.113.5'), true);
  assert.equal(ipAllowed(list, '::ffff:203.0.113.5'), true);
  assert.equal(ipAllowed(list, '203.0.113.6'), false);
  assert.equal(ipAllowed(list, '198.51.100.200'), true);
  assert.equal(ipAllowed(list, '198.51.101.1'), false);
  assert.equal(ipAllowed(list, '2001:db8:1:ffff::1'), true);
  assert.equal(ipAllowed(list, '2001:db8:2::1'), false);
  assert.equal(ipAllowed(list, 'мусор'), false);
  assert.equal(ipAllowed(list, undefined), false);
});

function run(middleware, ip) {
  return new Promise((resolve) => {
    const res = { status(code) { this.code = code; return this; }, json(body) { resolve({ status: this.code, body }); } };
    middleware({ ip }, res, () => resolve({ next: true }));
  });
}
const dbWith = (value) => ({ query: async (sql) => (/to_regclass/.test(sql) ? { rows: [{ ok: true }] } : { rows: value === undefined ? [] : [{ value }] }) });

test('замок админки: пустой список пускает, адрес не из списка — 403, выключатель и сбой базы пускают', async () => {
  forgetAllowlist();
  assert.deepEqual(await run(requireAllowedIp(dbWith([])), '198.51.100.1'), { next: true });
  forgetAllowlist();
  assert.deepEqual(await run(requireAllowedIp(dbWith(['203.0.113.5'])), '203.0.113.5'), { next: true });
  forgetAllowlist();
  assert.deepEqual(await run(requireAllowedIp(dbWith(['203.0.113.5'])), '198.51.100.1'), { status: 403, body: { error: 'ADMIN_IP_NOT_ALLOWED' } });
  forgetAllowlist();
  process.env.ADMIN_IP_ALLOWLIST_OFF = 'true';
  try { assert.deepEqual(await run(requireAllowedIp(dbWith(['203.0.113.5'])), '198.51.100.1'), { next: true }); }
  finally { delete process.env.ADMIN_IP_ALLOWLIST_OFF; }
  forgetAllowlist();
  const originalError = console.error;
  console.error = () => {};
  try { assert.deepEqual(await run(requireAllowedIp({ query: async () => { throw new Error('db down'); } }), '198.51.100.1'), { next: true }); }
  finally { console.error = originalError; }
  forgetAllowlist();
});

test('замок стоит только на /api/admin, после проверки администратора и до второго шага', () => {
  const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(server, /app\.use\('\/api\/admin', requireUser, requireAdmin, requireAllowedIp\(\), requireAdminMfa, adminRouter\);/);
  assert.doesNotMatch(server, /'\/api\/grandma-ref'[^\n]*requireAllowedIp/);
  assert.doesNotMatch(server, /'\/api\/auth\/totp'[^\n]*requireAllowedIp/);
});

test('сохранение списка: без своего адреса — отказ, в журнал пишется сам список', () => {
  const admin = readFileSync(new URL('../src/admin.js', import.meta.url), 'utf8');
  const route = admin.slice(admin.indexOf("router.put('/settings/ip-allowlist'"), admin.indexOf("// Переключатели панели"));
  assert.match(route, /OWN_IP_REQUIRED/);
  assert.match(route, /details: \{ before: \{ list: result\.before \}, after: \{ list: result\.after \} \}/);
  assert.ok(route.indexOf('OWN_IP_REQUIRED') < route.indexOf('writeSetting('));
});
