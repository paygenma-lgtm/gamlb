// Удаление аккаунта пользователя.
//
// Действие необратимое, поэтому разделено на два шага: сначала показываем,
// что именно будет стёрто, и только по отдельному запросу с паролем удаляем.
//
// Каскады в базе снимают деревья, персон, события, связи и ДНК, но файлы
// документов лежат на диске и каскадом не удаляются. Поэтому список путей
// собирается до удаления записей, а сами файлы стираются после — если
// удаление в базе не прошло, файлы остаются на месте.

import fs from 'node:fs/promises';
import path from 'node:path';
import { removeDnaDerivedFiles } from './dnaFileCleanup.js';


/**
 * Что будет удалено вместе с аккаунтом. Только чтение.
 */
export async function getDeletionPreview(db, userId) {
  const { rows } = await db.query(
    `select
       (select count(*)::int from trees t where t.owner_id = $1) as trees,
       (select count(*)::int from persons p
          join trees t on t.id = p.tree_id where t.owner_id = $1 and p.deleted_at is null) as persons,
       (select count(*)::int from documents d
          join trees t on t.id = d.tree_id where t.owner_id = $1) as documents,
       (select count(*)::int from dna_profiles dp
          join trees t on t.id = dp.tree_id where t.owner_id = $1) as dna_profiles,
       (select count(*)::int from tree_access ta
          join trees t on t.id = ta.tree_id
         where t.owner_id = $1 and ta.user_id <> $1) as shared_with`,
    [userId]
  );

  const counts = rows[0] || {};
  const trees = await db.query(
    'select name from trees where owner_id = $1 order by created_at',
    [userId]
  );

  // Комментарии к профилям (миграция 033): свои и чужие к моему профилю уходят каскадом. Пока миграция не
  // применена, таблицы нет — окно удаления не должно ломаться.
  let profileComments = 0;
  try {
    const c = await db.query(
      'select count(*)::int as n from profile_comments where deleted_at is null and (author_id = $1 or profile_user_id = $1)',
      [userId]
    );
    profileComments = Number(c.rows[0].n || 0);
  } catch (error) {
    if (error.code !== '42P01') throw error;
  }

  // Запросы на присоединение (миграция 034): мои запросы и запросы к моим деревьям, всех статусов, уходят каскадом.
  // Один count с OR считает строку один раз. Пока миграция не применена, таблицы нет — окно не ломается.
  let joinRequests = 0;
  try {
    const j = await db.query(
      `select count(*)::int as n from tree_join_requests r
        where r.user_id = $1 or exists (select 1 from trees t where t.id = r.tree_id and t.owner_id = $1)`,
      [userId]
    );
    joinRequests = Number(j.rows[0].n || 0);
  } catch (error) {
    if (error.code !== '42P01') throw error;
  }

  return {
    trees: Number(counts.trees || 0),
    persons: Number(counts.persons || 0),
    documents: Number(counts.documents || 0),
    dnaProfiles: Number(counts.dna_profiles || 0),
    profileComments,
    joinRequests,
    // Скольким людям открыты его деревья: они потеряют доступ.
    sharedWith: Number(counts.shared_with || 0),
    treeNames: trees.rows.map(r => r.name)
  };
}

/**
 * Полное стирание. Возвращает сводку о том, что удалено.
 * Вызывать только после проверки пароля.
 */
export async function deleteAccount(db, userId) {
  // Пути к файлам собираются до удаления: после каскада записей не будет.
  const files = await db.query(
    `select d.storage_path
       from documents d
       join trees t on t.id = d.tree_id
      where t.owner_id = $1 and d.storage_path is not null`,
    [userId]
  );
  const profiles = await db.query(
    `select p.genotype_path
       from dna_profiles p
       join trees t on t.id = p.tree_id
      where t.owner_id = $1 and p.genotype_path is not null`,
    [userId]
  );

  const preview = await getDeletionPreview(db, userId);

  // Все ссылки на users объявлены с каскадом (миграция 005), поэтому одно
  // удаление пользователя уносит древа со всем содержимым, выданные доступы,
  // сообщения и записи журнала.
  const { rowCount } = await db.query('delete from users where id = $1', [userId]);
  if (!rowCount) return null;

  // Файлы стираются последними: если удаление в базе не прошло, они целы.
  let filesRemoved = 0;
  for (const row of files.rows) {
    if (!row.storage_path) continue;
    try { await fs.rm(row.storage_path, { force: true }); filesRemoved++; }
    catch (error) { console.error('Не удалось удалить файл документа:', row.storage_path, error.message); }
  }
  for (const row of profiles.rows) {
    if (!row.genotype_path) continue;
    try { filesRemoved += await removeDnaDerivedFiles(row.genotype_path); }
    catch (error) { console.error('Не удалось удалить кэш ДНК:', row.genotype_path, error.message); }
  }
  return {
    trees: preview.trees,
    persons: preview.persons,
    documents: preview.documents,
    dnaProfiles: preview.dnaProfiles,
    filesRemoved: filesRemoved
  };
}

