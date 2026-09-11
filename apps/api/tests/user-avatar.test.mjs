// Тесты фотографии профиля учётной записи.
//
// Проверяется правило видимости и то, что загрузка не обходит ограничения.
// База данных не нужна: правило видимости — чистая функция, а маршруты
// проверяются на маленьком приложении с подставным пользователем.
//
// Запуск: node --test apps/api/tests/user-avatar.test.mjs

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-value-at-least-32-chars-long';
process.env.UPLOAD_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-avatars-'));

const { canViewAvatar, AVATAR_VISIBILITIES, avatarVisibilitySchema } = await import('../src/user-avatar.js');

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
  const app = express();
  const router = (await import('../src/user-avatar.js')).default;
  app.use((req, _res, next) => { req.user = { id: OWNER, avatarFile: null }; next(); });
  app.use('/api', router);
  app.use((error, _req, res, _next) => {
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'FILE_TOO_LARGE' });
    if (error.message === 'UNSUPPORTED_FILE_TYPE') return res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
    res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  });

  const baseUrl = await new Promise(resolve => {
    const server = app.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref();
  });

  const send = async (blob, name) => {
    const form = new FormData();
    form.append('file', blob, name);
    const res = await fetch(baseUrl + '/api/auth/avatar', { method: 'POST', body: form });
    return [res.status, await res.json().catch(() => ({}))];
  };

  const [pdfStatus, pdfBody] = await send(new Blob(['%PDF'], { type: 'application/pdf' }), 'x.pdf');
  assert.equal(pdfStatus, 400);
  assert.equal(pdfBody.error, 'UNSUPPORTED_FILE_TYPE');

  const big = new Blob([new Uint8Array(6 * 1024 * 1024)], { type: 'image/png' });
  const [bigStatus, bigBody] = await send(big, 'big.png');
  assert.equal(bigStatus, 400);
  assert.equal(bigBody.error, 'FILE_TOO_LARGE');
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
