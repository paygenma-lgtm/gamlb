// Справочник GRanDMA (D60, решение владельца 24.10.2026): новый файл — обновление
// существующей базы, «Удалить» у загрузки — физическое удаление её записей.
// Без базы: раскладка пачки и текст запросов к поддельному клиенту.
// Запуск: node --test apps/api/tests/grandma-update.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { classifyBatch, familyHash, personHash, writeFamilies, writePersons, writeSources } from '../src/grandmaReferenceLoad.js';
import { importDeletePreview, purgeImport, summary } from '../src/adminDb.js';

const migrations = new URL('../data/migrations/', import.meta.url);
const sqlCode = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();

// Клиент базы, который запоминает запросы и отвечает по первому подходящему шаблону.
function fakeClient(answers = []) {
  const calls = [];
  return {
    calls,
    query: async (sql, params = []) => {
      calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      const found = answers.find(([pattern]) => pattern.test(sql));
      const answer = found ? found[1] : { rows: [], rowCount: 0 };
      return typeof answer === 'function' ? answer(sql, params) : answer;
    }
  };
}

const personItem = (gm, given = 'Anna') => ({
  person: { gm, given_name: given, surname: 'Martens', name_suffix: null, sex: 'female', changed: null, birth_date: '1901', birth_place: null,
    birth_year: 1901, death_date: null, death_place: null, living_status: 'deceased', living_basis: 'age' },
  events: [{ event_type: 'birth', tag: 'BIRT', date_original: '1901', place: null, value: null }],
  notes: [],
  citations: []
});
const familyItem = (fam, husband = '1') => ({
  fam: { fam, husband, wife: '2' },
  children: [{ child: '3', adopted: false }],
  events: [],
  notes: [],
  citations: []
});
const newReport = () => ({ added: { people: 0, families: 0 }, updated: { people: 0, families: 0 }, unchanged: { people: 0, families: 0 } });

test('хеш содержимого: одинаковая запись — один хеш, любое изменение события или имени — другой', () => {
  assert.equal(personHash(personItem('1')), personHash(personItem('1')));
  assert.notEqual(personHash(personItem('1')), personHash(personItem('1', 'Anne')));
  const moved = personItem('1');
  moved.events[0].place = 'Kulm';
  assert.notEqual(personHash(personItem('1')), personHash(moved));
  assert.match(personHash(personItem('1')), /^[0-9a-f]{64}$/);
  assert.notEqual(familyHash(familyItem('F1')), familyHash(familyItem('F1', '9')));
});

test('раскладка пачки: новые, изменённые, без изменений; повтор номера и запись этой же загрузки пропускаются', () => {
  const batch = [personItem('1'), personItem('2'), personItem('3'), personItem('4'), personItem('5'), personItem('1', 'Другая')];
  const existing = [
    { key: '2', content_hash: personHash(personItem('2')), last_import_id: '1' },
    { key: '3', content_hash: 'старый', last_import_id: '1' },
    // Загружено до миграции 036: хеша нет — запись переписывается один раз.
    { key: '4', content_hash: null, last_import_id: null },
    { key: '5', content_hash: 'любой', last_import_id: '7' }
  ];
  const plan = classifyBatch(batch, (b) => b.person.gm, personHash, existing, 7);
  assert.deepEqual(plan.added.map((e) => e.key), ['1']);
  assert.deepEqual(plan.changed.map((e) => e.key), ['3', '4']);
  assert.deepEqual(plan.unchanged.map((e) => e.key), ['2']);
  assert.equal(plan.skipped, 2);
  // Первое вхождение номера остаётся, как раньше.
  assert.equal(plan.added[0].item.person.given_name, 'Anna');
});

test('запись людей: обновление вместо «пропустить», метка последнего файла, скрытие и первая загрузка не трогаются', async () => {
  const client = fakeClient([
    [/from gm_persons where gm = any/, { rows: [
      { key: '2', content_hash: personHash(personItem('2')), last_import_id: '1' },
      { key: '3', content_hash: 'старый', last_import_id: '1' }
    ] }],
    [/nextval/, (_sql, params) => ({ rows: Array.from({ length: params[0] }, (_, i) => ({ id: String(100 + i) })) })]
  ]);
  const report = newReport();
  await writePersons(client, 7, [personItem('1'), personItem('2'), personItem('3')], report);
  assert.deepEqual(report, { added: { people: 1, families: 0 }, updated: { people: 1, families: 0 }, unchanged: { people: 1, families: 0 } });
  const sqls = client.calls.map((c) => c.sql);
  assert.ok(!sqls.some((s) => /do nothing/.test(s)), 'новый файл не пропускает существующие записи');

  const touch = client.calls.find((c) => /^update gm_persons set last_import_id = \$1 where gm = any/.test(c.sql));
  assert.deepEqual(touch.params, [7, ['2']]);

  // Изменённая запись: прежние события, заметки и ссылки удаляются только у неё, ссылки и заметки — раньше событий.
  const order = ['gm_citations', 'gm_notes', 'gm_events'].map((t) => client.calls.findIndex((c) => c.sql === `delete from ${t} where gm = any($1::text[])`));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[2] && order[1] < order[2], 'порядок удаления подробностей');
  for (const i of order) assert.deepEqual(client.calls[i].params, [['3']]);

  const update = client.calls.find((c) => /^update gm_persons p set/.test(c.sql));
  assert.match(update.sql, /content_hash = u\.content_hash/);
  assert.match(update.sql, /last_import_id = \$1/);
  assert.doesNotMatch(update.sql, /deleted_at|deleted_import_id|\bimport_id =/, 'скрытие и номер первой загрузки не меняются');
  assert.equal(update.params[0], 7);

  const insert = client.calls.find((c) => /^insert into gm_persons/.test(c.sql));
  assert.match(insert.sql, /insert into gm_persons\(import_id, last_import_id, content_hash, gm,/);
  assert.equal(insert.params[0], 7);
  assert.deepEqual(insert.params[2], ['1']);

  // Новые события пишутся для новой и изменённой записи, не для неизменённой.
  const events = client.calls.find((c) => /^insert into gm_events/.test(c.sql));
  assert.deepEqual(events.params[1], ['1', '3']);
});

