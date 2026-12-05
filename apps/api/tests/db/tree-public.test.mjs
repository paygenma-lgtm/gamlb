// treePublic.getPersonNames: интерфейс дерева для других модулей (ADR-DEP-001).
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/tree-public.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getDb } from '../../src/db.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';
import { getPersonNames } from '../../src/treePublic.js';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const db = getDb();
let treeId;
let owner;
let aliveId, deletedId;

test('getPersonNames', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, async (t) => {
  await t.before(async () => {
    owner = await acquireTreeOwner(db);
    const tree = await db.query(
      "insert into trees(owner_id, name) values($1,'ТЕСТ treePublic') returning id", [owner.id]);
    treeId = tree.rows[0].id;
    const alive = await db.query(
      "insert into persons(tree_id, sex, living_status, privacy_status) values($1,'male','living','tree_members') returning id",
      [treeId]);
    aliveId = alive.rows[0].id;
    await db.query("insert into person_names(person_id, given_name, surname, is_primary) values($1,'Имя','Фамилия',true)", [aliveId]);
    const deleted = await db.query(
      "insert into persons(tree_id, sex, living_status, privacy_status, deleted_at) values($1,'female','living','tree_members', now()) returning id",
      [treeId]);
    deletedId = deleted.rows[0].id;
    await db.query("insert into person_names(person_id, given_name, surname, is_primary) values($1,'Удалена','Персона',true)", [deletedId]);
  });

  await t.after(async () => {
    if (treeId) await db.query('delete from trees where id=$1', [treeId]);
    await owner?.release();
  });

  await t.test('пустой список id — пустая Map без обращения к базе', async () => {
    const result = await getPersonNames([]);
    assert.equal(result.size, 0);
  });

  await t.test('возвращает имя для живой персоны, пропускает удалённую и несуществующую', async () => {
    const result = await getPersonNames([aliveId, deletedId, '00000000-0000-0000-0000-000000000000']);
    assert.equal(result.size, 1);
    assert.deepEqual(result.get(aliveId), { given_name: 'Имя', surname: 'Фамилия' });
    assert.equal(result.has(deletedId), false, 'deleted_at — та же граница, что у прежних прямых JOIN');
  });

  await t.test('дубликаты id в запросе не плодят дубликаты строк', async () => {
    const result = await getPersonNames([aliveId, aliveId, aliveId]);
    assert.equal(result.size, 1);
  });
});
