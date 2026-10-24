// Загрузка файла GRanDMA в закрытый справочник (таблицы gm_*, миграции 021 и 036).
//
// Файл читается потоком, запись справочника — отдельной транзакцией на пачку.
// Новый файл — обновление существующей базы (решение владельца 24.10.2026, D60):
// новая запись добавляется; изменённая (другой хеш содержимого) переписывается
// целиком вместе с событиями, заметками и ссылками; неизменённая получает только
// метку последнего файла (last_import_id). Записи, которых нет в файле, остаются.
// Скрытие записи (deleted_at) и номер первой загрузки (import_id) не меняются.
// Повторный запуск того же файла пропускает уже записанное этой загрузкой.
// Ничего, кроме таблиц gm_*, не затрагивается. Значения переносятся как в файле
// (правила, раздел 51).
//
// Без apply функция только считает отчёт и ничего не пишет.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { getDb } from './db.js';
import { familyRows, parseBlock, personRows, readBlocks, repoRow, sourceRow } from './grandmaReference.js';

const BATCH = 2000;

export async function sha256OfFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function newReport() {
  return {
    people: 0,
    families: 0,
    sources: 0,
    repos: 0,
    events: 0,
    notes: 0,
    citations: 0,
    familyChildren: 0,
    living: { living: 0, deceased: 0, unknown: 0 },
    basis: { death_record: 0, age: 0, no_birth_year: 0 },
    added: { people: 0, families: 0 },
    updated: { people: 0, families: 0 },
    unchanged: { people: 0, families: 0 }
  };
}

const col = (rows, key) => rows.map((r) => r[key] ?? null);

const sha = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Хеш содержимого записи: строка вместе с событиями, заметками и ссылками (и детьми семьи).
// Поля собирает одна и та же функция в одном порядке, поэтому JSON однозначен.
export const personHash = (rows) => sha([rows.person, rows.events, rows.notes, rows.citations]);
export const familyHash = (rows) => sha([rows.fam, rows.children, rows.events, rows.notes, rows.citations]);

/**
 * Раскладка пачки по записям, которые уже есть: новые, изменённые (хеш другой или его ещё
 * нет — загружено до миграции 036), без изменений (нужна только метка файла) и пропущенные —
 * повтор номера в пачке (остаётся первое вхождение) или запись, уже записанная этой же
 * загрузкой (повторный запуск того же файла).
 */
export function classifyBatch(batch, keyOf, hashOf, existing, importId) {
  const known = new Map(existing.map((row) => [row.key, row]));
  const seen = new Set();
  const plan = { added: [], changed: [], unchanged: [], skipped: 0 };
  for (const item of batch) {
    const key = keyOf(item);
    if (seen.has(key)) { plan.skipped++; continue; }
    seen.add(key);
    const entry = { item, key, hash: hashOf(item) };
    const row = known.get(key);
    if (!row) plan.added.push(entry);
    else if (importId !== null && row.last_import_id !== null && String(row.last_import_id) === String(importId)) plan.skipped++;
    else if (row.content_hash === entry.hash) plan.unchanged.push(entry);
    else plan.changed.push(entry);
  }
  return plan;
}

const EXISTING_SQL = {
  gm_persons: 'select gm as key, content_hash, last_import_id from gm_persons where gm = any($1::text[])',
  gm_families: 'select fam as key, content_hash, last_import_id from gm_families where fam = any($1::text[])'
};
// До миграции 036 (только проверка без записи): хеша нет, каждая имеющаяся запись — изменённая.
const EXISTING_SQL_LEGACY = {
  gm_persons: 'select gm as key, null as content_hash, null as last_import_id from gm_persons where gm = any($1::text[])',
  gm_families: 'select fam as key, null as content_hash, null as last_import_id from gm_families where fam = any($1::text[])'
};

async function existingRows(reader, table, keys, hashed = true) {
  const sql = (hashed ? EXISTING_SQL : EXISTING_SQL_LEGACY)[table];
  if (!sql) throw new Error(`Unknown reference table: ${table}`);
  if (!keys.length) return [];
  return (await reader.query(sql, [[...new Set(keys)]])).rows;
}

/** Колонки миграции 036 на месте: без них загрузчик не пишет. */
export async function updateColumnsReady(db) {
  const { rows } = await db.query(
    `select count(*)::int as n from information_schema.columns
     where table_schema = current_schema()
       and ((table_name in ('gm_persons', 'gm_families') and column_name in ('content_hash', 'last_import_id'))
         or (table_name = 'gm_imports' and column_name = 'purged_at'))`
  );
  return rows[0].n === 5;
}

const count = (report, plan, kind) => {
  report.added[kind] += plan.added.length;
  report.updated[kind] += plan.changed.length;
  report.unchanged[kind] += plan.unchanged.length + plan.skipped;
};

