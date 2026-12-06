// Правильность person_closure и семей при одновременной записи связей
// (дефекты D1–D3 плана модульного монолита, миграция 045 и treeLock.js).
//
// Соседний тест family-closure-concurrency проверяет только отсутствие взаимных
// блокировок; здесь проверяются сами данные. Связь пишется так же, как в маршруте
// POST /trees/:treeId/relationships, из разных соединений.
//
// Только свои тестовые деревья, удаляются в конце. Запуск при заданном DATABASE_URL:
//   node --test --test-concurrency=1 tests/db/family-closure-consistency.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { getDb } from '../../src/db.js';
import { projectRelationship, importGedcomFamily } from '../../src/familyProjection.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';

const hasDatabase = Boolean(process.env.DATABASE_URL);

// Подключается внутри тех случаев, где нужен: проверки одного триггера
// не должны зависеть от кода приложения.
const loadTreeLock = () => import('../../src/treeLock.js');

test('одновременная запись связей: замыкание и семьи остаются верными', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, async (t) => {
  const db = getDb();
  const treeIds = [];
  const clients = [];
  const owner = await acquireTreeOwner(db);

  async function newTree() {
    const { rows } = await db.query(
      "insert into trees(owner_id, name) values($1,'ТЕСТ closure: правильность') returning id", [owner.id]);
    treeIds.push(rows[0].id);
    return rows[0].id;
  }

  async function newPersons(treeId, count) {
    const { rows } = await db.query(
      'insert into persons(tree_id) select $1 from generate_series(1,$2::int) returning id', [treeId, count]);
    return rows.map((row) => row.id);
  }

  async function inTransaction(client, work) {
    await client.query('begin');
    try {
      await work(client);
      await client.query('commit');
      return { ok: true };
    } catch (error) {
      await client.query('rollback');
      return { ok: false, code: error.code, message: error.message };
    }
  }

  function addRelation(client, treeId, from, to, { lock } = {}) {
    return inTransaction(client, async (c) => {
      if (lock) await lock(c, treeId);
      await c.query(
        "insert into relationships(tree_id,from_person_id,to_person_id,relation_type) values($1,$2,$3,'parent')",
        [treeId, from, to]);
      await projectRelationship(c, { treeId, fromPersonId: from, toPersonId: to, relationType: 'parent' });
    });
  }

  const count = async (sql, params) => Number((await db.query(sql, params)).rows[0].count);

  const settledWithin = (promise, ms) => Promise.race([
    promise.then(() => true),
    new Promise((resolve) => setTimeout(resolve, ms, false))
  ]);

  try {
    for (let i = 0; i < 7; i++) {
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      clients.push(client);
    }
    const [first, second] = clients;

    await t.test('взаимные parent одновременно не создают цикл', async () => {
      let violations = 0;
      for (let trial = 0; trial < 50; trial++) {
        const treeId = await newTree();
        const [a, b] = await newPersons(treeId, 2);
        const outcomes = await Promise.all([addRelation(first, treeId, a, b), addRelation(second, treeId, b, a)]);
        const rejected = outcomes.filter((o) => !o.ok);
        const cycles = await count(
          `select count(*) from parent_edges x join parent_edges y
             on x.parent_id = y.child_id and x.child_id = y.parent_id
            where x.tree_id = $1`, [treeId]);
        if (cycles !== 0 || rejected.length !== 1 || rejected[0].code !== 'P0001') violations++;
      }
      assert.equal(violations, 0, `деревьев с нарушением: ${violations} из 50`);
    });

    await t.test('А→Б и Б→В одновременно: путь А→В глубины 2 есть', async () => {
      let lost = 0;
      for (let trial = 0; trial < 50; trial++) {
        const treeId = await newTree();
        const [a, b, c] = await newPersons(treeId, 3);
        const outcomes = await Promise.all([addRelation(first, treeId, a, b), addRelation(second, treeId, b, c)]);
        assert.deepEqual(outcomes.map((o) => o.ok), [true, true], JSON.stringify(outcomes));
        const paths = await count(
          'select count(*) from person_closure where ancestor_id=$1 and descendant_id=$2 and depth=2', [a, c]);
        if (paths !== 1) lost++;
      }
      assert.equal(lost, 0, `деревьев без пути: ${lost} из 50`);
    });

    await t.test('шесть детей и связь с дедом одновременно: одна семья, все пути на месте', async () => {
      const { lockTreeGraph } = await loadTreeLock();
      let broken = 0;
      for (let trial = 0; trial < 25; trial++) {
        const treeId = await newTree();
        const [grandparent, parent, ...children] = await newPersons(treeId, 8);
        const writes = [
          [grandparent, parent],
          ...children.map((child) => [parent, child])
        ].map(([from, to], i) => addRelation(clients[i], treeId, from, to, { lock: lockTreeGraph }));
        const outcomes = await Promise.all(writes);
        assert.ok(outcomes.every((o) => o.ok), JSON.stringify(outcomes));
        const families = await count(
          "select count(*) from family_members where person_id=$1 and role='partner'", [parent]);
        const paths = await count(
          'select count(*) from person_closure where ancestor_id=$1 and descendant_id = any($2::uuid[]) and depth=2',
          [grandparent, children]);
        if (families !== 1 || paths !== children.length) broken++;
      }
      assert.equal(broken, 0, `деревьев с нарушением: ${broken} из 25`);
    });

    await t.test('lockTreeGraph: ключ не зависит от регистра treeId и совпадает с ключом триггера', async () => {
      const { lockTreeGraph } = await loadTreeLock();
      const treeId = await newTree();
      const [a] = await newPersons(treeId, 1);
      const { rows: [family] } = await db.query(
        "insert into families(tree_id, family_type) values($1,'single_parent') returning id", [treeId]);

      await first.query('begin');
      await lockTreeGraph(first, treeId);

      await second.query('begin');
      const sameKey = lockTreeGraph(second, treeId.toUpperCase());
      assert.equal(await settledWithin(sameKey, 300), false, 'второй клиент должен ждать');
      await first.query('commit');
      await sameKey;
      await second.query('commit');

      await first.query('begin');
      await lockTreeGraph(first, treeId.toUpperCase());
      const viaTrigger = second.query(
        "insert into family_members(family_id, person_id, role) values($1,$2,'partner')", [family.id, a]);
      assert.equal(await settledWithin(viaTrigger, 300), false, 'триггер должен ждать тот же ключ');
      await first.query('commit');
      await viaTrigger;
    });

    await t.test('цикл внутри одной транзакции импорта откатывает всё', async () => {
      const { lockTreeGraph } = await loadTreeLock();
      const treeId = await newTree();
      const outcome = await inTransaction(first, async (c) => {
        await lockTreeGraph(c, treeId);
        const { rows } = await c.query(
          'insert into persons(tree_id) select $1 from generate_series(1,2) returning id', [treeId]);
        const [a, b] = rows.map((row) => row.id);
        await importGedcomFamily(c, treeId, [a], [b]);
        await importGedcomFamily(c, treeId, [b], [a]);
      });
      assert.equal(outcome.code, 'P0001', JSON.stringify(outcome));
      assert.equal(await count('select count(*) from persons where tree_id=$1', [treeId]), 0);
      assert.equal(await count('select count(*) from families where tree_id=$1', [treeId]), 0);
    });

    await t.test('удаление дерева с семьями проходит, замыкание очищается', async () => {
      const treeId = await newTree();
      const [a, b, c] = await newPersons(treeId, 3);
      assert.ok((await addRelation(first, treeId, a, b)).ok);
      assert.ok((await addRelation(first, treeId, b, c)).ok);
      await db.query('delete from trees where id=$1', [treeId]);
      assert.equal(await count('select count(*) from person_closure where tree_id=$1', [treeId]), 0);
    });
  } finally {
    // Сначала соединения: незакрытая транзакция упавшего случая держала бы блокировку.
    await Promise.all(clients.map((client) => client.end()));
    await db.query('delete from trees where id = any($1::uuid[])', [treeIds]);
    await owner.release();
    await db.end();
  }
});
