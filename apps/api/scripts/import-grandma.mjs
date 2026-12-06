// Импорт потомков из выгрузки GRanDMA в существующее древо.
//
// Решение владельца 11.10.2026: взять все данные, объединить дубли (все, у кого
// совпали имя и год рождения), добавлять в «Martens Family», у найденных людей
// заменять даты и места событий значениями GRanDMA («с изменением»). Правила,
// раздел 51: значения переносятся как лежат в файле. Имена и пол найденных не
// меняются; если GRanDMA для поля ничего не содержит, прежнее значение
// остаётся и уходит в отчёт. Каждая замена записывается в отчёт: было → стало.
//
// Без ключа --apply скрипт только строит отчёт и ничего не пишет.
// Запускается только на базе с «test» в имени.
//
// Пример (в контейнере api домашней копии):
//   node scripts/import-grandma.mjs --file /tmp/descendants.ged --tree <uuid> --report /tmp/otchet.json
//   node scripts/import-grandma.mjs --file /tmp/descendants.ged --tree <uuid> --report /tmp/otchet.json --apply

import fs from 'node:fs';
import { getDb } from '../src/db.js';
import { addChild, findPartnerFamily, importGedcomFamily } from '../src/familyProjection.js';
import { lockTreeGraph } from '../src/treeLock.js';
import {
  dateFrom,
  dateKey,
  diffEvents,
  firstToken,
  isFullDate,
  normName,
  parseGrandma,
  precisionOf,
  sameDate
} from '../src/grandmaGedcom.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Импорт запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) { args.set(a, next); i++; } else args.set(a, true);
}
const file = args.get('--file');
const treeId = args.get('--tree');
const reportPath = args.get('--report');
const apply = args.get('--apply') === true;
if (!file || !treeId) {
  console.error('Нужны --file и --tree. Запись — только с --apply.');
  process.exit(1);
}

const db = getDb();
const parsed = parseGrandma(fs.readFileSync(file));

// ── Что уже есть в древе ─────────────────────────────────────────────
const existing = (
  await db.query(
    `select p.id, p.number, p.sex, p.grandma_number, n.given_name, n.surname,
            b.date_original as birth
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join lateral (select date_original from events where person_id = p.id and event_type = 'birth' order by id limit 1) b on true
      where p.tree_id = $1 and p.deleted_at is null`,
    [treeId]
  )
).rows;

const byGm = new Map();
const bySurname = new Map();
for (const row of existing) {
  if (row.grandma_number) byGm.set(row.grandma_number, row);
  const k = normName(row.surname);
  bySurname.set(k, [...(bySurname.get(k) || []), row]);
}

// ── Сопоставление ────────────────────────────────────────────────────
const plan = new Map(); // gm -> {action, existing}
const claimed = new Map(); // existing.id -> [gm]
const ambiguous = [];

for (const person of parsed.people) {
  const birth = person.events.find((e) => e.type === 'birth')?.date ?? null;
  const fileKey = dateKey(birth);
  if (byGm.has(person.gm)) {
    plan.set(person.gm, { action: 'match', how: 'номер GRanDMA', row: byGm.get(person.gm) });
    continue;
  }
  const sameName = (bySurname.get(normName(person.surname)) || []).filter(
    (row) => firstToken(row.given_name) === firstToken(person.given)
  );
  if (isFullDate(fileKey)) {
    const hits = sameName.filter((row) => sameDate(dateKey(row.birth), fileKey));
    if (hits.length === 1) { plan.set(person.gm, { action: 'match', how: 'имя и дата рождения', row: hits[0] }); continue; }
    if (hits.length > 1) {
      plan.set(person.gm, { action: 'ambiguous' });
      ambiguous.push({ gm: person.gm, name: `${person.given} ${person.surname}`, birth, candidates: hits.map((h) => h.number) });
      continue;
    }
  }
  // Решение владельца 11.10: объединять все, у кого совпали имя и год рождения.
  const year = fileKey?.y;
  const near = sameName.filter((row) => year && dateKey(row.birth)?.y === year);
  if (near.length === 1) { plan.set(person.gm, { action: 'match', how: 'имя и год рождения', row: near[0] }); continue; }
  if (near.length > 1) {
    plan.set(person.gm, { action: 'ambiguous' });
    ambiguous.push({ gm: person.gm, name: `${person.given} ${person.surname}`, birth, candidates: near.map((h) => h.number) });
    continue;
  }
  plan.set(person.gm, { action: 'new' });
}
for (const [gm, entry] of plan) {
  if (entry.action !== 'match') continue;
  claimed.set(entry.row.id, [...(claimed.get(entry.row.id) || []), gm]);
}
for (const [, gms] of claimed) {
  if (gms.length < 2) continue;
  for (const gm of gms) {
    const person = parsed.people.find((p) => p.gm === gm);
    plan.set(gm, { action: 'ambiguous' });
    ambiguous.push({ gm, name: `${person.given} ${person.surname}`, birth: person.events.find((e) => e.type === 'birth')?.date ?? null, candidates: ['один человек в древе подходит нескольким записям GRanDMA'] });
  }
}

