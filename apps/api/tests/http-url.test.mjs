import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Пользовательская ссылка принимается только как http/https (находка аудита 31.10.2026:
// zod .url() пропускает javascript:, клик по такой ссылке исполняет скрипт).

const read = (rel) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const SCHEMA_FILES = ['community.js', 'sources.js', 'archive-catalog.js', 'history/domain.js'];

test('все схемы со ссылкой используют общий httpUrl и не используют голый .url()', () => {
  for (const file of SCHEMA_FILES) {
    const text = read(file);
    assert.doesNotMatch(text, /\.url\(\)/, `${file}: остался голый .url()`);
    assert.match(text, /httpUrl/, `${file}: не подключён httpUrl`);
  }
  assert.equal((read('community.js').match(/httpUrl/g) || []).length >= 3, true, 'community.js: схемы события и эксперта (плюс импорт)');
});

const { httpUrl } = await import('../src/httpUrl.js').catch(() => ({ httpUrl: null }));

const ACCEPT = [
  ['https://example.org/a?b=1', 'https://example.org/a?b=1'],
  ['http://example.org', 'http://example.org'],
  ['HTTPS://EXAMPLE.ORG', 'HTTPS://EXAMPLE.ORG'],
  ['  https://example.org  ', 'https://example.org'],
  ['', ''],
  [`https://${'a'.repeat(492)}`, `https://${'a'.repeat(492)}`]
];

const REJECT = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  '\u0001javascript:alert(1)',
  'java\tscript:alert(1)',
  'data:text/html,<script>1</script>',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
  'ftp://example.org',
  'mailto:a@example.org',
  '//evil.example/x',
  '/relative/path',
  'example.org',
  `https://${'a'.repeat(493)}`
];

test('httpUrl: допустимые значения', () => {
  assert.ok(httpUrl, 'модуль apps/api/src/httpUrl.js должен экспортировать httpUrl');
  for (const [input, expected] of ACCEPT) {
    const r = httpUrl.safeParse(input);
    assert.equal(r.success, true, `принять: ${JSON.stringify(input).slice(0, 60)}`);
    assert.equal(r.data, expected);
  }
  assert.equal(httpUrl.safeParse(undefined).success, true, 'поле необязательное');
});

test('httpUrl: опасные и чужие схемы, относительные ссылки и слишком длинные значения отвергаются', () => {
  assert.ok(httpUrl, 'модуль apps/api/src/httpUrl.js должен экспортировать httpUrl');
  for (const input of REJECT) {
    assert.equal(httpUrl.safeParse(input).success, false, `отвергнуть: ${JSON.stringify(input).slice(0, 60)}`);
  }
});
