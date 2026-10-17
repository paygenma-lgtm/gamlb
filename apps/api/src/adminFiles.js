// Архив документов раздела «БД» (решение владельца 17.10.2026): PDF, Excel и Word
// хранятся как есть; таблицы .xlsx можно разобрать в записи источника.
//
// Файл принимается, только если совпали расширение, заявленный тип (MIME) и первые
// байты файла (WORK_PLAN / Безопасность / 2.2). Тот же файл (по SHA-256) второй раз не
// принимается. Удаление только мягкое, каждое действие пишется в журнал администратора.
// Папка архива постоянная: в отличие от временной папки загрузки справочника, она при
// старте не очищается.
//
// Записи источника: строка таблицы сохраняется как записана, людей в справочнике не
// создаёт. Деревня из строки-заголовка над жителями — производное поле с номером
// строки-основания. GM-# связывается со справочником, только если записан одними
// цифрами; «?», «nm», «-», «123?» не угадываются и показываются отдельно.

import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { writeAuditEntry } from './auditLog.js';
import { MAX_UPLOAD_BYTES } from './adminDb.js';
import { openXlsx, zipHasEntry, columnNumber, columnLetters } from './xlsxRead.js';

export const filesDir = () => path.join(path.resolve(process.env.UPLOAD_DIR || './data/uploads'), 'admin-files');

// Расширение → допустимые типы и проверка первых байтов.
const PK = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
export const ARCHIVE_TYPES = Object.freeze({
  '.pdf': { mimes: ['application/pdf'], magic: PDF },
  '.xlsx': { mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], magic: PK, entry: 'xl/workbook.xml' },
  '.xls': { mimes: ['application/vnd.ms-excel'], magic: OLE },
  '.docx': { mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], magic: PK, entry: 'word/document.xml' },
  '.doc': { mimes: ['application/msword'], magic: OLE }
});

const fail = (code) => Object.assign(new Error(code), { code });

// Тип, который браузер присылает, когда сам не знает тип файла (решение владельца
// 17.10.2026: принимать при верном расширении; содержимое всё равно сверяется по первым байтам).
const UNKNOWN_TYPES = new Set(['application/octet-stream', '']);

/** Расширение файла, если пара «тип + расширение» допустима; иначе null. */
export function archiveExtension(mimeType, originalName) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const type = ARCHIVE_TYPES[ext];
  const mime = String(mimeType || '').toLowerCase();
  return type && (type.mimes.includes(mime) || UNKNOWN_TYPES.has(mime)) ? ext : null;
}

/** Тип для хранения и отдачи — по расширению, а не тот, что прислал браузер. */
export const archiveMime = (ext) => ARCHIVE_TYPES[ext]?.mimes[0] || 'application/octet-stream';

/** Первые байты совпадают с форматом расширения. */
export function magicMatches(ext, head) {
  const magic = ARCHIVE_TYPES[ext]?.magic;
  return Boolean(magic) && head.length >= magic.length && magic.every((byte, i) => head[i] === byte);
}

export const archiveUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdir(filesDir(), { recursive: true }).then(() => cb(null, filesDir()), cb); },
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
  }),
  // Имена файлов с кириллицей: multer по умолчанию читает их как latin1.
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => (archiveExtension(file.mimetype, file.originalname) ? cb(null, true) : cb(fail('UNSUPPORTED_FILE_TYPE')))
});

