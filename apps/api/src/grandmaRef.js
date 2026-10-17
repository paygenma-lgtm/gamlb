// Закрытый справочник GRanDMA: поиск, карточка, сверка с деревом, мягкое удаление.
//
// Решение владельца 11.10.2026: справочник виден только администратору. Роутер
// монтируется в server.js за requireUser и requireAdmin, поэтому ни один
// маршрут отсюда не доступен обычному пользователю; данные справочника не
// попадают ни в общий поиск, ни в деревья, ни в экспорт.
//
// Маршруты только читают, кроме мягкого удаления и восстановления записи
// (deleted_at, как у остальных данных сайта). Данные деревьев не меняются.

import { Router } from 'express';
import { getDb } from './db.js';
import { writeAuditEntry } from './auditLog.js';
import { dateKey, firstToken, normName, sameDate } from './grandmaGedcom.js';

const router = Router();

const LIVING = new Set(['living', 'deceased', 'unknown']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GM = /^[0-9A-Za-z_-]{1,20}$/;

function httpError(status, code) {
  const e = new Error(code);
  e.status = status;
  return e;
}

// Любое «_» и «%» в запросе — обычный символ, не шаблон LIKE.
const likeEscape = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

function oneText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function pageOf(query) {
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 50, 1), 100);
  const offset = Math.max(Number.parseInt(query.offset, 10) || 0, 0);
  return { limit, offset };
}

router.get('/status', async (_req, res, next) => {
  try {
    const db = getDb();
    const [people, families, imports] = await Promise.all([
      db.query(
        `select living_status, count(*)::int as n, count(*) filter (where deleted_at is not null)::int as deleted
           from gm_persons group by living_status order by living_status`
      ),
      db.query('select count(*)::int as n, count(*) filter (where deleted_at is not null)::int as deleted from gm_families'),
      db.query('select id, file_name, file_sha256, file_header_date, living_as_of_year, people, families, sources, loaded_at from gm_imports order by id desc limit 5')
    ]);
    res.json({ people: people.rows, families: families.rows[0], imports: imports.rows });
  } catch (e) { next(e); }
});

// Поиск: имя и фамилия — по началу слова, год рождения — точно, место — по вхождению.
router.get('/persons', async (req, res, next) => {
  try {
    const where = ['deleted_at is null'];
    const values = [];
    const add = (sql, value) => { values.push(value); where.push(sql.replace('?', `$${values.length}`)); };

    const surname = oneText(req.query.surname);
    const given = oneText(req.query.given);
    const place = oneText(req.query.place);
    const living = oneText(req.query.living);
    const birthYear = Number.parseInt(req.query.birthYear, 10);
    if (surname) add("lower(surname) like ? escape '\\'", `${likeEscape(surname.toLowerCase())}%`);
    if (given) add("lower(given_name) like ? escape '\\'", `${likeEscape(given.toLowerCase())}%`);
    if (Number.isInteger(birthYear)) add('birth_year = ?', birthYear);
    if (place) {
      values.push(`%${likeEscape(place.toLowerCase())}%`);
      where.push(`(lower(birth_place) like $${values.length} escape '\\' or lower(death_place) like $${values.length} escape '\\')`);
    }
    if (living) {
      if (!LIVING.has(living)) throw httpError(400, 'INVALID_LIVING');
      add('living_status = ?', living);
    }

    const filtered = values.length > 0;
    const { limit, offset } = pageOf(req.query);
    const clause = where.join(' and ');
    const list = await getDb().query(
      `select gm, given_name, surname, name_suffix, sex, birth_date, birth_place, birth_year, death_date, death_place, living_status, living_basis
         from gm_persons where ${clause}
        order by lower(surname), lower(given_name), gm
        limit ${limit} offset ${offset}`,
      values
    );
    // Точный подсчёт по всему справочнику (1,7 млн) не нужен без условий поиска.
    const total = filtered ? (await getDb().query(`select count(*)::int as n from gm_persons where ${clause}`, values)).rows[0].n : null;
    res.json({ persons: list.rows, total, limit, offset });
  } catch (e) { next(e); }
});

