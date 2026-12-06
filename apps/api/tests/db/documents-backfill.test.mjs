// Заполнение sha256 у старых документов: хеш пишется только там, где он пуст,
// отсутствующие файлы и расхождение размера перечисляются, документы ДНК пропускаются.
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/documents-backfill.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getDb } from '../../src/db.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';
import { backfillDocumentHashes } from '../../src/documentHashBackfill.js';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const db = getDb();
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('backfillDocumentHashes', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, async (t) => {
  let owner, treeId, dir;
  const ids = {};
  const content = { plain: Buffer.from('обычный документ'), wrongSize: Buffer.from('другой размер'), dna: Buffer.from('зашифрованный набор'), done: Buffer.from('уже с хешем') };

  async function insert(name, { file, size, dna = false, hash = null }) {
    const storagePath = path.join(dir, name);
    if (file) await fs.writeFile(storagePath, file);
    const { rows } = await db.query(
      `insert into documents(tree_id, original_name, stored_name, mime_type, size_bytes, storage_path, is_dna, sha256)
       values($1,$2,$3,'image/png',$4,$5,$6,$7) returning id`,
      [treeId, name, name, size ?? (file ? file.length : 1), storagePath, dna, hash]);
    return rows[0].id;
  }
  const hashOf = async (id) => (await db.query('select sha256 from documents where id=$1', [id])).rows[0].sha256;

  await t.before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-backfill-'));
    owner = await acquireTreeOwner(db);
    treeId = (await db.query("insert into trees(owner_id, name) values($1,'ТЕСТ backfill') returning id", [owner.id])).rows[0].id;
    ids.plain = await insert('plain.png', { file: content.plain });
    ids.wrongSize = await insert('wrong-size.png', { file: content.wrongSize, size: 999 });
    ids.missing = await insert('missing.png', { size: 5 });
    ids.dna = await insert('dna.bin', { file: content.dna, dna: true });
    ids.done = await insert('done.png', { file: content.done, hash: 'c'.repeat(64) });
  });
  await t.after(async () => {
    if (treeId) await db.query('delete from trees where id=$1', [treeId]);
    await owner?.release();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  });

  await t.test('пробный запуск ничего не записывает', async () => {
    const stats = await backfillDocumentHashes(db, { dryRun: true });
    assert.ok(stats.filled >= 2);
    assert.equal(await hashOf(ids.plain), null);
  });

  await t.test('заполняет хеш у обычных документов, ДНК и уже заполненные не трогает', async () => {
    const stats = await backfillDocumentHashes(db);
    assert.equal(await hashOf(ids.plain), sha(content.plain));
    assert.equal(await hashOf(ids.wrongSize), sha(content.wrongSize));
    assert.equal(await hashOf(ids.dna), null, 'документ ДНК пропущен');
    assert.equal(await hashOf(ids.done), 'c'.repeat(64), 'готовый хеш не перезаписан');
    assert.ok(stats.skippedDna >= 1);
  });

  await t.test('отсутствующий файл и расхождение размера перечисляются, хеш не пишется', async () => {
    const stats = await backfillDocumentHashes(db);
    assert.ok(stats.missing.some((m) => m.id === ids.missing), 'нет файла');
    assert.equal(await hashOf(ids.missing), null);
    // Хеш, однажды записанный, сбросить нельзя (триггер миграции 046), поэтому
    // для проверки размера заводится новый документ без хеша.
    const freshFile = Buffer.from('ещё один');
    const fresh = await insert('wrong-size-2.png', { file: freshFile, size: 999 });
    const again = await backfillDocumentHashes(db);
    // Размер на диске — в байтах (кириллица в UTF-8 по 2 байта), а не в символах строки.
    assert.ok(again.sizeMismatch.some((m) => m.id === fresh && m.expected === 999 && m.actual === freshFile.length));
  });

  await t.test('повторный запуск ничего не меняет', async () => {
    await backfillDocumentHashes(db);
    const before = await hashOf(ids.plain);
    const stats = await backfillDocumentHashes(db);
    assert.equal(stats.filled, 0, 'заполнять больше нечего, кроме отсутствующих файлов');
    assert.equal(await hashOf(ids.plain), before);
  });
});
