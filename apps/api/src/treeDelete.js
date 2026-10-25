// Удаление дерева вместе с его файлами на диске (WORK_PLAN «Безопасность» 1.27).
// Каскад в базе уносит документы и ДНК-профили дерева, но не файлы: оригиналы,
// миниатюры и кэши генотипа geno-<id>.bin остаются. Порядок: пути до удаления,
// удаление записи, и только после успеха — стирание файлов.
import { genotypeCachePath, removeStoredFiles } from './uploadCleanup.js';

// runInTransaction — withTransaction из db.js (callback получает клиента).
// Возвращает { filesRemoved } или null, если дерево не найдено у этого владельца.
export async function deleteTreeWithFiles(runInTransaction, { treeId, ownerId, uploadDir }) {
  const paths = [];
  const deleted = await runInTransaction(async (client) => {
    // Блокировка записи дерева: владелец проверяется до сбора путей.
    const owned = await client.query(
      'select id from trees where id = $1 and owner_id = $2 for update',
      [treeId, ownerId]
    );
    if (!owned.rows[0]) return false;

    const documents = await client.query(
      'select d.storage_path, d.thumbnail_path from documents d where d.tree_id = $1',
      [treeId]
    );
    for (const row of documents.rows) paths.push(row.storage_path, row.thumbnail_path);

    const profiles = await client.query(
      'select dp.id, dp.genotype_path from dna_profiles dp where dp.tree_id = $1',
      [treeId]
    );
    for (const row of profiles.rows) paths.push(genotypeCachePath(uploadDir, row.id), row.genotype_path);

    const { rowCount } = await client.query('delete from trees where id = $1 and owner_id = $2', [treeId, ownerId]);
    return rowCount > 0;
  });
  if (!deleted) return null;
  return { filesRemoved: await removeStoredFiles(paths, uploadDir) };
}
