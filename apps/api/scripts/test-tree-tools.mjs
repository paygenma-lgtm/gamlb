// Проверка приватности «Совпадений с чужими деревьями» (treeTools.js,
// GET /trees/:treeId/tree-matches). Аудит 01.10.2026, п. 2: до правки запрос
// отдавал людей из всех чужих деревьев — приватных, скрытых и живых.
//
// Ожидается: совпадение находится только с умершим человеком из публичного
// дерева. Живые, люди с privacy_status = 'private' и люди из приватных
// деревьев в ответ не попадают, даже если имя и год совпали.
//
// Роутеры поднимаются отдельным приложением, пользователь подставляется
// вручную — как в test-genealogy.mjs. Скрипт создаёт свои деревья и удаляет
// только их.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';
import treeToolsRouter from '../src/treeTools.js';

// Тест удаляет свои деревья через API. Чтобы его нельзя было направить на
// живую базу, имя базы обязано содержать "test" (как в test-genealogy.mjs).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: '66666666-6666-6666-6666-666666666666', role: 'user' };
const OTHER = { id: '77777777-7777-7777-7777-777777777777', role: 'user' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', treeToolsRouter);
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
  return { status: res.status, body: parsed };
}

async function seedTestUsers() {
  const rows = [
    [OWNER.id, 'matches-owner@example.com', 'Владелец (совпадения)'],
    [OTHER.id, 'matches-other@example.com', 'Чужой (совпадения)']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

// [владелец, id дерева] — чтобы удалить каждое дерево от имени его владельца.
const created = [];

async function createTree(user, name) {
  current = user;
  const r = await request('POST', '/trees', { name, description: 'скрипт test-tree-tools' });
  check(`дерево «${name}» создано`, r.status === 201 && r.body?.tree?.id, r.body);
  created.push([user, r.body.tree.id]);
  return r.body.tree.id;
}

async function addPerson(treeId, person) {
  const r = await request('POST', `/trees/${treeId}/people`, person);
  check(`персона ${person.givenName} ${person.surname} добавлена`, r.status === 201 && r.body?.person?.id, r.body);
  return r.body?.person?.id;
}

async function run() {
  await seedTestUsers();

  console.log('Моё дерево');
  const mine = await createTree(OWNER, 'Тестовое древо (совпадения, моё)');
  await addPerson(mine, { givenName: 'Иоганн', surname: 'Совпаденцев', sex: 'male', birthDate: '1939', livingStatus: 'deceased' });
  await addPerson(mine, { givenName: 'Геннадий', surname: 'Совпаденцев', sex: 'male', birthDate: '1966', livingStatus: 'living' });
  await addPerson(mine, { givenName: 'Мария', surname: 'Совпаденцева', sex: 'female', birthDate: '1950', livingStatus: 'deceased' });

  console.log('Чужое публичное дерево');
  const publicTree = await createTree(OTHER, 'Тестовое древо (совпадения, публичное)');
  let r = await request('PATCH', `/trees/${publicTree}`, { visibility: 'public' });
  check('чужое дерево сделано публичным', r.status === 200 && r.body?.tree?.visibility === 'public', r.body);
  // Умерший в публичном дереве — единственное допустимое совпадение.
  await addPerson(publicTree, { givenName: 'Иоганн', surname: 'Совпаденцев', sex: 'male', birthDate: '1939', deathDate: '2001', livingStatus: 'deceased' });
  // Живой — совпадать не должен: его имя и год рождения не для чужих.
  await addPerson(publicTree, { givenName: 'Геннадий', surname: 'Совпаденцев', sex: 'male', birthDate: '1966', livingStatus: 'living' });
  // Умершая, но скрытая владельцем — совпадать не должна.
  await addPerson(publicTree, { givenName: 'Мария', surname: 'Совпаденцева', sex: 'female', birthDate: '1950', livingStatus: 'deceased', privacyStatus: 'private' });

  console.log('Чужое приватное дерево');
  const privateTree = await createTree(OTHER, 'Тестовое древо (совпадения, приватное)');
  r = await request('GET', '/trees');
  check('приватное дерево по умолчанию private', r.body.trees.find((t) => t.id === privateTree)?.visibility === 'private', r.body);
  // Умерший, но дерево приватное — совпадать не должен.
  await addPerson(privateTree, { givenName: 'Иоганн', surname: 'Совпаденцев', sex: 'male', birthDate: '1939', deathDate: '2001', livingStatus: 'deceased' });

  console.log('Совпадения');
  current = OWNER;
  r = await request('GET', `/trees/${mine}/tree-matches`);
  check('запрос владельца — 200', r.status === 200 && Array.isArray(r.body?.matches), r.body);
  const matches = r.body?.matches || [];
  const names = matches.map((m) => `${m.match.name} (${m.match.treeName})`);
  check('ровно одно совпадение', matches.length === 1, names);
  check('совпал умерший из публичного дерева', matches.some((m) => m.name.startsWith('Иоганн') && /публичное/.test(m.match.treeName)), names);
  check('живой из публичного дерева не выдан', !matches.some((m) => m.name.startsWith('Геннадий')), names);
  check('скрытая (private) из публичного дерева не выдана', !matches.some((m) => m.name.startsWith('Мария')), names);
  check('никто из приватного дерева не выдан', !matches.some((m) => /приватное/.test(m.match.treeName)), names);

  console.log('Чужой');
  current = OTHER;
  r = await request('GET', `/trees/${mine}/tree-matches`);
  check('чужой не получит совпадения моего дерева', r.status === 404, r.body);

  console.log('Удаление своих деревьев');
  for (const [user, id] of created.splice(0)) {
    current = user;
    r = await request('DELETE', `/trees/${id}`);
    check(`дерево ${id.slice(0, 8)} удалено`, r.status === 204, r.body);
  }
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    for (const [user, id] of created) await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, user.id]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
