import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

async function source(path) {
  return readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
}

test('canvas uses graph window while app keeps full-data mode for non-canvas screens', async () => {
  const app = await source('../src/app/App.tsx');
  const canvas = await source('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
  const hook = await source('../src/widgets/tree-canvas/model/useFamilyTree.ts');
  const peopleApi = await source('../src/entities/person/api/personApi.ts');
  const relationshipApi = await source('../src/entities/relationship/api/relationshipApi.ts');

  assert.match(app, /windowed:\s*view\s*===\s*'canvas'/);
  assert.match(canvas, /windowed:\s*true/);
  assert.match(hook, /fetchTreeGraphWindow/);
  assert.match(peopleApi, /\/trees\/\$\{treeId\}\/people/);
  assert.match(relationshipApi, /\/trees\/\$\{treeId\}\/relationships/);
});
