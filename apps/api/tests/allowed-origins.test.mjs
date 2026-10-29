// FRONTEND_ORIGIN: один адрес или список через запятую (csrf.js).
//
// Запуск: node --test apps/api/tests/allowed-origins.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-value-at-least-32-chars-long';
const { parseAllowedOrigins, checkRequestOrigin } = await import('../src/csrf.js');

const FALLBACK = 'http://localhost:3000';

test('один адрес остаётся одним адресом', () => {
  assert.deepEqual(parseAllowedOrigins('https://gamlb.org', FALLBACK), ['https://gamlb.org']);
});

test('список через запятую: пробелы, завершающий слеш и путь отбрасываются, повторы убираются', () => {
  assert.deepEqual(
    parseAllowedOrigins(' https://gamlb.org/ , https://www.gamlb.org/app,https://gamlb.org', FALLBACK),
    ['https://gamlb.org', 'https://www.gamlb.org']
  );
});

test('пустое значение и мусор заменяются запасным адресом, «null» не попадает в список', () => {
  assert.deepEqual(parseAllowedOrigins('', FALLBACK), [FALLBACK]);
  assert.deepEqual(parseAllowedOrigins(undefined, FALLBACK), [FALLBACK]);
  assert.deepEqual(parseAllowedOrigins('gamlb.org, ,not a url', FALLBACK), [FALLBACK]);
});

test('запрос с любого из двух адресов проходит, с чужого — нет', () => {
  const allowed = parseAllowedOrigins('https://gamlb.org,https://www.gamlb.org', FALLBACK);
  const req = (origin) => ({ get: (name) => (name === 'origin' ? origin : undefined) });
  assert.equal(checkRequestOrigin(req('https://gamlb.org'), allowed), null);
  assert.equal(checkRequestOrigin(req('https://www.gamlb.org'), allowed), null);
  assert.equal(checkRequestOrigin(req('https://evil.example'), allowed), 'CSRF_ORIGIN_NOT_ALLOWED');
  assert.equal(checkRequestOrigin(req('http://gamlb.org'), allowed), 'CSRF_ORIGIN_NOT_ALLOWED');
});
