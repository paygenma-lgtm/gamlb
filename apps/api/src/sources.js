import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { assertPersonsInTree, assertEventInTree } from './treeScope.js';

const router = Router();

function treeId(req) { return req.params.treeId; }
async function assertTree(ownerId, id) { const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]); if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; } return rows[0]; }

const sourceSchema = z.object({
  title: z.string().trim().min(1).max(300),
  sourceType: z.string().trim().min(1).max(80),
  repository: z.string().trim().max(300).optional(),
  author: z.string().trim().max(200).optional(),
  publicationDate: z.string().trim().max(60).optional(),
  url: z.string().trim().max(500).url().optional().or(z.literal(''))
});

const citationSchema = z.object({
  personId: z.string().uuid().optional(),
  eventId: z.string().uuid().optional(),
  page: z.string().trim().max(100).optional(),
  recordNumber: z.string().trim().max(100).optional(),
  imageNumber: z.string().trim().max(100).optional(),
  transcription: z.string().trim().max(4000).optional(),
  quote: z.string().trim().max(1000).optional()
});

router.get('/trees/:treeId/sources', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select s.*, count(c.id)::int as citation_count
       from sources s left join citations c on c.source_id = s.id
       where s.tree_id = $1 group by s.id order by s.title`,
      [treeId(req)]
    );
    res.json({ sources: rows });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/sources', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = sourceSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into sources (tree_id, title, source_type, repository, author, publication_date, url)
       values ($1,$2,$3,$4,$5,$6,$7) returning *`,
      [treeId(req), d.title, d.sourceType, d.repository || null, d.author || null, d.publicationDate || null, d.url || null]
    );
    res.status(201).json({ source: { ...rows[0], citation_count: 0 } });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.get('/trees/:treeId/sources/:sourceId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query('select * from sources where id=$1 and tree_id=$2', [req.params.sourceId, treeId(req)]);
    if (!rows[0]) return res.status(404).json({ error: 'SOURCE_NOT_FOUND' });
    const citations = (await getDb().query(
      `select c.*, n.given_name, n.surname
       from citations c
       left join persons p on p.id = c.person_id and p.deleted_at is null
       left join person_names n on n.person_id = p.id and n.is_primary = true
       where c.source_id = $1 order by c.accessed_at desc nulls last`,
      [req.params.sourceId]
    )).rows;
    res.json({ source: rows[0], citations });
  } catch (e) { next(e); }
});

router.patch('/trees/:treeId/sources/:sourceId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = sourceSchema.partial().parse(req.body);
    const { rows } = await getDb().query(
      `update sources set
         title = coalesce($1, title), source_type = coalesce($2, source_type),
         repository = coalesce($3, repository), author = coalesce($4, author),
         publication_date = coalesce($5, publication_date), url = coalesce($6, url)
       where id = $7 and tree_id = $8 returning *`,
      [d.title, d.sourceType, d.repository, d.author, d.publicationDate, d.url, req.params.sourceId, treeId(req)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'SOURCE_NOT_FOUND' });
    res.json({ source: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/sources/:sourceId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rowCount } = await getDb().query('delete from sources where id=$1 and tree_id=$2', [req.params.sourceId, treeId(req)]);
    if (!rowCount) return res.status(404).json({ error: 'SOURCE_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/sources/:sourceId/citations', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const owns = (await getDb().query('select id from sources where id=$1 and tree_id=$2', [req.params.sourceId, treeId(req)])).rows[0];
    if (!owns) return res.status(404).json({ error: 'SOURCE_NOT_FOUND' });
    const d = citationSchema.parse(req.body);
    await assertPersonsInTree(treeId(req), [d.personId]);
    await assertEventInTree(treeId(req), d.eventId);
    const { rows } = await getDb().query(
      `insert into citations (source_id, event_id, person_id, page, record_number, image_number, transcription, quote, accessed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8, now()) returning *`,
      [req.params.sourceId, d.eventId || null, d.personId || null, d.page || null, d.recordNumber || null, d.imageNumber || null, d.transcription || null, d.quote || null]
    );
    res.status(201).json({ citation: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/citations/:citationId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rowCount } = await getDb().query(
      `delete from citations c using sources s
       where c.id = $1 and c.source_id = s.id and s.tree_id = $2`,
      [req.params.citationId, treeId(req)]
    );
    if (!rowCount) return res.status(404).json({ error: 'CITATION_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// Источники, привязанные к конкретному человеку — используется в карточке персоны.
router.get('/trees/:treeId/people/:personId/citations', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select c.*, s.title as source_title, s.source_type
       from citations c join sources s on s.id = c.source_id
       where c.person_id = $1 and s.tree_id = $2 order by c.accessed_at desc nulls last`,
      [req.params.personId, treeId(req)]
    );
    res.json({ citations: rows });
  } catch (e) { next(e); }
});

export default router;
