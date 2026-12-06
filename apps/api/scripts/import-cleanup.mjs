#!/usr/bin/env node
// Уборка импорта GEDCOM 17.09.2026 в древе «Martens Family» (решения
// владельца 10.10.2026 — см. src/importCleanup.js).
//
// Запускается только вручную, сначала на домашней копии.
//
//   node scripts/import-cleanup.mjs --tree <id>                 — отчёт, база не меняется
//   node scripts/import-cleanup.mjs --tree <id> --report <файл> — отчёт и полный список в файл
//   node scripts/import-cleanup.mjs --tree <id> --apply         — выполнить (одна транзакция)
//
// Что делает --apply, по порядку и в одной транзакции:
//   1. Ручные записи владельца поглощают свои копии из импорта: связи копии
//      переходят на ручную запись (повторы связей снимаются), события —
//      только тех видов, которых у ручной записи нет; копия помечается
//      удалённой. Имена, фото и даты ручной записи не меняются.
//   2. Всё остальное из импорта, кроме оставляемых, помечается удалённым —
//      так же, как кнопка «Удалить из дерева»: метка на человеке и на его
//      связях, проекция семей снимается.
//   3. Три новые карточки без имени — общий дед и два отца — связывают
//      Cornelius и Johann как двоюродных.
// Все метки удаления — одно и то же время транзакции: по нему уборку можно
// откатить (`deleted_at` = это время → null). Время печатается в отчёте.
//
// Ничего не стирается физически. Люди не из импорта не трогаются.

import { writeFile } from 'node:fs/promises';
import { getDb, withTransaction } from '../src/db.js';
import { projectRelationship, unprojectRelationship } from '../src/familyProjection.js';
import { lockTreeGraph } from '../src/treeLock.js';
import { keepSet, matchPairs } from '../src/importCleanup.js';

const args = process.argv.slice(2);
const argValue = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1] ?? null;
};
const treeId = argValue('--tree');
const reportFile = argValue('--report');
const apply = args.includes('--apply');

/** Корни, которые оставляет владелец; проверяются по имени и году. */
const CORNELIUS = { number: 317, given: 'Cornelius', surname: 'Martens', year: '1764' };
const JOHANN = { number: 1816, given: 'Johann', surname: 'Martens', childGiven: 'Heinrich Johann' };

/**
 * Пары, которые сопоставление само не нашло (имя в импорте написано иначе),
 * подтверждены владельцем 10.10.2026. Проверяются по имени и году копии.
 */
const CONFIRMED_PAIRS = [
  { manual: 12, manualGiven: 'Viktoria', copy: 2033, copyGiven: 'Victoria G.', copyYear: '1998' },
  { manual: 21, manualGiven: 'Igor', copy: 2375, copyGiven: 'Игорь', copyYear: '1986' }
];

function fail(message) {
  console.error(`ОСТАНОВЛЕНО: ${message}`);
  process.exit(1);
}

async function loadState(db) {
  const { rows: people } = await db.query(
    `select p.id, p.number, p.created_at,
            coalesce(n.given_name, '') as given, coalesce(n.surname, '') as surname,
            (select date_original from events e where e.person_id = p.id and e.event_type = 'birth' order by e.id limit 1) as born
       from persons p
       left join lateral (select given_name, surname from person_names where person_id = p.id order by is_primary desc nulls last, id limit 1) n on true
      where p.tree_id = $1 and p.deleted_at is null`,
    [treeId]
  );
  const { rows: links } = await db.query(
    `select id, from_person_id as "from", to_person_id as "to", relation_type as type
       from relationships where tree_id = $1 and deleted_at is null`,
    [treeId]
  );
  return { people, links };
}