test('запись семей: у изменённой семьи дети, события, заметки и ссылки переписываются', async () => {
  const client = fakeClient([
    [/from gm_families where fam = any/, { rows: [{ key: 'F2', content_hash: 'старый', last_import_id: '1' }] }]
  ]);
  const report = newReport();
  await writeFamilies(client, 7, [familyItem('F1'), familyItem('F2')], report);
  assert.deepEqual(report.added, { people: 0, families: 1 });
  assert.deepEqual(report.updated, { people: 0, families: 1 });
  for (const table of ['gm_citations', 'gm_notes', 'gm_events', 'gm_family_children']) {
    const call = client.calls.find((c) => c.sql === `delete from ${table} where fam = any($1::text[])`);
    assert.ok(call, table);
    assert.deepEqual(call.params, [['F2']]);
  }
  const children = client.calls.find((c) => /^insert into gm_family_children/.test(c.sql));
  assert.deepEqual(children.params[0], ['F1', 'F2']);
  const update = client.calls.find((c) => /^update gm_families f set/.test(c.sql));
  assert.doesNotMatch(update.sql, /deleted_at|deleted_import_id|\bimport_id =/);
});

test('источники и хранилища: изменённые переписываются, новые добавляются, повтор номера — первое вхождение', async () => {
  const client = fakeClient();
  await writeSources(client, [
    { source_id: 'S1', abbreviation: 'a', title: 't', author: null, publication: null, text_excerpt: null, note: null, repo_id: 'R1' },
    { source_id: 'S1', abbreviation: 'b', title: 't2', author: null, publication: null, text_excerpt: null, note: null, repo_id: null }
  ], [{ repo_id: 'R1', name: 'Archiv' }]);
  const sources = client.calls.find((c) => /^insert into gm_sources/.test(c.sql));
  assert.match(sources.sql, /on conflict \(source_id\) do update set/);
  assert.match(sources.sql, /is distinct from/);
  assert.deepEqual(sources.params[0], ['S1']);
  assert.deepEqual(sources.params[1], ['a']);
  const repos = client.calls.find((c) => /^insert into gm_repos/.test(c.sql));
  assert.match(repos.sql, /on conflict \(repo_id\) do update set name = excluded\.name/);
  assert.ok(!client.calls.some((c) => /^delete/.test(c.sql)));
});

const purgeAnswers = (row) => [
  [/from gm_imports where id = \$1 for update/, { rows: row ? [row] : [] }],
  [/^delete from gm_persons/, { rows: [], rowCount: 5 }],
  [/^delete from gm_families/, { rows: [], rowCount: 2 }]
];

test('«Удалить» загрузку: в одной транзакции физически удаляются её люди и семьи с подробностями, строка загрузки остаётся историей', async () => {
  const client = fakeClient(purgeAnswers({ id: '3', deleted_at: null, purged_at: null, file_name: 'gm2610.ged' }));
  const result = await purgeImport(client, 3, 'u1');
  assert.deepEqual(result, { fileName: 'gm2610.ged', people: 5, families: 2 });
  const sqls = client.calls.map((c) => c.sql);
  assert.equal(sqls[0], 'begin');
  assert.equal(sqls.at(-1), 'commit');
  // Метка последнего файла; у загруженных до миграции 036 — номер первой загрузки. Скрытые поштучно остаются.
  const picks = sqls.filter((s) => /^insert into gm_purge_/.test(s));
  assert.equal(picks.length, 2);
  for (const s of picks) assert.match(s, /where coalesce\(last_import_id, import_id\) = \$1 and deleted_at is null/);
  const deletes = sqls.filter((s) => /^delete from/.test(s)).map((s) => s.match(/^delete from (\w+)/)[1]);
  assert.deepEqual(deletes, ['gm_citations', 'gm_notes', 'gm_events', 'gm_citations', 'gm_notes', 'gm_events', 'gm_family_children', 'gm_families', 'gm_persons']);
  assert.ok(!sqls.some((s) => /gm_sources|gm_repos|delete from gm_imports/.test(s)), 'источники, хранилища и сама загрузка не удаляются');
  const mark = client.calls.find((c) => /^update gm_imports set purged_at = now\(\)/.test(c.sql));
  assert.deepEqual(mark.params, [3, 'u1', 5, 2]);
  // Запись журнала — до commit, тем же клиентом: без неё удаление откатывается.
  const audit = client.calls.findIndex((c) => /^insert into audit_log/.test(c.sql));
  assert.ok(audit > 0 && audit < client.calls.length - 1, 'журнал в транзакции');
  assert.equal(client.calls[audit].params[1], 'GM_IMPORT_DELETED');
  assert.deepEqual(JSON.parse(client.calls[audit].params[5]), { fileName: 'gm2610.ged', people: 5, families: 2 });
});

