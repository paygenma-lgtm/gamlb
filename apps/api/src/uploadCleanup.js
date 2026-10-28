// Стирание файлов пользователя с диска после удаления записей в базе.
//
// Порядок всегда один: пути собираются до удаления строк, строки удаляются,
// и только после успешного удаления вызывается removeStoredFiles. Если запись
// в базе не удалилась, файлы остаются на месте.
import path from 'node:path';
import fs from 'node:fs/promises';

// Каталог загрузок так же, как у остальных модулей API.
export function defaultUploadDir() {
  return path.resolve(process.env.UPLOAD_DIR || './data/uploads');
}

// Кэш генотипа строится в корне каталога загрузок (dnaQueue.js): имя задаёт id профиля.
export function genotypeCachePath(uploadDir, profileId) {
  return path.resolve(uploadDir, `geno-${profileId}.bin`);
}

// В users.avatar_file хранится только имя файла; всё, что похоже на путь, отбрасывается.
export function avatarFilePath(uploadDir, avatarFile) {
  if (typeof avatarFile !== 'string' || !avatarFile || path.basename(avatarFile) !== avatarFile) return null;
  return path.resolve(uploadDir, avatarFile);
}

function insideRoot(root, target) {
  const rel = path.relative(root, target);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// Стирает файлы, лежащие внутри каталога загрузок. Пустые значения, пути вне
// каталога и каталоги пропускаются; ошибка одного файла не отменяет остальные.
// Возвращает число фактически стёртых файлов (отсутствующий файл не считается).
export async function removeStoredFiles(paths, uploadDir) {
  const root = path.resolve(uploadDir);
  const targets = new Set();
  for (const value of paths) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const target = path.resolve(value);
    if (!insideRoot(root, target)) {
      console.error('Файл вне каталога загрузок не удалён:', target);
      continue;
    }
    targets.add(target);
  }
  let removed = 0;
  for (const target of targets) {
    try {
      const stat = await fs.lstat(target).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
      if (!stat) continue;
      await fs.rm(target, { force: true });
      removed++;
    } catch (error) {
      console.error('Не удалось удалить файл:', target, error.message);
    }
  }
  return removed;
}
