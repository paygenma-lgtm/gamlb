// Проверка закрытого справочника GRanDMA на базе: загрузка, повтор, закрытость
// для обычного пользователя, поиск, карточка, мягкое удаление, сверка с деревом.
//
// Решение владельца 11.10.2026: виден только администратору, живые загружаются,
// запись удаляется мягко (deleted_at). Тест создаёт только свои записи (номера
// GRanDMA 9900001–9900004, свои пользователь, дерево, файл) и удаляет только их.
// Запускается только на базе с «test» в имени (миграция 021 должна быть применена).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { getDb } from '../src/db.js';
import { requireAdmin } from '../src/admin.js';
import grandmaRefRouter from '../src/grandmaRef.js';
import { loadGrandmaReference } from '../src/grandmaReferenceLoad.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест пишет в справочник и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const ADMIN = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', role: 'admin', email: 'gmref-admin@example.com' };
const USER = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0001', role: 'user', email: 'gmref-user@example.com' };
const GMS = ['9900001', '9900002', '9900003', '9900004'];
let current = ADMIN;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api/grandma-ref', requireAdmin, grandmaRefRouter);
app.use((err, _req, res, _next) => { res.status(err.status || 500).json({ error: err.message }); });
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/grandma-ref`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail === undefined ? '' : ' — ' + JSON.stringify(detail)}`);
}

async function request(method, url) {
  const res = await fetch(base + url, { method });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
  return { status: res.status, body };
}

const db = getDb();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmref-'));
const file = path.join(dir, 'sample.ged');
// Живой (1990), умерший по записи (1869–1942), без года рождения и смерти, умерший по возрасту (1900).
fs.writeFileSync(
  file,
  Buffer.from(
    [
      '0 HEAD', '1 DATE 01 OCT 2026', '1 CHAR ANSI',
      '0 @REPO1@ REPO', '1 NAME Archiv',
      '0 @S99@ SOUR', '1 TITL Testquelle', '1 REPO @REPO1@',
      '0 @I9900001@ INDI', '1 NAME Testvorname /Gmreftest/', '1 SEX M', '1 REFN 9900001', '1 BIRT', '2 DATE 4 MAR 1990', '2 PLAC Berlin',
      '0 @I9900002@ INDI', '1 NAME Heinrich /Gmreftest/', '1 SEX M', '1 BIRT', '2 DATE 28 JAN 1869', '2 PLAC Wernersdorf',
      '1 DEAT', '2 DATE 18 OCT 1942', '2 PLAC M\xfchlhausen', '2 NOTE Ort bestaetigt', '1 SOUR @S99@', '2 PAGE 12', '1 NOTE Lehrer',
      '0 @I9900003@ INDI', '1 NAME Anna /Gmreftest/', '1 SEX F',
      '0 @I9900004@ INDI', '1 NAME Peter /Gmreftest/', '1 BIRT', '2 DATE 1900',
      '0 @F9900@ FAM', '1 HUSB @I9900002@', '1 WIFE @I9900003@', '1 CHIL @I9900001@', '1 MARR', '2 DATE 1 MAY 1890',
      '0 TRLR', ''
    ].join('\r\n'),
    'latin1'
  )
);

async function cleanup() {
  await db.query('delete from gm_citations where gm = any($1) or fam = $2', [GMS, 'F9900']);
  await db.query('delete from gm_notes where gm = any($1) or fam = $2', [GMS, 'F9900']);
  await db.query('delete from gm_events where gm = any($1) or fam = $2', [GMS, 'F9900']);
  await db.query("delete from gm_family_children where fam = 'F9900'");
  await db.query("delete from gm_families where fam = 'F9900'");
  await db.query('delete from gm_persons where gm = any($1)', [GMS]);
  await db.query("delete from gm_sources where source_id = 'S99'");
  await db.query("delete from gm_repos where repo_id = 'REPO1'");
  await db.query("delete from gm_imports where file_name = 'sample.ged'");
  await db.query('delete from trees where owner_id = $1', [ADMIN.id]);
  await db.query('delete from users where id = any($1)', [[ADMIN.id, USER.id]]);
}