test('«Удалить»: удалённую и скрытую загрузку удалить нельзя, ничего не удаляется', async () => {
  for (const [row, code] of [
    [null, 'IMPORT_NOT_FOUND'],
    [{ id: '3', deleted_at: null, purged_at: '2026-10-24', file_name: 'a.ged' }, 'IMPORT_PURGED'],
    [{ id: '3', deleted_at: '2026-10-20', purged_at: null, file_name: 'a.ged' }, 'ALREADY_HIDDEN']
  ]) {
    const client = fakeClient(purgeAnswers(row));
    await assert.rejects(() => purgeImport(client, 3, 'u1'), (error) => error.code === code);
    const sqls = client.calls.map((c) => c.sql);
    assert.ok(!sqls.some((s) => /^delete/.test(s)), code);
    assert.equal(sqls.at(-1), 'rollback');
  }
});

test('окно подтверждения: настоящие числа тех, кого удалит «Удалить»', async () => {
  const db = fakeClient([
    [/from gm_imports where id = \$1$/, { rows: [{ id: '3', file_name: 'gm.ged', deleted_at: null, purged_at: null }] }],
    [/count/, { rows: [{ people: 1688018, families: 540381 }] }]
  ]);
  assert.deepEqual(await importDeletePreview(db, 3), { fileName: 'gm.ged', people: 1688018, families: 540381, hidden: false, purged: false });
  const count = db.calls.find((c) => /count/.test(c.sql));
  assert.match(count.sql, /coalesce\(last_import_id, import_id\) = \$1 and deleted_at is null/);
  assert.deepEqual(count.params, [3]);
  assert.equal(await importDeletePreview(fakeClient(), 3), null);
});

test('отчёт проверки: новые, изменённые и без изменений', () => {
  const short = summary({ people: 5, families: 2, sources: 1, events: 9, notes: 3, citations: 4, living: { living: 2 },
    added: { people: 1, families: 0 }, updated: { people: 3, families: 1 }, unchanged: { people: 1, families: 1 } });
  assert.deepEqual(short, { people: 5, families: 2, sources: 1, events: 9, notes: 3, citations: 4, living: 2,
    addedPeople: 1, updatedPeople: 3, unchangedPeople: 1, addedFamilies: 0, updatedFamilies: 1, unchangedFamilies: 1 });
});

test('036: только добавляет индексы и колонки, без перезаписи строк', () => {
  const raw = readFileSync(new URL('036_gm_reference_update.sql', migrations), 'utf8');
  assert.doesNotMatch(raw, /\r\n/);
  const sql = sqlCode(raw);
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|concurrently/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(alter table \w+ add column if not exists|create index if not exists)/, statement.slice(0, 60));
  }
  for (const index of ['on gm_notes (fam)', 'on gm_notes (event_id)', 'on gm_citations (fam)', 'on gm_citations (event_id)',
    'on gm_persons ((coalesce(last_import_id, import_id))) where deleted_at is null', 'on gm_families ((coalesce(last_import_id, import_id))) where deleted_at is null']) {
    assert.ok(sql.includes(index), index);
  }
  for (const column of ['gm_persons add column if not exists content_hash text', 'gm_persons add column if not exists last_import_id bigint',
    'gm_families add column if not exists content_hash text', 'gm_families add column if not exists last_import_id bigint',
    'gm_imports add column if not exists purged_at timestamptz', 'gm_imports add column if not exists purged_by uuid references users(id) on delete set null',
    'gm_imports add column if not exists purged_people integer', 'gm_imports add column if not exists purged_families integer']) {
    assert.ok(sql.includes(`alter table ${column}`), column);
  }
});

test('физическое удаление справочника — только в adminDb.js и в перезаписи изменённой записи загрузчиком', () => {
  const router = readFileSync(new URL('../src/grandmaRef.js', import.meta.url), 'utf8');
  assert.doesNotMatch(router, /delete from/i);
  const admin = readFileSync(new URL('../src/admin.js', import.meta.url), 'utf8');
  assert.doesNotMatch(admin, /delete from gm_/i);
  assert.match(admin, /router\.delete\('\/db\/imports\/:id'/);
  assert.match(admin, /\/db\/imports\/:id\/delete-preview/);
});
