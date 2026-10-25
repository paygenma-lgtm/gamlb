// Использование аккаунта: сколько деревьев, персон и документов у пользователя и сколько
// места занимают оригиналы документов (GET /api/user/usage, вкладка кабинета «Тариф и
// использование»). Только чтение и только деревья, где пользователь владелец: деревья с
// доступом на просмотр (tree_access) не считаются. Отдаются числа, без имён, путей и id.
//
// Персоны считаются как в окне удаления аккаунта (account.js, getDeletionPreview): только живые
// строки (deleted_at is null). Документы и размер — только общие документы деревьев владельца,
// без файлов ДНК: тот же предикат generalDocumentSql, что у списка документов дерева, поэтому
// число равно сумме длин списков по деревьям владельца. Окно удаления аккаунта считает все
// файлы, которые будут стёрты, включая ДНК, и с этим числом не совпадает намеренно. Размер —
// сумма documents.size_bytes: миниатюры и OCR-текст в неё не входят, поэтому это оценка снизу,
// а не полный объём диска.

import { generalDocumentSql } from './dnaOwner.js';

export const USAGE_SQL = `select
       (select count(*)::int from trees t where t.owner_id = $1) as trees,
       (select count(*)::int from persons p
          join trees t on t.id = p.tree_id where t.owner_id = $1 and p.deleted_at is null) as persons,
       (select count(*)::int from documents d
          join trees t on t.id = d.tree_id where t.owner_id = $1 and ${generalDocumentSql('d')}) as documents,
       (select coalesce(sum(d.size_bytes), 0)::text from documents d
          join trees t on t.id = d.tree_id where t.owner_id = $1 and ${generalDocumentSql('d')}) as bytes`;

/**
 * Счётчики аккаунта. bigint из PostgreSQL приходит строкой: за пределом безопасного
 * целого (или при отрицательном значении) байты отдаются как null, интерфейс покажет «—».
 */
export async function readUsage(db, userId) {
  const { rows } = await db.query(USAGE_SQL, [userId]);
  const row = rows[0] || {};
  const bytes = Number(row.bytes);
  return {
    trees: Number(row.trees) || 0,
    persons: Number(row.persons) || 0,
    documents: Number(row.documents) || 0,
    bytes: Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null
  };
}
