// Отдельное явное согласие на сравнение ДНК (WORK_PLAN, Безопасность, 1.26).
// Сравнение и показ совпадений — только при флаге share_for_matching = true И активной записи
// согласия в dna_consents. Без базы: миграция, общий SQL-фрагмент и места его применения
// проверяются по тексту файлов; поведение на данных — scripts/test-dna-privacy.mjs (нужна копия БД).
// Запуск: node --test apps/api/tests/dna-consent.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const migration = () => readFileSync(new URL('../data/migrations/030_dna_consents.sql', import.meta.url), 'utf8');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();

test('миграция 030 только добавляет таблицу согласий и индексы', () => {
  const sql = code(migration());
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|\binsert\b/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(create table if not exists dna_consents|create (unique )?index if not exists)/, statement.slice(0, 60));
  }
  assert.match(sql, /profile_id\s+uuid not null references dna_profiles\(id\) on delete cascade/);
  assert.match(sql, /references users\(id\) on delete set null/);
  assert.match(sql, /create unique index if not exists \w+ on dna_consents \(profile_id\) where withdrawn_at is null/);
  assert.match(sql, /check \(withdrawn_at is null or withdrawn_at >= given_at\)/);
});

test('миграция 030: окончания строк LF, контрольная сумма не зависит от платформы', () => {
  assert.doesNotMatch(migration(), /\r/);
});

test('общий фрагмент: флаг true и активное согласие, псевдоним проверяется', async () => {
  const { sharingSql, DNA_CONSENT_VERSION } = await import('../src/dnaConsent.js');
  const sql = sharingSql('d');
  assert.match(sql, /d\.share_for_matching is true/);
  assert.match(sql, /from dna_consents c where c\.profile_id = d\.id and c\.withdrawn_at is null/);
  assert.match(sharingSql('mp'), /mp\.share_for_matching is true/);
  assert.throws(() => sharingSql('d; drop table users'));
  assert.match(DNA_CONSENT_VERSION, /^\d{4}-\d{2}-v\d+$/);
});

test('очередь: чужие профили и очередь старта берутся только с согласием, а не «всё, кроме отказа»', () => {
  const queue = src('dnaQueue.js');
  assert.doesNotMatch(queue, /is distinct from false/);
  assert.match(queue, /sharingSql\('d'\)/);
});

test('очередь: согласие проверяется до разбора файла в набор генотипов', () => {
  const queue = src('dnaQueue.js');
  const body = queue.slice(queue.indexOf('async function processProfile'));
  const consentAt = body.indexOf('hasActiveConsent');
  const parseAt = body.indexOf('ensureGenotypeStore(profile)');
  assert.ok(consentAt > 0 && parseAt > 0, 'нужны и проверка согласия, и разбор');
  assert.ok(consentAt < parseAt, 'файл без согласия не разбирается');
});

test('Y-ДНК: свои и чужие наборы участвуют только с согласием', () => {
  const ydna = src('ydna.js');
  assert.doesNotMatch(ydna, /is distinct from false/);
  assert.match(ydna, /sharingSql\('d'\)/);
});

test('маршруты: согласие и отзыв есть, включение сравнения без согласия — 409', () => {
  const dna = src('dna.js');
  assert.match(dna, /router\.post\('\/trees\/:treeId\/dna\/profiles\/:profileId\/consent'/);
  assert.match(dna, /router\.delete\('\/trees\/:treeId\/dna\/profiles\/:profileId\/consent'/);
  assert.match(dna, /CONSENT_REQUIRED/);
  assert.match(dna, /hasActiveConsent/);
  assert.doesNotMatch(dna, /share_for_matching !== false/);
  assert.doesNotMatch(dna, /share_for_matching === false/);
});

test('PATCH shareForMatching:false отзывает согласие, а не только снимает флаг', () => {
  const dna = src('dna.js');
  const patch = dna.slice(dna.indexOf("router.patch('/trees/:treeId/dna/profiles/:profileId'"), dna.indexOf("router.post('/trees/:treeId/dna/profiles/:profileId/rematch'"));
  assert.match(patch, /d\.shareForMatching === false[\s\S]*update dna_consents set withdrawn_at = now\(\)/);
});

const web = (name) => readFileSync(new URL('../../web/src/' + name, import.meta.url), 'utf8');

test('версия текста согласия на сервере и в интерфейсе совпадает', () => {
  const server = src('dnaConsent.js').match(/DNA_CONSENT_VERSION = '([^']+)'/)[1];
  const client = web('features/dna/consentVersion.js').match(/DNA_CONSENT_VERSION = '([^']+)'/)[1];
  assert.equal(client, server);
});

test('интерфейс: включение сравнения идёт через окно согласия, а не прямым PATCH', () => {
  const view = web('features/dna/DnaView.jsx');
  assert.match(view, /DnaConsentModal/);
  assert.match(view, /\/consent'/);
  assert.doesNotMatch(view, /shareForMatching/);
  assert.match(view, /p\.consent_active && p\.share_for_matching/);
  assert.match(view, /disabled=\{!agreed \|\| busy\}/);
});

test('текст согласия есть на немецком, английском и русском', () => {
  const i18n = web('i18n.jsx');
  for (const key of ['title', 'text', 'warn', 'withdraw', 'who', 'check', 'accept', 'needed']) {
    const found = i18n.match(new RegExp("'dna-consent-" + key + "':", 'g')) || [];
    assert.equal(found.length, 3, 'dna-consent-' + key);
  }
});

test('список совпадений и счётчик не показывают пары, где у одной из сторон нет согласия', () => {
  const dna = src('dna.js');
  assert.match(dna, /sharingSql\('mp'\)/);
  assert.match(dna, /sharingSql\('own'\)/);
});