/** Партия импорта — люди, созданные в одну и ту же секунду одной транзакцией. */
function importBatch(people) {
  const counts = new Map();
  for (const person of people) {
    const key = new Date(person.created_at).toISOString();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [stamp, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  if (!stamp || count < 1000) fail(`партия импорта не найдена (самая крупная — ${count} человек)`);
  if (!stamp.startsWith('2026-09-17')) fail(`самая крупная партия создана ${stamp}, а не 17.09.2026`);
  return stamp;
}

const label = (person) => `#${person.number} ${`${person.given} ${person.surname}`.trim() || '(без имени)'}${person.born ? `, ${person.born}` : ''}`;

async function main() {
  if (!treeId) fail('нужен --tree <id>');
  const db = getDb();
  const { people, links } = await loadState(db);
  const stamp = importBatch(people);
  const byId = new Map(people.map((person) => [person.id, { ...person, number: Number(person.number), inImport: new Date(person.created_at).toISOString() === stamp }]));
  const all = [...byId.values()];

  const cornelius = all.find((p) => p.number === CORNELIUS.number);
  if (!cornelius || cornelius.given !== CORNELIUS.given || cornelius.surname !== CORNELIUS.surname || !String(cornelius.born ?? '').includes(CORNELIUS.year)) {
    fail(`#${CORNELIUS.number} — не Cornelius Martens 1764`);
  }
  const johann = all.find((p) => p.number === JOHANN.number);
  const johannChildren = links.filter((l) => l.type === 'parent' && l.from === johann?.id).map((l) => byId.get(l.to));
  if (!johann || johann.given !== JOHANN.given || johann.surname !== JOHANN.surname || !johannChildren.some((c) => c?.given === JOHANN.childGiven)) {
    fail(`#${JOHANN.number} — не Johann Martens, отец Heinrich Johann`);
  }

  const keep = keepSet([cornelius.id, johann.id], links);
  const { pairs, unresolved: notFound } = matchPairs(all, links, keep);
  for (const confirmed of CONFIRMED_PAIRS) {
    const manualPerson = all.find((p) => p.number === confirmed.manual);
    const copy = all.find((p) => p.number === confirmed.copy);
    if (!manualPerson || manualPerson.inImport || manualPerson.given !== confirmed.manualGiven) fail(`#${confirmed.manual} — не ${confirmed.manualGiven}`);
    if (!copy || !copy.inImport || copy.given !== confirmed.copyGiven || !String(copy.born ?? '').includes(confirmed.copyYear) || !keep.has(copy.id)) {
      fail(`#${confirmed.copy} — не ${confirmed.copyGiven} ${confirmed.copyYear} из оставляемой части импорта`);
    }
    if (pairs.has(manualPerson.id) || [...pairs.values()].includes(copy.id)) fail(`пара #${confirmed.manual} ← #${confirmed.copy} уже занята`);
    pairs.set(manualPerson.id, copy.id);
  }
  const unresolved = notFound.filter((id) => !pairs.has(id));
  const merged = new Set(pairs.values());
  const remove = all.filter((p) => p.inImport && !keep.has(p.id));
  const kept = all.filter((p) => p.inImport && keep.has(p.id) && !merged.has(p.id));
  const manual = all.filter((p) => !p.inImport);

  const lines = [
    `Древо ${treeId}, партия импорта ${stamp}`,
    `Импорт: ${all.filter((p) => p.inImport).length}; остаётся ${kept.length}; сливается с ручными ${merged.size}; убирается ${remove.length}`,
    `Вне импорта (не трогаются): ${manual.length}`,
    `Новые карточки без имени: 3 (общий дед и два отца), связи: 4`,
    '',
    'Ручная запись ← копия из импорта:',
    ...[...pairs].map(([manualId, copyId]) => `  ${label(byId.get(manualId))} ← ${label(byId.get(copyId))}`),
    '',
    'Ручные записи без копии (остаются как есть):',
    ...unresolved.map((id) => `  ${label(byId.get(id))}`)
  ];
  console.log(lines.join('\n'));
  if (reportFile) {
    const full = [
      ...lines,
      '',
      `Убирается (${remove.length}):`,
      ...remove.map((p) => `  ${label(p)}`),
      '',
      `Остаётся из импорта (${kept.length}):`,
      ...kept.map((p) => `  ${label(p)}`)
    ];
    await writeFile(reportFile, full.join('\n') + '\n', 'utf8');
    console.log(`\nПолный список: ${reportFile}`);
  }
  if (!apply) {
    console.log('\nБаза не менялась (нет --apply).');
    return;
  }

  if (!reportFile) fail('с --apply нужен --report <файл>: рядом пишется журнал для отката');
  // Журнал для точного отката: что куда перенесено и какие поля заполнены.
  const journal = { movedRelationships: [], filledEvents: [], movedEvents: [], movedDocuments: [], movedDnaProfiles: [], rootChanges: [], newPersons: [], newRelationships: [] };
  const stampOfCleanup = await withTransaction(async (c) => {
    await lockTreeGraph(c, treeId);
    const { rows: [{ now }] } = await c.query('select now() as now');

    for (const [keepId, copyId] of pairs) {
      const { rows: rels } = await c.query(
        'select * from relationships where tree_id=$1 and deleted_at is null and (from_person_id=$2 or to_person_id=$2)',
        [treeId, copyId]
      );
      for (const old of rels) {
        const from = old.from_person_id === copyId ? keepId : old.from_person_id;
        const to = old.to_person_id === copyId ? keepId : old.to_person_id;
        const type = String(old.relation_type).toLowerCase();
        const { rows: same } = await c.query(
          `select 1 from relationships where tree_id=$1 and deleted_at is null and id<>$2 and lower(relation_type)=$3
             and ((from_person_id=$4 and to_person_id=$5) or ($3='spouse' and from_person_id=$5 and to_person_id=$4)) limit 1`,
          [treeId, old.id, type, from, to]
        );
        if (from === to || same.length > 0) {
          await c.query('update relationships set deleted_at=$1 where id=$2', [now, old.id]);
          await unprojectRelationship(c, old);
          continue;
        }
        const { rows: [moved] } = await c.query(
          'update relationships set from_person_id=$1, to_person_id=$2 where id=$3 returning *',
          [from, to, old.id]
        );
        journal.movedRelationships.push({ id: old.id, from: old.from_person_id, to: old.to_person_id });
        await unprojectRelationship(c, old);
        await projectRelationship(c, { treeId, fromPersonId: moved.from_person_id, toPersonId: moved.to_person_id, relationType: moved.relation_type });
      }
      const { rows: docs } = await c.query('update documents set person_id=$1 where person_id=$2 and tree_id=$3 returning id', [keepId, copyId, treeId]);
      docs.forEach((row) => journal.movedDocuments.push({ id: row.id, person: copyId }));
      const { rows: dna } = await c.query('update dna_profiles set person_id=$1 where person_id=$2 and tree_id=$3 returning id', [keepId, copyId, treeId]);
      dna.forEach((row) => journal.movedDnaProfiles.push({ id: row.id, person: copyId }));
      // Пустое событие ручной записи (без даты, места и описания; пусто — это и null, и пустая строка — так их
      // заводила форма) заполняется из копии; заполненное владельцем не
      // перезаписывается никогда (проверка на домашней копии 10.10: у
      // Eugenia, Natalia, Igor пустое «рождение» не давало перенести дату).
      await c.query(
        `update events k set date_original=e.date_original, date_from=e.date_from, date_to=e.date_to,
                date_precision=e.date_precision, description=e.description, place_id=e.place_id
           from events e
          where k.person_id=$1 and e.person_id=$2 and e.tree_id=$3 and k.event_type=e.event_type
            and coalesce(k.date_original, '') = '' and coalesce(k.description, '') = '' and k.place_id is null
            and k.id = (select x.id from events x where x.person_id=$1 and x.event_type=e.event_type order by x.id limit 1)
            and e.id = (select y.id from events y where y.person_id=$2 and y.event_type=e.event_type order by y.id limit 1)
          returning k.id`,
        [keepId, copyId, treeId]
      ).then(({ rows }) => rows.forEach((row) => journal.filledEvents.push({ id: row.id })));
      await c.query(
        `update events e set person_id=$1 where e.person_id=$2 and e.tree_id=$3
           and not exists (select 1 from events x where x.person_id=$1 and x.event_type=e.event_type)
         returning e.id`,
        [keepId, copyId, treeId]
      ).then(({ rows }) => rows.forEach((row) => journal.movedEvents.push({ id: row.id, person: copyId })));
      await c.query('update persons set deleted_at=$1 where id=$2 and deleted_at is null', [now, copyId]);
      await c.query('delete from family_members where person_id=$1', [copyId]);
      const { rowCount: rootMoved } = await c.query('update trees set root_person_id=$1 where id=$2 and root_person_id=$3', [keepId, treeId, copyId]);
      if (rootMoved > 0) journal.rootChanges.push({ from: copyId, to: keepId });
    }

    for (const person of remove) {
      await c.query('update persons set deleted_at=$1 where id=$2 and deleted_at is null', [now, person.id]);
      const { rows: rels } = await c.query(
        `update relationships set deleted_at=$1
           where tree_id=$2 and (from_person_id=$3 or to_person_id=$3) and deleted_at is null returning *`,
        [now, treeId, person.id]
      );
      for (const r of rels) await unprojectRelationship(c, r);
      await c.query('delete from family_members where person_id=$1', [person.id]);
      const { rowCount: rootCleared } = await c.query('update trees set root_person_id=null where id=$1 and root_person_id=$2', [treeId, person.id]);
      if (rootCleared > 0) journal.rootChanges.push({ from: person.id, to: null });
    }

    const newPerson = async () => {
      const { rows: [p] } = await c.query(
        "insert into persons(tree_id, privacy_status, living_status) values($1, 'tree_members', 'unknown') returning id",
        [treeId]
      );
      await c.query("insert into person_names(person_id, given_name, surname) values($1, '', '')", [p.id]);
      journal.newPersons.push(p.id);
      return p.id;
    };
    const grandparent = await newPerson();
    const fatherOfCornelius = await newPerson();
    const fatherOfJohann = await newPerson();
    for (const [from, to] of [[grandparent, fatherOfCornelius], [grandparent, fatherOfJohann], [fatherOfCornelius, cornelius.id], [fatherOfJohann, johann.id]]) {
      const { rows: [created] } = await c.query("insert into relationships(tree_id, from_person_id, to_person_id, relation_type) values($1,$2,$3,'parent') returning id", [treeId, from, to]);
      journal.newRelationships.push(created.id);
      await projectRelationship(c, { treeId, fromPersonId: from, toPersonId: to, relationType: 'parent' });
    }
    return now;
  });

  const journalFile = `${reportFile}.rollback.json`;
  await writeFile(journalFile, JSON.stringify({ treeId, stamp: new Date(stampOfCleanup).toISOString(), ...journal }, null, 2), 'utf8');
  console.log(`Журнал для отката: ${journalFile}`);
  await getDb().query('select refresh_search_index()');
  console.log(`\nВЫПОЛНЕНО. Метка удаления: ${new Date(stampOfCleanup).toISOString()}`);
}

main()
  .then(() => getDb().end())
  .catch(async (error) => {
    console.error(error);
    await getDb()
      .end()
      .catch((closeError) => console.error('Соединение с базой не закрылось:', closeError));
    process.exit(1);
  });