// Колонки строки человека и семьи из файла (без номера загрузки, хеша и скрытия).
const PERSON_COLS = [['gm', 'text'], ['given_name', 'text'], ['surname', 'text'], ['name_suffix', 'text'], ['sex', 'text'], ['changed', 'text'],
  ['birth_date', 'text'], ['birth_place', 'text'], ['birth_year', 'int'], ['death_date', 'text'], ['death_place', 'text'],
  ['living_status', 'text'], ['living_basis', 'text']];
const FAMILY_COLS = [['fam', 'text'], ['husband', 'text'], ['wife', 'text']];

const names = (cols) => cols.map(([name]) => name).join(', ');
const arrays = (cols, from) => cols.map(([, type], i) => `$${from + i}::${type}[]`).join(', ');

// Новые записи: номер первой загрузки и метка последнего файла — текущая загрузка.
async function insertRows(client, table, cols, importId, entries, rowOf) {
  if (!entries.length) return;
  await client.query(
    `insert into ${table}(import_id, last_import_id, content_hash, ${names(cols)})
     select $1::bigint, $1::bigint, u.* from unnest($2::text[], ${arrays(cols, 3)}) as u`,
    [importId, entries.map((e) => e.hash), ...cols.map(([name]) => entries.map((e) => rowOf(e.item)[name] ?? null))]
  );
}

// Изменённые записи: значения из нового файла, хеш и метка; скрытие и import_id остаются.
async function updateRows(client, table, alias, cols, importId, entries, rowOf) {
  if (!entries.length) return;
  const [key, ...rest] = cols;
  await client.query(
    `update ${table} ${alias} set ${rest.map(([name]) => `${name} = u.${name}`).join(', ')}, content_hash = u.content_hash, last_import_id = $1
     from unnest($2::text[], ${arrays(cols, 3)}) as u(content_hash, ${names(cols)})
     where ${alias}.${key[0]} = u.${key[0]}`,
    [importId, entries.map((e) => e.hash), ...cols.map(([name]) => entries.map((e) => rowOf(e.item)[name] ?? null))]
  );
}

async function touchRows(client, table, key, importId, entries) {
  if (!entries.length) return;
  await client.query(`update ${table} set last_import_id = $1 where ${key} = any($2::text[])`, [importId, entries.map((e) => e.key)]);
}

// Прежние события, заметки и ссылки изменённой записи: ссылки и заметки — раньше событий,
// на которые они указывают.
async function dropDetails(client, owner, keys) {
  if (!keys.length) return;
  for (const table of ['gm_citations', 'gm_notes', 'gm_events']) await client.query(`delete from ${table} where ${owner} = any($1::text[])`, [keys]);
}

export async function writePersons(client, importId, batch, report) {
  const plan = classifyBatch(batch, (b) => b.person.gm, personHash, await existingRows(client, 'gm_persons', batch.map((b) => b.person.gm)), importId);
  count(report, plan, 'people');
  const changedKeys = plan.changed.map((e) => e.key);
  await touchRows(client, 'gm_persons', 'gm', importId, plan.unchanged);
  await dropDetails(client, 'gm', changedKeys);
  await updateRows(client, 'gm_persons', 'p', PERSON_COLS, importId, plan.changed, (b) => b.person);
  await insertRows(client, 'gm_persons', PERSON_COLS, importId, plan.added, (b) => b.person);
  await writeDetails(client, [...plan.added, ...plan.changed].map((e) => ({ ...e.item, owner: { gm: e.key, fam: null } })));
}

export async function writeFamilies(client, importId, batch, report) {
  const plan = classifyBatch(batch, (b) => b.fam.fam, familyHash, await existingRows(client, 'gm_families', batch.map((b) => b.fam.fam)), importId);
  count(report, plan, 'families');
  const changedKeys = plan.changed.map((e) => e.key);
  await touchRows(client, 'gm_families', 'fam', importId, plan.unchanged);
  await dropDetails(client, 'fam', changedKeys);
  if (changedKeys.length) await client.query('delete from gm_family_children where fam = any($1::text[])', [changedKeys]);
  await updateRows(client, 'gm_families', 'f', FAMILY_COLS, importId, plan.changed, (b) => b.fam);
  await insertRows(client, 'gm_families', FAMILY_COLS, importId, plan.added, (b) => b.fam);
  const written = [...plan.added, ...plan.changed];
  const children = written.flatMap((e) => e.item.children.map((c) => ({ fam: e.key, ...c })));
  if (children.length) {
    await client.query(
      `insert into gm_family_children(fam, child, adopted)
       select * from unnest($1::text[], $2::text[], $3::boolean[]) on conflict do nothing`,
      [col(children, 'fam'), col(children, 'child'), col(children, 'adopted')]
    );
  }
  await writeDetails(client, written.map((e) => ({ ...e.item, owner: { gm: null, fam: e.key } })));
}