async function sha256Of(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function headOf(file, length = 8) {
  const handle = await fs.open(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally { await handle.close(); }
}

export const archiveInstalled = async (db) => (await db.query("select to_regclass('public.admin_files') is not null as ok")).rows[0].ok;
export const recordsInstalled = async (db) => (await db.query("select to_regclass('public.source_records') is not null as ok")).rows[0].ok;
const referenceInstalled = async (db) => (await db.query("select to_regclass('public.gm_persons') is not null as ok")).rows[0].ok;

/** Список архива; без миграции 027 — null. Путь хранения наружу не отдаётся. */
export async function listArchive(db) {
  if (!(await archiveInstalled(db))) return null;
  const withRecords = await recordsInstalled(db);
  const { rows } = await db.query(`
    select f.id, f.file_name as "fileName", f.extension, f.mime_type as "mimeType", f.size_bytes::text as "sizeBytes",
           f.sha256, f.created_at as "createdAt", f.deleted_at as "deletedAt", u.name as "uploadedBy",
           ${withRecords ? 'case when f.deleted_at is null then (select count(*)::int from source_records r where r.file_id = f.id) end' : 'null::int'} as records
    from admin_files f left join users u on u.id = f.uploaded_by
    order by f.created_at desc, f.id`);
  return { records: withRecords, files: rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) })) };
}

