import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Вывод пользовательских ссылок: href получает только http/https (находка аудита 31.10.2026).
// Уже сохранённые в базе значения не переписываются, поэтому проверка нужна и на выводе.

const read = (rel) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const { safeHref } = await import('../src/safeHref.js').catch(() => ({ safeHref: null }));

test('safeHref: http и https проходят, значение обрезается по краям', () => {
  assert.ok(safeHref, 'модуль apps/web/src/safeHref.js должен экспортировать safeHref');
  assert.equal(safeHref('https://example.org/a?b=1'), 'https://example.org/a?b=1');
  assert.equal(safeHref('http://example.org'), 'http://example.org');
  assert.equal(safeHref('HTTPS://EXAMPLE.ORG'), 'HTTPS://EXAMPLE.ORG');
  assert.equal(safeHref('  https://example.org  '), 'https://example.org');
});

test('safeHref: опасные схемы, относительные ссылки и пустые значения не дают ссылки', () => {
  assert.ok(safeHref, 'модуль apps/web/src/safeHref.js должен экспортировать safeHref');
  for (const bad of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', '\u0001javascript:alert(1)',
    'java\tscript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:msgbox(1)', 'file:///etc/passwd',
    'ftp://example.org', 'mailto:a@example.org', '//evil.example/x', '/relative/path', 'example.org',
    '', '   ', null, undefined, 42, {}
  ]) {
    assert.equal(safeHref(bad), undefined, `без ссылки: ${JSON.stringify(bad)}`);
  }
});

const OUTPUT_FILES = [
  'main.jsx',
  'SearchPage.jsx',
  'features/sources-gallery/SourcesGalleryView.jsx',
  'features/history-map/HistoryMapView.jsx'
];

test('места вывода пользовательских ссылок идут через safeHref, а не через голый href={….url}', () => {
  for (const file of OUTPUT_FILES) {
    const text = read(file);
    assert.match(text, /safeHref/, `${file}: не подключён safeHref`);
    assert.doesNotMatch(
      text,
      /href=\{(?:ev|ex|r|result|s|source|data\.source)\.(?:url|contact_url)\}/,
      `${file}: href берёт пользовательскую ссылку без проверки`
    );
  }
});
