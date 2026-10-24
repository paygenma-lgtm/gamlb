// Этап 2 согласий ДНК (WORK_PLAN, Безопасность, 1.26): три отдельных согласия на набор —
// rights (право на данные), storage (хранение файла) при загрузке и disclosure (раскрытие
// владельца и дерева совпавшему). Правила — чистые функции (без БД), SQL и маршруты — по тексту.
// Поведение на данных — scripts/test-dna-privacy.mjs (нужна копия БД).
// Запуск: node --test apps/api/tests/dna-consent-grants.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const web = (name) => readFileSync(new URL('../../web/src/' + name, import.meta.url), 'utf8');
const migration = () => readFileSync(new URL('../data/migrations/031_dna_consent_grants.sql', import.meta.url), 'utf8');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();
const grants = () => import('../src/dnaConsentGrants.js');

test('миграция 031 только добавляет таблицу и индексы, 030 не тронута', () => {
  const sql = code(migration());
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|\binsert\b/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(create table if not exists dna_consent_grants|create (unique )?index if not exists)/, statement.slice(0, 60));
  }
  assert.match(sql, /profile_id\s+uuid not null references dna_profiles\(id\) on delete cascade/);
  assert.match(sql, /references users\(id\) on delete set null/);
  assert.match(sql, /check \(kind in \('rights', 'storage', 'disclosure'\)\)/);
  assert.match(sql, /create unique index if not exists \w+ on dna_consent_grants \(profile_id, kind\) where withdrawn_at is null/);
  assert.match(sql, /check \(withdrawn_at is null or withdrawn_at >= given_at\)/);
  assert.doesNotMatch(migration(), /\r/);
});

test('загрузка файла требует оба согласия: право на данные и хранение', async () => {
  const { decideUploadConsent } = await grants();
  assert.deepEqual(decideUploadConsent([]), { ok: false, missing: ['rights', 'storage'] });
  assert.deepEqual(decideUploadConsent(['rights']), { ok: false, missing: ['storage'] });
  assert.deepEqual(decideUploadConsent(['storage']), { ok: false, missing: ['rights'] });
  assert.deepEqual(decideUploadConsent(['storage', 'rights']), { ok: true, missing: [] });
  // раскрытие загрузке не нужно и права на данные не заменяет
  assert.deepEqual(decideUploadConsent(['disclosure']), { ok: false, missing: ['rights', 'storage'] });
});

test('раскрытие владельца и дерева чужому — только если дано у обеих сторон', async () => {
  const { decideDisclosure } = await grants();
  assert.equal(decideDisclosure({ inMyTree: false, own: false, other: false }), false);
  assert.equal(decideDisclosure({ inMyTree: false, own: true, other: false }), false);
  assert.equal(decideDisclosure({ inMyTree: false, own: false, other: true }), false);
  assert.equal(decideDisclosure({ inMyTree: false, own: true, other: true }), true);
  // свои люди из своего дерева согласия не требуют
  assert.equal(decideDisclosure({ inMyTree: true, own: false, other: false }), true);
  // пустое значение (нет пары, ручное совпадение) считается отказом
  assert.equal(decideDisclosure({ inMyTree: false, own: true, other: null }), false);
});

test('без раскрытия остаются имя, сантиморганы и родство, уходят владелец, дерево и фамилии', async () => {
  const { applyDisclosure } = await grants();
  const item = {
    matched_name: 'Tot Fremd', shared_cm: 120, estimated_relationship: null, relationship_key: 'k',
    matched_owner_name: 'Fremder Nutzer', matched_tree_name: 'Fremdes Archiv', matched_tree_id: 'tree-1',
    matched_person_id: 'p-1', shared_surnames: ['fremd']
  };
  const out = applyDisclosure(item);
  assert.equal(out.matched_owner_name, null);
  assert.equal(out.matched_tree_name, null);
  assert.equal(out.matched_tree_id, null);
  assert.equal(out.matched_person_id, null);
  assert.deepEqual(out.shared_surnames, []);
  assert.equal(out.matched_name, 'Tot Fremd');
  assert.equal(out.shared_cm, 120);
  assert.equal(out.relationship_key, 'k');
  assert.equal(item.matched_owner_name, 'Fremder Nutzer', 'исходный объект не меняется');
});