const SOURCE_COLS = ['source_id', 'abbreviation', 'title', 'author', 'publication', 'text_excerpt', 'note', 'repo_id'];
// Первое вхождение номера в файле (так было при «on conflict do nothing»); повтор номера
// в одном запросе «do update» база не принимает.
const firstBy = (rows, key) => { const seen = new Set(); return rows.filter((r) => !seen.has(r[key]) && seen.add(r[key])); };

/** Источники и хранилища: изменённые переписываются, новые добавляются, ничего не удаляется. */
export async function writeSources(client, sources, repos) {
  const uniqueRepos = firstBy(repos, 'repo_id');
  if (uniqueRepos.length) {
    await client.query(
      `insert into gm_repos(repo_id, name) select * from unnest($1::text[], $2::text[])
       on conflict (repo_id) do update set name = excluded.name where gm_repos.name is distinct from excluded.name`,
      [col(uniqueRepos, 'repo_id'), col(uniqueRepos, 'name')]
    );
  }
  const uniqueSources = firstBy(sources, 'source_id');
  if (uniqueSources.length) {
    const rest = SOURCE_COLS.slice(1);
    await client.query(
      `insert into gm_sources(${SOURCE_COLS.join(', ')})
       select * from unnest(${SOURCE_COLS.map((_, i) => `$${i + 1}::text[]`).join(', ')})
       on conflict (source_id) do update set (${rest.join(', ')}) = (${rest.map((name) => `excluded.${name}`).join(', ')})
       where (${rest.map((name) => `gm_sources.${name}`).join(', ')}) is distinct from (${rest.map((name) => `excluded.${name}`).join(', ')})`,
      SOURCE_COLS.map((k) => col(uniqueSources, k))
    );
  }
}

// События, заметки и ссылки на источники: заметки и ссылки привязываются к
// событию по паре (владелец, порядковый номер события в записи).
async function writeDetails(client, items) {
  // Номера событий выдаются заранее (из последовательности), поэтому заметки и
  // ссылки на источники указывают на событие напрямую, без соединения с gm_events:
  // соединение по (владелец, порядок) перебирало всю таблицу событий и замедляло
  // загрузку с каждой пачкой (замер 11.10.2026: 344 тыс. человек и ни одной новой пачки за минуты).
  const events = items.flatMap((it) => it.events.map((e, seq) => ({ ...it.owner, seq, ...e })));
  const eventIds = new Map();
  if (events.length) {
    const { rows } = await client.query("select nextval('gm_events_id_seq') as id from generate_series(1, $1::int)", [events.length]);
    events.forEach((e, i) => { e.id = rows[i].id; eventIds.set(`${e.gm ?? ''}|${e.fam ?? ''}|${e.seq}`, e.id); });
    await client.query(
      `insert into gm_events(id, gm, fam, seq, event_type, tag, date_original, place, value)
       select * from unnest($1::bigint[], $2::text[], $3::text[], $4::int[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[])`,
      [col(events, 'id'), col(events, 'gm'), col(events, 'fam'), col(events, 'seq'), col(events, 'event_type'), col(events, 'tag'), col(events, 'date_original'), col(events, 'place'), col(events, 'value')]
    );
  }
  const eventIdOf = (owner, seq) => (seq === null || seq === undefined ? null : eventIds.get(`${owner.gm ?? ''}|${owner.fam ?? ''}|${seq}`) ?? null);
  const notes = items.flatMap((it) => it.notes.map((n) => ({ ...it.owner, eventId: eventIdOf(it.owner, n.eventIndex), kind: n.kind, body: n.body })));
  if (notes.length) {
    await client.query(
      `insert into gm_notes(gm, fam, event_id, kind, body)
       select * from unnest($1::text[], $2::text[], $3::bigint[], $4::text[], $5::text[])`,
      [col(notes, 'gm'), col(notes, 'fam'), col(notes, 'eventId'), col(notes, 'kind'), col(notes, 'body')]
    );
  }
  const cites = items.flatMap((it) => it.citations.map((c) => ({ ...it.owner, eventId: eventIdOf(it.owner, c.eventIndex), scope: c.scope, sourceRef: c.sourceRef, page: c.page })));
  if (cites.length) {
    await client.query(
      `insert into gm_citations(source_id, gm, fam, event_id, scope, page)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::bigint[], $5::text[], $6::text[])`,
      [col(cites, 'sourceRef'), col(cites, 'gm'), col(cites, 'fam'), col(cites, 'eventId'), col(cites, 'scope'), col(cites, 'page')]
    );
  }
}

