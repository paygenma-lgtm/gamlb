// Загрузка документа (этап 4, пункт 1): тип определяется по содержимому, считается sha256,
// чужое содержимое отклоняется без следа на диске и в базе.
//
// Ожидается:
//   - PNG с типом application/octet-stream или image/jpeg от браузера — 201, в базе image/png;
//   - sha256 в базе равен хешу файла на диске;
//   - текст или zip под видом image/png — 400 UNSUPPORTED_FILE_TYPE, строки нет, файла нет.
//
// Роутер поднимается отдельным приложением, пользователь подставляется вручную —
// как в test-foreign-ids.mjs. Скрипт создаёт своё дерево и удаляет только его.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';

// Тест удаляет своё дерево. Чтобы его нельзя было направить на живую базу,
// имя базы обязано содержать "test" (как в test-foreign-ids.mjs).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на тестовой базе.`);
  process.exit(1);
}

const OWNER = { id: '77777777-7777-7777-7777-777777777777', role: 'user' };
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = OWNER; next(); });
app.use('/api', genealogyRouter);
app.use((err, _req, res, _next) => {
  if (err.message === 'UNSUPPORTED_FILE_TYPE') return res.status(400).json({ error: err.message });
  res.status(err.status || 500).json({ error: err.message });
});

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60, 7)]);
const TEXT = Buffer.from('это текст, а не изображение');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const filesInUploadDir = async () => (await fs.readdir(uploadDir, { withFileTypes: true })).filter((e) => e.isFile()).length;

async function upload(treeId, bytes, declaredType, name) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: declaredType }), name);
  const res = await fetch(`${base}/trees/${treeId}/documents`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function row(id) {
  return (await getDb().query(
    'select mime_type, sha256, ingest_status, size_bytes::int as size, storage_path from documents where id=$1', [id])).rows[0];
}

let treeId = null;
async function run() {
  await getDb().query(
    `insert into users(id, email, name, role, status)
     values ($1, 'document-upload-owner@example.com', 'Владелец (загрузка документов)', 'user', 'active') on conflict (id) do nothing`,
    [OWNER.id]);
  await fs.mkdir(uploadDir, { recursive: true });
  const created = await fetch(`${base}/trees`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'ТЕСТ загрузка документов' })
  });
  treeId = (await created.json())?.tree?.id;
  check('дерево создано', Boolean(treeId));

  console.log('Тип по содержимому');
  let r = await upload(treeId, PNG_1X1, 'application/octet-stream', 'scan.png');
  check('PNG без типа от браузера — 201', r.status === 201, r.body);
  let d = await row(r.body?.document?.id);
  check('в базе image/png, а не octet-stream', d?.mime_type === 'image/png', d);
  check('ответ тоже image/png', r.body?.document?.mime_type === 'image/png', r.body);

  r = await upload(treeId, PNG_1X1, 'image/jpeg', 'wrong-type.jpg');
  check('PNG под видом JPEG — 201', r.status === 201, r.body);
  d = await row(r.body?.document?.id);
  check('в базе настоящий тип image/png', d?.mime_type === 'image/png', d);

  r = await upload(treeId, PDF, 'application/pdf', 'book.pdf');
  check('PDF — 201', r.status === 201, r.body);
  d = await row(r.body?.document?.id);
  check('в базе application/pdf', d?.mime_type === 'application/pdf', d);

  console.log('sha256 и статус приёма');
  const onDisk = await fs.readFile(d.storage_path);
  check('sha256 в базе равен хешу файла на диске', d.sha256 === sha(onDisk), { db: d.sha256, disk: sha(onDisk) });
  check('sha256 равен хешу присланного файла', d.sha256 === sha(PDF));
  check('размер в базе равен размеру файла', d.size === PDF.length, d);
  check('статус приёма accepted', d.ingest_status === 'accepted', d);

  console.log('Чужое содержимое отклоняется без следа');
  const countBefore = (await getDb().query('select count(*)::int as n from documents where tree_id=$1', [treeId])).rows[0].n;
  const filesBefore = await filesInUploadDir();
  for (const [label, bytes, type, name] of [
    ['текст под видом PNG', TEXT, 'image/png', 'fake.png'],
    ['zip под видом PDF', ZIP, 'application/pdf', 'fake.pdf'],
    ['zip без типа от браузера', ZIP, 'application/octet-stream', 'archive.zip']
  ]) {
    r = await upload(treeId, bytes, type, name);
    check(`${label} — 400 UNSUPPORTED_FILE_TYPE`, r.status === 400 && r.body?.error === 'UNSUPPORTED_FILE_TYPE', r);
  }
  const countAfter = (await getDb().query('select count(*)::int as n from documents where tree_id=$1', [treeId])).rows[0].n;
  check('строк в базе не прибавилось', countAfter === countBefore, { countBefore, countAfter });
  check('файлов в каталоге загрузок не прибавилось', (await filesInUploadDir()) === filesBefore, { filesBefore });

  r = await upload(treeId, Buffer.alloc(0), 'image/png', 'empty.png');
  check('пустой файл — отказ, не 500', r.status === 400 || r.status === 422, r);
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    if (treeId) {
      const { rows } = await getDb().query('select storage_path, thumbnail_path from documents where tree_id=$1', [treeId]).catch(() => ({ rows: [] }));
      await getDb().query('delete from trees where id=$1 and owner_id=$2', [treeId, OWNER.id]).catch(() => {});
      for (const x of rows) for (const p of [x.storage_path, x.thumbnail_path]) if (p) await fs.rm(p, { force: true }).catch(() => {});
    }
    await getDb().query('delete from users where id=$1', [OWNER.id]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