const existingEvents = new Map();
if (existing.length) {
  const { rows } = await db.query(
    `select id, person_id, event_type, date_original, description from events where tree_id = $1 and person_id is not null`,
    [treeId]
  );
  for (const row of rows) existingEvents.set(row.person_id, [...(existingEvents.get(row.person_id) || []), row]);
}

const report = {
  mode: apply ? 'запись' : 'отчёт без записи',
  file,
  tree: treeId,
  inFile: { people: parsed.people.length, families: parsed.families.length, sources: parsed.sources.size },
  people: { new: 0, matched: 0, ambiguous: ambiguous.length },
  matchedBy: {},
  conflicts: [],
  ambiguous,
  planned: { events: 0, notes: 0, replacements: 0 },
  changes: [],
  added: { events: 0, notes: 0, citations: 0, sources: 0, families: 0, spouseLinks: 0, parentLinks: 0, personsFilled: 0, replacements: 0 },
  failures: [],
  ignored: { sourceTags: {}, nameSuffix: 0 }
};

for (const person of parsed.people) {
  const entry = plan.get(person.gm);
  if (entry.action === 'new') report.people.new++;
  if (entry.action === 'match') {
    report.people.matched++;
    report.matchedBy[entry.how] = (report.matchedBy[entry.how] || 0) + 1;
    const { conflicts, updates } = diffEvents(existingEvents.get(entry.row.id) || [], person.events);
    const who = { gm: person.gm, number: entry.row.number, name: `${person.given} ${person.surname}` };
    for (const c of conflicts) report.conflicts.push({ ...who, ...c });
    for (const u of updates) report.changes.push({ ...who, type: u.type, before: u.before, after: u.after });
    report.planned.replacements += updates.length;
  }
  if (person.nameSuffix) report.ignored.nameSuffix++;
  if (entry.action !== 'ambiguous') {
    const dbEvents = entry.action === 'match' ? existingEvents.get(entry.row.id) || [] : [];
    const { add } = diffEvents(dbEvents, person.events);
    report.planned.events += add.length;
    report.planned.notes +=
      person.notes.length + person.refn.length + person.extras.length + (person.changed ? 1 : 0) +
      add.reduce((sum, e) => sum + e.notes.length, 0);
  }
}
for (const source of parsed.sources.values()) {
  for (const tag of source.ignoredTags) report.ignored.sourceTags[tag] = (report.ignored.sourceTags[tag] || 0) + 1;
}

if (!apply) {
  finish();
  await db.end();
  process.exit(0);
}

// ── Запись ───────────────────────────────────────────────────────────
const client = await db.connect();
const nextSavepoint = (() => { let n = 0; return () => `sp${++n}`; })();

async function atomic(fn) {
  const sp = nextSavepoint();
  await client.query(`savepoint ${sp}`);
  try {
    const result = await fn();
    await client.query(`release savepoint ${sp}`);
    return result;
  } catch (error) {
    await client.query(`rollback to savepoint ${sp}`);
    await client.query(`release savepoint ${sp}`);
    throw error;
  }
}

async function noteOnce(personId, eventId, kind, body) {
  const { rowCount } = await client.query(
    `insert into person_notes(tree_id, person_id, event_id, kind, body)
     select $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text
      where not exists (select 1 from person_notes where person_id = $2 and event_id is not distinct from $3 and kind = $4 and body = $5)`,
    [treeId, personId, eventId, kind, body]
  );
  report.added.notes += rowCount;
}

async function citeOnce(sourceId, personId, eventId, page) {
  const { rowCount } = await client.query(
    `insert into citations(source_id, person_id, event_id, page)
     select $1::uuid, $2::uuid, $3::uuid, $4::text
      where not exists (select 1 from citations where source_id = $1 and person_id is not distinct from $2 and event_id is not distinct from $3 and page is not distinct from $4)`,
    [sourceId, personId, eventId, page]
  );
  report.added.citations += rowCount;
}

