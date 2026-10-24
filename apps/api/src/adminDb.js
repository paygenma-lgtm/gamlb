// Раздел «БД» панели администратора (D48): загрузка файла закрытого справочника
// GRanDMA через сайт и удаление загрузки.
//
// Порядок загрузки: файл принимается во временную папку → проверка без записи
// (отчёт: сколько людей, семей, источников, сколько новых, изменённых и без изменений)
// → администратор подтверждает → запись обновлением (D60). Одновременно идёт только
// одна операция. «Удалить» загрузку (D60, исключение из AGENTS §6) физически удаляет
// людей и семьи с меткой этой загрузки — тех, кого нет в более новых файлах; строка
// загрузки остаётся историей. Загрузки, скрытые до D60, по-прежнему восстанавливаются.
// Каждое действие пишется в журнал администратора.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { getDb } from './db.js';
import { loadGrandmaReference, updateColumnsReady } from './grandmaReferenceLoad.js';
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

const KNOWN_ERRORS = new Set(['IMPORT_NOT_FOUND', 'ALREADY_HIDDEN', 'NOT_HIDDEN', 'IMPORT_HIDDEN', 'IMPORT_PURGED', 'UPDATE_MIGRATION_REQUIRED']);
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
    addedPeople: report.added?.people ?? 0,
    updatedPeople: report.updated?.people ?? 0,
    unchangedPeople: report.unchanged?.people ?? 0,
    addedFamilies: report.added?.families ?? 0,
    updatedFamilies: report.updated?.families ?? 0,
    unchangedFamilies: report.unchanged?.families ?? 0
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

/** «Удалить» загрузку и обновление новым файлом: нужна миграция 036 (и 025 до неё). */
export const purgeSupported = async (db) => (await softDeleteSupported(db)) && (await updateColumnsReady(db));