test('SQL-фрагмент согласия: вид и псевдоним по белому списку', async () => {
  const { grantSql } = await grants();
  const sql = grantSql('own', 'disclosure');
  assert.match(sql, /from dna_consent_grants g where g\.profile_id = own\.id and g\.kind = 'disclosure' and g\.withdrawn_at is null/);
  assert.throws(() => grantSql('d', "x' or '1'='1"));
  assert.throws(() => grantSql('d; drop table users', 'rights'));
});

test('маршруты: выдача и отзыв каждого согласия, вид — из белого списка', () => {
  const dna = src('dna.js');
  assert.match(dna, /router\.post\('\/trees\/:treeId\/dna\/profiles\/:profileId\/grants\/:kind'/);
  assert.match(dna, /router\.delete\('\/trees\/:treeId\/dna\/profiles\/:profileId\/grants\/:kind'/);
  assert.match(dna, /GRANT_KINDS\.includes\(req\.params\.kind\)/);
  assert.match(dna, /rights_active/);
  assert.match(dna, /disclosure_active/);
});

test('загрузка файла: согласия проверяются до записи документа, файл без согласия стирается', () => {
  const dna = src('dna.js');
  const upload = dna.slice(dna.indexOf("/file', dnaUpload.single"), dna.indexOf("/analyze'"));
  const lock = upload.indexOf('for update');
  const check = upload.indexOf('decideUploadConsent');
  const insert = upload.indexOf('insert into documents');
  assert.ok(lock > 0 && check > 0 && insert > 0, 'нужны блокировка набора, проверка согласий и запись документа');
  assert.ok(lock < check && check < insert, 'сначала блокировка набора, затем проверка, затем запись документа');
  // проверка идёт в той же транзакции, что и запись: отзыв между ними невозможен
  assert.ok(upload.indexOf('withTransaction') < lock, 'блокировка внутри транзакции');
  const refusal = upload.slice(insert);
  assert.match(refusal, /CONSENT_REQUIRED/);
  assert.match(refusal, /fs\.rm\(req\.file\.path/);
});

test('совпадения: без раскрытия у обеих сторон чужое дерево и владелец скрыты, запрос фамилий чужого дерева не идёт', () => {
  const dna = src('dna.js');
  assert.match(dna, /grantSql\('own', 'disclosure'\)/);
  assert.match(dna, /grantSql\('mp', 'disclosure'\)/);
  assert.match(dna, /decideDisclosure\(/);
  assert.match(dna, /applyDisclosure\(/);
});

test('Y-ДНК: владелец и дерево чужого набора только при раскрытии у обеих сторон', () => {
  const ydna = src('ydna.js');
  assert.match(ydna, /grantSql\('d', 'disclosure'\)/);
  assert.match(ydna, /decideDisclosure\(/);
});

test('интерфейс: согласия при загрузке и раскрытие — отдельные галочки на трёх языках', () => {
  const view = web('features/dna/DnaView.jsx');
  assert.match(view, /DnaUploadConsent/);
  assert.match(view, /\/grants\/disclosure/);
  assert.match(view, /rights/);
  assert.match(view, /storage/);
  const i18n = web('i18n.jsx');
  for (const key of ['grant-rights', 'grant-storage', 'upload-consent-title', 'upload-consent-needed', 'disclosure-label', 'disclosure-title', 'disclosure-text', 'disclosure-without', 'disclosure-with', 'disclosure-accept', 'disclosure-check']) {
    const found = i18n.match(new RegExp("'dna-" + key + "':", 'g')) || [];
    assert.equal(found.length, 3, 'dna-' + key);
  }
});
