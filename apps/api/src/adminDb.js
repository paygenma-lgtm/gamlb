// Раздел «БД» панели администратора (D48): загрузка файла закрытого справочника
// GRanDMA через сайт и мягкое удаление загрузки целиком с восстановлением.
//
// Порядок загрузки: файл принимается во временную папку → проверка без записи
// (отчёт: сколько людей, семей, источников, сколько уже есть) → администратор
// подтверждает → запись. Одновременно идёт только одна операция. Справочник
// удаляется только мягко (D05): данные остаются в базе и восстанавливаются.
// Каждое действие пишется в журнал администратора.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { getDb } from './db.js';
import { loadGrandmaReference } from './grandmaReferenceLoad.js';
import { writeAuditEntry } from './auditLog.js';
import { columnExists } from './adminActivity.js';

export const MAX_UPLOAD_BYTES = 1024 ** 3; // 1 ГиБ: файл GRanDMA около 536 МБ
export const uploadDir = path.join(os.tmpdir(), 'gamlb-gm-upload');
const ACTIVE = ['checking', 'loading', 'deleting', 'restoring'];

export const isGedcomName = (name) => typeof name === 'string' && /\.ged$/i.test(name.trim());

export const gmUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdir(uploadDir, { recursive: true }).then(() => cb(null, uploadDir), cb); },
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.ged`)
  }),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, isGedcomName(file.originalname))
});

let job = null;

// Операции живут в памяти процесса: файлы, оставшиеся от прошлого запуска (сбой или
// перезапуск посреди проверки), никому не принадлежат и удаляются при старте.
fs.rm(uploadDir, { recursive: true, force: true }).catch((error) => console.error('Upload temp folder not cleaned:', error.message));

const KNOWN_ERRORS = new Set(['IMPORT_NOT_FOUND', 'ALREADY_HIDDEN', 'NOT_HIDDEN', 'IMPORT_HIDDEN']);
/** Код ошибки для панели; текст ошибки базы остаётся только в журнале сервера. */
export function errorCode(error) {
  if (error && KNOWN_ERRORS.has(error.code)) return error.code;
  console.error('Admin DB operation failed:', error?.message);
  return 'LOAD_FAILED';
}

export const isBusy = (current) => Boolean(current) && ACTIVE.includes(current.status);

/** То, что видит панель: без пути к временному файлу. */
export function publicJob(current) {
  if (!current) return null;
  const { id, kind, status, fileName, size, report, error, importId, startedAt, finishedAt } = current;
  return { id, kind, status, fileName: fileName ?? null, size: size ?? null, report: report ?? null, error: error ?? null, importId: importId ?? null, startedAt, finishedAt: finishedAt ?? null };
}

export const currentJob = () => publicJob(job);

/** Короткий отчёт для панели из отчёта загрузчика. */
export function summary(report) {
  return {
    people: report.people,
    families: report.families,
    sources: report.sources,
    events: report.events,
    notes: report.notes,
    citations: report.citations,
    living: report.living?.living ?? 0,
    skippedPeople: report.skippedExisting?.people ?? 0,
    skippedFamilies: report.skippedExisting?.families ?? 0
  };
}

async function removeFile(file) {
  if (!file) return;
  try { await fs.rm(file, { force: true }); } catch (error) { console.error('Upload temp file not removed:', error.message); }
}

const finish = (current, patch) => Object.assign(current, patch, { finishedAt: new Date().toISOString() });

export async function softDeleteSupported(db) {
  return (await columnExists(db, 'gm_imports', 'deleted_at')) && (await columnExists(db, 'gm_persons', 'deleted_import_id'));
}

/** Список загрузок справочника; без миграции 021 — null. */
export async function listImports(db) {
  if (!(await db.query("select to_regclass('public.gm_imports') is not null as ok")).rows[0].ok) return null;
  const extended = await softDeleteSupported(db);
  const { rows } = await db.query(extended ? `
      select i.id::text, i.file_name as "fileName", i.file_sha256 as "sha256", i.people, i.families, i.sources,
             i.loaded_at as "loadedAt", i.file_size_bytes::text as "fileSize", i.deleted_at as "deletedAt",
             u.name as "uploadedBy"
      from gm_imports i left join users u on u.id = i.uploaded_by
      order by i.loaded_at desc, i.id desc` : `
      select id::text, file_name as "fileName", file_sha256 as "sha256", people, families, sources,
             loaded_at as "loadedAt", null as "fileSize", null as "deletedAt", null as "uploadedBy"
      from gm_imports order by loaded_at desc, id desc`);
  return { extended, imports: rows.map((row) => ({ ...row, fileSize: row.fileSize === null ? null : Number(row.fileSize) })) };
}

/** Принятый файл: проверка без записи в фоне. */
export function startCheck(file, actorId) {
  if (isBusy(job)) return { error: 'JOB_BUSY' };
  if (job?.path) removeFile(job.path);
  job = { id: crypto.randomUUID(), kind: 'upload', status: 'checking', fileName: file.originalname, size: file.size, path: file.path, actorId, startedAt: new Date().toISOString() };
  const current = job;
  loadGrandmaReference({ file: current.path, apply: false, countExisting: true })
    .then((report) => finish(current, { status: 'ready', report: summary(report), sha256: report.sha256 }))
    .catch((error) => { finish(current, { status: 'failed', error: errorCode(error) }); removeFile(current.path); });
  return { job: publicJob(current) };
}

/** Подтверждение: запись проверенного файла в справочник в фоне. */
export function applyUpload(id, actorId) {
  if (!job || job.id !== id || job.status !== 'ready') return { error: 'JOB_NOT_READY' };
  const current = Object.assign(job, { status: 'loading', report: null });
  (async () => {
    try {
      // Тот же файл уже загружался и скрыт: новые записи легли бы в скрытую загрузку.
      const db = getDb();
      if (await columnExists(db, 'gm_imports', 'deleted_at')) {
        const hidden = (await db.query('select 1 from gm_imports where file_sha256 = $1 and deleted_at is not null limit 1', [current.sha256])).rows[0];
        if (hidden) throw Object.assign(new Error('IMPORT_HIDDEN'), { code: 'IMPORT_HIDDEN' });
      }
      const result = await loadGrandmaReference({ file: current.path, fileName: current.fileName, apply: true });
      if (result.importId !== null && (await columnExists(db, 'gm_imports', 'uploaded_by'))) {
        await db.query('update gm_imports set uploaded_by = $2, file_size_bytes = $3 where id = $1 and uploaded_by is null', [result.importId, actorId, current.size]);
      }
      await writeAuditEntry({ actorId, action: 'GM_IMPORT_LOADED', targetType: 'gm_import', targetId: String(result.importId ?? ''), details: { fileName: current.fileName, size: current.size, ...summary(result) } });
      finish(current, { status: 'done', importId: result.importId === null ? null : String(result.importId), report: summary(result) });
    } catch (error) {
      finish(current, { status: 'failed', error: errorCode(error) });
    } finally {
      await removeFile(current.path);
      current.path = null;
    }
  })();
  return { job: publicJob(current) };
}

/** Отмена проверенного или неудавшегося файла: временный файл удаляется. */
export async function cancelUpload(id) {
  if (!job || job.id !== id || isBusy(job)) return { error: 'JOB_NOT_CANCELLABLE' };
  await removeFile(job.path);
  job = null;
  return { job: null };
}

async function setImportDeleted(importId, actorId, deleted) {
  const db = getDb();
  const client = await db.connect();
  try {
    await client.query('begin');
    const found = (await client.query('select id, deleted_at from gm_imports where id = $1 for update', [importId])).rows[0];
    if (!found) throw Object.assign(new Error('IMPORT_NOT_FOUND'), { code: 'IMPORT_NOT_FOUND' });
    if (deleted && found.deleted_at) throw Object.assign(new Error('ALREADY_HIDDEN'), { code: 'ALREADY_HIDDEN' });
    if (!deleted && !found.deleted_at) throw Object.assign(new Error('NOT_HIDDEN'), { code: 'NOT_HIDDEN' });
    let people = 0;
    let families = 0;
    if (deleted) {
      people = (await client.query('update gm_persons set deleted_at = now(), deleted_import_id = $1 where import_id = $1 and deleted_at is null', [importId])).rowCount;
      families = (await client.query('update gm_families set deleted_at = now(), deleted_import_id = $1 where import_id = $1 and deleted_at is null', [importId])).rowCount;
      await client.query('update gm_imports set deleted_at = now(), deleted_by = $2 where id = $1', [importId, actorId]);
    } else {
      people = (await client.query('update gm_persons set deleted_at = null, deleted_import_id = null where deleted_import_id = $1', [importId])).rowCount;
      families = (await client.query('update gm_families set deleted_at = null, deleted_import_id = null where deleted_import_id = $1', [importId])).rowCount;
      await client.query('update gm_imports set deleted_at = null, deleted_by = null where id = $1', [importId]);
    }
    await client.query('commit');
    return { people, families };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

/** Мягкое удаление или восстановление загрузки в фоне (до 1,7 млн строк). */
export function startDeleteOrRestore(importId, actorId, deleted) {
  if (isBusy(job)) return { error: 'JOB_BUSY' };
  if (job?.path) removeFile(job.path);
  job = { id: crypto.randomUUID(), kind: deleted ? 'delete' : 'restore', status: deleted ? 'deleting' : 'restoring', importId: String(importId), actorId, startedAt: new Date().toISOString() };
  const current = job;
  setImportDeleted(importId, actorId, deleted)
    .then(async (counts) => {
      await writeAuditEntry({ actorId, action: deleted ? 'GM_IMPORT_SOFT_DELETED' : 'GM_IMPORT_RESTORED', targetType: 'gm_import', targetId: String(importId), details: counts });
      finish(current, { status: 'done', report: counts });
    })
    .catch((error) => finish(current, { status: 'failed', error: errorCode(error) }));
  return { job: publicJob(current) };
}
