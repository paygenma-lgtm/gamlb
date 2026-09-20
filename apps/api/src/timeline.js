import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { geocodeAndUpsertPlace } from './geocode.js';

const router = Router();

function treeId(req) { return req.params.treeId; }
async function assertTree(ownerId, id) { const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]); if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; } return rows[0]; }
function parseDate(v) { const m = String(v || '').match(/(\d{4})/); return m ? `${m[1]}-01-01` : null; }

const eventSchema = z.object({
  personId: z.string().uuid(),
  eventType: z.string().trim().min(1).max(60),
  dateOriginal: z.string().trim().max(40).optional(),
  place: z.string().trim().max(200).optional(),
  description: z.string().trim().max(300).optional()
});

// Вся хронология дерева — события всех людей одним списком, отсортированы по дате.
// Дни рождения/смерти сюда попадают автоматически (их создаёт форма добавления человека) —
// это тот же events, отдельная таблица не нужна.
router.get('/trees/:treeId/events', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select e.id, e.person_id, e.event_type, e.date_original, e.date_from, e.description,
              n.given_name, n.surname, pl.name as place_name, pl.latitude, pl.longitude
       from events e
       join persons p on p.id = e.person_id and p.deleted_at is null
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join places pl on pl.id = e.place_id
       where e.tree_id = $1
       order by e.date_from asc nulls last, e.date_original asc nulls last`,
      [treeId(req)]
    );
    res.json({ events: rows });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/events', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = eventSchema.parse(req.body);
    const owns = (await getDb().query('select id from persons where id=$1 and tree_id=$2 and deleted_at is null', [d.personId, treeId(req)])).rows[0];
    if (!owns) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    const place = d.place ? await geocodeAndUpsertPlace(d.place) : null;
    const { rows } = await getDb().query(
      `insert into events (tree_id, person_id, event_type, date_original, date_from, description, place_id)
       values ($1,$2,$3,$4,$5,$6,$7) returning *`,
      [treeId(req), d.personId, d.eventType, d.dateOriginal || null, d.dateOriginal ? parseDate(d.dateOriginal) : null, d.description || null, place ? place.id : null]
    );
    res.status(201).json({ event: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.patch('/trees/:treeId/events/:eventId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = eventSchema.partial().parse(req.body);
    const place = d.place ? await geocodeAndUpsertPlace(d.place) : null;
    const { rows } = await getDb().query(
      `update events set
         event_type = coalesce($1, event_type),
         date_original = coalesce($2, date_original),
         date_from = coalesce($3, date_from),
         description = coalesce($4, description),
         place_id = coalesce($5, place_id)
       where id = $6 and tree_id = $7 returning *`,
      [d.eventType, d.dateOriginal, d.dateOriginal ? parseDate(d.dateOriginal) : undefined, d.description, place ? place.id : undefined, req.params.eventId, treeId(req)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
    res.json({ event: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/events/:eventId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rowCount } = await getDb().query('delete from events where id=$1 and tree_id=$2', [req.params.eventId, treeId(req)]);
    if (!rowCount) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// Семейная карта: все геокодированные места, где происходили события дерева,
// с привязанными к каждому людьми/событиями — для отображения маркеров на карте.
router.get('/trees/:treeId/map', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select pl.id as place_id, pl.name as place_name, pl.latitude, pl.longitude,
              e.id as event_id, e.event_type, e.date_original, p.id as person_id,
              n.given_name, n.surname
       from events e
       join places pl on pl.id = e.place_id
       join persons p on p.id = e.person_id and p.deleted_at is null
       left join person_names n on n.person_id = p.id and n.is_primary = true
       where e.tree_id = $1 and pl.latitude is not null and pl.longitude is not null
       order by pl.name`,
      [treeId(req)]
    );
    const places = new Map();
    for (const row of rows) {
      if (!places.has(row.place_id)) {
        places.set(row.place_id, { id: row.place_id, name: row.place_name, latitude: Number(row.latitude), longitude: Number(row.longitude), events: [] });
      }
      places.get(row.place_id).events.push({
        eventId: row.event_id, eventType: row.event_type, date: row.date_original,
        personId: row.person_id, personName: [row.given_name, row.surname].filter(Boolean).join(' ')
      });
    }
    res.json({ places: [...places.values()] });
  } catch (e) { next(e); }
});

export default router;
