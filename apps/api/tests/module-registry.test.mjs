import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

test('module registry is explicit and covers existing menu modules', async () => {
  const server = await fs.readFile(fileURLToPath(new URL('../src/server.js', import.meta.url)), 'utf8');
  const registry = await fs.readFile(fileURLToPath(new URL('../src/moduleRegistry.js', import.meta.url)), 'utf8');

  assert.match(server, /\/api\/modules/);
  for (const id of ['main', 'tree', 'dna', 'search', 'reference']) {
    assert.match(registry, new RegExp(`id: '${id}'`));
  }
  assert.doesNotMatch(registry, /readdir|glob|auto.?detect/i);
});

test('visible React Flow virtualization is wired', async () => {
  const canvas = await fs.readFile(fileURLToPath(new URL('../../web-tree/src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url)), 'utf8');
  assert.match(canvas, /onlyRenderVisibleElements/);
});

const readRepo = async (relativePath) => (await fs.readFile(new URL('../../../' + relativePath, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const ownership = async () => JSON.parse(await readRepo('ownership.json'));

async function migrationTables() {
  const dir = new URL('../data/migrations/', import.meta.url);
  const tables = new Set();
  // Исходные таблицы заданы в schema.sql, дальше — миграции по порядку.
  const files = ['../schema.sql', ...(await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort()];
  for (const file of files) {
    const sql = (await fs.readFile(new URL(file, dir), 'utf8')).replace(/--.*$/gm, '');
    // create называет одну таблицу, drop — список через запятую, в том числе на нескольких строках.
    for (const m of sql.matchAll(/\b(create|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?([^(;]+)/gi)) {
      const create = m[1].toLowerCase() === 'create';
      for (const part of create ? [m[2]] : m[2].split(',')) {
        const name = /^\s*(?:public\.)?"?([a-z_][a-z0-9_]*)/i.exec(part)?.[1].toLowerCase();
        if (name) { if (create) tables.add(name); else tables.delete(name); }
      }
    }
  }
  return tables;
}

test('каждый владелец из реестра модулей есть в карте владения', async () => {
  const { MODULE_REGISTRY } = await import('../src/moduleRegistry.js');
  const { modules } = await ownership();
  assert.deepEqual(MODULE_REGISTRY.flatMap((m) => m.owner).filter((owner) => !modules.includes(owner)), []);
});

test('каждая таблица миграций есть в карте владения, и у неё объявленный модуль', async () => {
  const { modules, tables } = await ownership();
  const found = await migrationTables();
  assert.ok(found.size > 40, `разбор миграций нашёл только ${found.size} таблиц`);
  assert.deepEqual([...found].filter((table) => !tables[table]).sort(), []);
  assert.deepEqual(Object.entries(tables).filter(([, t]) => !modules.includes(t.owner)).map(([name]) => name), []);
});

test('карта владения называет все выдачи treePublic.js и всех его потребителей', async () => {
  const { cross_module_interfaces: interfaces } = await ownership();
  const source = await readRepo('apps/api/src/treePublic.js');
  const exported = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(interfaces.tree.exports.map((e) => e.split('(')[0]).sort(), exported);
  const src = new URL('../src/', import.meta.url);
  const consumers = [];
  for (const entry of await fs.readdir(src, { recursive: true })) {
    const file = entry.split(path.sep).join('/');
    if (file.endsWith('.js') && /from '(?:\.{1,2}\/)+treePublic\.js'/.test(await fs.readFile(new URL(file, src), 'utf8'))) consumers.push(file);
  }
  assert.deepEqual([...interfaces.tree.consumers].sort(), consumers.sort());
});
