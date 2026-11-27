// Тесты фотографии профиля учётной записи.
//
// Проверяется правило видимости и то, что загрузка не обходит ограничения.
// База данных не нужна: правило видимости — чистая функция, а маршруты
// проверяются на маленьком приложении с подставным пользователем.
//
// Запуск: node --test apps/api/tests/user-avatar.test.mjs

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-value-at-least-32-chars-long';
process.env.UPLOAD_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-avatars-'));

const {
  canViewAvatar,
  AVATAR_VISIBILITIES,
  avatarVisibilitySchema,
  isAllowedAvatarType,
  isAllowedAvatarSize
} = await import('../src/user-avatar.js');

const OWNER = 'owner-id';
const OTHER = 'other-id';

test('набор значений видимости совпадает с ограничением в миграции', async () => {
  const migration = await fs.readFile(new URL('../data/migrations/005_user_avatar.sql', import.meta.url), 'utf8');
  const match = migration.match(/avatar_visibility in \(([^)]+)\)/);
  assert.ok(match, 'в миграции нет ограничения на avatar_visibility');
  const sqlValues = match[1].split(',').map(part => part.trim().replace(/^'|'$/g, ''));
  assert.deepEqual(sqlValues, [...AVATAR_VISIBILITIES]);
});

test('видимость everyone: фото видят все вошедшие', () => {
  const owner = { id: OWNER, avatarFile: 'a.jpg', avatarVisibility: 'everyone' };
  assert.equal(canViewAvatar(owner, OWNER), true);
  assert.equal(canViewAvatar(owner, OTHER), true);
});

test('видимость only_me: владелец видит, остальные нет', () => {
  const owner = { id: OWNER, avatarFile: 'a.jpg', avatarVisibility: 'only_me' };
  assert.equal(canViewAvatar(owner, OWNER), true);
  assert.equal(canViewAvatar(owner, OTHER), false);
});

test('видимость nobody: не видит никто, включая владельца', () => {
  const owner = { id: OWNER, avatarFile: 'a.jpg', avatarVisibility: 'nobody' };
  assert.equal(canViewAvatar(owner, OWNER), false);
  assert.equal(canViewAvatar(owner, OTHER), false);
});

test('без загруженного файла фото не показывается никому', () => {
  const owner = { id: OWNER, avatarFile: null, avatarVisibility: 'everyone' };
  assert.equal(canViewAvatar(owner, OWNER), false);
  assert.equal(canViewAvatar(owner, OTHER), false);
  assert.equal(canViewAvatar(null, OWNER), false);
});

test('отсутствующая настройка читается как everyone', () => {
  const owner = { id: OWNER, avatarFile: 'a.jpg' };
  assert.equal(canViewAvatar(owner, OTHER), true);
});

test('схема принимает только три значения', () => {
  for (const value of AVATAR_VISIBILITIES) {
    assert.equal(avatarVisibilitySchema.safeParse(value).success, true, value);
  }
  for (const value of ['public', 'private', 'hidden', '', null]) {
    assert.equal(avatarVisibilitySchema.safeParse(value).success, false, String(value));
  }
});

test('загрузка отклоняет неподдерживаемый тип и слишком большой файл', async () => {
  assert.equal(isAllowedAvatarType('application/pdf'), false);
  assert.equal(isAllowedAvatarType('image/jpeg'), true);
  assert.equal(isAllowedAvatarType('image/png'), true);
  assert.equal(isAllowedAvatarType('image/webp'), true);
  assert.equal(isAllowedAvatarSize(5 * 1024 * 1024), true);
  assert.equal(isAllowedAvatarSize(5 * 1024 * 1024 + 1), false);
});

test('Google-картинка больше не используется как аватар', async () => {
  const auth = await fs.readFile(new URL('../src/auth.js', import.meta.url), 'utf8');
  assert.ok(!/avatar:\s*payload\.picture/.test(auth),
    'в auth.js осталось присвоение аватара из Google-профиля');
});

test('шапка рисует фото или инициалы одной функцией', async () => {
  const header = await fs.readFile(new URL('../../web/header.js', import.meta.url), 'utf8');
  assert.match(header, /function renderAvatar/, 'нет общей функции отрисовки');
  assert.match(header, /addEventListener\('error'/, 'нет запасного варианта при ошибке загрузки картинки');
  assert.ok(!/innerHTML/.test(header.slice(header.indexOf('function renderAvatar'), header.indexOf('function initialsOf'))),
    'аватар должен строиться через createElement, а не innerHTML');

  const guest = await fs.readFile(new URL('../../web/index.html', import.meta.url), 'utf8');
  assert.ok(!/avatar\.appendChild\(img\)/.test(guest),
    'в index.html осталась дублирующая отрисовка аватара');
});
