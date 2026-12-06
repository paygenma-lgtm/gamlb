// Заполнение sha256 у документов, загруженных до миграции 046 (этап 4, пункт 1).
//
// Читает файлы с диска и пишет только sha256, и только там, где он пуст; миграция сама
// файлы не читает. Повторный запуск ничего не меняет. Документы ДНК пропускаются: их
// колонки и владелец — открытый вопрос ADR-DEP-001, а новые ДНК-загрузки sha256 не пишут.

import fs from 'node:fs/promises';
import { sha256File } from './documentType.js';

/**
 * @param {{ query: Function }} db пул или клиент pg
 * @param {{ dryRun?: boolean, batchSize?: number, log?: (line: string) => void }} [options]
 * @returns {Promise<{ filled: number, missing: Array<{id: string, path: string}>, sizeMismatch: Array<{id: string, expected: number, actual: number}>, skippedDna: number, failed: Array<{id: string, error: string}> }>}
 */
export async function backfillDocumentHashes(db, { dryRun = false, batchSize = 100, log = () => {} } = {}) {
  const stats = { filled: 0, missing: [], sizeMismatch: [], skippedDna: 0, failed: [] };

  stats.skippedDna = (await db.query(
    `select count(*)::int as n from documents
      where sha256 is null and (is_dna or dna_owner_id is not null)`)).rows[0].n;

  let lastId = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const { rows } = await db.query(
      `select id, storage_path, size_bytes::bigint as size_bytes
         from documents
        where sha256 is null and not is_dna and dna_owner_id is null and id > $1
        order by id
        limit $2`,
      [lastId, batchSize]
    );
    if (rows.length === 0) break;
    for (const doc of rows) {
      lastId = doc.id;
      let stat;
      try {
        stat = await fs.stat(doc.storage_path);
      } catch (e) {
        if (e.code === 'ENOENT') { stats.missing.push({ id: doc.id, path: doc.storage_path }); continue; }
        stats.failed.push({ id: doc.id, error: e.code || e.message });
        continue;
      }
      if (Number(doc.size_bytes) !== stat.size) {
        stats.sizeMismatch.push({ id: doc.id, expected: Number(doc.size_bytes), actual: stat.size });
      }
      try {
        const hash = await sha256File(doc.storage_path);
        if (!dryRun) {
          // `sha256 is null`: если между чтением и записью документ уже получил хеш, он не затирается.
          await db.query('update documents set sha256=$2 where id=$1 and sha256 is null', [doc.id, hash]);
        }
        stats.filled += 1;
      } catch (e) {
        stats.failed.push({ id: doc.id, error: e.code || e.message });
      }
    }
    log(`обработано до ${lastId}: заполнено ${stats.filled}, нет файла ${stats.missing.length}`);
  }
  return stats;
}
