// Шаг 2в плана: проверка гипотезы о deadlock в триггерах person_closure
// (миграция 013) под конкуренцией. Гипотеза из «Плана работ GAMLB»:
// триггер closure_guard_family_member проверяет цикл через exists без
// блокировки — deadlock под конкуренцией не проверялся.
//
// Сценарий: одна пара предков (семья с двумя partner), N детей добавляются
// в эту семью параллельно из разных соединений. Каждая вставка family_members
// (role='child') поднимает closure_on_family_member_change ->
// closure_rebuild_cone, который удаляет и заново пишет строки person_closure
// для цепочки предков этого ребёнка — общие предки (оба partner) у всех
// параллельных вставок одни и те же.
//
// Только тестовые данные (своё дерево, свои персоны), удаляются в конце.
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/family-closure-concurrency.test.mjs

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { getDb } from '../../src/db.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const db = getDb();

let treeId;
let owner;
let fatherId;
let motherId;
let familyId;

function newClient() {
  return new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
  });
}

test('конкуренция в замыкании связей (шаг 2в)', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, async (t) => {
  await t.before(async () => {
    owner = await acquireTreeOwner(db);
    const tree = await db.query(
      "insert into trees(owner_id, name) values($1,'ТЕСТ 2в: конкуренция closure') returning id",
      [owner.id]);
    treeId = tree.rows[0].id;

    async function addParent(sex) {
      const p = await db.query(
        "insert into persons(tree_id, sex, living_status, privacy_status) values($1,$2,'deceased','tree_members') returning id",
        [treeId, sex]);
      await db.query(
        "insert into person_names(person_id, given_name, surname, is_primary) values($1,$2,'Тест2в',true)",
        [p.rows[0].id, sex === 'male' ? 'ОтецТест' : 'МатьТест']);
      return p.rows[0].id;
    }
    fatherId = await addParent('male');
    motherId = await addParent('female');

    const family = await db.query(
      "insert into families(tree_id, family_type) values($1,'partnership') returning id", [treeId]);
    familyId = family.rows[0].id;
    await db.query(
      "insert into family_members(family_id, person_id, role) values($1,$2,'partner'),($1,$3,'partner')",
      [familyId, fatherId, motherId]);
  });

  await t.after(async () => {
    if (treeId) await db.query('delete from trees where id=$1', [treeId]);
    await owner?.release();
  });

  await t.test('N детей добавляются в одну семью параллельно из разных соединений', async () => {
    const CHILDREN = 8;
    const TRIALS = 5;
    const results = { ok: 0, deadlock: 0, otherError: [] };

    for (let trial = 0; trial < TRIALS; trial++) {
      // Персоны создаются заранее одним соединением (не часть замера конкуренции),
      // чтобы под конкуренцией был только insert в family_members.
      const childIds = [];
      for (let i = 0; i < CHILDREN; i++) {
        const p = await db.query(
          "insert into persons(tree_id, sex, living_status, privacy_status) values($1,'female','living','tree_members') returning id",
          [treeId]);
        childIds.push(p.rows[0].id);
      }

      const clients = await Promise.all(childIds.map(async () => {
        const c = newClient();
        await c.connect();
        return c;
      }));

      const attempts = childIds.map(async (childId, i) => {
        const client = clients[i];
        try {
          await client.query('begin');
          await client.query(
            "insert into family_members(family_id, person_id, role, child_relation) values($1,$2,'child','biological')",
            [familyId, childId]);
          await client.query('commit');
          return { ok: true };
        } catch (error) {
          await client.query('rollback').catch(() => {});
          return { ok: false, code: error.code, message: error.message };
        } finally {
          await client.end();
        }
      });

      const outcomes = await Promise.all(attempts);
      for (const outcome of outcomes) {
        if (outcome.ok) results.ok++;
        else if (outcome.code === '40P01') results.deadlock++;
        else results.otherError.push(outcome.code + ': ' + outcome.message);
      }
    }

    console.log('Результат шага 2в: успешных вставок', results.ok, 'из', CHILDREN * TRIALS,
      '| deadlock (40P01):', results.deadlock, '| другие ошибки:', results.otherError.length);
    if (results.otherError.length) console.log('  ' + results.otherError.slice(0, 5).join('\n  '));

    // Условие перехода шага 2в — результат (воспроизведено или нет), а не обязательный 0.
    // Тест фиксирует число успешных/deadlock-вставок и не ослабляет проверку: если
    // deadlock воспроизведён, это сообщается явно, а не прячется в допуске.
    assert.equal(results.otherError.length, 0,
      'ошибки, отличные от deadlock, означают дефект теста или схемы, а не предмет шага 2в');
    assert.equal(results.ok, CHILDREN * TRIALS - results.deadlock,
      'каждая попытка — либо успех, либо deadlock, третьего не дано');

    t.diagnostic(JSON.stringify({ ok: results.ok, deadlock: results.deadlock, total: CHILDREN * TRIALS }));
  });
});
