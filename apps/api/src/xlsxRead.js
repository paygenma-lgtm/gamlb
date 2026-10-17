// Чтение таблиц Excel (.xlsx) без сторонних библиотек: zip-архив разбирается по
// центральному каталогу, записи распаковываются node:zlib, XML листа — регулярными
// выражениями. Только чтение: исходный файл не меняется.
//
// Защита от «zip-бомбы» (WORK_PLAN / Безопасность / 1.2): размеры берутся только из
// центрального каталога, распаковка ограничена maxOutputLength и сверяется с заявленным
// размером и CRC-32, записи не должны пересекаться, сумма сжатых размеров не больше
// файла. ZIP64, шифрование и методы сжатия, кроме 0 и 8, не принимаются.
// Пределы — расчётный лист Расчётчика 17.10.2026.

import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const inflateRaw = promisify(zlib.inflateRaw);

export const XLSX_LIMITS = Object.freeze({
  entries: 10000,
  centralDirectory: 16 * 1024 ** 2,
  nameBytes: 1024,
  compressedEntry: 64 * 1024 ** 2,
  smallXml: 1024 ** 2,
  sharedStrings: 64 * 1024 ** 2,
  sheet: 256 * 1024 ** 2,
  total: 512 * 1024 ** 2,
  cellChars: 32767,
  rows: 1048576,
  columns: 16384
});

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_SEARCH = 22 + 65535;

const fail = (code) => Object.assign(new Error(code), { code });

// CRC-32 (IEEE): zlib.crc32 есть не во всех версиях Node 20, на которых собирается образ.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function readAt(handle, position, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  if (bytesRead !== length) throw fail('XLSX_DAMAGED');
  return buffer;
}

/** Центральный каталог zip: имя → { method, flags, crc, compressedSize, size, offset }. */
export async function readZipDirectory(handle, fileSize, limits = XLSX_LIMITS) {
  if (fileSize < 22) throw fail('XLSX_DAMAGED');
  const tailLength = Math.min(fileSize, EOCD_SEARCH);
  const tail = await readAt(handle, fileSize - tailLength, tailLength);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) === EOCD_SIGNATURE) { at = i; break; }
  }
  if (at < 0) throw fail('XLSX_DAMAGED');
  const count = tail.readUInt16LE(at + 10);
  const cdSize = tail.readUInt32LE(at + 12);
  const cdOffset = tail.readUInt32LE(at + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw fail('XLSX_ZIP64');
  if (count > limits.entries || cdSize > limits.centralDirectory) throw fail('XLSX_TOO_LARGE');
  if (cdOffset + cdSize > fileSize) throw fail('XLSX_DAMAGED');
  const cd = await readAt(handle, cdOffset, cdSize);
  const entries = new Map();
  const ranges = [];
  let compressedTotal = 0;
  let p = 0;
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== CENTRAL_SIGNATURE) throw fail('XLSX_DAMAGED');
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    const crc = cd.readUInt32LE(p + 16);
    const compressedSize = cd.readUInt32LE(p + 20);
    const size = cd.readUInt32LE(p + 24);
    const nameLength = cd.readUInt16LE(p + 28);
    const extraLength = cd.readUInt16LE(p + 30);
    const commentLength = cd.readUInt16LE(p + 32);
    const offset = cd.readUInt32LE(p + 42);
    if (nameLength > limits.nameBytes || p + 46 + nameLength > cd.length) throw fail('XLSX_DAMAGED');
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) throw fail('XLSX_ZIP64');
    const name = cd.toString('utf8', p + 46, p + 46 + nameLength);
    p += 46 + nameLength + extraLength + commentLength;
    if (flags & 1) throw fail('XLSX_ENCRYPTED');
    if (entries.has(name)) throw fail('XLSX_DAMAGED');
    compressedTotal += compressedSize;
    ranges.push([offset, offset + 30 + nameLength + compressedSize]);
    entries.set(name, { name, method, flags, crc, compressedSize, size, offset });
  }
  if (compressedTotal > fileSize) throw fail('XLSX_DAMAGED');
  // Записи не пересекаются: одна и та же область файла не распаковывается дважды.
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i += 1) if (ranges[i][0] < ranges[i - 1][1]) throw fail('XLSX_DAMAGED');
  return entries;
}

