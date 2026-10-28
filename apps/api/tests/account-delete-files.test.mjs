// deleteAccount: вместе с записями стираются все файлы пользователя, а не только
// оригиналы документов. Подставная база и настоящие временные файлы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { deleteAccount } from '../src/account.js';

const USER = '11111111-1111-4111-8111-111111111111';
const exists = (p) => fs.access(p).then(() => true, () => false);

async function makeFiles() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-acc-'));
  const root = path.join(base, 'uploads');
  await fs.mkdir(path.join(root, 'forum'), { recursive: true });
  const f = {
    doc1: path.join(root, 'doc1'), thumb1: path.join(root, 'doc1-thumb.webp'),
    doc2: path.join(root, 'doc2'),
    geno: path.join(root, 'geno-prof-1.bin'),
    avatar: path.join(root, 'ava-1.webp'),
    forum1: path.join(root, 'forum', 'f1'), forumThumb1: path.join(root, 'forum', 'f1-thumb.webp'),
    forum2: path.join(root, 'forum', 'f2'),
    foreign: path.join(root, 'foreign-user-file.bin'),
    outside: path.join(base, 'outside.bin')
  };
  for (const p of Object.values(f)) await fs.writeFile(p, 'x');
  return { base, root, f };
}

function fakeDb(f, { deletedRows = 1, onDelete } = {}) {
  return {
    async query(sql) {
      if (/delete from users/.test(sql)) {
        if (onDelete) await onDelete();
        return { rowCount: deletedRows, rows: [] };
      }
      if (/from documents d/.test(sql) && /storage_path/.test(sql))
        return { rows: [
          { storage_path: f.doc1, thumbnail_path: f.thumb1 },
          { storage_path: f.doc2, thumbnail_path: null },
          { storage_path: f.outside, thumbnail_path: null }
        ] };
      if (/from dna_profiles/.test(sql) && /genotype_path/.test(sql))
        return { rows: [{ id: 'prof-1', genotype_path: null }] };
      if (/avatar_file/.test(sql)) return { rows: [{ avatar_file: 'ava-1.webp' }] };
      if (/from forum_attachments/.test(sql))
        return { rows: [
          { storage_path: f.forum1, thumbnail_path: f.forumThumb1 },
          { storage_path: f.forum2, thumbnail_path: null }
        ] };
      return { rows: [{ trees: 1, persons: 2, documents: 3, dna_profiles: 1, shared_with: 0 }] };
    }
  };
}

test('аккаунт: стираются документы, миниатюры, кэш ДНК, аватар и вложения форума', async () => {
  const { base, root, f } = await makeFiles();
  const result = await deleteAccount(fakeDb(f), USER, { uploadDir: root });
  // doc1, thumb1, doc2, geno, avatar, forum1, forumThumb1, forum2 = 8
  assert.equal(result.filesRemoved, 8);
  for (const key of ['doc1', 'thumb1', 'doc2', 'geno', 'avatar', 'forum1', 'forumThumb1', 'forum2'])
    assert.equal(await exists(f[key]), false, key);
  await fs.rm(base, { recursive: true, force: true });
});

test('аккаунт: чужие файлы и пути вне каталога загрузок остаются', async () => {
  const { base, root, f } = await makeFiles();
  await deleteAccount(fakeDb(f), USER, { uploadDir: root });
  assert.equal(await exists(f.foreign), true);
  assert.equal(await exists(f.outside), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('аккаунт: файлы целы до удаления записи и остаются, если запись не удалилась', async () => {
  const { base, root, f } = await makeFiles();
  let presentAtDelete = null;
  const db = fakeDb(f, { onDelete: async () => { presentAtDelete = await exists(f.doc1); } });
  await deleteAccount(db, USER, { uploadDir: root });
  assert.equal(presentAtDelete, true, 'файл стёрт до удаления записи в БД');

  const second = await makeFiles();
  const result = await deleteAccount(fakeDb(second.f, { deletedRows: 0 }), USER, { uploadDir: second.root });
  assert.equal(result, null);
  assert.equal(await exists(second.f.doc1), true);
  assert.equal(await exists(second.f.avatar), true);
  await fs.rm(base, { recursive: true, force: true });
  await fs.rm(second.base, { recursive: true, force: true });
});
