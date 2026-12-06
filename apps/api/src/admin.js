import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { getDb } from './db.js';
import { sendMessage } from './messagesPublic.js';
import { listUsers, listUsersPage, listUsersByIds, publicUser, updateUser, bumpSessionVersion } from './store.js';
import { adminPageQuery, adminUsersQuery } from './adminPaging.js';
import { readMediaStats } from './adminMedia.js';
import { generalDocumentSql } from './dnaOwner.js';
import { searchTreePersons } from './adminSearch.js';
import { previewPurge, purgeJournal } from './journalPurge.js';
import { averageResponseHours, growthPercent, readDiskUsage, readGrowth, readLastImport } from './adminStats.js';
import { escapeLike } from './adminPaging.js';
import { notLivingSql } from './privacy.js';
import { LOGIN_RETENTION_DAYS, readActiveToday, readCountryStats, readLoginFailures, readRecentLogins } from './adminActivity.js';
import { geoipState, normalizeIp } from './geoip.js';
import { ADMIN_IP_ALLOWLIST, SEARCH_TREE_PERSONS, listGedcomImports, readSetting, writeSetting } from './adminSettings.js';
import { MAX_ALLOWLIST, allowlistSwitchedOff, forgetAllowlist, ipAllowed, parseAllowlist } from './adminIpAllowlist.js';
import { applyUpload, cancelUpload, currentJob, gmUpload, importDeletePreview, listImports, purgeSupported, softDeleteSupported, startCheck, startDeleteOrRestore } from './adminDb.js';
import { acceptArchiveFile, archiveErrorCode, archiveFileForDownload, auditDownload, downloadNeedsAudit, archiveInstalled, archiveUpload, checkRecords, listArchive, listRecords, parseMapping, previewSheets, saveRecords, setArchiveFileHidden } from './adminFiles.js';

