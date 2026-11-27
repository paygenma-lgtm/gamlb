import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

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
