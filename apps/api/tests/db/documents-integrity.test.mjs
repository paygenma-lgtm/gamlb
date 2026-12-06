// Миграция 046: sha256, статус приёма и неизменяемость оригинала документа.
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/documents-integrity.test.mjs
// Таблицу меняют только миграции (владелец схемы); тест работает под ролью приложения
// и проверяет то, что видит приложение: колонки, ограничения и триггер.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDb } from '../../src/db.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const db = getDb();
const HASH = 'a'.repeat(64);

async function rejects(sql, params, pattern) {
  await assert.rejects(() => db.query(sql, params), (e) => {
    assert.match(`${e.code} ${e.message}`, pattern);
    return true;
  });
}

test('documents: целостность оригинала', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, async (t) => {
  let owner, treeId, docId;
  await t.before(async () => {
    owner = await acquireTreeOwner(db);
    treeId = (await db.query("insert into trees(owner_id, name) values($1,'ТЕСТ documents') returning id", [owner.id])).rows[0].id;
    docId = (await db.query(
      `insert into documents(tree_id, original_name, stored_name, mime_type, size_bytes, storage_path)
       values($1,'a.png','stored-a','image/png',10,'/tmp/stored-a') returning id`, [treeId])).rows[0].id;
  });
  await t.after(async () => {
    if (treeId) await db.query('delete from trees where id=$1', [treeId]);
    await owner?.release();
  });

  await t.test('колонки есть, у старых строк sha256 пуст, статус accepted', async () => {
    const { rows } = await db.query('select sha256, ingest_status from documents where id=$1', [docId]);
    assert.equal(rows[0].sha256, null);
    assert.equal(rows[0].ingest_status, 'accepted');
  });

  await t.test('статус приёма и формат sha256 проверяются базой', async () => {
    await rejects('update documents set ingest_status=$2 where id=$1', [docId, 'garbage'], /23514|check/i);
    await rejects('update documents set sha256=$2 where id=$1', [docId, 'не-хеш'], /23514|check/i);
    await rejects('update documents set sha256=$2 where id=$1', [docId, 'A'.repeat(64)], /23514|check/i);
  });

  await t.test('пустой sha256 можно заполнить один раз', async () => {
    await db.query('update documents set sha256=$2 where id=$1', [docId, HASH]);
    const { rows } = await db.query('select sha256 from documents where id=$1', [docId]);
    assert.equal(rows[0].sha256, HASH);
  });

  await t.test('оригинал не меняется: файл, имя на диске, размер, тип и хеш', async () => {
    for (const [column, value] of [
      ['storage_path', '/tmp/other'], ['stored_name', 'other'], ['size_bytes', 11],
      ['mime_type', 'application/pdf'], ['sha256', 'b'.repeat(64)]
    ]) {
      await rejects(`update documents set ${column}=$2 where id=$1`, [docId, value], /DOCUMENT_ORIGINAL_IMMUTABLE/);
    }
    const { rows } = await db.query('select storage_path, stored_name, size_bytes, mime_type, sha256 from documents where id=$1', [docId]);
    assert.deepEqual(rows[0], { storage_path: '/tmp/stored-a', stored_name: 'stored-a', size_bytes: '10', mime_type: 'image/png', sha256: HASH });
  });

  await t.test('остальное, как раньше, меняется: описание, дата, миниатюра, OCR, персона', async () => {
    await db.query(
      "update documents set description='d', taken_date='1900', thumbnail_path='/tmp/t.webp', ocr_text='x', ocr_status='done' where id=$1", [docId]);
    const { rows } = await db.query('select description, thumbnail_path, ocr_status from documents where id=$1', [docId]);
    assert.deepEqual(rows[0], { description: 'd', thumbnail_path: '/tmp/t.webp', ocr_status: 'done' });
  });

  await t.test('повторная запись тех же значений не считается подменой', async () => {
    await db.query('update documents set storage_path=storage_path, sha256=sha256 where id=$1', [docId]);
  });

  await t.test('удаление документа работает', async () => {
    await db.query('delete from documents where id=$1', [docId]);
    const { rows } = await db.query('select 1 from documents where id=$1', [docId]);
    assert.equal(rows.length, 0);
  });
});
