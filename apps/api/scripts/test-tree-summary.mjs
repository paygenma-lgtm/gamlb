// «Управление семейными деревьями» (кабинет, шаг 2; макет одобрен владельцем
// 02.10, работа — пакет 6, 09.10.2026): число людей и последнее обновление в
// списке деревьев, «Общие сведения» выбранного дерева — только владельцу.
//
// Скрипт создаёт своё дерево и удаляет только его.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: 'a6a6a6a6-a6a6-a6a6-a6a6-a6a6a6a6a6a6', role: 'user', name: 'Владелец (сводка дерева)' };
const STRANGER = { id: 'b6b6b6b6-b6b6-b6b6-b6b6-b6b6b6b6b6b6', role: 'user', name: 'Чужой (сводка дерева)' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = req.get('x-test-user') === 'stranger' ? STRANGER : OWNER; next(); });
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

async function request(method, url, body, as = 'owner') {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'x-test-user': as },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
}

let treeId = null;

async function run() {
  for (const user of [OWNER, STRANGER]) {
    await getDb().query(
      `insert into users(id, email, name, role, status) values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [user.id, `${user.id.slice(0, 8)}-summary@example.com`, user.name]
    );
  }

  console.log('Своё дерево: трое людей, брак, ребёнок');
  let r = await request('POST', '/trees', { name: 'Тестовое древо (сводка)', description: 'скрипт test-tree-summary' });
  check('дерево создано', r.status === 201, r.body);
  treeId = r.body?.tree?.id;
  const add = async (body) => (await request('POST', `/trees/${treeId}/people`, body)).body?.person?.id;
  const father = await add({ givenName: 'Testvater', surname: 'Summa', birthDate: '1801', deathDate: '1870', livingStatus: 'deceased' });
  const mother = await add({ givenName: 'Testmutter', surname: 'Anders', birthDate: '1805', livingStatus: 'deceased' });
  const child = await add({ givenName: 'Testkind', surname: 'Summa', birthDate: '1830', livingStatus: 'deceased' });
  await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: mother, relationType: 'spouse' });
  await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: father, toPersonId: child, relationType: 'parent' });
  await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: mother, toPersonId: child, relationType: 'parent' });

  console.log('Список деревьев: число людей и последнее обновление');
  r = await request('GET', '/trees');
  const mine = (r.body?.trees || []).find((tree) => tree.id === treeId);
  check('в списке есть число людей', Number(mine?.people_count) === 3, mine);
  check('в списке есть последнее обновление', Boolean(mine?.last_update), mine);

  console.log('Общие сведения — владельцу');
  r = await request('GET', `/trees/${treeId}/summary`);
  const s = r.body?.summary;
  check('200', r.status === 200, r.body);
  check('людей 3', Number(s?.people) === 3, s);
  check('семей 1', Number(s?.families) === 1, s);
  check('уникальных фамилий 2', Number(s?.surnames) === 2, s);
  check('событий 4 (три рождения и смерть)', Number(s?.events) === 4, s);
  check('источников 0', Number(s?.sources) === 0, s);
  check('первое событие — рождение Testvater 1801', s?.first_event?.type === 'birth' && s?.first_event?.date === '1801' && s?.first_event?.given_name === 'Testvater', s?.first_event);
  check('последнее событие — смерть Testvater 1870', s?.last_event?.type === 'death' && s?.last_event?.date === '1870', s?.last_event);
  check('последнее обновление есть', Boolean(s?.last_update), s);

  console.log('Удалённый человек не считается');
  r = await request('DELETE', `/trees/${treeId}/people/${child}`);
  check('удалён (мягко)', r.status === 204, r.body);
  r = await request('GET', `/trees/${treeId}/summary`);
  check('людей 2', Number(r.body?.summary?.people) === 2, r.body?.summary);
  check('событий 3 — рождение удалённого ребёнка не считается', Number(r.body?.summary?.events) === 3, r.body?.summary);

  console.log('Чужому — нет');
  r = await request('GET', `/trees/${treeId}/summary`, undefined, 'stranger');
  check('чужому 404', r.status === 404, r.body);

  console.log('Удаление своего дерева');
  r = await request('DELETE', `/trees/${treeId}`);
  check('дерево удалено', r.status === 204, r.body);
  if (r.status === 204) treeId = null;
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    if (treeId) await getDb().query('delete from trees where id=$1 and owner_id=$2', [treeId, OWNER.id]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
