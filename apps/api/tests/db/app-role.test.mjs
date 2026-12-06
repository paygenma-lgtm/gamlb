// Роль приложения gamlb_app (ops/db/app-role.sql, задача 15 этапа 3).
//
// Тест применяет скрипт роли владельцем (DATABASE_URL — владелец, как в CI) и
// проверяет контракт прав от имени самой роли:
//   - не суперпользователь, не BYPASSRLS, не создаёт роли и базы;
//   - читает и пишет строки; вставка в семью с пересчётом замыкания и очередь
//     обновления поиска (триггеры работают правами вызывающего) проходят;
//     refresh_search_index() проходит (security definer);
//   - создавать, менять и удалять таблицы нельзя;
//   - журнал миграций schema_migrations читать можно, менять нельзя;
//   - таблица и последовательность, созданные владельцем позже, доступны роли
//     без повторного запуска скрипта (права по умолчанию);
//   - повторный запуск скрипта безопасен и меняет пароль;
//   - без пароля скрипт отказывается работать.
//
// Роль принадлежит кластеру, а не базе: тест работает только с базой, в имени
// которой есть «test», и в конце удаляет роль и всё, что ей выдано.
//
// Внимание: в конце тест УДАЛЯЕТ роль gamlb_app. В тестовой копии (docker-compose.test.yml)
// эта роль нужна работающему приложению, поэтому в npm run test:copy тест не входит: он идёт
// в CI на одноразовой базе. После случайного запуска на копии: npm run test:copy:setup.
//
// Запуск: DATABASE_URL=postgresql://gamlb:gamlb@localhost:5432/gamlb_test \
//   node --test apps/api/tests/db/app-role.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.DATABASE_URL;
const dbName = (url || '').split('?')[0].split('/').pop();
const skip = !url ? 'DATABASE_URL не задан'
  : !/test/i.test(dbName) ? `база "${dbName}" без «test» в имени: роль общая для кластера, тест не запускается`
  : false;

const sql = readFileSync(new URL('../../../../ops/db/app-role.sql', import.meta.url), 'utf8');

function clientFor({ user, password, options } = {}) {
  const u = new URL(url);
  if (user) { u.username = user; u.password = password; }
  return new pg.Client({
    connectionString: u.toString(),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    options
  });
}

async function applyRoleScript(owner, password) {
  const c = clientFor({ options: `-c gamlb.app_password=${password}` });
  await c.connect();
  try { await c.query(sql); } finally { await c.end(); }
}

async function denied(client, text, params) {
  await assert.rejects(client.query(text, params), (e) => e.code === '42501',
    `ожидался отказ в правах (42501) для: ${text}`);
}

