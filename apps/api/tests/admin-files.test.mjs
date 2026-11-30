// Архив документов и записи источника из Excel (решение владельца 17.10.2026) — без базы.
// Все архивы и строки ниже — синтетические тестовые данные, не файлы владельца.
// Запуск: node --test apps/api/tests/admin-files.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import { archiveExtension, archiveMime, downloadNeedsAudit, magicMatches, parseMapping, gmStatus, buildRecords, archiveErrorCode, acceptArchiveFile, listRecords, setArchiveFileHidden } from '../src/adminFiles.js';
import { existsSync } from 'node:fs';
import { openXlsx, crc32, columnNumber, columnLetters, parseSheet, parseSharedStrings, decodeXml } from '../src/xlsxRead.js';

// ── Сборка zip для тестов ─────────────────────────────────────────────────
function makeZip(files, tweak = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name);
    const data = Buffer.from(f.data);
    const method = f.method ?? 8;
    const packed = method === 8 ? zlib.deflateRawSync(data) : data;
    const crc = f.crc ?? crc32(data);
    const size = f.size ?? data.length;
    const flags = f.flags ?? 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(flags, 8); central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(size, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(f.offset ?? offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(tweak.count ?? files.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const WORKBOOK = '<workbook><sheets><sheet name="Перепись" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
const SHARED = '<sst><si><t>VILLAGE / RESIDENT</t></si><si><t>GM-#</t></si><si><t>Тестовое село</t></si><si><r><t>Тестов, </t></r><r><t>Иван</t></r></si><si><t>nm</t></si><si><t>Тестова, Анна</t></si><si><t>100?</t></si></sst>';
const SHEET = '<worksheet><sheetData>'
  + '<row r="1"><c r="B1" t="s"><v>0</v></c><c r="D1" t="s"><v>1</v></c></row>'
  + '<row r="2"><c r="B2" t="s"><v>2</v></c></row>'
  + '<row r="3"><c r="C3" t="s"><v>3</v></c><c r="D3"><v>12345</v></c><c r="G3" t="inlineStr"><is><t>(1718-) &amp; ещё</t></is></c></row>'
  + '<row r="4"><c r="C4" t="s"><v>5</v></c><c r="D4" t="s"><v>4</v></c></row>'
  + '<row r="5"><c r="C5" t="inlineStr"><is><t>Третий, Пётр</t></is></c><c r="D5" t="s"><v>6</v></c></row>'
  + '<row r="7"><c r="B7" t="inlineStr"><is><t>REFERENCES:</t></is></c></row>'
  + '<row r="8"><c r="C8" t="inlineStr"><is><t>(1). Книга</t></is></c></row>'
  + '</sheetData></worksheet>';

function withZip(buffer, fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gamlb-xlsx-test-'));
  const file = path.join(dir, 'test.xlsx');
  writeFileSync(file, buffer);
  return Promise.resolve(fn(file)).finally(() => rmSync(dir, { recursive: true, force: true }));
}
const workbookZip = (extra = []) => makeZip([
  { name: 'xl/workbook.xml', data: WORKBOOK },
  { name: 'xl/_rels/workbook.xml.rels', data: RELS },
  { name: 'xl/sharedStrings.xml', data: SHARED },
  { name: 'xl/worksheets/sheet1.xml', data: SHEET },
  ...extra
]);

// ── Приём файла ───────────────────────────────────────────────────────────
test('архив принимает PDF, Excel и Word, только если совпали расширение и тип', () => {
  assert.equal(archiveExtension('application/pdf', 'Перепись.pdf'), '.pdf');
  assert.equal(archiveExtension('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'a.XLSX'), '.xlsx');
  assert.equal(archiveExtension('application/vnd.ms-excel', 'a.xls'), '.xls');
  assert.equal(archiveExtension('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx'), '.docx');
  assert.equal(archiveExtension('application/msword', 'a.doc'), '.doc');
  assert.equal(archiveExtension('application/pdf', 'a.exe'), null);
  assert.equal(archiveExtension('application/x-msdownload', 'a.pdf'), null);
  assert.equal(archiveExtension('application/msword', 'a.pdf'), null);
  assert.equal(archiveExtension(undefined, undefined), null);
});

test('тип «неизвестный» (octet-stream) принимается при верном расширении; чужой конкретный тип — нет (владелец 17.10.2026)', () => {
  for (const ext of ['.pdf', '.xlsx', '.xls', '.docx', '.doc']) assert.equal(archiveExtension('application/octet-stream', `a${ext}`), ext);
  assert.equal(archiveExtension('APPLICATION/OCTET-STREAM', 'A.PDF'), '.pdf');
  assert.equal(archiveExtension('', 'a.pdf'), '.pdf');
  for (const name of ['a.exe', 'noext', '.pdf', 'a.pdf.']) assert.equal(archiveExtension('application/octet-stream', name), null, name);
  assert.equal(archiveExtension('text/plain', 'a.pdf'), null);
  assert.equal(archiveExtension('application/pdf', 'a.xlsx'), null);
  assert.equal(archiveExtension('application/msword', 'a.xls'), null);
  assert.equal(archiveMime('.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(archiveMime('.exe'), 'application/octet-stream');
});

test('скачивание пишется в журнал при каждом GET, включая докачку; HEAD файл не отдаёт — без записи', () => {
  assert.equal(downloadNeedsAudit('GET'), true);
  assert.equal(downloadNeedsAudit('HEAD'), false);
});

test('маршрут скачивания пишет журнал до отдачи файла', () => {
  const source = readFileSync(new URL('../src/admin.js', import.meta.url), 'utf8');
  const route = source.slice(source.indexOf("router.get('/db/files/:id/download'"), source.indexOf("async function hideOrRestoreFile"));
  assert.ok(route.indexOf('auditDownload(') > 0 && route.indexOf('auditDownload(') < route.indexOf('res.sendFile('), route);
});

test('первые байты должны совпасть с форматом: подделанное расширение не проходит', () => {
  assert.equal(magicMatches('.pdf', Buffer.from('%PDF-1.7')), true);
  assert.equal(magicMatches('.pdf', Buffer.from('PK\x03\x04')), false);
  assert.equal(magicMatches('.xlsx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14])), true);
  assert.equal(magicMatches('.xlsx', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), false);
  assert.equal(magicMatches('.doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), true);
  assert.equal(magicMatches('.doc', Buffer.from('%PDF-')), false);
  assert.equal(magicMatches('.pdf', Buffer.alloc(0)), false);
});

test('папка архива постоянная: модуль её не очищает; русские имена читаются в UTF-8', () => {
  const source = readFileSync(new URL('../src/adminFiles.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fs\.rm\(\s*filesDir\(\)/);
  assert.match(source, /defParamCharset: 'utf8'/);
});

test('nginx пропускает загрузку в архив до 1 ГиБ без буфера', () => {
  const conf = readFileSync(new URL('../../web/nginx.conf', import.meta.url), 'utf8');
  const block = conf.match(/location = \/api\/admin\/db\/files \{[\s\S]*?\n {2}}/);
  assert.ok(block, 'нет location для /api/admin/db/files');
  assert.match(block[0], /client_max_body_size 1100m;/);
  assert.match(block[0], /proxy_request_buffering off;/);
});

// ── Выбор листа и колонок, разбор строк ───────────────────────────────────
test('выбор колонок: имя обязательно, буквы колонок Excel, последняя строка ниже заголовка', () => {
  const ok = parseMapping({ sheet: 'Sheet1', headerRow: 22, endRow: 140, columns: { village: 'B', name: 'C', gm: 'D', p: 'E', father: 'F', comment: 'G' } });
  assert.deepEqual(ok, { sheet: 'Sheet1', headerRow: 22, endRow: 140, columns: { village: 'B', name: 'C', gm: 'D', p: 'E', father: 'F', comment: 'G' } });
  assert.equal(parseMapping({ sheet: 'S', headerRow: 0, columns: { name: 'A' } }).endRow, null);
  for (const bad of [
    { sheet: 'S', headerRow: 1, columns: {} },
    { sheet: 'S', headerRow: 1, columns: { name: 'a' } },
    { sheet: 'S', headerRow: 1, columns: { name: 'XFE' } },
    { sheet: '', headerRow: 1, columns: { name: 'A' } },
    { sheet: 'S', headerRow: -1, columns: { name: 'A' } },
    { sheet: 'S', headerRow: 5, endRow: 5, columns: { name: 'A' } },
    null
  ]) assert.throws(() => parseMapping(bad), /INVALID_MAPPING/);
});

test('GM-# связывается, только если записан одними цифрами; «?», «nm», «-», «123?» — не угадываются', () => {
  assert.deepEqual(gmStatus('32058'), { gmNumber: '32058', reason: null });
  assert.deepEqual(gmStatus(' 32058 '), { gmNumber: '32058', reason: null });
  for (const value of ['100186?', 'nm', '-', '?', '#123', 'GM-123', '12.5', '1e5']) assert.deepEqual(gmStatus(value), { gmNumber: null, reason: 'GM_NOT_EXACT' }, value);
  for (const value of ['', '  ', null, undefined]) assert.deepEqual(gmStatus(value), { gmNumber: null, reason: 'GM_EMPTY' });
});

test('деревня из строки над жителями — с номером строки-основания; значения как записаны', () => {
  const rows = [
    { row: 22, cells: { B: 'VILLAGE / RESIDENT', D: 'GM-#' } },
    { row: 23, cells: { B: 'Тестовое село' } },
    { row: 24, cells: { C: 'Тестов, Иван', D: 'nm' } },
    { row: 25, cells: { C: '  Тестова, Анна ', D: '32058', E: '551', F: '543', G: '(1718-)' } },
    { row: 26, cells: { G: 'только комментарий' } },
    { row: 27, cells: { B: 'Второе село', C: 'Житель, Пётр' } },
    { row: 41, cells: { B: 'REFERENCES:' } },
    { row: 42, cells: { C: '(1). Книга' } }
  ];
  const mapping = { sheet: 'S', headerRow: 22, endRow: 40, columns: { village: 'B', name: 'C', gm: 'D', p: 'E', father: 'F', comment: 'G' } };
  const { records, villages, withoutName } = buildRecords(rows, mapping);
  assert.deepEqual(villages, [{ row: 23, village: 'Тестовое село' }]);
  assert.equal(records.length, 3);
  assert.deepEqual(records[0], { row: 24, village: 'Тестовое село', villageRow: 23, name: 'Тестов, Иван', gm: 'nm', gmNumber: null, gmReason: 'GM_NOT_EXACT', p: null, father: null, comment: null, raw: rows[2].cells });
  assert.equal(records[1].name, '  Тестова, Анна ');
  assert.equal(records[1].gmNumber, '32058');
  assert.equal(records[1].p, '551');
  assert.deepEqual([records[2].village, records[2].villageRow], ['Второе село', 27]);
  assert.deepEqual(withoutName, [{ row: 26, cells: { G: 'только комментарий' } }]);
  // Без последней строки ссылки на литературу стали бы записями — поэтому она задаётся.
  assert.equal(buildRecords(rows, { ...mapping, endRow: null }).records.length, 4);
});

test('известные ошибки — код для панели, остальное — сбой сервера', () => {
  assert.equal(archiveErrorCode(Object.assign(new Error('x'), { code: 'FILE_DUPLICATE' })), 'FILE_DUPLICATE');
  assert.equal(archiveErrorCode(Object.assign(new Error('x'), { code: 'XLSX_ZIP64' })), 'XLSX_ZIP64');
  assert.equal(archiveErrorCode(Object.assign(new Error('x'), { code: '23505' })), null);
  assert.equal(archiveErrorCode(new Error('db down')), null);
});

// ── Чтение .xlsx ──────────────────────────────────────────────────────────
test('чтение .xlsx: листы, общие строки, встроенный текст, числа как записаны, сущности XML', async () => {
  await withZip(workbookZip(), async (file) => {
    const book = await openXlsx(file);
    try {
      assert.deepEqual(book.sheets, ['Перепись']);
      const rows = await book.readSheet('Перепись');
      assert.deepEqual(rows.map((r) => r.row), [1, 2, 3, 4, 5, 7, 8]);
      assert.deepEqual(rows[2].cells, { C: 'Тестов, Иван', D: '12345', G: '(1718-) & ещё' });
      assert.deepEqual(rows[4].cells, { C: 'Третий, Пётр', D: '100?' });
      await assert.rejects(() => book.readSheet('Нет такого'), /XLSX_SHEET_NOT_FOUND/);
    } finally { await book.close(); }
  });
});

test('zip-бомба: распакованное больше заявленного — отказ', async () => {
  const bomb = makeZip([
    { name: 'xl/workbook.xml', data: WORKBOOK },
    { name: 'xl/_rels/workbook.xml.rels', data: RELS },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet>' + ' '.repeat(5_000_000) + '</worksheet>', size: 100 }
  ]);
  await withZip(bomb, async (file) => {
    const book = await openXlsx(file);
    try { await assert.rejects(() => book.readSheet('Перепись'), /XLSX_DAMAGED/); } finally { await book.close(); }
  });
});

test('заявленный размер листа больше предела — отказ без распаковки', async () => {
  const huge = makeZip([
    { name: 'xl/workbook.xml', data: WORKBOOK },
    { name: 'xl/_rels/workbook.xml.rels', data: RELS },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet/>', size: 300 * 1024 ** 2 }
  ]);
  await withZip(huge, async (file) => {
    const book = await openXlsx(file);
    try { await assert.rejects(() => book.readSheet('Перепись'), /XLSX_TOO_LARGE/); } finally { await book.close(); }
  });
});

test('шифрование, неизвестный метод сжатия, ZIP64, повреждённая CRC и пересекающиеся записи — отказ', async () => {
  await withZip(workbookZip([{ name: 'x.bin', data: 'a', flags: 1 }]), (file) => assert.rejects(() => openXlsx(file), /XLSX_ENCRYPTED/));
  await withZip(makeZip([{ name: 'xl/workbook.xml', data: WORKBOOK, method: 12 }, { name: 'xl/_rels/workbook.xml.rels', data: RELS }]), (file) => assert.rejects(() => openXlsx(file), /XLSX_METHOD/));
  await withZip(workbookZip(), async (file) => {
    const buffer = readFileSync(file);
    buffer.writeUInt16LE(0xffff, buffer.length - 12);
    writeFileSync(file, buffer);
    await assert.rejects(() => openXlsx(file), /XLSX_ZIP64/);
  });
  await withZip(makeZip([{ name: 'xl/workbook.xml', data: WORKBOOK, crc: 1 }, { name: 'xl/_rels/workbook.xml.rels', data: RELS }]), (file) => assert.rejects(() => openXlsx(file), /XLSX_DAMAGED/));
  await withZip(makeZip([{ name: 'xl/workbook.xml', data: WORKBOOK }, { name: 'xl/_rels/workbook.xml.rels', data: RELS, offset: 0 }]), (file) => assert.rejects(() => openXlsx(file), /XLSX_DAMAGED/));
  await withZip(Buffer.from('не zip'), (file) => assert.rejects(() => openXlsx(file), /XLSX_DAMAGED/));
  await withZip(makeZip([{ name: 'word/document.xml', data: '<w/>' }]), (file) => assert.rejects(() => openXlsx(file), /XLSX_NOT_WORKBOOK/));
});

test('буквы колонок и пределы Excel; строки без номера идут по порядку', () => {
  assert.equal(columnNumber('A'), 1);
  assert.equal(columnNumber('Z'), 26);
  assert.equal(columnNumber('AA'), 27);
  assert.equal(columnNumber('XFD'), 16384);
  assert.equal(columnNumber('XFE'), 0);
  assert.equal(columnNumber('a'), 0);
  assert.equal(columnLetters(27), 'AA');
  assert.equal(columnLetters(16384), 'XFD');
  const rows = parseSheet('<sheetData><row><c><v>1</v></c><c><v>2</v></c></row><row><c t="b"><v>1</v></c></row></sheetData>', []);
  assert.deepEqual(rows, [{ row: 1, cells: { A: '1', B: '2' } }, { row: 2, cells: { A: '1' } }]);
  assert.deepEqual(parseSharedStrings('<sst><si><t>а</t><rPh><t>подсказка</t></rPh></si><si/></sst>'), ['а', '']);
  assert.equal(decodeXml('&#x41;&#66;&lt;&amp;'), 'AB<&');
});

// ── Учёт и журнал вместе (замечание Контролёра 17.10.2026) ────────────────
function fakeDb({ failAudit = false, fileRow = null } = {}) {
  const log = [];
  const params = [];
  const client = {
    query: async (sql, values) => {
      log.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      params.push(values);
      if (/^insert into audit_log/.test(sql.trim()) && failAudit) throw new Error('audit down');
      if (/^insert into admin_files/.test(sql.trim())) return { rows: [{ id: '33333333-3333-4333-8333-333333333333' }], rowCount: 1 };
      if (/^select deleted_at, file_name/.test(sql.trim())) return { rows: fileRow ? [fileRow] : [] };
      return { rows: [], rowCount: 0 };
    },
    release: () => log.push('release')
  };
  return {
    log,
    params,
    query: async (sql) => {
      if (/to_regclass/.test(sql)) return { rows: [{ ok: true }] };
      if (/^select deleted_at from admin_files where id/.test(sql.trim())) return { rows: fileRow ? [fileRow] : [] };
      return { rows: [] };
    },
    connect: async () => client
  };
}

test('сбой журнала при приёме файла откатывает запись учёта и удаляет файл', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gamlb-archive-test-'));
  try {
    const file = path.join(dir, 'x.pdf');
    writeFileSync(file, '%PDF-1.7 тестовый файл');
    const db = fakeDb({ failAudit: true });
    await assert.rejects(() => acceptArchiveFile(db, { path: file, originalname: 'Тест.pdf', mimetype: 'application/pdf', size: 24 }, 'u1'), /audit down/);
    assert.ok(db.log.includes('rollback'), db.log.join(' | '));
    assert.ok(!db.log.includes('commit'));
    assert.equal(existsSync(file), false);
    const ok = fakeDb();
    writeFileSync(file, '%PDF-1.7 тестовый файл');
    assert.deepEqual(await acceptArchiveFile(ok, { path: file, originalname: 'Тест.pdf', mimetype: 'application/pdf', size: 24 }, 'u1'), { id: '33333333-3333-4333-8333-333333333333' });
    assert.ok(ok.log.includes('commit'));
    writeFileSync(file, 'PK не pdf');
    await assert.rejects(() => acceptArchiveFile(fakeDb(), { path: file, originalname: 'Тест.pdf', mimetype: 'application/pdf', size: 9 }, 'u1'), /FILE_CONTENT_MISMATCH/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('скрытие файла и запись в журнал — одной транзакцией; повторное скрытие — отказ', async () => {
  const db = fakeDb({ fileRow: { deleted_at: null, file_name: 'Тест.pdf' } });
  await setArchiveFileHidden(db, 'id', 'u1', true);
  assert.deepEqual(db.log.filter((s) => /^(begin|commit|rollback|insert into audit_log|update admin_files)/.test(s)), ['begin', 'update admin_files set', 'insert into audit_log', 'commit']);
  await assert.rejects(() => setArchiveFileHidden(fakeDb({ fileRow: { deleted_at: 'x', file_name: 'a' } }), 'id', 'u1', true), /ALREADY_HIDDEN/);
});

test('записи скрытого файла не отдаются', async () => {
  await assert.rejects(() => listRecords(fakeDb({ fileRow: { deleted_at: '2026-10-17' } }), 'id', { limit: 50, offset: 0 }), /FILE_NOT_FOUND/);
});

test('файл с типом «неизвестный» хранится с типом по расширению, присланный тип — в журнале', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gamlb-archive-test-'));
  try {
    const file = path.join(dir, 'x.pdf');
    writeFileSync(file, '%PDF-1.7 тестовый файл');
    const db = fakeDb();
    await acceptArchiveFile(db, { path: file, originalname: 'Тест.pdf', mimetype: 'application/octet-stream', size: 24 }, 'u1');
    const insert = db.params.find((values) => Array.isArray(values) && values[1] === '.pdf');
    assert.equal(insert[2], 'application/pdf');
    const audit = db.params.find((values) => Array.isArray(values) && values[1] === 'ADMIN_FILE_UPLOADED');
    assert.equal(JSON.parse(audit[5]).declaredMime, 'application/octet-stream');
    writeFileSync(file, 'PK не pdf');
    await assert.rejects(() => acceptArchiveFile(fakeDb(), { path: file, originalname: 'Тест.pdf', mimetype: 'application/octet-stream', size: 9 }, 'u1'), /FILE_CONTENT_MISMATCH/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