const uploadsDir = () => path.resolve(process.env.UPLOAD_DIR || './data/uploads');
const tableExists = async (db, name) => (await db.query('select to_regclass($1) is not null as ok', [`public.${name}`])).rows[0].ok;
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
    let db = null;
    try { db = getDb(); } catch (error) { console.error('Admin overview: database unavailable:', error.message); }
    const growth = db ? await readGrowth(db) : null;
    const lastImport = db ? await readLastImport(db) : null;
    const activeToday = db ? await readActiveToday(db) : null;
    const disk = await readDiskUsage(uploadsDir());
    let reports = null;
    try { reports = await readReports(); } catch (error) { console.error('Admin overview: reports unavailable:', error.message); }
    res.json({
      stats: {
        ...(await counts()),
        fileUsers: users.length,
        mediaFiles: media?.files ?? null,
        mediaBytes: media?.bytes ?? null,
        relationships: growth?.relationships ?? null,
        usersGrowthPercent: growth ? growthPercent(growth.usersNow, growth.usersBefore) : null,
        newUsers30: growth ? growth.usersNow - growth.usersBefore : null,
        activeToday,
        disk,
        lastImport,
        averageResponseHours: averageResponseHours(reports)
      },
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

// Очистка журналов (D59): записи старше 7 дней удаляются физически. GET — сколько и до
// какой границы, POST { before } — удаление по границе из предпросмотра.
const purgeBody = z.object({ before: z.string().max(40).refine(value => Number.isFinite(Date.parse(value)), 'INVALID_DATE') });
for (const kind of ['audit', 'changes']) {
  router.get(`/${kind}/purge`, async (_req, res, next) => {
    try { res.json(await previewPurge(getDb(), kind)); } catch (error) { next(error); }
  });
  router.post(`/${kind}/purge`, async (req, res, next) => {
    try {
      const { before } = purgeBody.parse(req.body || {});
      res.json(await purgeJournal(getDb(), kind, before, req.user.id));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
      next(error);
    }
  });
}

// Поиск по панели: пользователи (имя, почта), деревья (название) и справочник GRanDMA
// (имя, фамилия, номер). Люди из деревьев ищутся только для сверки совпадений: имя, годы,
// дерево и владелец, без полных дат; само дерево не открывается (WORK_PLAN, раздел 9, вопрос 8).
const searchQuery = z.object({ q: z.string().trim().min(2).max(100) });
router.get('/search', async (req, res, next) => {
  try {
    const { q } = searchQuery.parse(req.query);
    const db = getDb();
    const like = `%${escapeLike(q)}%`;
    const users = (await db.query(
      'select id, name, email, status from users where name ilike $1 or email ilike $1 order by created_at desc, id limit 5', [like])).rows;
    const trees = (await db.query(
      `select t.id, t.name, u.name as "ownerName" from trees t left join users u on u.id = t.owner_id
       where t.name ilike $1 order by t.created_at desc, t.id limit 5`, [like])).rows;
    let reference = [];
    if (await tableExists(db, 'gm_persons')) {
      reference = (await db.query(
        `select gm, given_name as "givenName", surname, birth_date as "birthDate" from gm_persons
         where deleted_at is null and (gm = $2 or given_name ilike $1 or surname ilike $1)
         order by surname, given_name, gm limit 5`, [like, q])).rows;
    }
    // Люди во всех деревьях — только для сверки совпадений: имя, годы, дерево и владелец,
    // без открытия дерева. Разрешено решением владельца 17.10.2026, выключается в настройках.
    let persons = null;
    if ((await readSetting(db, SEARCH_TREE_PERSONS)).value) {
      persons = await searchTreePersons(db, like);
    }
    res.json({ users, trees, reference, persons });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

// Медиафайлы: только описание файлов (имя, тип, размер, дерево, владелец, дата), без
// открытия и скачивания. Сырые файлы ДНК — особая категория данных — не показываются.
router.get('/media', async (req, res, next) => {
  try {
    const { limit, offset } = adminPageQuery.parse(req.query);
    const db = getDb();
    const where = 'where ' + generalDocumentSql('d');
    const total = (await db.query(`select count(*)::int as n from documents d ${where}`)).rows[0].n;
    const { rows } = await db.query(`
      select d.id, d.original_name as "name", d.mime_type as "mimeType", d.size_bytes::text as "sizeBytes",
             d.created_at as "createdAt", t.name as "treeName", u.name as "ownerName"
      from documents d join trees t on t.id = d.tree_id left join users u on u.id = t.owner_id
      ${where}
      order by d.created_at desc, d.id limit $1 offset $2`, [limit, offset]);
    res.json({ files: rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) })), total, limit, offset });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    next(error);
  }
});

// Сводка приватности: видимость деревьев, живые и скрытые люди, согласия на сравнение ДНК.
router.get('/privacy', async (_req, res, next) => {
  try {
    const db = getDb();
    const visibility = (await db.query(
      'select visibility, count(*)::int as count from trees group by visibility order by visibility')).rows;
    const persons = (await db.query(`
      select count(*)::int as total,
             count(*) filter (where not ${notLivingSql('p')})::int as living,
             count(*) filter (where p.privacy_status = 'private')::int as private
      from persons p where p.deleted_at is null`)).rows[0];
    const dnaProfiles = (await db.query(`
      select count(*)::int as total,
             count(*) filter (where exists (select 1 from dna_consents c where c.profile_id = d.id and c.withdrawn_at is null))::int as consent
        from dna_profiles d where d.deleted_at is null`)).rows[0];
    res.json({ visibility, persons, dnaProfiles });
  } catch (error) { next(error); }
});

// БД: загрузки закрытого справочника GRanDMA (что, объём, кто, когда), загрузка файла
// с проверкой перед записью, мягкое удаление и восстановление загрузки.
router.get('/db', async (_req, res, next) => {
  try {
    const db = getDb();
    const list = await listImports(db);
    const treeImports = await listGedcomImports(db);
    if (!list) return res.json({ available: false, softDelete: false, purge: false, imports: [], treeImports, job: currentJob() });
    res.json({ available: true, softDelete: list.extended, purge: list.purge, imports: list.imports, treeImports, job: currentJob() });
  } catch (error) { next(error); }
});
router.post('/db/upload', (req, res, next) => {
  gmUpload.single('file')(req, res, async (error) => {
    if (error) {
      if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'FILE_TOO_LARGE' });
      return next(error);
    }
    try {
      if (!req.file) return res.status(400).json({ error: 'GEDCOM_REQUIRED' });
      if (!(await tableExists(getDb(), 'gm_imports'))) {
        await fs.rm(req.file.path, { force: true });
        return res.status(409).json({ error: 'REFERENCE_NOT_INSTALLED' });
      }
      const started = startCheck(req.file, req.user.id);
      if (started.error) {
        await fs.rm(req.file.path, { force: true });
        return res.status(409).json({ error: started.error });
      }
      res.status(202).json(started);
    } catch (failure) { next(failure); }
  });
});
const jobBody = z.object({ id: z.string().uuid() });
router.post('/db/job/apply', (req, res) => {
  const parsed = jobBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
  const result = applyUpload(parsed.data.id, req.user.id);
  if (result.error) return res.status(409).json({ error: result.error });
  res.status(202).json(result);
});
router.post('/db/job/cancel', async (req, res, next) => {
  try {
    const parsed = jobBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
    const result = await cancelUpload(parsed.data.id);
    if (result.error) return res.status(409).json({ error: result.error });
    res.json(result);
  } catch (error) { next(error); }
});
const importParam = z.object({ id: z.coerce.number().int().positive() });
// «Удалить» (D60) физически удаляет записи загрузки: нужна миграция 036; «Восстановить» — 025.
async function deleteOrRestore(req, res, next, deleted) {
  try {
    const parsed = importParam.safeParse(req.params);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
    if (!(await softDeleteSupported(getDb()))) return res.status(409).json({ error: 'MIGRATION_REQUIRED' });
    if (deleted && !(await purgeSupported(getDb()))) return res.status(409).json({ error: 'UPDATE_MIGRATION_REQUIRED' });
    const result = startDeleteOrRestore(parsed.data.id, req.user.id, deleted);
    if (result.error) return res.status(409).json({ error: result.error });
    res.status(202).json(result);
  } catch (error) { next(error); }
}
router.get('/db/imports/:id/delete-preview', async (req, res, next) => {
  try {
    const parsed = importParam.safeParse(req.params);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
    if (!(await purgeSupported(getDb()))) return res.status(409).json({ error: 'UPDATE_MIGRATION_REQUIRED' });
    const preview = await importDeletePreview(getDb(), parsed.data.id);
    if (!preview) return res.status(404).json({ error: 'IMPORT_NOT_FOUND' });
    if (preview.purged) return res.status(409).json({ error: 'IMPORT_PURGED' });
    if (preview.hidden) return res.status(409).json({ error: 'ALREADY_HIDDEN' });
    res.json({ fileName: preview.fileName, people: preview.people, families: preview.families });
  } catch (error) { next(error); }
});
router.delete('/db/imports/:id', (req, res, next) => deleteOrRestore(req, res, next, true));
router.post('/db/imports/:id/restore', (req, res, next) => deleteOrRestore(req, res, next, false));