async function loadCard(gm) {
  const db = getDb();
  const person = (await db.query('select * from gm_persons where gm = $1 and deleted_at is null', [gm])).rows[0];
  if (!person) return null;
  const [events, notes, citations, asSpouse, asChild] = await Promise.all([
    db.query('select id, seq, event_type, tag, date_original, place, value from gm_events where gm = $1 order by seq, id', [gm]),
    db.query('select id, event_id, kind, body from gm_notes where gm = $1 order by id', [gm]),
    db.query(
      `select c.scope, c.event_id, c.page, c.source_id, s.title, s.abbreviation
         from gm_citations c left join gm_sources s on s.source_id = c.source_id
        where c.gm = $1 order by c.id`,
      [gm]
    ),
    db.query(
      `select f.fam, f.husband, f.wife,
              (select json_agg(json_build_object('gm', ch.child, 'adopted', ch.adopted,
                       'given_name', p.given_name, 'surname', p.surname, 'birth_date', p.birth_date, 'deleted', p.deleted_at is not null) order by p.birth_year nulls last, ch.child)
                 from gm_family_children ch left join gm_persons p on p.gm = ch.child where ch.fam = f.fam) as children,
              (select json_agg(json_build_object('event_type', e.event_type, 'date_original', e.date_original, 'place', e.place) order by e.seq, e.id)
                 from gm_events e where e.fam = f.fam) as events
         from gm_families f where f.deleted_at is null and (f.husband = $1 or f.wife = $1) order by f.fam`,
      [gm]
    ),
    db.query(
      `select f.fam, f.husband, f.wife, ch.adopted
         from gm_family_children ch join gm_families f on f.fam = ch.fam
        where ch.child = $1 and f.deleted_at is null order by f.fam`,
      [gm]
    )
  ]);
  const names = new Set();
  for (const f of [...asSpouse.rows, ...asChild.rows]) { if (f.husband) names.add(f.husband); if (f.wife) names.add(f.wife); }
  const people = names.size
    ? (await db.query('select gm, given_name, surname, birth_date, death_date, deleted_at is not null as deleted from gm_persons where gm = any($1::text[])', [[...names]])).rows
    : [];
  return {
    person,
    events: events.rows,
    notes: notes.rows,
    citations: citations.rows,
    familiesAsSpouse: asSpouse.rows,
    familiesAsChild: asChild.rows,
    relatives: Object.fromEntries(people.map((p) => [p.gm, p]))
  };
}

router.get('/persons/:gm', async (req, res, next) => {
  try {
    if (!GM.test(req.params.gm)) throw httpError(400, 'INVALID_GM');
    const card = await loadCard(req.params.gm);
    if (!card) throw httpError(404, 'GM_PERSON_NOT_FOUND');
    res.json(card);
  } catch (e) { next(e); }
});

// Мягкое удаление записи справочника (запрос на удаление живого, AGENTS.md, раздел 6).
// Строка остаётся в таблице; из поиска и карточек она пропадает.
async function setDeleted(req, res, next, deleted) {
  try {
    if (!GM.test(req.params.gm)) throw httpError(400, 'INVALID_GM');
    // Поштучное решение важнее скрытия загрузки целиком (миграция 025): метка
    // deleted_import_id снимается, и восстановление загрузки этого человека не вернёт.
    const byImport = (await getDb().query(
      "select exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'gm_persons' and column_name = 'deleted_import_id') as ok"
    )).rows[0].ok;
    const clearMark = byImport ? ', deleted_import_id = null' : '';
    const sql = deleted
      ? `update gm_persons set deleted_at = now()${clearMark} where gm = $1 and deleted_at is null`
      : `update gm_persons set deleted_at = null${clearMark} where gm = $1 and deleted_at is not null`;
    const { rowCount } = await getDb().query(sql, [req.params.gm]);
    if (!rowCount) throw httpError(404, deleted ? 'GM_PERSON_NOT_FOUND' : 'GM_PERSON_NOT_DELETED');
    await writeAuditEntry({
      actorId: req.user.id,
      action: deleted ? 'grandma_ref.person.soft_delete' : 'grandma_ref.person.restore',
      targetType: 'gm_person',
      targetId: req.params.gm,
      details: {}
    });
    res.json({ ok: true, gm: req.params.gm, deleted });
  } catch (e) { next(e); }
}

