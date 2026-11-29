// Фотография профиля учётной записи.
//
// Отдельный модуль, а не часть genealogy.js: тот работает с документами внутри
// дерева и требует прав на дерево. Аватар принадлежит учётной записи и с
// деревьями не связан.
//
// Видимость трёхпозиционная и проверяется при выдаче картинки, а не при отдаче
// ссылки: даже если адрес попадёт в чужие руки, изображение не откроется.
//   everyone — видят все вошедшие;
//   only_me  — видит только владелец, остальным остаются инициалы;
//   nobody   — не показывается никому, включая владельца, пока не включат.
//
// Картинка Google-профиля как аватар не используется: человек загружает фото
// сам и сам управляет его видимостью.

import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { getDb } from './db.js';
import { findUserById, updateUser, publicUser } from './store.js';
import { memberPhotoAllowed } from './avatarAccess.js';

const router = Router();

const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');
await fs.mkdir(uploadDir, { recursive: true });

export const AVATAR_VISIBILITIES = Object.freeze(['everyone', 'only_me', 'nobody']);
export const avatarVisibilitySchema = z.enum(['everyone', 'only_me', 'nobody']);

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function isAllowedAvatarType(mimetype) {
  return ALLOWED_AVATAR_TYPES.has(mimetype);
}

export function isAllowedAvatarSize(size) {
  return Number.isFinite(size) && size <= AVATAR_MAX_BYTES;
}

const avatarUpload = multer({
  dest: uploadDir,
  limits: { fileSize: AVATAR_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (isAllowedAvatarType(file.mimetype)) return cb(null, true);
    cb(new Error('UNSUPPORTED_FILE_TYPE'));
  }
});

/**
 * Может ли зритель увидеть фотографию владельца.
 * Чистая функция: её же использует тест.
 * @param {{id: string, avatarVisibility?: string, avatarFile?: string|null}} owner
 * @param {string} viewerId
 * @returns {boolean}
 */
export function canViewAvatar(owner, viewerId) {
  if (!owner || !owner.avatarFile) return false;
  const visibility = owner.avatarVisibility || 'everyone';
  if (visibility === 'nobody') return false;
  if (visibility === 'only_me') return owner.id === viewerId;
  return true;
}

/** Адрес выдачи. Метка времени добавляется, чтобы браузер не показывал старое фото. */
function avatarUrl(userId) {
  return '/api/auth/avatar/' + userId + '?v=' + Date.now();
}

async function removeStoredAvatar(user) {
  if (!user || !user.avatarFile) return;
  await fs.rm(path.resolve(uploadDir, user.avatarFile), { force: true }).catch(() => {});
}

// Загрузка. Заголовок X-CSRF-Token обязателен наравне с остальными изменяющими
// запросами: исключений для multipart в проекте нет.
router.post('/auth/avatar', avatarUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
    const previous = req.user;
    const fileName = path.basename(req.file.path);
    const updated = await updateUser(req.user.id, {
      avatarFile: fileName,
      avatar: avatarUrl(req.user.id)
    });
    await removeStoredAvatar(previous);
    res.status(201).json({ user: publicUser(updated) });
  } catch (error) {
    if (req.file) await fs.rm(req.file.path, { force: true }).catch(() => {});
    next(error);
  }
});

router.delete('/auth/avatar', async (req, res, next) => {
  try {
    const updated = await updateUser(req.user.id, { avatarFile: null, avatar: null });
    await removeStoredAvatar(req.user);
    res.json({ user: publicUser(updated) });
  } catch (error) {
    next(error);
  }
});

// Выдача картинки. Здесь и проверяется видимость.
router.get('/auth/avatar/:userId', async (req, res, next) => {
  try {
    const owner = req.params.userId === req.user.id
      ? req.user
      : await findUserById(req.params.userId);
    if (!canViewAvatar(owner, req.user.id)) return res.status(404).json({ error: 'AVATAR_NOT_FOUND' });
    // Чужое фото не-семье — только при открытом имени (миграция 033).
    if (owner.id !== req.user.id && !(await memberPhotoAllowed(req.user.id, owner.id))) {
      return res.status(404).json({ error: 'AVATAR_NOT_FOUND' });
    }

    const filePath = path.resolve(uploadDir, owner.avatarFile);
    // Защита от выхода за пределы каталога, если в поле окажется чужое значение.
    if (!filePath.startsWith(uploadDir + path.sep)) return res.status(404).json({ error: 'AVATAR_NOT_FOUND' });

    await fs.access(filePath).catch(() => { throw Object.assign(new Error('AVATAR_FILE_MISSING'), { status: 404 }); });
    // 60 секунд: после закрытия профиля или смены фото чужой зритель перестаёт видеть картинку не позже чем
    // через минуту (адрес чужого фото не содержит метки версии).
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.sendFile(filePath);
  } catch (error) {
    if (error.status === 404) return res.status(404).json({ error: 'AVATAR_NOT_FOUND' });
    next(error);
  }
});

// Настройка видимости живёт рядом с самим аватаром, а не в общем профиле:
// так правило проверки и правило записи лежат в одном файле.
router.patch('/auth/avatar/visibility', async (req, res, next) => {
  try {
    const { visibility } = z.object({ visibility: avatarVisibilitySchema }).parse(req.body);
    const updated = await updateUser(req.user.id, { avatarVisibility: visibility });
    res.json({ user: publicUser(updated) });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    next(error);
  }
});

export default router;