// Архив документов (PDF, Excel, Word; миграция 027) и записи источника из таблиц .xlsx
// (миграция 028). Не зависит от того, установлен ли справочник GRanDMA.
const fileParam = z.object({ id: z.string().uuid() });
const BAD_REQUEST = new Set(['UNSUPPORTED_FILE_TYPE', 'FILE_CONTENT_MISMATCH', 'INVALID_MAPPING', 'NOT_XLSX']);
function archiveFailure(res, next, error) {
  const code = archiveErrorCode(error);
  if (!code) return next(error);
  const status = code === 'FILE_NOT_FOUND' ? 404 : BAD_REQUEST.has(code) || code.startsWith('XLSX_') ? 400 : 409;
  res.status(status).json({ error: code });
}
async function archiveFileId(req, res) {
  const parsed = fileParam.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: 'INVALID_INPUT' }); return null; }
  if (!(await archiveInstalled(getDb()))) { res.status(409).json({ error: 'ARCHIVE_NOT_INSTALLED' }); return null; }
  return parsed.data.id;
}
router.get('/db/files', async (_req, res, next) => {
  try {
    const list = await listArchive(getDb());
    res.json(list ? { available: true, ...list } : { available: false, records: false, files: [] });
  } catch (error) { next(error); }
});
router.post('/db/files', (req, res, next) => {
  archiveUpload.single('file')(req, res, async (error) => {
    if (error) {
      if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'FILE_TOO_LARGE' });
      return archiveFailure(res, next, error);
    }
    try {
      if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
      if (!(await archiveInstalled(getDb()))) {
        await fs.rm(req.file.path, { force: true });
        return res.status(409).json({ error: 'ARCHIVE_NOT_INSTALLED' });
      }
      res.status(201).json(await acceptArchiveFile(getDb(), req.file, req.user.id));
    } catch (failure) { archiveFailure(res, next, failure); }
  });
});
router.get('/db/files/:id/download', async (req, res, next) => {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    const file = await archiveFileForDownload(getDb(), id);
    if (downloadNeedsAudit(req.method)) await auditDownload(file, id, req.user.id);
    res.type(file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.sendFile(file.path);
  } catch (error) { archiveFailure(res, next, error); }
});
async function hideOrRestoreFile(req, res, next, hidden) {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    await setArchiveFileHidden(getDb(), id, req.user.id, hidden);
    res.json({ ok: true });
  } catch (error) { archiveFailure(res, next, error); }
}
router.delete('/db/files/:id', (req, res, next) => hideOrRestoreFile(req, res, next, true));
router.post('/db/files/:id/restore', (req, res, next) => hideOrRestoreFile(req, res, next, false));
const sheetQuery = z.object({ sheet: z.string().max(200).optional() });
router.get('/db/files/:id/sheets', async (req, res, next) => {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    const { sheet } = sheetQuery.parse(req.query);
    res.json(await previewSheets(getDb(), id, sheet));
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    archiveFailure(res, next, error);
  }
});
router.post('/db/files/:id/records/check', async (req, res, next) => {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    res.json(await checkRecords(getDb(), id, parseMapping(req.body)));
  } catch (error) { archiveFailure(res, next, error); }
});
router.post('/db/files/:id/records', async (req, res, next) => {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    res.json(await saveRecords(getDb(), id, parseMapping(req.body), req.user.id));
  } catch (error) { archiveFailure(res, next, error); }
});
router.get('/db/files/:id/records', async (req, res, next) => {
  try {
    const id = await archiveFileId(req, res);
    if (!id) return;
    res.json(await listRecords(getDb(), id, adminPageQuery.parse(req.query)));
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    archiveFailure(res, next, error);
  }
});

