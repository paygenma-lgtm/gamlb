import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';

const router = Router();

const RECORD_TYPES = ['church_book', 'family_list', 'household_list', 'census', 'newspaper', 'other'];

const recordSchema = z.object({
  recordType: z.enum(RECORD_TYPES),
  title: z.string().trim().min(1).max(300),
  settlement: z.string().trim().max(200).optional(),
  region: z.string().trim().max(200).optional(),
  yearFrom: z.coerce.number().int().min(1000).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1000).max(2100).optional(),
  repository: z.string().trim().max(300).optional(),
  fondNumber: z.string().trim().max(100).optional(),
  confession: z.string().trim().max(100).optional(),
  digitalCopyAvailable: z.boolean().optional(),
  url: z.string().trim().max(500).url().optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional()
});

// Каталог общий для всех пользователей платформы — не привязан к дереву.
router.get('/archive', async (req, res, next) => {
  try {
    const { recordType, settlement, region, confession, q } = req.query;
    const conditions = [];
    const values = [];
    let i = 1;
    if (recordType) { conditions.push(`record_type = $${i++}`); values.push(recordType); }
    if (settlement) { conditions.push(`settlement ilike $${i++}`); values.push('%' + settlement + '%'); }
    if (region) { conditions.push(`region ilike $${i++}`); values.push('%' + region + '%'); }
    if (confession) { conditions.push(`confession ilike $${i++}`); values.push('%' + confession + '%'); }
    if (q) { conditions.push(`(title ilike $${i} or notes ilike $${i})`); values.push('%' + q + '%'); i++; }
    const where = conditions.length ? 'where ' + conditions.join(' and ') : '';
    const { rows } = await getDb().query(
      `select r.*, u.name as created_by_name
       from archive_records r left join users u on u.id = r.created_by
       ${where} order by r.created_at desc limit 200`,
      values
    );
    res.json({ records: rows });
  } catch (e) { next(e); }
});

router.post('/archive', async (req, res, next) => {
  try {
    const d = recordSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into archive_records (record_type, title, settlement, region, year_from, year_to, repository, fond_number, confession, digital_copy_available, url, notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [d.recordType, d.title, d.settlement || null, d.region || null, d.yearFrom || null, d.yearTo || null, d.repository || null, d.fondNumber || null, d.confession || null, d.digitalCopyAvailable || false, d.url || null, d.notes || null, req.user.id]
    );
    res.status(201).json({ record: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.patch('/archive/:recordId', async (req, res, next) => {
  try {
    const existing = (await getDb().query('select * from archive_records where id=$1', [req.params.recordId])).rows[0];
    if (!existing) return res.status(404).json({ error: 'RECORD_NOT_FOUND' });
    if (existing.created_by !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const d = recordSchema.partial().parse(req.body);
    const { rows } = await getDb().query(
      `update archive_records set
         record_type=coalesce($1,record_type), title=coalesce($2,title), settlement=coalesce($3,settlement),
         region=coalesce($4,region), year_from=coalesce($5,year_from), year_to=coalesce($6,year_to),
         repository=coalesce($7,repository), fond_number=coalesce($8,fond_number), confession=coalesce($9,confession),
         digital_copy_available=coalesce($10,digital_copy_available), url=coalesce($11,url), notes=coalesce($12,notes)
       where id=$13 returning *`,
      [d.recordType, d.title, d.settlement, d.region, d.yearFrom, d.yearTo, d.repository, d.fondNumber, d.confession, d.digitalCopyAvailable, d.url, d.notes, req.params.recordId]
    );
    res.json({ record: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/archive/:recordId', async (req, res, next) => {
  try {
    const existing = (await getDb().query('select * from archive_records where id=$1', [req.params.recordId])).rows[0];
    if (!existing) return res.status(404).json({ error: 'RECORD_NOT_FOUND' });
    if (existing.created_by !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    await getDb().query('delete from archive_records where id=$1', [req.params.recordId]);
    res.status(204).end();
  } catch (e) { next(e); }
});

export default router;