router.delete('/persons/:gm', (req, res, next) => setDeleted(req, res, next, true));
router.post('/persons/:gm/restore', (req, res, next) => setDeleted(req, res, next, false));

// ── Сверка с деревом ─────────────────────────────────────────────────

const flat = (value) => (value ?? '').toString().trim().replace(/\s+/g, ' ').toLowerCase();

function compareEvent(treeEvent, refDate, refPlace) {
  const treeDate = treeEvent?.date_original ?? null;
  const treePlace = treeEvent?.description ?? null;
  return {
    tree: { date: treeDate, place: treePlace },
    reference: { date: refDate, place: refPlace },
    sameDate: sameDate(dateKey(treeDate), dateKey(refDate)) || flat(treeDate) === flat(refDate),
    samePlace: flat(treePlace) === flat(refPlace)
  };
}

// Сверка только читает: ни дерево, ни справочник она не меняет. Находит людей
// дерева по номеру GRanDMA (надёжно) и по имени с годом рождения (кандидаты).
router.get('/persons/:gm/compare', async (req, res, next) => {
  try {
    const { gm } = req.params;
    const tree = oneText(req.query.tree);
    if (!GM.test(gm)) throw httpError(400, 'INVALID_GM');
    if (!UUID.test(tree)) throw httpError(400, 'INVALID_TREE');
    const db = getDb();
    const ref = (await db.query('select * from gm_persons where gm = $1 and deleted_at is null', [gm])).rows[0];
    if (!ref) throw httpError(404, 'GM_PERSON_NOT_FOUND');
    if (!(await db.query('select 1 from trees where id = $1', [tree])).rows[0]) throw httpError(404, 'TREE_NOT_FOUND');
    const refEvents = (await db.query("select event_type, date_original, place from gm_events where gm = $1 and event_type in ('birth','death') order by seq, id", [gm])).rows;
    const refOf = (type) => refEvents.find((e) => e.event_type === type);

    const { rows: candidates } = await db.query(
      `select p.id, p.number, p.grandma_number, n.given_name, n.surname,
              (select to_jsonb(b) from (select date_original, description from events where person_id = p.id and event_type = 'birth' order by id limit 1) b) as birth,
              (select to_jsonb(d) from (select date_original, description from events where person_id = p.id and event_type = 'death' order by id limit 1) d) as death
         from persons p
         left join person_names n on n.person_id = p.id and n.is_primary = true
        where p.tree_id = $1 and p.deleted_at is null
          and (p.grandma_number = $2 or lower(n.surname) = lower($3))`,
      [tree, gm, ref.surname ?? '']
    );

    const matches = [];
    for (const c of candidates) {
      const byNumber = c.grandma_number === gm;
      const byName =
        !byNumber &&
        ref.birth_year !== null &&
        normName(c.surname) === normName(ref.surname) &&
        firstToken(c.given_name) === firstToken(ref.given_name) &&
        dateKey(c.birth?.date_original)?.y === ref.birth_year;
      if (!byNumber && !byName) continue;
      matches.push({
        how: byNumber ? 'grandma_number' : 'name_and_birth_year',
        person: { id: c.id, number: c.number, grandmaNumber: c.grandma_number, givenName: c.given_name, surname: c.surname },
        birth: compareEvent(c.birth, ref.birth_date, ref.birth_place),
        death: compareEvent(c.death, refOf('death')?.date_original ?? null, refOf('death')?.place ?? null)
      });
    }
    res.json({
      reference: { gm: ref.gm, givenName: ref.given_name, surname: ref.surname, birthDate: ref.birth_date, deathDate: ref.death_date, livingStatus: ref.living_status },
      matches
    });
  } catch (e) { next(e); }
});

export default router;