/** Распаковка одной записи с пределом; budget — общий остаток распакованного на файл. */
export async function readZipEntry(handle, entry, limit, budget) {
  if (entry.method !== 0 && entry.method !== 8) throw fail('XLSX_METHOD');
  const cap = Math.min(limit, budget.left);
  if (entry.size > cap || entry.compressedSize > XLSX_LIMITS.compressedEntry) throw fail('XLSX_TOO_LARGE');
  const local = await readAt(handle, entry.offset, 30);
  if (local.readUInt32LE(0) !== LOCAL_SIGNATURE) throw fail('XLSX_DAMAGED');
  const dataStart = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const packed = entry.compressedSize ? await readAt(handle, dataStart, entry.compressedSize) : Buffer.alloc(0);
  let data;
  if (entry.method === 0) data = packed;
  else {
    try { data = await inflateRaw(packed, { maxOutputLength: entry.size + 1 }); }
    catch { throw fail('XLSX_DAMAGED'); }
  }
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw fail('XLSX_DAMAGED');
  budget.left -= data.length;
  return data;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decodeXml(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, code) => {
    if (code[0] !== '#') return ENTITIES[code];
    const value = code[1] === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(value) && value <= 0x10ffff ? String.fromCodePoint(value) : '';
  });
}
const attr = (attrs, name) => {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return match ? decodeXml(match[1]) : null;
};
// Текст из <t>…</t>, без фонетических подсказок <rPh>.
const textOf = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)].map((m) => decodeXml(m[1] || '')).join('');

export function parseSharedStrings(xml) {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map((m) => textOf(m[1] || ''));
}

/** Буквы колонки → номер (A = 1); вне пределов Excel — 0. */
export function columnNumber(letters) {
  if (!/^[A-Z]{1,3}$/.test(letters)) return 0;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n <= XLSX_LIMITS.columns ? n : 0;
}
export function columnLetters(n) {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/**
 * Строки листа: [{ row, cells: { A: 'текст как записан', … } }]. Пустые ячейки
 * пропущены; значения — как записаны в файле (числа — их запись, без пересчёта).
 */
export function parseSheet(xml, sharedStrings, { maxRows = XLSX_LIMITS.rows } = {}) {
  const rows = [];
  let nextRow = 1;
  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowAttr = attr(m[1], 'r');
    const rowNumber = rowAttr ? Number(rowAttr) : nextRow;
    if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > XLSX_LIMITS.rows) throw Object.assign(new Error('XLSX_DAMAGED'), { code: 'XLSX_DAMAGED' });
    nextRow = rowNumber + 1;
    const cells = {};
    let nextColumn = 1;
    for (const c of (m[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r');
      const letters = ref ? (ref.match(/^([A-Z]+)/) || [])[1] || '' : columnLetters(nextColumn);
      const column = columnNumber(letters);
      if (!column) continue;
      nextColumn = column + 1;
      const type = attr(c[1], 't');
      const body = c[2] || '';
      let value;
      if (type === 'inlineStr') value = textOf(body);
      else {
        const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        if (!v) continue;
        value = decodeXml(v[1]);
        if (type === 's') value = sharedStrings[Number(value)] ?? '';
      }
      if (value === '') continue;
      cells[letters] = value.length > XLSX_LIMITS.cellChars ? value.slice(0, XLSX_LIMITS.cellChars) : value;
    }
    if (Object.keys(cells).length) rows.push({ row: rowNumber, cells });
    if (rows.length >= maxRows) break;
  }
  return rows;
}

const resolveTarget = (target) => {
  const clean = target.replace(/^\/+/, '');
  return clean.startsWith('xl/') ? clean : `xl/${clean.replace(/^\.\//, '')}`;
};

/** Открывает .xlsx: список листов и чтение листа по имени. После работы — close(). */
export async function openXlsx(filePath) {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const entries = await readZipDirectory(handle, size);
    const budget = { left: XLSX_LIMITS.total };
    const text = async (name, limit) => {
      const entry = entries.get(name);
      return entry ? (await readZipEntry(handle, entry, limit, budget)).toString('utf8') : null;
    };
    const workbook = await text('xl/workbook.xml', XLSX_LIMITS.smallXml);
    const rels = await text('xl/_rels/workbook.xml.rels', XLSX_LIMITS.smallXml);
    if (!workbook || !rels) throw fail('XLSX_NOT_WORKBOOK');
    const targets = new Map([...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
    const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)]
      .map((m) => ({ name: attr(m[1], 'name'), target: targets.get(attr(m[1], 'r:id')) }))
      .filter((s) => s.name && s.target)
      .map((s) => ({ name: s.name, entry: resolveTarget(s.target) }));
    let shared = null;
    return {
      sheets: sheets.map((s) => s.name),
      async readSheet(name, options) {
        const sheet = sheets.find((s) => s.name === name);
        if (!sheet) throw fail('XLSX_SHEET_NOT_FOUND');
        if (shared === null) {
          const xml = await text('xl/sharedStrings.xml', XLSX_LIMITS.sharedStrings);
          shared = xml ? parseSharedStrings(xml) : [];
        }
        const xml = await text(sheet.entry, XLSX_LIMITS.sheet);
        if (xml === null) throw fail('XLSX_DAMAGED');
        return parseSheet(xml, shared, options);
      },
      close: () => handle.close()
    };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

/** Есть ли в zip-архиве запись с таким именем (проверка .xlsx / .docx при приёме). */
export async function zipHasEntry(filePath, name) {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    return (await readZipDirectory(handle, size)).has(name);
  } finally {
    await handle.close();
  }
}