// «IP и страна» (D50): страны за 7 или 30 дней и последние входы с полным IP.
// Без миграции 029 — null; страна определяется по локальному файлу DB-IP.
const ipStatsQuery = z.object({ days: z.coerce.number().int().refine((d) => d === 7 || d === 30).default(30) });
router.get('/ip/stats', async (req, res, next) => {
  try {
    const { days } = ipStatsQuery.parse(req.query);
    const { status, ranges, loadedAt } = geoipState();
    res.json({ days, countries: await readCountryStats(getDb(), days), geoip: { status, ranges, loadedAt }, retentionDays: LOGIN_RETENTION_DAYS });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});
router.get('/ip/logins', async (req, res, next) => {
  try {
    const page = await readRecentLogins(getDb(), adminPageQuery.parse(req.query));
    res.json(page || { entries: null, total: 0, limit: 0, offset: 0 });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

// Неудачные входы для «Мониторинга безопасности»; без миграции 024 — null.
router.get('/security', async (_req, res, next) => {
  try { res.json({ failures: await readLoginFailures(getDb(), 10) }); } catch (error) { next(error); }
});

router.get('/settings', (_req, res) => {
  res.json({ settings: {
    environment: process.env.NODE_ENV || 'development',
    database: process.env.DATABASE_URL ? 'configured' : 'missing',
    uploads: process.env.UPLOAD_DIR || './data/uploads',
    adminEmail: adminEmail() ? 'configured' : 'missing'
  }});
});

// Список разрешённых IP для панели (D50): чтение с текущим адресом администратора и
// сохранение. Список без своего адреса не сохраняется; в журнал пишется сам список.
router.get('/settings/ip-allowlist', async (req, res, next) => {
  try {
    const { value, available } = await readSetting(getDb(), ADMIN_IP_ALLOWLIST);
    res.json({ list: parseAllowlist(value).list || [], available, currentIp: normalizeIp(req.ip), switchedOff: allowlistSwitchedOff(), max: MAX_ALLOWLIST });
  } catch (error) { next(error); }
});
router.put('/settings/ip-allowlist', async (req, res, next) => {
  try {
    const parsed = parseAllowlist(req.body?.list);
    if (parsed.error) return res.status(400).json({ error: parsed.error, entry: parsed.entry });
    if (parsed.list.length && !ipAllowed(parsed.list, req.ip)) return res.status(409).json({ error: 'OWN_IP_REQUIRED', currentIp: normalizeIp(req.ip) });
    const result = await writeSetting(getDb(), ADMIN_IP_ALLOWLIST, parsed.list, req.user.id);
    if (result.error) return res.status(409).json({ error: result.error });
    forgetAllowlist();
    await writeAuditEntry({ actorId: req.user.id, action: 'ADMIN_SETTING_UPDATED', targetType: 'admin_setting', targetId: ADMIN_IP_ALLOWLIST, details: { before: { list: result.before }, after: { list: result.after } } });
    res.json({ list: parsed.list, available: true, currentIp: normalizeIp(req.ip), switchedOff: allowlistSwitchedOff(), max: MAX_ALLOWLIST });
  } catch (error) { next(error); }
});

// Переключатели панели (миграция 026): поиск людей во всех деревьях для сверки совпадений.
router.get('/settings/flags', async (_req, res, next) => {
  try { res.json({ searchTreePersons: await readSetting(getDb(), SEARCH_TREE_PERSONS) }); } catch (error) { next(error); }
});
const flagsPatch = z.object({ searchTreePersons: z.boolean() });
router.patch('/settings/flags', async (req, res, next) => {
  try {
    const { searchTreePersons } = flagsPatch.parse(req.body);
    const result = await writeSetting(getDb(), SEARCH_TREE_PERSONS, searchTreePersons, req.user.id);
    if (result.error) return res.status(409).json({ error: result.error });
    await writeAuditEntry({ actorId: req.user.id, action: 'ADMIN_SETTING_UPDATED', targetType: 'admin_setting', targetId: SEARCH_TREE_PERSONS, details: { before: { value: result.before }, after: { value: result.after } } });
    res.json({ searchTreePersons: { value: result.after, available: true } });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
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
      await sendMessage(db, { recipientId: id, title: data.title, body: data.body || null });
    }
    await writeAuditEntry({ actorId: req.user.id, action: 'SYSTEM_MESSAGE_SENT', targetType: 'user', targetId: data.email || 'ALL', details: { email: data.email || 'ALL', title: data.title, recipients: recipientIds.length } });
    res.status(201).json({ ok: true, recipients: recipientIds.length });
  } catch (error) { if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() }); next(error); }
});

export default router;
