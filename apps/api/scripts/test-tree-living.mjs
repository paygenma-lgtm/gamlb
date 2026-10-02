// Проверка: участник дерева (не владелец) не видит данных живых людей.
// Задача 2а, решение владельца 02.10 по образцу Ancestry: живой или скрытый
// человек для участника — «<Private> Фамилия (девичья)», без имени, отчества,
// пола, фото, дат и мест, в том числе свадьбы. Линии и связи остаются.
// Владелец видит всё.
//
// Проверяются все маршруты дерева, доступные участнику: /people,
// /people-list (со строками родителей и супругов, фильтрами и сортировкой),
// /relatives, /ancestry, /descendancy, /relationships.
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

const OWNER = { id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', role: 'user', name: 'Владелец (живые)' };
const MEMBER = { id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', role: 'user', email: 'living-member@example.com' };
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
  return { status: res.status, body: parsed };
}

async function seedTestUsers() {
  for (const [id, email, name] of [
    [OWNER.id, 'living-owner@example.com', OWNER.name],
    [MEMBER.id, MEMBER.email, 'Участник (живые)']
  ]) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

const created = [];

// Что из живого не должно попасть участнику ни в одном ответе.
const SECRET = ['Lebendig', 'Lenina', 'Lebendorf', '1988', '1991', 'Hochzeitsdorf', '2015'];

function leaks(body) {
  const json = JSON.stringify(body);
  return SECRET.filter((s) => json.includes(s));
}

async function run() {
  await seedTestUsers();

  console.log('Дерево владельца');
  current = OWNER;
  let r = await request('POST', '/trees', { name: 'Тестовое древо (живые)', description: 'скрипт test-tree-living' });
  check('дерево создано', r.status === 201, r.body);
  const tree = r.body.tree.id;
  created.push(tree);

  const add = async (person) => {
    const res = await request('POST', `/trees/${tree}/people`, person);
    check(`персона ${person.givenName} добавлена`, res.status === 201, res.body);
    return res.body.person.id;
  };
  // Умерший отец, его живой сын, живая жена сына (девичья фамилия) и их живая дочь.
  const father = await add({ givenName: 'Verstorben', surname: 'Testmann', sex: 'male', birthDate: '1920', deathDate: '1990-05-01', livingStatus: 'deceased' });
  const son = await add({ givenName: 'Lebendig', surname: 'Testmann', sex: 'male', birthDate: '1988', birthPlace: 'Lebendorf', livingStatus: 'living' });
  const wife = await add({ givenName: 'Lenina', surname: 'Testmann', sex: 'female', birthDate: '1991', livingStatus: 'living' });
  await getDb().query('update person_names set maiden_name = $2 where person_id = $1 and is_primary', [wife, 'Geborene']);
  const daughter = await add({ givenName: 'Lebendig', surname: 'Testmann', sex: 'female', livingStatus: 'living' });

  const rel = async (from, to, relationType) => {
    const res = await request('POST', `/trees/${tree}/relationships`, { fromPersonId: from, toPersonId: to, relationType });
    check(`связь ${relationType} добавлена`, res.status === 201, res.body);
    return res.body?.relationship?.id;
  };
  await rel(father, son, 'parent');
  const marriage = await rel(son, wife, 'spouse');
  await rel(son, daughter, 'parent');
  await rel(wife, daughter, 'parent');
  // Дата и место свадьбы живых — тоже не для участника.
  await getDb().query('update relationships set marriage_date = $2, marriage_place = $3 where id = $1', [marriage, '2015', 'Hochzeitsdorf']);

  r = await request('POST', `/trees/${tree}/access`, { email: MEMBER.email });
  check('участнику выдан доступ', r.status === 201, r.body);

  console.log('Владелец видит всё');
  r = await request('GET', `/trees/${tree}/people`);
  const ownSon = r.body.people.find((p) => p.id === son);
  check('владелец видит имя и дату живого', ownSon.given_name === 'Lebendig' && ownSon.birth_date === '1988', ownSon);

  console.log('Участник: /people');
  current = MEMBER;
  r = await request('GET', `/trees/${tree}/people`);
  check('/people — 200', r.status === 200, r.body);
  const mSon = r.body.people.find((p) => p.id === son) || {};
  const mWife = r.body.people.find((p) => p.id === wife) || {};
  const mFather = r.body.people.find((p) => p.id === father) || {};
  check('живой: фамилия есть', mSon.surname === 'Testmann', mSon);
  check('живой: имени нет', !mSon.given_name, mSon);
  check('живой: пола нет', !mSon.sex, mSon);
  check('живой: фото нет', !mSon.avatar_document_id, mSon);
  check('живой: помечен скрытым', mSon.privacyMasked === true, mSon);
  check('живая: девичья фамилия осталась', mWife.maiden_name === 'Geborene', mWife);
  check('умерший — полностью', mFather.given_name === 'Verstorben' && mFather.birth_date === '1920', mFather);
  check('/people: секретов живых нет', leaks(r.body).length === 0, leaks(r.body));

  console.log('Участник: /relationships');
  r = await request('GET', `/trees/${tree}/relationships`);
  check('/relationships — 200, связи на месте', r.status === 200 && r.body.relationships.length === 4, r.body);
  check('/relationships: даты и места свадьбы живых нет', leaks(r.body).length === 0, leaks(r.body));

  console.log('Участник: /people-list');
  r = await request('GET', `/trees/${tree}/people-list?count=100`);
  check('/people-list — 200', r.status === 200, r.body);
  check('/people-list: секретов живых нет (и у родителей/супругов)', leaks(r.body).length === 0, leaks(r.body));
  r = await request('GET', `/trees/${tree}/people-list?count=100&q.givenName=Lebendig`);
  check('поиск по имени живого ничего не находит', r.body.total === 0, r.body);
  r = await request('GET', `/trees/${tree}/people-list?count=100&q.birthDate.from=1985&q.birthDate.to=1995`);
  check('фильтр по году рождения не находит живых', r.body.total === 0, r.body);
  r = await request('GET', `/trees/${tree}/people-list?count=100&f.sex=female`);
  check('фильтр по полу не находит живых', r.body.total === 0, r.body);
  r = await request('GET', `/trees/${tree}/people-list?count=100&q.surname=Testmann`);
  check('поиск по фамилии находит всех четверых', r.body.total === 4, r.body);

  console.log('Участник: /relatives, /ancestry, /descendancy');
  r = await request('GET', `/trees/${tree}/relatives?person=${father}&direction=down`);
  check('/relatives — 200', r.status === 200, r.body);
  check('/relatives: секретов живых нет', leaks(r.body).length === 0, leaks(r.body));
  r = await request('GET', `/trees/${tree}/ancestry?person=${daughter}&generations=3&spouse=true&personDetail=true`);
  check('/ancestry — 200', r.status === 200, r.body);
  check('/ancestry: секретов живых нет', leaks(r.body).length === 0, leaks(r.body));
  r = await request('GET', `/trees/${tree}/descendancy?person=${father}&generations=3&spouses=true&personDetail=true`);
  check('/descendancy — 200', r.status === 200, r.body);
  check('/descendancy: секретов живых нет', leaks(r.body).length === 0, leaks(r.body));
  check('/descendancy: супружеская связь на месте', (r.body.relationships || []).some((x) => x.type === 'Couple'), r.body.relationships);

  console.log('Удаление своего дерева');
  current = OWNER;
  r = await request('DELETE', `/trees/${created.pop()}`);
  check('дерево удалено', r.status === 204, r.body);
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
