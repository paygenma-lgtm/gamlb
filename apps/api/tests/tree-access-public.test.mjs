// grantTreeAccess: единственная вставка в tree_access. Без базы: подменный клиент.
// Запуск: node --test apps/api/tests/tree-access-public.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const { grantTreeAccess } = await import('../src/treeAccessPublic.js');

test('grantTreeAccess: одна вставка с on conflict do nothing и параметрами по порядку', async () => {
  const calls = [];
  await grantTreeAccess({ query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } },
    { treeId: 'T', userId: 'U', grantedBy: 'G' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /^insert into tree_access\(tree_id,user_id,granted_by\) values\(\$1,\$2,\$3\) on conflict \(tree_id,user_id\) do nothing$/);
  assert.deepEqual(calls[0].params, ['T', 'U', 'G']);
});

test('grantTreeAccess: ошибка базы не глотается', async () => {
  await assert.rejects(grantTreeAccess({ query: async () => { throw new Error('db down'); } }, { treeId: 'T', userId: 'U', grantedBy: 'G' }), /db down/);
});

test('вне treeAccessPublic.js нет insert into tree_access', () => {
  const dir = new URL('../src/', import.meta.url);
  const offenders = readdirSync(dir).filter((f) => /\.[cm]?js$/.test(f) && f !== 'treeAccessPublic.js')
    .filter((f) => /insert\s+into\s+(public\.)?tree_access/i.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(offenders, []);
});
