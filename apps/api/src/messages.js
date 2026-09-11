import { Router } from 'express';
import { getDb } from './db.js';

const router = Router();

import { z } from 'zod';
router.get('/messages', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select m.id, m.title, m.body, m.read_at, m.created_at,
              u.name as sender_name
       from messages m
       left join users u on u.id = m.sender_id
       where m.recipient_id = $1
       order by m.created_at desc
       limit 200`,
      [req.user.id]
    );
    res.json({ messages: rows });
  } catch (e) { next(e); }
});

router.patch('/messages/:id/read', async (req, res, next) => {
  try {
    await getDb().query(
      'update messages set read_at = now() where id = $1 and recipient_id = $2 and read_at is null',
      [req.params.id, req.user.id]
    );
    res.status(204).end();
  } catch (e) { next(e); }
});

// Отправка сообщения другому пользователю по адресу почты.
const sendSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000)
});

router.post('/messages', async (req, res, next) => {
  try {
    const data = sendSchema.parse(req.body);
    const target = (await getDb().query('select id from users where email=$1', [data.email])).rows[0];
    if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'CANNOT_SEND_SELF' });
    const { rows } = await getDb().query(
      'insert into messages(recipient_id,sender_id,title,body) values($1,$2,$3,$4) returning id, created_at',
      [target.id, req.user.id, data.title, data.body]
    );
    res.status(201).json({ message: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Отправленные — чтобы в разделе была видна собственная переписка.
router.get('/messages/sent', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select m.id, m.title, m.body, m.created_at, u.name as recipient_name, u.email as recipient_email
       from messages m join users u on u.id = m.recipient_id
       where m.sender_id = $1 order by m.created_at desc limit 200`,
      [req.user.id]
    );
    res.json({ messages: rows });
  } catch (e) { next(e); }
});

export default router;