/**
 * Проверка без записи: сколько записей пачки будет добавлено, переписано и оставлено без
 * изменений — той же раскладкой, что и запись (чтением, без номера загрузки).
 */
export async function countPlan(reader, table, batch, hashed, report) {
  const [keyOf, hashOf, kind] = table === 'gm_persons' ? [(b) => b.person.gm, personHash, 'people'] : [(b) => b.fam.fam, familyHash, 'families'];
  count(report, classifyBatch(batch, keyOf, hashOf, await existingRows(reader, table, batch.map(keyOf), hashed), null), kind);
}

async function inTransaction(client, fn) {
  await client.query('begin');
  try {
    await fn();
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

// fileName — имя для записи о загрузке: при загрузке через сайт файл лежит во
// временной папке под служебным именем, а в списке нужно исходное.
// countExisting — при проверке без записи посчитать чтением, сколько людей и семей
// будет добавлено, переписано и оставлено без изменений.
export async function loadGrandmaReference({ file, fileName = null, apply = false, countExisting: countKnown = false, asOfYear = new Date().getFullYear(), log = () => {} }) {
  const report = newReport();
  const sha = await sha256OfFile(file);
  let headerDate = null;
  let importId = null;
  const client = apply ? await getDb().connect() : null;
  const reader = !apply && countKnown ? getDb() : null;
  const hashed = reader ? await updateColumnsReady(reader) : true;
  const people = [];
  const families = [];

  const flushPeople = async () => {
    if (!people.length) return;
    const batch = people.splice(0);
    if (client) await inTransaction(client, () => writePersons(client, importId, batch, report));
    else if (reader) await countPlan(reader, 'gm_persons', batch, hashed, report);
  };
  const flushFamilies = async () => {
    if (!families.length) return;
    const batch = families.splice(0);
    if (client) await inTransaction(client, () => writeFamilies(client, importId, batch, report));
    else if (reader) await countPlan(reader, 'gm_families', batch, hashed, report);
  };

  try {
    if (client) {
      if (!(await updateColumnsReady(client))) throw Object.assign(new Error('UPDATE_MIGRATION_REQUIRED'), { code: 'UPDATE_MIGRATION_REQUIRED' });
      // Повторный запуск того же файла продолжает его загрузку; удалённая загрузка — история, файл ляжет новой.
      const found = (await client.query('select id from gm_imports where file_sha256 = $1 and purged_at is null order by id limit 1', [sha])).rows[0];
      importId = found ? found.id : null;
    }
    const sources = [];
    const repos = [];
    for await (const block of readBlocks(file)) {
      if (block.tag === 'HEAD') {
        headerDate = block.node.children.find((c) => c.tag === 'DATE')?.value.trim() ?? null;
        continue;
      }
      const parsed = parseBlock(block);
      if (!parsed) continue;
      if (parsed.kind === 'repo') { repos.push(repoRow(parsed.data)); report.repos++; continue; }
      if (parsed.kind === 'source') { sources.push(sourceRow(parsed.data)); report.sources++; continue; }
      if (client && importId === null) {
        // Справочники источников идут в файле после людей и семей; запись о загрузке нужна раньше.
        importId = (
          await client.query(
            `insert into gm_imports(file_name, file_sha256, file_header_date, living_as_of_year, people, families, sources)
             values ($1, $2, $3, $4, 0, 0, 0) returning id`,
            [fileName || file.split(/[\\/]/).pop(), sha, headerDate, asOfYear]
          )
        ).rows[0].id;
      }
      if (parsed.kind === 'person') {
        const rows = personRows(parsed.data, asOfYear);
        report.people++;
        report.events += rows.events.length;
        report.notes += rows.notes.length;
        report.citations += rows.citations.length;
        report.living[rows.person.living_status]++;
        report.basis[rows.person.living_basis]++;
        people.push(rows);
        if (people.length >= BATCH) { await flushPeople(); log(`люди: ${report.people}`); }
      } else {
        const rows = familyRows(parsed.data);
        report.families++;
        report.familyChildren += rows.children.length;
        report.events += rows.events.length;
        report.notes += rows.notes.length;
        report.citations += rows.citations.length;
        families.push(rows);
        if (families.length >= BATCH) { await flushFamilies(); log(`семьи: ${report.families}`); }
      }
    }
    await flushPeople();
    await flushFamilies();
    if (client) {
      await inTransaction(client, async () => {
        await writeSources(client, sources, repos);
        if (importId !== null) {
          await client.query('update gm_imports set people = $2, families = $3, sources = $4 where id = $1', [importId, report.people, report.families, report.sources]);
        }
      });
    }
  } finally {
    client?.release();
  }
  return { sha256: sha, headerDate, asOfYear, importId, mode: apply ? 'запись' : 'отчёт без записи', ...report };
}
