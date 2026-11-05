import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRelationEdges, relationReach, relationPathTo, relationKeyFromPath, loadRelationKeys, relationKeyBetween } from '../src/treeTools.js';
import { getDb } from '../src/db.js';

// Пул создаётся лениво и к базе в этих тестах не подключается: запросы подменены.
process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:1/test';

// Дерево: дед G, его дети A и B, у A дети X и Y, у B дочь C, у C сын D; X женат на W.
//   G
//  / \
// A   B
// |\   \
// X Y   C
// |      \
// W=X     D
const ids = Object.fromEntries(['G', 'A', 'B', 'X', 'Y', 'C', 'D', 'W', 'Z'].map((n, i) => [n, `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`]));
const parent = (p, c) => ({ relation_type: 'parent', from_person_id: ids[p], to_person_id: ids[c] });
const spouse = (a, b) => ({ relation_type: 'spouse', from_person_id: ids[a], to_person_id: ids[b] });
const RELS = [parent('G', 'A'), parent('G', 'B'), parent('A', 'X'), parent('A', 'Y'), parent('B', 'C'), parent('C', 'D'), spouse('X', 'W')];
const SEX = { G: 'male', A: 'male', B: 'female', X: 'male', Y: 'female', C: 'female', D: 'male', W: 'female', Z: null };

const keyOf = (from, to) => {
  const path = relationPathTo(relationReach(buildRelationEdges(RELS), ids[from]), ids[to]);
  return path ? relationKeyFromPath(path.kinds, path.nodes.map(id => SEX[Object.keys(ids).find(k => ids[k] === id)])) : null;
};

test('поиск от одного человека даёт то же родство, что поиск до каждой цели', () => {
  assert.equal(keyOf('X', 'Y'), 'rel-sister');
  assert.equal(keyOf('X', 'A'), 'rel-father');
  assert.equal(keyOf('X', 'G'), 'rel-grandfather');
  assert.equal(keyOf('X', 'C'), 'rel-cousin');          // дочь брата отца: двоюродная сестра
  assert.equal(keyOf('X', 'D'), 'rel-cousin-nephew');   // сын двоюродной сестры
  assert.equal(keyOf('D', 'X'), 'rel-cousin-uncle');
  assert.equal(keyOf('X', 'W'), 'rel-wife');
  assert.equal(keyOf('X', 'Z'), null);                  // нет связи
});

test('очередь не квадратична: цепочка в двадцать тысяч человек обходится быстро', () => {
  const n = 20000;
  const chain = Array.from({ length: n - 1 }, (_, i) => ({ relation_type: 'parent', from_person_id: 'p' + i, to_person_id: 'p' + (i + 1) }));
  const started = Date.now();
  const prev = relationReach(buildRelationEdges(chain), 'p0');
  assert.equal(prev.size, n);
  assert.ok(Date.now() - started < 1500, 'обход слишком долгий');
});

test('loadRelationKeys: два запроса на всё дерево, а не по два на каждого человека, и те же ответы', async t => {
  let queries = 0;
  const db = getDb();
  t.mock.method(db, 'query', async (sql) => {
    queries++;
    if (sql.includes('from relationships')) return { rows: RELS };
    if (sql.includes('from persons')) return { rows: Object.keys(ids).map(k => ({ id: ids[k], sex: SEX[k] })) };
    throw new Error('Unexpected query: ' + sql);
  });
  const keyFor = await loadRelationKeys('tree', ids.X);
  const got = Object.fromEntries(Object.keys(ids).map(k => [k, keyFor(ids[k])]));
  assert.equal(queries, 2);
  assert.equal(got.X, null);
  assert.equal(got.C, 'rel-cousin');
  assert.equal(got.D, 'rel-cousin-nephew');
  assert.equal(got.Z, null);
  for (const k of ['Y', 'A', 'G', 'C', 'D', 'W', 'Z']) assert.equal(got[k], keyOf('X', k), k);
  // повторные вызовы и прочие люди не добавляют запросов
  for (let i = 0; i < 50; i++) keyFor(ids.D);
  assert.equal(queries, 2);
});

test('loadRelationKeys без исходного человека или без связей не ходит в базу за полом', async t => {
  let queries = 0;
  const db = getDb();
  t.mock.method(db, 'query', async (sql) => { queries++; return { rows: [] }; });
  assert.equal((await loadRelationKeys('tree', null))('x'), null);
  assert.equal(queries, 0);
  const keyFor = await loadRelationKeys('tree', ids.Z);
  assert.equal(keyFor(ids.A), null);
  assert.equal(queries, 1);
});

test('relationKeyBetween остаётся как раньше: тот же ответ, два запроса', async t => {
  let queries = 0;
  const db = getDb();
  t.mock.method(db, 'query', async (sql) => {
    queries++;
    if (sql.includes('from relationships')) return { rows: RELS };
    return { rows: Object.keys(ids).map(k => ({ id: ids[k], sex: SEX[k] })) };
  });
  assert.equal(await relationKeyBetween('tree', ids.X, ids.C), 'rel-cousin');
  assert.equal(queries, 2);
  assert.equal(await relationKeyBetween('tree', ids.X, ids.X), null);
});
