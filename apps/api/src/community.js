import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { httpUrl } from './httpUrl.js';

const router = Router();

function isOwnerOrAdmin(row, req) { return row.created_by === req.user.id || row.author_id === req.user.id || req.user.role === 'admin'; }

// ==================== ЭКСПЕРТЫ ====================
const expertSchema = z.object({
  name: z.string().trim().min(1).max(150),
  specialization: z.string().trim().max(300).optional(),
  region: z.string().trim().max(200).optional(),
  bio: z.string().trim().max(2000).optional(),
  contactEmail: z.string().trim().email().max(254).optional().or(z.literal('')),
  contactUrl: httpUrl
});

router.get('/experts', async (req, res, next) => {
  try {
    const { rows } = await getDb().query('select * from experts order by created_at desc');
    res.json({ experts: rows });
  } catch (e) { next(e); }
});

router.post('/experts', async (req, res, next) => {
  try {
    const d = expertSchema.parse(req.body);
    const { rows } = await getDb().query(
      'insert into experts (name, specialization, region, bio, contact_email, contact_url, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning *',
      [d.name, d.specialization || null, d.region || null, d.bio || null, d.contactEmail || null, d.contactUrl || null, req.user.id]
    );
    res.status(201).json({ expert: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.delete('/experts/:expertId', async (req, res, next) => {
  try {
    const expert = (await getDb().query('select * from experts where id=$1', [req.params.expertId])).rows[0];
    if (!expert) return res.status(404).json({ error: 'EXPERT_NOT_FOUND' });
    if (!isOwnerOrAdmin(expert, req)) return res.status(403).json({ error: 'FORBIDDEN' });
    await getDb().query('delete from experts where id=$1', [req.params.expertId]);
    res.status(204).end();
  } catch (e) { next(e); }
});

export default router;
