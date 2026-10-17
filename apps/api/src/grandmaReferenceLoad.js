// Загрузка файла GRanDMA в закрытый справочник (таблицы gm_*, миграция 021).
//
// Файл читается потоком, запись справочника — отдельной транзакцией на пачку.
// Повторный запуск безопасен: человек, семья, источник, которые уже есть,
// пропускаются целиком вместе с их событиями, заметками и ссылками. Ничего,
// кроме таблиц gm_*, не затрагивается. Значения переносятся как в файле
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
    skippedExisting: { people: 0, families: 0 }
  };
}

const col = (rows, key) => rows.map((r) => r[key] ?? null);

async function writePersons(client, importId, batch, report) {
  const { rows: inserted } = await client.query(
    `insert into gm_persons(gm, import_id, given_name, surname, name_suffix, sex, changed, birth_date, birth_place, birth_year,
                            death_date, death_place, living_status, living_basis)
     select * from unnest($1::text[], $2::bigint[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
                          $9::text[], $10::int[], $11::text[], $12::text[], $13::text[], $14::text[])
     on conflict (gm) do nothing returning gm`,
    [
      col(batch.map((b) => b.person), 'gm'),
      batch.map(() => importId),
      col(batch.map((b) => b.person), 'given_name'),
      col(batch.map((b) => b.person), 'surname'),
      col(batch.map((b) => b.person), 'name_suffix'),
      col(batch.map((b) => b.person), 'sex'),
      col(batch.map((b) => b.person), 'changed'),
      col(batch.map((b) => b.person), 'birth_date'),
      col(batch.map((b) => b.person), 'birth_place'),
      col(batch.map((b) => b.person), 'birth_year'),
      col(batch.map((b) => b.person), 'death_date'),
      col(batch.map((b) => b.person), 'death_place'),
      col(batch.map((b) => b.person), 'living_status'),
      col(batch.map((b) => b.person), 'living_basis')
    ]
  );
  const fresh = new Set(inserted.map((r) => r.gm));
  report.skippedExisting.people += batch.length - fresh.size;
  // Каждое событие, заметка и ссылка пишутся один раз, даже если номер повторился в пачке.
  const seen = new Set();
  const kept = batch.filter((b) => fresh.has(b.person.gm) && !seen.has(b.person.gm) && seen.add(b.person.gm));
  await writeDetails(client, kept.map((b) => ({ ...b, owner: { gm: b.person.gm, fam: null } })));
}

async function writeFamilies(client, importId, batch, report) {
  const { rows: inserted } = await client.query(
    `insert into gm_families(fam, import_id, husband, wife)
     select * from unnest($1::text[], $2::bigint[], $3::text[], $4::text[])
     on conflict (fam) do nothing returning fam`,
    [col(batch.map((b) => b.fam), 'fam'), batch.map(() => importId), col(batch.map((b) => b.fam), 'husband'), col(batch.map((b) => b.fam), 'wife')]
  );
  const fresh = new Set(inserted.map((r) => r.fam));
  report.skippedExisting.families += batch.length - fresh.size;
  const seen = new Set();
  const kept = batch.filter((b) => fresh.has(b.fam.fam) && !seen.has(b.fam.fam) && seen.add(b.fam.fam));
  const children = kept.flatMap((b) => b.children.map((c) => ({ fam: b.fam.fam, ...c })));
  if (children.length) {
    await client.query(
      `insert into gm_family_children(fam, child, adopted)
       select * from unnest($1::text[], $2::text[], $3::boolean[]) on conflict do nothing`,
      [col(children, 'fam'), col(children, 'child'), col(children, 'adopted')]
    );
  }
  await writeDetails(client, kept.map((b) => ({ ...b, owner: { gm: null, fam: b.fam.fam } })));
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

const EXISTING_SQL = {
  gm_persons: 'select count(*)::int as n from gm_persons where gm = any($1::text[])',
  gm_families: 'select count(*)::int as n from gm_families where fam = any($1::text[])'
};

/**
 * Сколько записей пачки будет пропущено при записи (проверка без записи): ключи, которые
 * уже есть в справочнике, и повторы ключа внутри пачки — как считает запись.
 */
export async function countExisting(reader, table, keys) {
  const sql = EXISTING_SQL[table];
  if (!sql) throw new Error(`Unknown reference table: ${table}`);
  if (!keys.length) return 0;
  const unique = [...new Set(keys)];
  const { rows } = await reader.query(sql, [unique]);
  return rows[0].n + (keys.length - unique.length);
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
// уже есть в справочнике (они будут пропущены при записи).
export async function loadGrandmaReference({ file, fileName = null, apply = false, countExisting: countKnown = false, asOfYear = new Date().getFullYear(), log = () => {} }) {
  const report = newReport();
  const sha = await sha256OfFile(file);
  let headerDate = null;
  let importId = null;
  const client = apply ? await getDb().connect() : null;
  const reader = !apply && countKnown ? getDb() : null;
  const people = [];
  const families = [];

  const flushPeople = async () => {
    if (!people.length) return;
    const batch = people.splice(0);
    if (client) await inTransaction(client, () => writePersons(client, importId, batch, report));
    else if (reader) report.skippedExisting.people += await countExisting(reader, 'gm_persons', batch.map((b) => b.person.gm));
  };
  const flushFamilies = async () => {
    if (!families.length) return;
    const batch = families.splice(0);
    if (client) await inTransaction(client, () => writeFamilies(client, importId, batch, report));
    else if (reader) report.skippedExisting.families += await countExisting(reader, 'gm_families', batch.map((b) => b.fam.fam));
  };

  try {
    if (client) {
      const found = (await client.query('select id from gm_imports where file_sha256 = $1 order by id limit 1', [sha])).rows[0];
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
        if (repos.length) {
          await client.query(
            'insert into gm_repos(repo_id, name) select * from unnest($1::text[], $2::text[]) on conflict do nothing',
            [col(repos, 'repo_id'), col(repos, 'name')]
          );
        }
        if (sources.length) {
          await client.query(
            `insert into gm_sources(source_id, abbreviation, title, author, publication, text_excerpt, note, repo_id)
             select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[])
             on conflict do nothing`,
            ['source_id', 'abbreviation', 'title', 'author', 'publication', 'text_excerpt', 'note', 'repo_id'].map((k) => col(sources, k))
          );
        }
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
