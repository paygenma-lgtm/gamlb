// Удаление аккаунта пользователя.
//
// Действие необратимое, поэтому разделено на два шага: сначала показываем,
// что именно будет стёрто, и только по отдельному запросу с паролем удаляем.
//
// Каскады в базе снимают деревья, персон, события, связи и ДНК, но файлы
// документов лежат на диске и каскадом не удаляются. Поэтому список путей
// собирается до удаления записей, а сами файлы стираются после — если
// удаление в базе не прошло, файлы остаются на месте.

import {
  defaultUploadDir,
  genotypeCachePath,
  avatarFilePath,
  removeStoredFiles
} from './uploadCleanup.js';
import { removeDnaDerivedFiles } from './dnaFileCleanup.js';

// Все файлы пользователя на диске: документы деревьев (с миниатюрами), кэш
// генотипа ДНК, аватар и вложения форума. Вложения собираются и из чужих
// сообщений в его темах: каскад удаляет эти записи вместе с темой.
async function collectAccountFiles(db, userId, uploadDir) {
  const paths = [];
  const documents = await db.query(
    `select d.storage_path, d.thumbnail_path
       from documents d
       join trees t on t.id = d.tree_id
      where t.owner_id = $1`,
    [userId]
  );
  for (const row of documents.rows) paths.push(row.storage_path, row.thumbnail_path);

  const profiles = await db.query(
    `select dp.id, dp.genotype_path
       from dna_profiles dp
       join trees t on t.id = dp.tree_id
      where t.owner_id = $1`,
    [userId]
  );
  const genotypePaths = [];
  for (const row of profiles.rows) {
    paths.push(genotypeCachePath(uploadDir, row.id));
    if (row.genotype_path) genotypePaths.push(row.genotype_path);
  }

  const avatar = await db.query('select avatar_file from users where id = $1', [userId]);
  paths.push(avatarFilePath(uploadDir, avatar.rows[0]?.avatar_file));

  const attachments = await db.query(
    `select fa.storage_path, fa.thumbnail_path
       from forum_attachments fa
       join forum_posts fp on fp.id = fa.post_id
       join forum_topics ft on ft.id = fp.topic_id
      where fa.uploaded_by = $1 or fp.author_id = $1 or ft.created_by = $1`,
    [userId]
  );
  for (const row of attachments.rows) paths.push(row.storage_path, row.thumbnail_path);
  return { paths, genotypePaths };
}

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
export async function deleteAccount(db, userId, { uploadDir = defaultUploadDir() } = {}) {
  // Пути к файлам собираются до удаления: после каскада записей не будет.
  const { paths, genotypePaths } = await collectAccountFiles(db, userId, uploadDir);

  const preview = await getDeletionPreview(db, userId);

  // Все ссылки на users объявлены с каскадом (миграция 005), поэтому одно
  // удаление пользователя уносит древа со всем содержимым, выданные доступы,
  // сообщения и записи журнала.
  const { rowCount } = await db.query('delete from users where id = $1', [userId]);
  if (!rowCount) return null;

  // Файлы стираются последними: если удаление в базе не прошло, они целы.
  // Отсутствующий или недоступный файл не отменяет удаление аккаунта: запись
  // о нём уже стёрта, возвращать её некуда.
  let filesRemoved = await removeStoredFiles(paths, uploadDir);
  // Защищённые файлы генотипа и карантин .invalid-*.enc стираются помощником переноса ДНК (D69).
  for (const genotypePath of genotypePaths) {
    try { filesRemoved += await removeDnaDerivedFiles(genotypePath); }
    catch (error) { console.error('Не удалось удалить кэш ДНК:', genotypePath, error.message); }
  }

  return {
    trees: preview.trees,
    persons: preview.persons,
    documents: preview.documents,
    dnaProfiles: preview.dnaProfiles,
    filesRemoved: filesRemoved
  };
}

