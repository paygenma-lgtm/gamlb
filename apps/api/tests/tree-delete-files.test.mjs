// Удаление дерева: вместе с записями стираются файлы документов (с миниатюрами) и
// кэши генотипа ДНК его профилей. Подставная транзакция и настоящие временные файлы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { deleteTreeWithFiles } from '../src/treeDelete.js';

const exists = (p) => fs.access(p).then(() => true, () => false);

async function setup() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-tree-'));
  const root = path.join(base, 'uploads');
  await fs.mkdir(root, { recursive: true });
  const f = {
    doc1: path.join(root, 'doc1'), thumb1: path.join(root, 'doc1-thumb.webp'),
    doc2: path.join(root, 'doc2'), thumb2: path.join(root, 'doc2-thumb.webp'),
    doc3: path.join(root, 'doc3'),
    geno1: path.join(root, 'geno-prof-1.bin'),
    // geno-prof-2.bin намеренно не создан: кэш не строился
    other: path.join(root, 'other-tree-doc'),
    outside: path.join(base, 'outside.bin')
  };
  for (const p of Object.values(f)) await fs.writeFile(p, 'x');
  return { base, root, f };
}

// Транзакция отвечает по тексту запроса; onDelete вызывается в момент удаления дерева.
function makeTx(f, { owned = true, deletedRows = 1, onDelete, calls = [] } = {}) {
  return async (callback) => callback({
    async query(sql, params) {
      calls.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      if (/from trees/.test(sql) && /for update/.test(sql)) return { rows: owned ? [{ id: params[0] }] : [] };
      if (/from documents/.test(sql)) return { rows: [
        { storage_path: f.doc1, thumbnail_path: f.thumb1 },
        { storage_path: f.doc2, thumbnail_path: f.thumb2 },
        { storage_path: f.doc3, thumbnail_path: null },
        { storage_path: f.outside, thumbnail_path: null }
      ] };
      if (/from dna_profiles/.test(sql)) return { rows: [
        { id: 'prof-1', genotype_path: null },
        { id: 'prof-2', genotype_path: null }
      ] };
      if (/delete from trees/.test(sql)) {
        if (onDelete) await onDelete();
        return { rowCount: deletedRows };
      }
      throw new Error('unexpected sql: ' + sql);
    }
  });
}

test('дерево: стираются документы, миниатюры и кэш генотипа построенного профиля', async () => {
  const { base, root, f } = await setup();
  const result = await deleteTreeWithFiles(makeTx(f), { treeId: 't1', ownerId: 'u1', uploadDir: root });
  // doc1, thumb1, doc2, thumb2, doc3, geno-prof-1 = 6 (кэша prof-2 нет, файл вне каталога пропущен)
  assert.deepEqual(result, { filesRemoved: 6 });
  for (const key of ['doc1', 'thumb1', 'doc2', 'thumb2', 'doc3', 'geno1'])
    assert.equal(await exists(f[key]), false, key);
  await fs.rm(base, { recursive: true, force: true });
});

test('дерево: чужие файлы и пути вне каталога загрузок остаются', async () => {
  const { base, root, f } = await setup();
  await deleteTreeWithFiles(makeTx(f), { treeId: 't1', ownerId: 'u1', uploadDir: root });
  assert.equal(await exists(f.other), true);
  assert.equal(await exists(f.outside), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('дерево: файлы целы до удаления записи; порядок — блокировка, сбор путей, удаление', async () => {
  const { base, root, f } = await setup();
  const calls = [];
  let presentAtDelete = null;
  const tx = makeTx(f, { calls, onDelete: async () => { presentAtDelete = await exists(f.doc1); } });
  await deleteTreeWithFiles(tx, { treeId: 't1', ownerId: 'u1', uploadDir: root });
  assert.equal(presentAtDelete, true, 'файл стёрт до удаления записи');
  assert.deepEqual(calls, ['select id from', 'select d.storage_path, d.thumbnail_path', 'select dp.id, dp.genotype_path', 'delete from trees']);
  await fs.rm(base, { recursive: true, force: true });
});

test('чужое или несуществующее дерево: null, файлы не трогаются', async () => {
  const { base, root, f } = await setup();
  const result = await deleteTreeWithFiles(makeTx(f, { owned: false }), { treeId: 't1', ownerId: 'u2', uploadDir: root });
  assert.equal(result, null);
  assert.equal(await exists(f.doc1), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('запись не удалилась: null, файлы остаются', async () => {
  const { base, root, f } = await setup();
  const result = await deleteTreeWithFiles(makeTx(f, { deletedRows: 0 }), { treeId: 't1', ownerId: 'u1', uploadDir: root });
  assert.equal(result, null);
  assert.equal(await exists(f.doc1), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('ошибка транзакции пробрасывается, файлы остаются', async () => {
  const { base, root, f } = await setup();
  const tx = async () => { throw new Error('db down'); };
  await assert.rejects(deleteTreeWithFiles(tx, { treeId: 't1', ownerId: 'u1', uploadDir: root }), /db down/);
  assert.equal(await exists(f.doc1), true);
  await fs.rm(base, { recursive: true, force: true });
});

test('маршрут DELETE /trees/:treeId использует deleteTreeWithFiles в транзакции и отвечает 404 для чужого', async () => {
  const { fileURLToPath } = await import('node:url');
  const source = await fs.readFile(fileURLToPath(new URL('../src/genealogy.js', import.meta.url)), 'utf8');
  const route = source.slice(source.indexOf("router.delete('/trees/:treeId',"), source.indexOf("router.patch('/trees/:treeId',"));
  assert.match(route, /deleteTreeWithFiles\(withTransaction,/);
  assert.match(route, /TREE_NOT_FOUND/);
  assert.ok(!/delete from trees/.test(route), 'прямое удаление дерева осталось в маршруте');
});