async function insertEvent(personId, familyId, event) {
  const place = event.value ?? event.place ?? null;
  const { rows } = await client.query(
    `insert into events(tree_id, person_id, family_id, event_type, date_original, date_precision, date_from, description)
     values($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [treeId, personId, familyId, event.type, event.date, precisionOf(event.date), dateFrom(event.date), place]
  );
  report.added.events++;
  return rows[0].id;
}

try {
  await client.query('begin');
  await lockTreeGraph(client, treeId);

  // Источники: по одной записи на источник GRanDMA (повторный запуск не плодит копии).
  const sourceIds = new Map();
  for (const source of parsed.sources.values()) {
    const external = `GRANDMA:${source.id}`;
    const found = (await client.query('select id from sources where tree_id = $1 and external_ref = $2', [treeId, external])).rows[0];
    if (found) { sourceIds.set(source.id, found.id); continue; }
    const { rows } = await client.query(
      `insert into sources(tree_id, title, source_type, repository, author, abbreviation, publication, text_excerpt, note, external_ref)
       values($1,$2,'other',$3,$4,$5,$6,$7,$8,$9) returning id`,
      [
        treeId,
        source.title ?? source.abbreviation ?? '',
        source.repo ? parsed.repos.get(source.repo)?.name ?? null : null,
        source.author,
        source.abbreviation,
        source.publication,
        source.text,
        source.note,
        external
      ]
    );
    sourceIds.set(source.id, rows[0].id);
    report.added.sources++;
  }

  // Люди: новые создаются, найденные дополняются, неоднозначные пропускаются.
  const personIds = new Map(); // gm -> uuid
  const idByFileId = new Map(); // I123 -> uuid
  for (const person of parsed.people) {
    const entry = plan.get(person.gm);
    if (entry.action === 'ambiguous') continue;
    await atomic(async () => {
      let personId;
      if (entry.action === 'match') {
        personId = entry.row.id;
        const filled = await client.query(
          `update persons set grandma_number = coalesce(grandma_number, $2::text), sex = coalesce(sex, $3::text)
            where id = $1 and ((grandma_number is null and $2::text is not null) or (sex is null and $3::text is not null))`,
          [personId, person.grandmaNumber, person.sex]
        );
        report.added.personsFilled += filled.rowCount;
      } else {
        personId = (
          await client.query('insert into persons(tree_id, sex, grandma_number) values($1,$2,$3) returning id', [treeId, person.sex, person.grandmaNumber])
        ).rows[0].id;
        await client.query('insert into person_names(person_id, given_name, surname) values($1,$2,$3)', [personId, person.given, person.surname]);
      }
      personIds.set(person.gm, personId);
      idByFileId.set(person.id, personId);

      const dbEvents = entry.action === 'match' ? (await client.query('select id, event_type, date_original, description from events where person_id = $1', [personId])).rows : [];
      const { add, updates } = diffEvents(dbEvents, person.events);
      for (const u of updates) {
        // Замена по решению владельца: дата и место события — как в GRanDMA. Привязка
        // к справочнику мест снимается: она относилась к прежнему названию.
        await client.query(
          `update events
              set date_original  = coalesce($2::text, date_original),
                  date_precision = case when $2::text is not null then $3::text else date_precision end,
                  date_from      = case when $2::text is not null then $4::date else date_from end,
                  description    = coalesce($5::text, description),
                  place_id       = case when $5::text is not null then null else place_id end
            where id = $1`,
          [u.id, u.after.date ?? null, precisionOf(u.after.date), dateFrom(u.after.date), u.after.place ?? null]
        );
        report.added.replacements++;
      }
      for (const event of add) {
        const eventId = await insertEvent(personId, null, event);
        for (const body of event.notes) await noteOnce(personId, eventId, 'event_note', body);
        for (const s of event.sources) if (sourceIds.has(s.ref)) await citeOnce(sourceIds.get(s.ref), null, eventId, s.page);
      }
      for (const note of person.notes) {
        await noteOnce(personId, null, 'note', note.body);
        for (const s of note.sources) if (sourceIds.has(s.ref)) await citeOnce(sourceIds.get(s.ref), personId, null, s.page);
      }
      for (const value of person.refn) await noteOnce(personId, null, 'refn', value);
      if (person.changed) await noteOnce(personId, null, 'chan', person.changed);
      for (const extra of person.extras) await noteOnce(personId, null, extra.tag, extra.value);
      if (person.nameSuffix) await noteOnce(personId, null, 'name_suffix', person.nameSuffix);
      for (const s of [...person.sources, ...person.nameSources]) {
        if (sourceIds.has(s.ref)) await citeOnce(sourceIds.get(s.ref), personId, null, s.page);
      }
    }).catch((error) => report.failures.push({ gm: person.gm, step: 'человек', error: error.message }));
  }

  // Семьи и связи.
  const relationExists = async (type, a, b) =>
    (
      await client.query(
        `select 1 from relationships where tree_id = $1 and deleted_at is null and (
           (relation_type = $2 and from_person_id = $3 and to_person_id = $4)
        or (relation_type = $2 and $2 = 'spouse' and from_person_id = $4 and to_person_id = $3)
        or ($2 = 'parent' and relation_type = 'child' and from_person_id = $4 and to_person_id = $3)) limit 1`,
        [treeId, type, a, b]
      )
    ).rowCount > 0;

  for (const family of parsed.families) {
    const partners = [family.husband, family.wife].map((id) => (id ? idByFileId.get(id) : null)).filter(Boolean);
    const kids = family.children.map((c) => ({ id: idByFileId.get(c.id), adopted: c.adopted })).filter((c) => c.id);
    if (partners.length === 0 && kids.length === 0) continue;
    await atomic(async () => {
      let familyId;
      if (partners.length >= 2) {
        const before = await findPartnerFamily(client, treeId, partners[0], partners[1]);
        familyId = await importGedcomFamily(client, treeId, partners, []);
        if (!before) report.added.families++;
      } else if (partners.length === 1) {
        const reuse = (
          await client.query(
            `select f.id from families f join family_members p on p.family_id = f.id and p.person_id = $2 and p.role = 'partner'
              where f.tree_id = $1 and f.family_type = 'single_parent'
                and exists (select 1 from family_members k where k.family_id = f.id and k.role = 'child' and k.person_id = any($3::uuid[])) limit 1`,
            [treeId, partners[0], kids.map((k) => k.id)]
          )
        ).rows[0];
        familyId = reuse ? reuse.id : await importGedcomFamily(client, treeId, partners, []);
        if (!reuse) report.added.families++;
      } else {
        familyId = await importGedcomFamily(client, treeId, [], kids.map((k) => k.id));
        report.added.families++;
      }
      for (const kid of kids) await addChild(client, familyId, kid.id, kid.adopted ? 'adoptive' : 'biological');

      const marriage = family.events.find((e) => e.type === 'marriage');
      const divorce = family.events.find((e) => e.type === 'divorce');
      let marriageEventId = (await client.query("select id from events where family_id = $1 and event_type = 'marriage' limit 1", [familyId])).rows[0]?.id ?? null;
      if (!marriageEventId && marriage && (marriage.date || marriage.place)) marriageEventId = await insertEvent(null, familyId, marriage);
      if (marriageEventId && marriage) {
        for (const s of [...marriage.sources, ...family.sources]) if (sourceIds.has(s.ref)) await citeOnce(sourceIds.get(s.ref), null, marriageEventId, s.page);
        for (const body of marriage.notes) if (partners[0]) await noteOnce(partners[0], marriageEventId, 'event_note', body);
      }
      if (divorce && !(await client.query("select 1 from events where family_id = $1 and event_type = 'divorce' limit 1", [familyId])).rowCount) {
        await insertEvent(null, familyId, divorce);
      }

      if (partners.length === 2 && !(await relationExists('spouse', partners[0], partners[1]))) {
        await client.query(
          `insert into relationships(tree_id, from_person_id, to_person_id, relation_type, marriage_date, marriage_place, status)
           values($1,$2,$3,'spouse',$4,$5,$6) on conflict do nothing`,
          [treeId, partners[0], partners[1], marriage?.date ?? null, marriage?.place ?? null, divorce ? 'divorced' : null]
        );
        report.added.spouseLinks++;
      }
      for (const kid of kids) {
        for (const parent of partners) {
          if (await relationExists('parent', parent, kid.id)) continue;
          await client.query(
            "insert into relationships(tree_id, from_person_id, to_person_id, relation_type) values($1,$2,$3,'parent') on conflict do nothing",
            [treeId, parent, kid.id]
          );
          report.added.parentLinks++;
        }
      }
    }).catch((error) => report.failures.push({ family: family.id, step: 'семья', error: error.message }));
  }

  await client.query('commit');
} catch (error) {
  await client.query('rollback');
  console.error('Импорт отменён целиком:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
}

finish();
await db.end();

function finish() {
  if (reportPath && reportPath !== true) fs.writeFileSync(reportPath, JSON.stringify(report, null, 1));
  const { ambiguous: a, conflicts: c, failures: f, changes: ch, ...summary } = report;
  console.log(JSON.stringify({ ...summary, неоднозначных: a.length, оставленоБезЗамены: c.length, замен: ch.length, ошибок: f.length }, null, 1));
}
