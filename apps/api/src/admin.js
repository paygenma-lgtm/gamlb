import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { getDb } from './db.js';
import { listUsers, listUsersPage, listUsersByIds, publicUser, updateUser, bumpSessionVersion } from './store.js';
import { adminPageQuery, adminUsersQuery } from './adminPaging.js';
import { readMediaStats } from './adminMedia.js';
import { searchAuditEntries, writeAuditEntry } from './auditLog.js';
import { journalPageQuery, readChanges } from './changeLog.js';

const router = express.Router();
const reportsFile = path.resolve(process.env.ADMIN_REPORTS_FILE || './data/moderation-reports.json');

function adminEmail() {
  return String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
}

// Единственное правило «кто админ»: роль admin либо адрес из ADMIN_EMAIL
// (страховка владельца, если роль случайно снимут). Им же пользуется
// /api/auth/me, чтобы интерфейс показывал вход в панель ровно тем, кого
// сервер туда пустит.
export function isAdminUser(user) {
  if (!user) return false;
  const configuredEmail = adminEmail();
  return user.role === 'admin' || (Boolean(configuredEmail) && String(user.email || '').toLowerCase() === configuredEmail);
}

export function requireAdmin(req, res, next) {
  if (!isAdminUser(req.user)) return res.status(403).json({ error: 'ADMIN_ACCESS_REQUIRED' });
  next();
}

async function counts() {
  const result = { users: 0, trees: 0, persons: 0, events: 0, database: 'unavailable' };
  try {
    const db = getDb();
    const query = await db.query(`
      select
        (select count(*)::int from users) as users,
        (select count(*)::int from trees) as trees,
        (select count(*)::int from persons where deleted_at is null) as persons,
        (select count(*)::int from events) as events
    `);
    Object.assign(result, query.rows[0], { database: 'connected' });
  } catch (error) {
    console.error('Admin counts query failed:', error.message);
  }
  return result;
}

router.get('/overview', async (_req, res, next) => {
  try {
    const users = await listUsers();
    const media = await readMediaStats(getDb);
    res.json({
      stats: { ...(await counts()), fileUsers: users.length, mediaFiles: media?.files ?? null, mediaBytes: media?.bytes ?? null },
      recentUsers: users.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8).map(publicUser),
      environment: process.env.NODE_ENV || 'development'
    });
  } catch (error) { next(error); }
});

