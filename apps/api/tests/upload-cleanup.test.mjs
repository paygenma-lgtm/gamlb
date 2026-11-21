// Стирание файлов пользователя с диска (удаление аккаунта и ДНК-набора).
// Работает на настоящих временных файлах, без базы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { removeStoredFiles, genotypeCachePath, avatarFilePath } from '../src/uploadCleanup.js';

async function sandbox() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-cleanup-'));
  const root = path.join(base, 'uploads');
  const evil = path.join(base, 'uploads-evil');
  await fs.mkdir(path.join(root, 'nested'), { recursive: true });
  await fs.mkdir(evil, { recursive: true });
  return { base, root, evil };
}
const exists = (p) => fs.access(p).then(() => true, () => false);

test('файлы внутри каталога загрузок стираются, счёт по фактически стёртым', async () => {
  const { base, root } = await sandbox();
  const a = path.join(root, 'a.bin');
  const b = path.join(root, 'nested', 'b.jpg');
  await fs.writeFile(a, 'a');
  await fs.writeFile(b, 'b');
  const removed = await removeStoredFiles([a, b], root);
  assert.equal(removed, 2);
  assert.equal(await exists(a), false);
  assert.equal(await exists(b), false);
  await fs.rm(base, { recursive: true, force: true });
});

test('пути вне каталога загрузок не трогаются (в том числе соседний uploads-evil и ..)', async () => {
  const { base, root, evil } = await sandbox();
  const outside = path.join(evil, 'x.bin');
  const parent = path.join(base, 'secret.txt');
  await fs.writeFile(outside, 'x');
  await fs.writeFile(parent, 's');
  const removed = await removeStoredFiles([outside, path.join(root, '..', 'secret.txt'), parent], root);
  assert.equal(removed, 0);
  assert.equal(await exists(outside), true);
  assert.equal(await exists(parent), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('null, пустая строка и undefined пропускаются без ошибки', async () => {
  const { base, root } = await sandbox();
  assert.equal(await removeStoredFiles([null, '', undefined, '   '], root), 0);
  await fs.rm(base, { recursive: true, force: true });
});

test('отсутствующий файл не считается стёртым и не мешает остальным', async () => {
  const { base, root } = await sandbox();
  const present = path.join(root, 'p.bin');
  await fs.writeFile(present, 'p');
  const removed = await removeStoredFiles([path.join(root, 'missing.bin'), present], root);
  assert.equal(removed, 1);
  assert.equal(await exists(present), false);
  await fs.rm(base, { recursive: true, force: true });
});

test('повторяющийся путь стирается и считается один раз', async () => {
  const { base, root } = await sandbox();
  const f = path.join(root, 'dup.bin');
  await fs.writeFile(f, 'd');
  assert.equal(await removeStoredFiles([f, f, f], root), 1);
  await fs.rm(base, { recursive: true, force: true });
});

test('каталог не удаляется (rm без recursive), остальные файлы стираются', async () => {
  const { base, root } = await sandbox();
  const dir = path.join(root, 'nested');
  const f = path.join(root, 'f.bin');
  await fs.writeFile(f, 'f');
  const originalError = console.error;
  console.error = () => {};
  try {
    const removed = await removeStoredFiles([dir, f], root);
    assert.equal(removed, 1);
  } finally {
    console.error = originalError;
  }
  assert.equal(await exists(dir), true);
  assert.equal(await exists(f), false);
  await fs.rm(base, { recursive: true, force: true });
});

test('кэш генотипа лежит в корне загрузок и называется по id профиля', () => {
  const root = path.resolve('/srv/uploads');
  assert.equal(genotypeCachePath(root, 'abc-1'), path.join(root, 'geno-abc-1.bin'));
});

test('имя аватара: только простое имя файла, иначе путь не строится', () => {
  const root = path.resolve('/srv/uploads');
  assert.equal(avatarFilePath(root, 'ava-1.webp'), path.join(root, 'ava-1.webp'));
  assert.equal(avatarFilePath(root, '../x.webp'), null);
  assert.equal(avatarFilePath(root, '/etc/passwd'), null);
  assert.equal(avatarFilePath(root, null), null);
  assert.equal(avatarFilePath(root, ''), null);
});
