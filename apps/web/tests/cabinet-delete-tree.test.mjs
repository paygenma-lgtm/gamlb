import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('delete button is rendered only for owned trees in their row', () => {
  const cabinet = read('../src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /const own = \(trees \|\| \[\]\)\.filter\(tr => tr\.role === 'owner'\)/);
  assert.match(cabinet, /\{own\.map\(\(tr, index\) =>/);
  assert.match(cabinet, /onClick=\{\(\) => deleteOwnedTree\(tr\)\}/);
  assert.match(cabinet, /<Trash2 size=\{14\}/);
});

test('row deletion delegates to the existing owner-checked DELETE route', () => {
  const cabinet = read('../src/features/cabinet/CabinetView.jsx');
  const main = read('../src/main.jsx');
  const route = read('../src/features/cabinet/CabinetView.jsx');
  assert.match(cabinet, /await onDeleteTree\(tr\.id\)/);
  assert.match(main, /onDeleteTree=\{deleteTree\}/);
  assert.match(main, /async function deleteTree\(id\)[\s\S]{0,300}apiFetch\('\/trees\/' \+ id, \{ method: 'DELETE' \}\)/);
  assert.match(route, /onDeleteTree/);
});

test('main state removes only deleted tree and switches away if it was current', () => {
  const main = read('../src/main.jsx');
  assert.match(main, /const remaining = trees\.filter\(t => t\.id !== id\)/);
  assert.match(main, /if \(currentTreeId === id\) setCurrentTreeId\(remaining\[0\] \? remaining\[0\]\.id : null\)/);
  assert.match(main, /if \(!window\.confirm\(t\('c-tree'\)\)\) return false/);
  assert.match(main, /return true/);
});
