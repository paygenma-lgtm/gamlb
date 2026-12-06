// Сквозная проверка ядра древа: деревья, персоны, связи, догрузка родни,
// экспорт и импорт GEDCOM, удаление дерева. Ровно те маршруты, которые
// позовёт новый экран древа (план, Этап 2Б).
//
// Роутер поднимается отдельным приложением, пользователь подставляется
// вручную — проверяется сам роутер, аутентификация покрыта в другом месте.
// Скрипт создаёт собственные деревья и удаляет только их.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';

// Тест удаляет свои деревья через API. Чтобы его нельзя было направить на
// живую базу, имя базы обязано содержать "test" (как в test-foreign-ids.mjs).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: '44444444-4444-4444-4444-444444444444', role: 'user' };
const OTHER = { id: '55555555-5555-5555-5555-555555555555', role: 'user' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use((err, _req, res, _next) => { res.status(err.status || 500).json({ error: err.message }); });

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

async function request(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed, text, headers: res.headers };
}

async function seedTestUsers() {
  const rows = [
    [OWNER.id, 'tree-owner@example.com', 'Владелец древа'],
    [OTHER.id, 'tree-other@example.com', 'Чужой']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

const created = []; // деревья, которые надо удалить в конце

async function run() {
  await seedTestUsers();

  console.log('Деревья');
  let r = await request('POST', '/trees', { name: 'Тестовое древо', description: 'скрипт test-genealogy' });
  check('дерево создано', r.status === 201 && r.body?.tree?.id, r.body);
  const treeId = r.body.tree.id;
  created.push(treeId);
  r = await request('GET', '/trees');
  check('дерево в списке владельца', r.status === 200 && r.body.trees.some((t) => t.id === treeId), r.body);
  r = await request('POST', '/trees', { name: '' });
  check('пустое имя отклонено', r.status === 400 && r.body.error === 'INVALID_INPUT', r.body);

  console.log('Персоны');
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Иоганн', surname: 'Тестовы', sex: 'male', birthDate: '1939', livingStatus: 'deceased' });
  check('отец создан', r.status === 201 && r.body?.person?.id, r.body);
  const father = r.body.person.id;
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Александра', surname: 'Тестовы', sex: 'female', birthDate: '1939', livingStatus: 'deceased' });
  check('мать создана', r.status === 201, r.body);
  const mother = r.body.person.id;
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Геннадий', surname: 'Тестовы', sex: 'male', birthDate: '1966', livingStatus: 'living' });
  check('сын создан', r.status === 201, r.body);
  const son = r.body.person.id;
  r = await request('POST', `/trees/${treeId}/people`, { surname: 'Без имени' });
  check('персона без имени отклонена', r.status === 400, r.body);
  r = await request('GET', `/trees/${treeId}/people`);
  check('список отдаёт трёх персон', r.status === 200 && r.body.people.length === 3, r.body);
  check('в списке есть имя и фамилия', r.body.people.every((p) => p.given_name && p.surname), r.body.people[0]);
  // Сквозной номер (миграция 015): короткая ссылка на запись вместо uuid.
  check('у каждой персоны есть номер', r.body.people.every((p) => Number(p.number) > 0), r.body.people[0]);
  check('номера персон не повторяются', new Set(r.body.people.map((p) => String(p.number))).size === r.body.people.length, r.body.people.map((p) => p.number));

  console.log('Связи');
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: mother, relationType: 'spouse' });
  check('брак создан', r.status === 201 && r.body?.relationship?.id, r.body);
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: son, relationType: 'parent' });
  check('отец — родитель сына', r.status === 201, r.body);
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: mother, toPersonId: son, relationType: 'parent' });
  check('мать — родитель сына', r.status === 201, r.body);
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: son, relationType: 'cousin' });
  check('неизвестный тип связи отклонён', r.status === 400, r.body);
  r = await request('GET', `/trees/${treeId}/relationships`);
  check('три связи в списке', r.status === 200 && r.body.relationships.length === 3, r.body);

  console.log('Догрузка родни');
  r = await request('GET', `/trees/${treeId}/relatives?person=${son}&direction=up`);
  check('вверх от сына — двое родителей', r.status === 200 && r.body.persons.length === 2, r.body);
  r = await request('GET', `/trees/${treeId}/relatives?person=${father}&direction=down`);
  check('вниз от отца — сын', r.status === 200 && r.body.persons.some((p) => p.id === son), r.body);
  r = await request('GET', `/trees/${treeId}/relatives?person=${son}&direction=sideways`);
  check('неверное направление — 400', r.status === 400, r.body);

  console.log('Чужой');
  current = OTHER;
  r = await request('GET', `/trees/${treeId}/people`);
  check('чужой не видит персон приватного древа', r.status === 404, r.body);
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Взлом' });
  check('чужой не добавит персону', r.status === 404, r.body);
  r = await request('DELETE', `/trees/${treeId}`);
  check('чужой не удалит дерево', r.status === 404, r.body);
  current = OWNER;

  console.log('GEDCOM');
  r = await request('GET', `/trees/${treeId}/export/gedcom`);
  check('экспорт отвечает 200', r.status === 200, r.body);
  check('экспорт отдаётся файлом gamlb-tree.ged', /gamlb-tree\.ged/.test(r.headers.get('content-disposition') || ''));
  check('в экспорте три INDI и одна FAM', (r.text.match(/ INDI\r?\n/g) || []).length === 3 && (r.text.match(/ FAM\r?\n/g) || []).length === 1);
  check('в экспорте есть фамилия', r.text.includes('/Тестовы/'));
  const exported = r.text;

  r = await request('POST', '/trees', { name: 'Тестовое древо (импорт)' });
  const importTree = r.body.tree.id;
  created.push(importTree);
  const form = new FormData();
  form.append('file', new Blob([exported], { type: 'text/plain' }), 'gamlb-tree.ged');
  const importRes = await fetch(`${base}/trees/${importTree}/import/gedcom`, { method: 'POST', body: form });
  const importBody = await importRes.json().catch(() => null);
  check('импорт своего экспорта — 201', importRes.status === 201, importBody);
  check('импортировано три персоны и одна семья', importBody?.imported?.people === 3 && importBody?.imported?.families === 1, importBody);
  r = await request('GET', `/trees/${importTree}/people`);
  check('после импорта в дереве три персоны', r.status === 200 && r.body.people.length === 3, r.body);
  r = await request('GET', `/trees/${importTree}/relationships`);
  check('после импорта есть связи', r.status === 200 && r.body.relationships.length >= 3, r.body);

  r = await request('POST', '/trees', { name: 'Тестовое древо (цикл)' });
  const cycleTree = r.body.tree.id;
  created.push(cycleTree);
  const cycleFile = ['0 HEAD', '1 CHAR UTF-8', '0 @I1@ INDI', '1 NAME Anna /Zyklus/', '0 @I2@ INDI', '1 NAME Bernd /Zyklus/',
    '0 @F1@ FAM', '1 HUSB @I1@', '1 CHIL @I2@', '0 @F2@ FAM', '1 HUSB @I2@', '1 CHIL @I1@', '0 TRLR'].join('\n');
  const cycleForm = new FormData();
  cycleForm.append('file', new Blob([cycleFile], { type: 'text/plain' }), 'cycle.ged');
  const cycleRes = await fetch(`${base}/trees/${cycleTree}/import/gedcom`, { method: 'POST', body: cycleForm });
  const cycleBody = await cycleRes.json().catch(() => null);
  check('файл с циклом предков — 409 RELATIONSHIP_CYCLE', cycleRes.status === 409 && cycleBody?.error === 'RELATIONSHIP_CYCLE', cycleBody);
  r = await request('GET', `/trees/${cycleTree}/people`);
  check('после отказа в дереве нет персон', r.status === 200 && r.body.people.length === 0, r.body);

  console.log('Мягкое удаление');
  r = await request('DELETE', `/trees/${treeId}/people/${son}`);
  check('персона удалена — 204', r.status === 204, r.body);
  r = await request('GET', `/trees/${treeId}/people`);
  check('удалённого нет в списке персон', r.status === 200 && r.body.people.length === 2 && !r.body.people.some((p) => p.id === son), r.body);
  r = await request('GET', `/trees/${treeId}/relationships`);
  check('связи удалённого скрыты, брак остался', r.status === 200 && r.body.relationships.length === 1 && r.body.relationships[0].relation_type === 'spouse', r.body);
  r = await request('GET', `/trees/${treeId}/relatives?person=${father}&direction=down`);
  check('вниз от отца удалённого сына нет', r.status === 200 && !r.body.persons.some((p) => p.id === son), r.body);
  r = await request('GET', `/trees/${treeId}/relatives?person=${son}&direction=up`);
  check('догрузка от удалённого — 404', r.status === 404, r.body);
  r = await request('PATCH', `/trees/${treeId}/people/${son}`, { givenName: 'Призрак' });
  check('правка удалённого — 404', r.status === 404, r.body);
  r = await request('DELETE', `/trees/${treeId}/people/${son}`);
  check('повторное удаление — 404', r.status === 404, r.body);
  let db = await getDb().query('select deleted_at from persons where id=$1', [son]);
  check('строка персоны физически на месте, метка стоит', db.rows.length === 1 && !!db.rows[0].deleted_at, db.rows);
  db = await getDb().query(
    'select r.deleted_at = p.deleted_at as same from relationships r join persons p on p.id=$2 where r.tree_id=$1 and (r.from_person_id=$2 or r.to_person_id=$2)',
    [treeId, son]
  );
  check('обе связи сына на месте с той же меткой', db.rows.length === 2 && db.rows.every((x) => x.same === true), db.rows);
  db = await getDb().query('select 1 from parent_edges where child_id=$1', [son]);
  check('в проекции семей удалённый ребёнком не значится', db.rows.length === 0, db.rows);
  r = await request('GET', `/trees/${treeId}/export/gedcom`);
  check('в экспорте два INDI', r.status === 200 && (r.text.match(/ INDI\r?\n/g) || []).length === 2);

  r = await request('GET', `/trees/${treeId}/relationships`);
  const marriageId = r.body.relationships[0].id;
  r = await request('DELETE', `/trees/${treeId}/relationships/${marriageId}`);
  check('связь удалена — 204', r.status === 204, r.body);
  r = await request('GET', `/trees/${treeId}/relationships`);
  check('связей в списке нет', r.status === 200 && r.body.relationships.length === 0, r.body);
  db = await getDb().query('select deleted_at from relationships where id=$1', [marriageId]);
  check('строка связи физически на месте, метка стоит', db.rows.length === 1 && !!db.rows[0].deleted_at, db.rows);
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: mother, relationType: 'spouse' });
  check('ту же связь можно создать заново', r.status === 201, r.body);
  r = await request('DELETE', `/trees/${treeId}/relationships/${marriageId}`);
  check('повторное удаление связи — 404', r.status === 404, r.body);

  console.log('Удаление своих деревьев');
  for (const id of created.splice(0)) {
    r = await request('DELETE', `/trees/${id}`);
    check(`дерево ${id.slice(0, 8)} удалено`, r.status === 204, r.body);
  }
  r = await request('GET', '/trees');
  check('тестовых деревьев в списке нет', r.status === 200 && !r.body.trees.some((t) => t.name.startsWith('Тестовое древо')), r.body);
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    for (const id of created) await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, OWNER.id]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