/** Принятый multer файл: проверка содержимого, дубля и запись в учёт. */
export async function acceptArchiveFile(db, file, actorId) {
  const ext = archiveExtension(file.mimetype, file.originalname);
  try {
    if (!ext || !magicMatches(ext, await headOf(file.path))) throw fail('FILE_CONTENT_MISMATCH');
    const type = ARCHIVE_TYPES[ext];
    if (type.entry) {
      let ok = false;
      try { ok = await zipHasEntry(file.path, type.entry); } catch { ok = false; }
      if (!ok) throw fail('FILE_CONTENT_MISMATCH');
    }
    const sha256 = await sha256Of(file.path);
    const same = (await db.query('select deleted_at from admin_files where sha256 = $1 limit 1', [sha256])).rows[0];
    if (same) throw fail(same.deleted_at ? 'FILE_HIDDEN' : 'FILE_DUPLICATE');
    // Запись учёта и журнал — одной транзакцией: при сбое журнала не остаётся записи без файла.
    return await inTransaction(db, async (client) => {
      let rows;
      try {
        ({ rows } = await client.query(
          `insert into admin_files (file_name, extension, mime_type, size_bytes, sha256, storage_name, uploaded_by)
           values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [file.originalname, ext, archiveMime(ext), file.size, sha256, path.basename(file.path), actorId]));
      } catch (error) {
        // Одновременная загрузка того же файла: уникальный индекс по SHA-256.
        if (error.code === '23505') throw fail('FILE_DUPLICATE');
        throw error;
      }
      await writeAuditEntry({ actorId, action: 'ADMIN_FILE_UPLOADED', targetType: 'admin_file', targetId: rows[0].id, details: { fileName: file.originalname, size: file.size, extension: ext, declaredMime: String(file.mimetype || '') } }, client);
      return { id: rows[0].id };
    });
  } catch (error) {
    await fs.rm(file.path, { force: true }).catch(() => {});
    throw error;
  }
}

async function inTransaction(db, work) {
  const client = await db.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally { client.release(); }
}

/** Файл архива для скачивания (только не скрытый); путь проверяется на выход из папки. */
export async function archiveFileForDownload(db, id) {
  const row = (await db.query('select file_name, extension, storage_name, deleted_at from admin_files where id = $1', [id])).rows[0];
  if (!row || row.deleted_at) throw fail('FILE_NOT_FOUND');
  const dir = filesDir();
  const full = path.resolve(dir, row.storage_name);
  if (path.dirname(full) !== dir) throw fail('FILE_NOT_FOUND');
  await fs.access(full).catch(() => { throw fail('FILE_NOT_FOUND'); });
  return { path: full, fileName: row.file_name, extension: row.extension, mimeType: archiveMime(row.extension) };
}

/**
 * Скачивание пишется в журнал (решение владельца 17.10.2026) — до отдачи файла: если
 * журнал не записался, файл не отдаётся. Пишется каждый GET, в том числе докачка
 * (иначе частями можно скачать файл без следа); проверочный запрос HEAD файл не отдаёт
 * и записи не создаёт.
 */
export const downloadNeedsAudit = (method) => method === 'GET';

export async function auditDownload(file, id, actorId) {
  await writeAuditEntry({ actorId, action: 'ADMIN_FILE_DOWNLOADED', targetType: 'admin_file', targetId: id, details: { fileName: file.fileName, extension: file.extension } });
}

/** Мягкое скрытие или возврат файла с записью в журнал. */
export async function setArchiveFileHidden(db, id, actorId, hidden) {
  await inTransaction(db, async (client) => {
    const row = (await client.query('select deleted_at, file_name from admin_files where id = $1 for update', [id])).rows[0];
    if (!row) throw fail('FILE_NOT_FOUND');
    if (hidden && row.deleted_at) throw fail('ALREADY_HIDDEN');
    if (!hidden && !row.deleted_at) throw fail('NOT_HIDDEN');
    await client.query(hidden
      ? 'update admin_files set deleted_at = now(), deleted_by = $2 where id = $1'
      : 'update admin_files set deleted_at = null, deleted_by = null where id = $1', hidden ? [id, actorId] : [id]);
    await writeAuditEntry({ actorId, action: hidden ? 'ADMIN_FILE_HIDDEN' : 'ADMIN_FILE_RESTORED', targetType: 'admin_file', targetId: id, details: { fileName: row.file_name } }, client);
  });
}

// ── Записи источника из .xlsx ───────────────────────────────────────────────

export const PREVIEW_ROWS = 40;
export const REPORT_LIST = 200;
const FIELDS = ['village', 'name', 'gm', 'p', 'father', 'comment'];

/** Проверка выбора листа, строк и колонок; ошибка — код. Колонка имени обязательна. */
export function parseMapping(body) {
  const b = body && typeof body === 'object' ? body : {};
  const sheet = typeof b.sheet === 'string' && b.sheet.length && b.sheet.length <= 200 ? b.sheet : null;
  const headerRow = Number(b.headerRow);
  const endRow = b.endRow === null || b.endRow === undefined || b.endRow === '' ? null : Number(b.endRow);
  if (!sheet || !Number.isInteger(headerRow) || headerRow < 0 || headerRow > 1048576) throw fail('INVALID_MAPPING');
  if (endRow !== null && (!Number.isInteger(endRow) || endRow <= headerRow || endRow > 1048576)) throw fail('INVALID_MAPPING');
  const columns = {};
  for (const field of FIELDS) {
    const value = b.columns?.[field];
    if (value === undefined || value === null || value === '') continue;
    if (typeof value !== 'string' || !columnNumber(value)) throw fail('INVALID_MAPPING');
    columns[field] = value;
  }
  if (!columns.name) throw fail('INVALID_MAPPING');
  return { sheet, headerRow, endRow, columns };
}

const filled = (value) => typeof value === 'string' && value.trim() !== '';

/** GM-# связывается, только если записан одними цифрами; иначе — причина. */
export function gmStatus(value) {
  if (!filled(value)) return { gmNumber: null, reason: 'GM_EMPTY' };
  const text = value.trim();
  return /^\d+$/.test(text) ? { gmNumber: text, reason: null } : { gmNumber: null, reason: 'GM_NOT_EXACT' };
}

/**
 * Строки листа → записи. Строка-деревня: колонка деревни заполнена, колонка имени
 * пуста; жители ниже получают эту деревню с номером строки-основания. Строка без имени
 * и без деревни записью не становится и показывается отдельно.
 */
export function buildRecords(rows, mapping) {
  const { headerRow, endRow, columns } = mapping;
  const records = [];
  const villages = [];
  const withoutName = [];
  let village = null;
  let villageRow = null;
  for (const { row, cells } of rows) {
    if (row <= headerRow || (endRow !== null && row > endRow)) continue;
    const name = cells[columns.name];
    const villageCell = columns.village ? cells[columns.village] : undefined;
    if (!filled(name)) {
      if (filled(villageCell)) { village = villageCell; villageRow = row; villages.push({ row, village: villageCell }); }
      else withoutName.push({ row, cells });
      continue;
    }
    const sameRowVillage = filled(villageCell);
    const gm = columns.gm ? cells[columns.gm] ?? null : null;
    records.push({
      row,
      village: sameRowVillage ? villageCell : village,
      villageRow: sameRowVillage ? row : villageRow,
      name,
      gm,
      gmNumber: gmStatus(gm).gmNumber,
      gmReason: gmStatus(gm).reason,
      p: columns.p ? cells[columns.p] ?? null : null,
      father: columns.father ? cells[columns.father] ?? null : null,
      comment: columns.comment ? cells[columns.comment] ?? null : null,
      raw: cells
    });
  }
  return { records, villages, withoutName };
}

async function xlsxFile(db, id) {
  const row = (await db.query('select storage_name, extension, deleted_at from admin_files where id = $1', [id])).rows[0];
  if (!row || row.deleted_at) throw fail('FILE_NOT_FOUND');
  if (row.extension !== '.xlsx') throw fail('NOT_XLSX');
  const dir = filesDir();
  const full = path.resolve(dir, row.storage_name);
  if (path.dirname(full) !== dir) throw fail('FILE_NOT_FOUND');
  return full;
}

/** Листы и первые строки выбранного листа — чтобы выбрать строку заголовка и колонки. */
export async function previewSheets(db, id, sheetName) {
  const book = await openXlsx(await xlsxFile(db, id));
  try {
    const sheet = sheetName && book.sheets.includes(sheetName) ? sheetName : book.sheets[0];
    // Для выбора колонок нужны только первые строки: дальше лист не разбирается.
    const head = sheet ? await book.readSheet(sheet, { maxRows: PREVIEW_ROWS }) : [];
    // Выбор колонок: от A до последней занятой в первых строках, но не меньше A–Z —
    // нужная колонка может начинаться ниже показанных строк.
    const widest = Math.max(26, ...head.flatMap((r) => Object.keys(r.cells).map(columnNumber)));
    const columns = Array.from({ length: widest }, (_v, i) => columnLetters(i + 1));
    return { sheets: book.sheets, sheet: sheet || null, columns, rows: head };
  } finally { await book.close(); }
}

async function readMapped(db, id, mapping) {
  const book = await openXlsx(await xlsxFile(db, id));
  try {
    return buildRecords(await book.readSheet(mapping.sheet), mapping);
  } finally { await book.close(); }
}

/** Пробный отчёт без записи: сколько записей, деревень, совпадений, что не связано. */
export async function checkRecords(db, id, mapping) {
  if (!(await recordsInstalled(db))) throw fail('RECORDS_NOT_INSTALLED');
  const { records, villages, withoutName } = await readMapped(db, id, mapping);
  const numbers = [...new Set(records.map((r) => r.gmNumber).filter(Boolean))];
  let found = new Set();
  const reference = await referenceInstalled(db);
  if (reference && numbers.length) {
    found = new Set((await db.query('select gm from gm_persons where gm = any($1::text[]) and deleted_at is null', [numbers])).rows.map((r) => r.gm));
  }
  const saved = new Set((await db.query('select row_number from source_records where file_id = $1 and sheet_name = $2', [id, mapping.sheet])).rows.map((r) => r.row_number));
  const notLinked = records
    .filter((r) => !r.gmNumber || !found.has(r.gmNumber))
    .map((r) => ({ row: r.row, name: r.name, gm: r.gm, reason: r.gmNumber ? (reference ? 'GM_NOT_FOUND' : 'REFERENCE_NOT_INSTALLED') : r.gmReason }));
  return {
    sheet: mapping.sheet,
    records: records.length,
    villages: villages.length,
    linked: records.length - notLinked.length,
    alreadySaved: records.filter((r) => saved.has(r.row)).length,
    referenceInstalled: reference,
    sample: records.slice(0, REPORT_LIST).map(({ raw, gmReason, ...rest }) => rest),
    villageRows: villages.slice(0, REPORT_LIST),
    notLinked: notLinked.slice(0, REPORT_LIST),
    notLinkedTotal: notLinked.length,
    withoutName: withoutName.slice(0, REPORT_LIST),
    withoutNameTotal: withoutName.length
  };
}

/** Сохранение записей одной транзакцией; уже сохранённые строки не перезаписываются. */
export async function saveRecords(db, id, mapping, actorId) {
  if (!(await recordsInstalled(db))) throw fail('RECORDS_NOT_INSTALLED');
  const { records } = await readMapped(db, id, mapping);
  return inTransaction(db, async (client) => {
    let inserted = 0;
    for (let i = 0; i < records.length; i += 500) {
      const part = records.slice(i, i + 500);
      const values = [];
      const params = [];
      part.forEach((r, k) => {
        const base = k * 13;
        values.push(`(${Array.from({ length: 13 }, (_v, j) => `$${base + j + 1}`).join(',')})`);
        params.push(id, mapping.sheet, r.row, r.village, r.villageRow, r.name, r.gm, r.gmNumber, r.p, r.father, r.comment, JSON.stringify(r.raw), actorId);
      });
      const result = await client.query(
        `insert into source_records (file_id, sheet_name, row_number, village, village_row, name, gm, gm_number, p_number, father_p_number, comment, raw, created_by)
         values ${values.join(',')} on conflict (file_id, sheet_name, row_number) do nothing`, params);
      inserted += result.rowCount;
    }
    const report = { records: records.length, inserted, skipped: records.length - inserted };
    await writeAuditEntry({ actorId, action: 'SOURCE_RECORDS_SAVED', targetType: 'admin_file', targetId: id, details: { sheet: mapping.sheet, headerRow: mapping.headerRow, endRow: mapping.endRow, columns: mapping.columns, ...report } }, client);
    return report;
  });
}

/** Сохранённые записи файла постранично с совпадением в справочнике GRanDMA. */
export async function listRecords(db, id, { limit, offset }) {
  if (!(await recordsInstalled(db))) throw fail('RECORDS_NOT_INSTALLED');
  // Записи скрытого файла скрыты вместе с ним.
  const file = (await db.query('select deleted_at from admin_files where id = $1', [id])).rows[0];
  if (!file || file.deleted_at) throw fail('FILE_NOT_FOUND');
  const reference = await referenceInstalled(db);
  const total = (await db.query('select count(*)::int as n from source_records where file_id = $1', [id])).rows[0].n;
  const { rows } = await db.query(`
    select r.id::text, r.sheet_name as "sheet", r.row_number as "row", r.village, r.village_row as "villageRow", r.name,
           r.gm, r.gm_number as "gmNumber", r.p_number as "p", r.father_p_number as "father", r.comment,
           ${reference ? 'g.given_name as "gmGivenName", g.surname as "gmSurname", g.birth_date as "gmBirth"' : 'null as "gmGivenName", null as "gmSurname", null as "gmBirth"'}
    from source_records r
    ${reference ? 'left join gm_persons g on g.gm = r.gm_number and g.deleted_at is null' : ''}
    where r.file_id = $1
    order by r.sheet_name, r.row_number
    limit $2 offset $3`, [id, limit, offset]);
  return { records: rows, total, limit, offset, referenceInstalled: reference };
}

const KNOWN = new Set(['UNSUPPORTED_FILE_TYPE', 'FILE_CONTENT_MISMATCH', 'FILE_DUPLICATE', 'FILE_HIDDEN', 'FILE_NOT_FOUND', 'ALREADY_HIDDEN', 'NOT_HIDDEN',
  'NOT_XLSX', 'INVALID_MAPPING', 'RECORDS_NOT_INSTALLED', 'XLSX_DAMAGED', 'XLSX_ZIP64', 'XLSX_ENCRYPTED', 'XLSX_METHOD', 'XLSX_TOO_LARGE', 'XLSX_NOT_WORKBOOK', 'XLSX_SHEET_NOT_FOUND']);
/** Код ошибки для панели или null — тогда это сбой сервера. */
export const archiveErrorCode = (error) => (error && KNOWN.has(error.code) ? error.code : null);