/** Список загрузок справочника; без миграции 021 — null. */
export async function listImports(db) {
  if (!(await db.query("select to_regclass('public.gm_imports') is not null as ok")).rows[0].ok) return null;
  const extended = await softDeleteSupported(db);
  const purge = extended && (await updateColumnsReady(db));
  const { rows } = await db.query(extended ? `
      select i.id::text, i.file_name as "fileName", i.file_sha256 as "sha256", i.people, i.families, i.sources,
             i.loaded_at as "loadedAt", i.file_size_bytes::text as "fileSize", i.deleted_at as "deletedAt",
             u.name as "uploadedBy",
             ${purge ? 'i.purged_at as "purgedAt", pu.name as "purgedBy", i.purged_people as "purgedPeople", i.purged_families as "purgedFamilies"'
               : 'null as "purgedAt", null as "purgedBy", null as "purgedPeople", null as "purgedFamilies"'}
      from gm_imports i left join users u on u.id = i.uploaded_by
      ${purge ? 'left join users pu on pu.id = i.purged_by' : ''}
      order by i.loaded_at desc, i.id desc` : `
      select id::text, file_name as "fileName", file_sha256 as "sha256", people, families, sources,
             loaded_at as "loadedAt", null as "fileSize", null as "deletedAt", null as "uploadedBy",
             null as "purgedAt", null as "purgedBy", null as "purgedPeople", null as "purgedFamilies"
      from gm_imports order by loaded_at desc, id desc`);
  return { extended, purge, imports: rows.map((row) => ({ ...row, fileSize: row.fileSize === null ? null : Number(row.fileSize) })) };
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

const fail = (code) => Object.assign(new Error(code), { code });

// Записи загрузки: метка последнего файла, у загруженных до миграции 036 — номер первой
// загрузки. Скрытые (поштучно или вместе с загрузкой до D60) не удаляются и не считаются.
const LABELLED = 'coalesce(last_import_id, import_id) = $1 and deleted_at is null';

/** Числа для окна подтверждения «Удалить»; загрузки нет — null. */
export async function importDeletePreview(db, importId) {
  const found = (await db.query('select id, file_name, deleted_at, purged_at from gm_imports where id = $1', [importId])).rows[0];
  if (!found) return null;
  const { rows } = await db.query(
    `select (select count(*)::int from gm_persons where ${LABELLED}) as people,
            (select count(*)::int from gm_families where ${LABELLED}) as families`,
    [importId]
  );
  return { fileName: found.file_name, people: rows[0].people, families: rows[0].families, hidden: Boolean(found.deleted_at), purged: Boolean(found.purged_at) };
}

/**
 * «Удалить» загрузку (D60): в одной транзакции физически удаляются её люди и семьи вместе
 * с событиями, заметками, ссылками на источники и детьми семьи. Источники и хранилища
 * общие для файлов и не удаляются. Строка загрузки остаётся историей: кто, когда, сколько.
 */
export async function purgeImport(client, importId, actorId) {
  await client.query('begin');
  try {
    const found = (await client.query('select id, file_name, deleted_at, purged_at from gm_imports where id = $1 for update', [importId])).rows[0];
    if (!found) throw fail('IMPORT_NOT_FOUND');
    if (found.purged_at) throw fail('IMPORT_PURGED');
    // Скрытая до D60 загрузка сохраняет «Восстановить».
    if (found.deleted_at) throw fail('ALREADY_HIDDEN');
    await client.query('create temp table gm_purge_persons (gm text primary key) on commit drop');
    await client.query('create temp table gm_purge_families (fam text primary key) on commit drop');
    await client.query(`insert into gm_purge_persons select gm from gm_persons where ${LABELLED}`, [importId]);
    await client.query(`insert into gm_purge_families select fam from gm_families where ${LABELLED}`, [importId]);
    await client.query('analyze gm_purge_persons');
    await client.query('analyze gm_purge_families');
    // Ссылки и заметки — раньше событий, на которые они указывают; дети и подробности — раньше владельца.
    for (const table of ['gm_citations', 'gm_notes', 'gm_events']) await client.query(`delete from ${table} x using gm_purge_persons p where x.gm = p.gm`);
    for (const table of ['gm_citations', 'gm_notes', 'gm_events', 'gm_family_children']) await client.query(`delete from ${table} x using gm_purge_families f where x.fam = f.fam`);
    const families = (await client.query('delete from gm_families x using gm_purge_families f where x.fam = f.fam')).rowCount;
    const people = (await client.query('delete from gm_persons x using gm_purge_persons p where x.gm = p.gm')).rowCount;
    await client.query('update gm_imports set purged_at = now(), purged_by = $2, purged_people = $3, purged_families = $4 where id = $1', [importId, actorId, people, families]);
    // Запись в журнал — в той же транзакции: без неё данные не удаляются.
    await writeAuditEntry({ actorId, action: 'GM_IMPORT_DELETED', targetType: 'gm_import', targetId: String(importId), details: { fileName: found.file_name, people, families } }, client);
    await client.query('commit');
    return { fileName: found.file_name, people, families };
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

// Восстановление загрузки, скрытой до D60: возвращает ровно скрытые вместе с ней записи.
async function restoreImport(importId) {
  const client = await getDb().connect();
  try {
    await client.query('begin');
    const found = (await client.query('select id, deleted_at from gm_imports where id = $1 for update', [importId])).rows[0];
    if (!found) throw fail('IMPORT_NOT_FOUND');
    if (!found.deleted_at) throw fail('NOT_HIDDEN');
    const people = (await client.query('update gm_persons set deleted_at = null, deleted_import_id = null where deleted_import_id = $1', [importId])).rowCount;
    const families = (await client.query('update gm_families set deleted_at = null, deleted_import_id = null where deleted_import_id = $1', [importId])).rowCount;
    await client.query('update gm_imports set deleted_at = null, deleted_by = null where id = $1', [importId]);
    await client.query('commit');
    return { people, families };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

async function purgeWithClient(importId, actorId) {
  const client = await getDb().connect();
  try { return await purgeImport(client, importId, actorId); } finally { client.release(); }
}

/** «Удалить» или «Восстановить» загрузку в фоне (до 1,7 млн человек). */
export function startDeleteOrRestore(importId, actorId, deleted) {
  if (isBusy(job)) return { error: 'JOB_BUSY' };
  if (job?.path) removeFile(job.path);
  job = { id: crypto.randomUUID(), kind: deleted ? 'delete' : 'restore', status: deleted ? 'deleting' : 'restoring', importId: String(importId), actorId, startedAt: new Date().toISOString() };
  const current = job;
  (deleted ? purgeWithClient(importId, actorId) : restoreImport(importId))
    .then(async (result) => {
      const counts = { people: result.people, families: result.families };
      if (!deleted) await writeAuditEntry({ actorId, action: 'GM_IMPORT_RESTORED', targetType: 'gm_import', targetId: String(importId), details: counts });
      finish(current, { status: 'done', report: counts });
    })
    .catch((error) => finish(current, { status: 'failed', error: errorCode(error) }));
  return { job: publicJob(current) };
}
