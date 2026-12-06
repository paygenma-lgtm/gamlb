// Проверка приватности поиска по сайту (search.js, GET /search и
// /search/counts, POST /search/refresh). План работ, п. 1.1: до правки поиск
// отдавал из чужих публичных деревьев всех — живых с датами и местами и даже
// людей со статусом private.
//
// Решение владельца 02.10: чужим живые не показываются нигде. Ожидается:
//   - в чужом публичном дереве находится только умерший и не скрытый;
//   - живые и скрытые не находятся ни по имени, ни по месту, ни по году
//     и не попадают в счётчики;
//   - владелец в своём дереве находит всех;
//   - перестраивать индекс может только админ.
//
// Роутеры поднимаются отдельным приложением, пользователь подставляется
// вручную — как в test-tree-tools.mjs. Скрипт создаёт свои деревья и удаляет
// только их.

import express from 'express';
import { getDb } from '../src/db.js';
import { createOwnerDb } from '../tests/helpers/ownerDb.mjs';
import genealogyRouter from '../src/genealogy.js';
import searchRouter from '../src/search.js';

// Тест удаляет свои деревья через API. Чтобы его нельзя было направить на
// живую базу, имя базы обязано содержать "test" (как в test-genealogy.mjs).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: '88888888-8888-8888-8888-888888888888', role: 'user', email: 'search-owner@example.com' };
const OTHER = { id: '99999999-9999-9999-9999-999999999999', role: 'user', email: 'search-other@example.com' };
const ADMIN = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', role: 'admin', email: 'search-admin@example.com' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', searchRouter);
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
    [OWNER.id, OWNER.email, 'Владелец (поиск)', 'user'],
    [OTHER.id, OTHER.email, 'Чужой (поиск)', 'user'],
    [ADMIN.id, ADMIN.email, 'Админ (поиск)', 'admin']
  ];
  for (const [id, email, name, role] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, $4, 'active') on conflict (id) do nothing`,
      [id, email, name, role]
    );
  }
}

// Поисковый индекс — материализованное представление. Функция
// refresh_search_index() обновляет его с concurrently, а уникального индекса
// у представления нет, и она падает (отдельная задача). Тест обновляет
// представление напрямую — только на тестовой базе.
// Права на это есть только у владельца схемы, поэтому отдельное соединение (OWNER_DATABASE_URL).
const ownerDb = createOwnerDb();
async function refreshIndex() {
  await ownerDb.query('refresh materialized view search_index');
}

// [владелец, id дерева] — чтобы удалить каждое дерево от имени его владельца.
const created = [];

async function createTree(user, name) {
  current = user;
  const r = await request('POST', '/trees', { name, description: 'скрипт test-search-privacy' });
  check(`дерево «${name}» создано`, r.status === 201 && r.body?.tree?.id, r.body);
  created.push([user, r.body.tree.id]);
  return r.body.tree.id;
}

async function addPerson(treeId, person) {
  const r = await request('POST', `/trees/${treeId}/people`, person);
  check(`персона ${person.givenName} ${person.surname} добавлена`, r.status === 201 && r.body?.person?.id, r.body);
  return r.body?.person?.id;
}

function namesOf(r) {
  return (r.body?.results || []).map((p) => `${p.given_name} ${p.surname}`);
}

async function run() {
  await seedTestUsers();

  console.log('Чужое публичное дерево');
  const publicTree = await createTree(OWNER, 'Тестовое древо (поиск, публичное)');
  let r = await request('PATCH', `/trees/${publicTree}`, { visibility: 'public' });
  check('дерево сделано публичным', r.status === 200 && r.body?.tree?.visibility === 'public', r.body);
  // Умерший — единственный, кого чужой может найти.
  await addPerson(publicTree, { givenName: 'Иоганн', surname: 'Поисковцев', sex: 'male', birthDate: '1901', birthPlace: 'Поисковка', deathDate: '1970', livingStatus: 'deceased' });
  // Живой — не для чужих.
  await addPerson(publicTree, { givenName: 'Геннадий', surname: 'Поисковцев', sex: 'male', birthDate: '1985', birthPlace: 'Поисковка', livingStatus: 'living' });
  // Статус «неизвестно» без даты смерти — считается живым, как в privacy.js.
  await addPerson(publicTree, { givenName: 'Пётр', surname: 'Поисковцев', sex: 'male', birthDate: '1990', livingStatus: 'unknown' });
  // Умершая, но скрытая владельцем.
  await addPerson(publicTree, { givenName: 'Мария', surname: 'Поисковцева', sex: 'female', birthDate: '1903', deathDate: '1980', livingStatus: 'deceased', privacyStatus: 'private' });

  await refreshIndex();

  console.log('Чужой ищет');
  current = OTHER;
  r = await request('GET', '/search?lastName=Поисковцев');
  check('поиск по фамилии — 200', r.status === 200, r.body);
  let names = namesOf(r);
  check('чужой находит умершего', names.includes('Иоганн Поисковцев'), names);
  check('чужой не находит живого', !names.some((n) => n.startsWith('Геннадий')), names);
  check('чужой не находит «неизвестно» без даты смерти', !names.some((n) => n.startsWith('Пётр')), names);
  check('чужой не находит скрытую', !names.some((n) => n.startsWith('Мария')), names);
  check('счётчик найденных — только умерший', r.body?.total === 1, r.body?.total);

  r = await request('GET', '/search?q=Поисковка');
  names = namesOf(r);
  check('по месту рождения живой не находится', !names.some((n) => n.startsWith('Геннадий')), names);
  r = await request('GET', '/search?lastName=Поисковцев&birthYear=1985');
  check('по году рождения живой не находится', r.body?.total === 0, namesOf(r));

  r = await request('GET', '/search/counts');
  const otherCount = r.body?.counts?.all;
  current = OWNER;
  r = await request('GET', '/search/counts');
  const ownerCount = r.body?.counts?.all;
  check('счётчики чужого меньше на троих скрытых от него', ownerCount - otherCount === 3, { ownerCount, otherCount });

  console.log('Владелец ищет в своём дереве');
  r = await request('GET', '/search?lastName=Поисковцев');
  names = namesOf(r);
  check('владелец находит всех четверых', ['Иоганн', 'Геннадий', 'Пётр', 'Мария'].every((g) => names.some((n) => n.startsWith(g))), names);

  console.log('Перестройка индекса');
  current = OTHER;
  r = await request('POST', '/search/refresh');
  check('обычный пользователь — 403', r.status === 403, r);
  current = ADMIN;
  r = await request('POST', '/search/refresh');
  check('админа проверка прав пропускает', r.status !== 403, r);

  console.log('Удаление своих деревьев');
  for (const [user, id] of created.splice(0)) {
    current = user;
    r = await request('DELETE', `/trees/${id}`);
    check(`дерево ${id.slice(0, 8)} удалено`, r.status === 204, r.body);
  }
  await refreshIndex();
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    for (const [user, id] of created) await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, user.id]).catch(() => {});
    server.close();
    await getDb().end();
    await ownerDb.end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
