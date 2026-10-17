// Страна по IP из локального файла DB-IP (D50) — без сети и без настоящего файла.
// Диапазоны ниже — синтетические тестовые данные, не выдержка из DB-IP.
// Запуск: node --test apps/api/tests/geoip.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import { normalizeIp, ipv6ToBigInt, ipv4ToNumber, buildTable, countryIn, startGeoIp, countryOf, geoipState } from '../src/geoip.js';

const LINES = [
  '0.0.0.0,0.255.255.255,ZZ',
  '1.0.0.0,1.0.0.255,AU',
  '1.0.1.0,1.0.3.255,CN',
  '8.8.8.0,8.8.8.255,US',
  '192.168.0.0,192.168.255.255,ZZ',
  '255.255.255.0,255.255.255.255,DE',
  '::,::ffff,ZZ',
  '2001:db8::,2001:db8:ffff:ffff:ffff:ffff:ffff:ffff,NL',
  '2a00:1450::,2a00:1450:ffff:ffff:ffff:ffff:ffff:ffff,DE',
  'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ff00,ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff,FR'
];

test('адрес в единой записи: IPv4 внутри IPv6, зона, регистр, сжатие IPv6; мусор — null', () => {
  assert.equal(normalizeIp('::ffff:1.2.3.4'), '1.2.3.4');
  assert.equal(normalizeIp('::FFFF:1.2.3.4'), '1.2.3.4');
  assert.equal(normalizeIp('2001:0DB8:0:0::1'), '2001:db8::1');
  assert.equal(normalizeIp('fe80::1%eth0'), 'fe80::1');
  assert.equal(normalizeIp('::1'), '::1');
  assert.equal(normalizeIp(' 8.8.8.8 '), '8.8.8.8');
  for (const bad of ['', 'мусор', '1.2.3', '256.1.1.1', '1:2:3', null, undefined, 42]) assert.equal(normalizeIp(bad), null, String(bad));
  assert.equal(ipv4ToNumber('255.255.255.255'), 4294967295);
  assert.equal(ipv6ToBigInt('::ffff:1.2.3.4'), 0xffff01020304n);
  assert.equal(ipv6ToBigInt('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'), (1n << 128n) - 1n);
});

test('поиск: границы диапазонов, промежутки, служебные адреса (ZZ) и частные — null', () => {
  const table = buildTable(LINES);
  assert.equal(table.size, LINES.length);
  assert.equal(countryIn(table, '1.0.0.0'), 'AU');
  assert.equal(countryIn(table, '1.0.0.255'), 'AU');
  assert.equal(countryIn(table, '1.0.1.0'), 'CN');
  assert.equal(countryIn(table, '1.0.4.0'), null);
  assert.equal(countryIn(table, '8.8.8.8'), 'US');
  assert.equal(countryIn(table, '::ffff:8.8.8.8'), 'US');
  assert.equal(countryIn(table, '255.255.255.255'), 'DE');
  assert.equal(countryIn(table, '0.0.0.0'), null);
  assert.equal(countryIn(table, '192.168.1.5'), null);
  assert.equal(countryIn(table, '2001:db8::1'), 'NL');
  assert.equal(countryIn(table, '2a00:1450:4001:80b::200e'), 'DE');
  assert.equal(countryIn(table, 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'), 'FR');
  assert.equal(countryIn(table, '::1'), null);
  assert.equal(countryIn(table, '2002::1'), null);
  assert.equal(countryIn(null, '8.8.8.8'), null);
  assert.equal(countryIn(table, 'мусор'), null);
});

test('файл с нарушенным порядком или неверной строкой не принимается', () => {
  assert.throws(() => buildTable(['8.8.8.0,8.8.8.255,US', '1.0.0.0,1.0.0.255,AU']), /GEOIP_BAD_RANGE/);
  assert.throws(() => buildTable(['1.0.0.0,1.0.0.255,AU', '1.0.0.128,1.0.1.0,CN']), /GEOIP_BAD_RANGE/);
  assert.throws(() => buildTable(['1.0.0.9,1.0.0.1,AU']), /GEOIP_BAD_RANGE/);
  assert.throws(() => buildTable(['1.0.0.0,1.0.0.255,australia']), /GEOIP_BAD_LINE/);
  assert.throws(() => buildTable(['2001:db8::,2001:db8::,NL', '2001:db8::,2001:db8::1,DE']), /GEOIP_BAD_RANGE/);
});

test('загрузка .csv.gz из GEOIP_CSV; нет файла — страна не определяется, сервер не падает', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gamlb-geoip-test-'));
  const originalError = console.error;
  try {
    const file = path.join(dir, 'test.csv.gz');
    writeFileSync(file, zlib.gzipSync(LINES.join('\n') + '\n'));
    const state = await startGeoIp(file);
    assert.equal(state.status, 'ready');
    assert.equal(state.ranges, LINES.length);
    assert.equal(countryOf('8.8.8.8'), 'US');
    console.error = () => {};
    assert.equal((await startGeoIp(path.join(dir, 'нет.csv.gz'))).status, 'failed');
    assert.equal(countryOf('8.8.8.8'), null);
    assert.equal((await startGeoIp('')).status, 'off');
    assert.equal(geoipState().status, 'off');
  } finally {
    console.error = originalError;
    rmSync(dir, { recursive: true, force: true });
  }
});