// Страница пользователей: total — всего по условиям поиска, а не длина страницы.
router.get('/users', async (req, res, next) => {
  try {
    const params = adminUsersQuery.parse(req.query);
    const { rows, total } = await listUsersPage(params);
    res.json({ users: rows.map(publicUser), total, limit: params.limit, offset: params.offset });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

const userPatch = z.object({
  status: z.enum(['active', 'blocked']).optional(),
  role: z.enum(['user', 'moderator', 'support', 'content', 'admin']).optional()
}).refine(value => Object.keys(value).length > 0, 'At least one field is required');

router.patch('/users/:id', async (req, res, next) => {
  try {
    const patch = userPatch.parse(req.body);
    const current = (await listUsers()).find(user => user.id === req.params.id);
    if (!current) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    if (current.id === req.user.id && (patch.status === 'blocked' || (patch.role && patch.role !== 'admin'))) {
      return res.status(400).json({ error: 'CANNOT_REMOVE_OWN_ADMIN_ACCESS' });
    }
    // «Было → стало»: прежние значения тех полей, которые меняются.
    const before = {};
    if (patch.status !== undefined) before.status = current.status || 'active';
    if (patch.role !== undefined) before.role = current.role || 'user';
    const updated = await updateUser(current.id, patch);
    // Заблокированному выданные раньше токены больше не нужны: после разблокировки
    // входить придётся заново.
    if (patch.status === 'blocked') await bumpSessionVersion(current.id);
    await writeAuditEntry({ actorId: req.user.id, action: 'USER_UPDATED', targetType: 'user', targetId: current.id, details: { before, after: patch } });
    res.json({ user: publicUser(updated) });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

// Принудительный выход: все выданные пользователю сессии перестают действовать.
router.post('/users/:id/logout', async (req, res, next) => {
  try {
    const current = (await listUsers()).find(user => user.id === req.params.id);
    if (!current) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    const after = await bumpSessionVersion(current.id);
    await writeAuditEntry({ actorId: req.user.id, action: 'SESSIONS_REVOKED', targetType: 'user', targetId: current.id, details: { before: { sessionVersion: current.sessionVersion ?? 0 }, after: { sessionVersion: after } } });
    res.json({ user: publicUser(current) });
  } catch (error) { next(error); }
});

async function readReports() {
  try { return JSON.parse(await fs.readFile(reportsFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

async function writeReports(reports) {
  await fs.mkdir(path.dirname(reportsFile), { recursive: true });
  await fs.writeFile(reportsFile, JSON.stringify(reports, null, 2));
}

// Страница деревьев. Людей считаем только у деревьев этой страницы, владельцев берём
// одним запросом по их id.
router.get('/trees', async (req, res, next) => {
  try {
    const { limit, offset } = adminPageQuery.parse(req.query);
    const db = getDb();
    const total = (await db.query('select count(*)::int as n from trees')).rows[0].n;
    const { rows } = await db.query(`
      select t.id, t.owner_id as "ownerId", t.name, t.description, t.visibility,
             t.created_at as "createdAt",
             (select count(*)::int from persons p where p.tree_id = t.id and p.deleted_at is null) as "personsCount"
      from trees t order by t.created_at desc, t.id limit $1 offset $2
    `, [limit, offset]);
    const owners = new Map((await listUsersByIds([...new Set(rows.map(tree => tree.ownerId))])).map(user => [user.id, publicUser(user)]));
    res.json({ trees: rows.map(tree => ({ ...tree, owner: owners.get(tree.ownerId) || null })), total, limit, offset });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

const treePatch = z.object({ visibility: z.enum(['private', 'tree_members', 'public']) });
router.patch('/trees/:id', async (req, res, next) => {
  try {
    const patch = treePatch.parse(req.body);
    const db = getDb();
    const previous = (await db.query('select visibility from trees where id=$1', [req.params.id])).rows[0];
    const { rows } = await db.query('update trees set visibility=$1 where id=$2 returning id, owner_id as "ownerId", name, description, visibility, created_at as "createdAt"', [patch.visibility, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'TREE_NOT_FOUND' });
    await writeAuditEntry({ actorId: req.user.id, action: 'TREE_VISIBILITY_UPDATED', targetType: 'tree', targetId: req.params.id, treeId: req.params.id, details: { before: { visibility: previous?.visibility ?? null }, after: patch } });
    res.json({ tree: rows[0] });
  } catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(error); }
});

const reportPatch = z.object({ status: z.enum(['new', 'reviewing', 'resolved', 'rejected']) });
router.get('/moderation/reports', async (_req, res, next) => {
  try { res.json({ reports: await readReports() }); } catch (error) { next(error); }
});
router.patch('/moderation/reports/:id', async (req, res, next) => {
  try {
    const patch = reportPatch.parse(req.body); const reports = await readReports();
    const index = reports.findIndex(report => report.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'REPORT_NOT_FOUND' });
    reports[index] = { ...reports[index], status: patch.status, updatedAt: new Date().toISOString() };
    await writeReports(reports);
    await writeAuditEntry({ actorId: req.user.id, action: 'MODERATION_REPORT_UPDATED', targetType: 'report', targetId: req.params.id, details: patch });
    res.json({ report: reports[index] });
  } catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(error); }
});

// Фильтры журналов: пустое значение в адресе = фильтра нет. limit больше 200
// не ошибка, а 200; неверный uuid или дата — 400.
const blankToUndefined = schema => z.preprocess(value => (value === '' ? undefined : value), schema.optional());
const auditQuery = journalPageQuery.extend({
  action: blankToUndefined(z.string().max(80)),
  targetType: blankToUndefined(z.string().max(40)),
  q: blankToUndefined(z.string().trim().max(200))
});
const changesQuery = journalPageQuery.extend({
  treeId: blankToUndefined(z.string().uuid()),
  entityType: blankToUndefined(z.string().max(40)),
  action: blankToUndefined(z.string().max(40))
});

router.get('/audit', async (req, res, next) => {
  try { res.json(await searchAuditEntries(auditQuery.parse(req.query))); }
  catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() }); next(error); }
});

// Журнал изменений людей и связей «было → стало» (таблица change_log).
router.get('/changes', async (req, res, next) => {
  try { res.json(await readChanges(changesQuery.parse(req.query))); }
  catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() }); next(error); }
});

router.get('/settings', (_req, res) => {
  res.json({ settings: {
    environment: process.env.NODE_ENV || 'development',
    database: process.env.DATABASE_URL ? 'configured' : 'missing',
    uploads: process.env.UPLOAD_DIR || './data/uploads',
    adminEmail: adminEmail() ? 'configured' : 'missing'
  }});
});

// Системное сообщение во входящий ящик — конкретному пользователю по email,
// либо всем сразу (email не указан). sender_id не проставляется (null = системное).
const broadcastSchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(2000).optional()
});
router.post('/messages/broadcast', async (req, res, next) => {
  try {
    const data = broadcastSchema.parse(req.body);
    const db = getDb();
    let recipientIds;
    if (data.email) {
      const { rows } = await db.query('select id from users where email=$1', [data.email]);
      if (!rows[0]) return res.status(404).json({ error: 'USER_NOT_FOUND' });
      recipientIds = [rows[0].id];
    } else {
      const { rows } = await db.query('select id from users');
      recipientIds = rows.map(r => r.id);
    }
    for (const id of recipientIds) {
      await db.query('insert into messages(recipient_id,sender_id,title,body) values($1,null,$2,$3)', [id, data.title, data.body || null]);
    }
    await writeAuditEntry({ actorId: req.user.id, action: 'SYSTEM_MESSAGE_SENT', targetType: 'user', targetId: data.email || 'ALL', details: { email: data.email || 'ALL', title: data.title, recipients: recipientIds.length } });
    res.status(201).json({ ok: true, recipients: recipientIds.length });
  } catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() }); next(error); }
});

export default router;