try {
  await cleanup();
  for (const u of [ADMIN, USER]) {
    await db.query("insert into users(id, email, name, role, status) values ($1, $2, $3, $4, 'active')", [u.id, u.email, u.email, u.role]);
  }

  // ── Загрузка ──
  const dry = await loadGrandmaReference({ file, apply: false, asOfYear: 2026 });
  const none = (await db.query('select count(*)::int as n from gm_persons where gm = any($1)', [GMS])).rows[0].n;
  check('отчёт без записи ничего не пишет', none === 0 && dry.people === 4, { none, people: dry.people });

  const first = await loadGrandmaReference({ file, apply: true, asOfYear: 2026 });
  check('загружены люди, семья, источник', first.people === 4 && first.families === 1 && first.sources === 1, first);
  const again = await loadGrandmaReference({ file, apply: true, asOfYear: 2026 });
  const counts = (await db.query(
    `select (select count(*)::int from gm_persons where gm = any($1)) as persons,
            (select count(*)::int from gm_events where gm = any($1) or fam = 'F9900') as events,
            (select count(*)::int from gm_notes where gm = any($1)) as notes,
            (select count(*)::int from gm_citations where gm = any($1)) as citations,
            (select count(*)::int from gm_imports where file_name = 'sample.ged') as imports`,
    [GMS]
  )).rows[0];
  check('повторная загрузка не плодит копии', counts.persons === 4 && counts.events === 5 && counts.notes === 2 && counts.citations === 1 && counts.imports === 1 && again.unchanged.people === 4 && again.added.people === 0 && again.updated.people === 0, { counts, unchanged: again.unchanged });

  const stored = (await db.query('select * from gm_persons where gm = $1', ['9900002'])).rows[0];
  check('значения как в файле (дата, место, кодировка)', stored.birth_date === '28 JAN 1869' && stored.death_place === 'Mühlhausen' && stored.birth_year === 1869, stored);
  const statuses = Object.fromEntries((await db.query('select gm, living_status, living_basis from gm_persons where gm = any($1)', [GMS])).rows.map((r) => [r.gm, `${r.living_status}/${r.living_basis}`]));
  check('метки живой / умерший / неизвестно по правилу владельца', statuses['9900001'] === 'living/age' && statuses['9900002'] === 'deceased/death_record' && statuses['9900003'] === 'unknown/no_birth_year' && statuses['9900004'] === 'deceased/age', statuses);
  const eventNote = (await db.query(
    `select n.body, e.event_type from gm_notes n join gm_events e on e.id = n.event_id where n.gm = '9900002' and n.kind = 'event_note'`
  )).rows;
  check('заметка к событию привязана к своему событию (смерть)', eventNote.length === 1 && eventNote[0].event_type === 'death' && eventNote[0].body === 'Ort bestaetigt', eventNote);
  const nullName =(await db.query('select given_name, surname from gm_persons where gm = $1', ['9900003'])).rows[0];
  check('нет значения в файле — null (даты рождения у №9900003)', (await db.query('select birth_date from gm_persons where gm = $1', ['9900003'])).rows[0].birth_date === null && nullName.surname === 'Gmreftest');

  // ── Закрытость ──
  current = USER;
  for (const [method, url] of [['GET', '/status'], ['GET', '/persons?surname=Gmreftest'], ['GET', '/persons/9900001'], ['DELETE', '/persons/9900001'], ['GET', '/persons/9900001/compare?tree=00000000-0000-0000-0000-000000000000']]) {
    const r = await request(method, url);
    check(`обычному пользователю закрыто: ${method} ${url.split('?')[0]}`, r.status === 403, r.status);
  }
  const stillThere = (await db.query('select deleted_at from gm_persons where gm = $1', ['9900001'])).rows[0];
  check('попытка удаления обычным пользователем ничего не изменила', stillThere.deleted_at === null);

  // ── Поиск и карточка ──
  current = ADMIN;
  const status = await request('GET', '/status');
  check('статус показывает загрузки и счётчики', status.status === 200 && status.body.imports.length >= 1);
  let found = await request('GET', '/persons?surname=gmreft');
  check('поиск по началу фамилии без учёта регистра', found.status === 200 && found.body.total === 4 && found.body.persons.length === 4, found.body);
  found = await request('GET', '/persons?surname=Gmreftest&living=living');
  check('фильтр «живой»', found.body.persons.length === 1 && found.body.persons[0].gm === '9900001', found.body);
  found = await request('GET', '/persons?surname=Gmreftest&living=unknown');
  check('фильтр «неизвестно»', found.body.persons.length === 1 && found.body.persons[0].gm === '9900003', found.body);
  found = await request('GET', '/persons?birthYear=1869&place=wernersd');
  check('год рождения и место', found.body.persons.some((p) => p.gm === '9900002'), found.body);
  found = await request('GET', '/persons?surname=%25');
  check('«%» в запросе — обычный символ, а не шаблон', found.status === 200 && found.body.total === 0, found.body);
  check('неверный фильтр живых — 400', (await request('GET', '/persons?living=maybe')).status === 400);

  const card = await request('GET', '/persons/9900002');
  check('карточка: события, заметка, источник, семья', card.status === 200 && card.body.events.length === 2 && card.body.notes.length === 2 && card.body.citations.length === 1 && card.body.citations[0].title === 'Testquelle' && card.body.familiesAsSpouse.length === 1 && card.body.familiesAsSpouse[0].children.length === 1, card.body);
  const child = await request('GET', '/persons/9900001');
  check('карточка ребёнка: родители', child.body.familiesAsChild.length === 1 && child.body.relatives['9900002'].surname === 'Gmreftest', child.body);
  check('нет такой записи — 404', (await request('GET', '/persons/9999999999')).status === 404);

  // ── Мягкое удаление ──
  const del = await request('DELETE', '/persons/9900001');
  check('удаление мягкое: ответ ok', del.status === 200 && del.body.deleted === true, del);
  const row = (await db.query('select deleted_at from gm_persons where gm = $1', ['9900001'])).rows[0];
  const events = (await db.query('select count(*)::int as n from gm_events where gm = $1', ['9900001'])).rows[0].n;
  check('строка и события остались, стоит deleted_at', Boolean(row?.deleted_at) && events === 1, { row, events });
  found = await request('GET', '/persons?surname=Gmreftest');
  check('удалённый пропал из поиска', found.body.total === 3 && !found.body.persons.some((p) => p.gm === '9900001'), found.body);
  check('удалённый — 404 в карточке', (await request('GET', '/persons/9900001')).status === 404);
  check('повторное удаление — 404', (await request('DELETE', '/persons/9900001')).status === 404);
  const audit = (await db.query("select count(*)::int as n from audit_log where action = 'grandma_ref.person.soft_delete' and target_id = '9900001' and actor_id = $1", [ADMIN.id])).rows[0].n;
  check('удаление записано в журнал', audit >= 1, audit);
  const restored = await request('POST', '/persons/9900001/restore');
  check('восстановление возвращает запись', restored.status === 200 && (await request('GET', '/persons/9900001')).status === 200, restored);

  // ── Сверка с деревом ──
  const tree = (await db.query("insert into trees(owner_id, name) values ($1, 'gmref test') returning id", [ADMIN.id])).rows[0].id;
  async function treePerson(given, surname, birth, grandma) {
    const id = (await db.query('insert into persons(tree_id, grandma_number) values ($1, $2) returning id', [tree, grandma])).rows[0].id;
    await db.query('insert into person_names(person_id, given_name, surname) values ($1, $2, $3)', [id, given, surname]);
    if (birth) await db.query("insert into events(tree_id, person_id, event_type, date_original, description) values ($1, $2, 'birth', $3, $4)", [tree, id, birth[0], birth[1]]);
    return id;
  }
  await treePerson('Heinrich', 'Gmreftest', ['28 JAN 1869', 'Wernersdorf'], null);
  await treePerson('Testvorname', 'Gmreftest', ['5 MAR 1990', 'Hamburg'], '9900001');
  const cmp = await request('GET', `/persons/9900002/compare?tree=${tree}`);
  const byName = cmp.body?.matches?.[0];
  check('сверка находит человека по имени и году рождения', cmp.status === 200 && cmp.body.matches.length === 1 && byName.how === 'name_and_birth_year' && byName.birth.sameDate === true && byName.birth.samePlace === true, cmp.body);
  const cmp2 = await request('GET', `/persons/9900001/compare?tree=${tree}`);
  const byNumber = cmp2.body?.matches?.[0];
  check('сверка по номеру GRanDMA показывает расхождения даты и места', cmp2.status === 200 && byNumber?.how === 'grandma_number' && byNumber.birth.sameDate === false && byNumber.birth.samePlace === false && byNumber.birth.tree.date === '5 MAR 1990' && byNumber.birth.reference.date === '4 MAR 1990', cmp2.body);
  const treeAfter = (await db.query("select count(*)::int as n from events where tree_id = $1 and date_original in ('5 MAR 1990','28 JAN 1869')", [tree])).rows[0].n;
  check('сверка не меняет дерево', treeAfter === 2);
  check('сверка: неверный id дерева — 400, чужое дерево — 404', (await request('GET', '/persons/9900001/compare?tree=x')).status === 400 && (await request('GET', '/persons/9900001/compare?tree=00000000-0000-0000-0000-000000000000')).status === 404);
} finally {
  await cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
  server.close();
  await db.end();
}

if (failures) { console.log(`\nУПАЛО: ${failures}`); process.exit(1); }
console.log('\nВсе проверки справочника GRanDMA пройдены');