test('роль приложения gamlb_app', { skip }, async (t) => {
  const password1 = 'a1' + randomBytes(12).toString('hex');
  const password2 = 'b2' + randomBytes(12).toString('hex');
  const owner = clientFor();
  await owner.connect();
  let app;
  const created = { tree: null, user: null };

  t.after(async () => {
    try { await app?.end(); } catch { /* уже закрыт */ }
    try {
      await owner.query('drop table if exists zz_app_role_new');
      if (created.user) await owner.query('delete from users where id = $1', [created.user]);
      await owner.query('drop owned by gamlb_app');
      await owner.query('drop role if exists gamlb_app');
    } finally { await owner.end(); }
  });

  await t.test('скрипт без пароля отказывается работать', async () => {
    const c = clientFor();
    await c.connect();
    try { await assert.rejects(c.query(sql), /gamlb\.app_password/); } finally { await c.end(); }
  });

  await t.test('скрипт слишком короткий пароль не принимает', async () => {
    const c = clientFor({ options: '-c gamlb.app_password=short' });
    await c.connect();
    try { await assert.rejects(c.query(sql), /gamlb\.app_password/); } finally { await c.end(); }
  });

  await t.test('роль создана без лишних прав', async () => {
    await applyRoleScript(owner, password1);
    const { rows } = await owner.query(
      `select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolcanlogin
         from pg_roles where rolname = 'gamlb_app'`);
    assert.deepEqual(rows[0], {
      rolsuper: false, rolbypassrls: false, rolcreaterole: false,
      rolcreatedb: false, rolreplication: false, rolcanlogin: true
    });
    app = clientFor({ user: 'gamlb_app', password: password1 });
    await app.connect();
    const me = await app.query('select current_user as u');
    assert.equal(me.rows[0].u, 'gamlb_app');
  });

  await t.test('читает и пишет строки; триггеры замыкания и очереди поиска работают', async () => {
    const user = await app.query(
      "insert into users(email, name, role, status) values('app-role-check@example.test', 'Проверка роли', 'user', 'active') returning id");
    created.user = user.rows[0].id;
    const tree = await app.query(
      "insert into trees(owner_id, name) values($1, 'ТЕСТ роль приложения') returning id", [created.user]);
    const treeId = tree.rows[0].id;
    const person = async (sex) => (await app.query(
      "insert into persons(tree_id, sex, living_status, privacy_status) values($1,$2,'deceased','tree_members') returning id",
      [treeId, sex])).rows[0].id;
    const [father, mother, child] = [await person('male'), await person('female'), await person('female')];
    await app.query("insert into person_names(person_id, given_name, surname, is_primary) values($1,'Имя','РольТест',true)", [father]);
    const family = (await app.query(
      "insert into families(tree_id, family_type) values($1,'partnership') returning id", [treeId])).rows[0].id;
    await app.query(
      "insert into family_members(family_id, person_id, role) values($1,$2,'partner'),($1,$3,'partner'),($1,$4,'child')",
      [family, father, mother, child]);
    const closure = await app.query(
      'select count(*)::int as n from person_closure where descendant_id = $1 and ancestor_id <> descendant_id', [child]);
    assert.ok(closure.rows[0].n >= 2, 'замыкание не пересчитано: у ребёнка нет предков');
    const jobs = await app.query('select count(*)::int as n from search_refresh_jobs');
    assert.ok(jobs.rows[0].n >= 1, 'триггер очереди поиска не записал задание');
    await app.query('update persons set living_status = $2 where id = $1', [father, 'deceased']);
    await app.query('select refresh_search_index()');
    const indexed = await app.query('select count(*)::int as n from search_index where person_id = $1', [father]);
    assert.equal(indexed.rows[0].n, 1, 'после refresh_search_index() человека нет в индексе');
    await app.query('delete from trees where id = $1', [treeId]);
  });

  await t.test('схему менять нельзя', async () => {
    await denied(app, 'create table zz_app_role_denied (i int)');
    await denied(app, 'alter table persons add column zz_denied int');
    await denied(app, 'drop table persons');
    await denied(app, 'create index zz_denied on persons (id)');
    await denied(app, 'truncate persons');
    await denied(app, 'refresh materialized view search_index');
  });

  await t.test('журнал миграций читать можно, менять нельзя', async () => {
    const read = await app.query('select count(*)::int as n from schema_migrations');
    assert.ok(read.rows[0].n > 0);
    await denied(app, "insert into schema_migrations(version, checksum) values('999', 'x')");
    await denied(app, "update schema_migrations set checksum = checksum");
    await denied(app, 'delete from schema_migrations');
    await denied(app, 'truncate schema_migrations');
  });

  await t.test('migrate.js check и status читают журнал под ролью приложения', () => {
    // Сервер при старте вызывает ту же status(): раньше она падала на create table if not exists.
    const u = new URL(url);
    u.username = 'gamlb_app';
    u.password = password1;
    const script = fileURLToPath(new URL('../../scripts/migrate.js', import.meta.url));
    for (const command of ['check', 'status']) {
      const r = spawnSync(process.execPath, [script, command], {
        env: { ...process.env, DATABASE_URL: u.toString() }, encoding: 'utf8'
      });
      assert.equal(r.status, 0, `${command}: код ${r.status}
${r.stdout}${r.stderr}`);
      assert.doesNotMatch(r.stdout + r.stderr, /permission denied/i);
    }
  });

  await t.test('служебные возможности суперпользователя недоступны', async () => {
    await denied(app, 'select rolpassword from pg_authid limit 1');
    await denied(app, "copy (select 1) to program 'id'");
    await assert.rejects(app.query('set role gamlb'), (e) => e.code === '42501');
  });

  await t.test('таблица и последовательность, созданные владельцем позже, доступны без повторного запуска', async () => {
    await owner.query('create table zz_app_role_new (id bigserial primary key, v text)');
    const ins = await app.query("insert into zz_app_role_new(v) values('x') returning id");
    assert.equal(Number(ins.rows[0].id), 1);
    await app.query("update zz_app_role_new set v = 'y'");
    await app.query('delete from zz_app_role_new');
    await denied(app, 'drop table zz_app_role_new');
  });

  await t.test('повторный запуск меняет пароль, старый перестаёт работать', async () => {
    await applyRoleScript(owner, password2);
    const old = clientFor({ user: 'gamlb_app', password: password1 });
    await assert.rejects(old.connect(), (e) => e.code === '28P01');
    const fresh = clientFor({ user: 'gamlb_app', password: password2 });
    await fresh.connect();
    const r = await fresh.query('select current_user as u');
    assert.equal(r.rows[0].u, 'gamlb_app');
    await fresh.end();
  });
});
