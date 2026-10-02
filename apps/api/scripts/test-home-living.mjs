// Проверка раздела «Главное» для участника дерева (не владельца): задача 2в.
// home.js GET /trees/:treeId/anniversaries и /activity.
//
// До 02.10 участник видел в годовщинах полные имена и точные даты рождения
// живых (дни рождения выдаются только тем, у кого нет даты смерти), даты
// свадеб живых, а в ленте — имена всех добавленных людей (живых, скрытых,
// удалённых) и адрес почты приглашённого.
//
// Решение владельца 02.10: чужим живые не показываются нигде. Ожидается для
// участника:
//   - годовщины: дней рождения нет; свадьба — только если оба супруга
//     умершие и не скрытые;
//   - лента: живой — «<Private> Фамилия», скрытый и удалённый — без имени,
//     приглашение — без адреса почты.
// Владелец видит всё.
//
// Скрипт создаёт своё дерево и удаляет только его.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';
import homeRouter from '../src/home.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: 'f1f1f1f1-f1f1-f1f1-f1f1-f1f1f1f1f1f1', role: 'user', name: 'Владелец (главное)' };
const MEMBER = { id: 'f2f2f2f2-f2f2-f2f2-f2f2-f2f2f2f2f2f2', role: 'user', email: 'home-member@example.com' };
const INVITED = 'eingeladen-unbekannt@example.com';
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', homeRouter);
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
    [OWNER.id, 'home-owner@example.com', OWNER.name],
    [MEMBER.id, MEMBER.email, 'Участник (главное)']
  ]) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

// Дата через несколько дней от сегодня с заданным годом: так годовщина
// гарантированно попадает в окно «ближайших 60 дней», в какой бы день ни
// запускался тест.
function soon(year, plusDays) {
  const d = new Date(Date.now() + plusDays * 86400000);
  return `${year}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

let treeId = null;

// Что из живых, скрытых и удалённых не должно попасть участнику.
const SECRET = ['Lebendig', 'Lebendgattin', 'Geheim', 'Geloescht', INVITED];

function leaks(body) {
  const json = JSON.stringify(body);
  return SECRET.filter((s) => json.includes(s));
}

async function run() {
  await seedTestUsers();

  console.log('Дерево владельца');
  current = OWNER;
  let r = await request('POST', '/trees', { name: 'Тестовое древо (главное)', description: 'скрипт test-home-living' });
  check('дерево создано', r.status === 201, r.body);
  treeId = r.body.tree.id;

  const add = async (person) => {
    const res = await request('POST', `/trees/${treeId}/people`, person);
    check(`персона ${person.givenName} добавлена`, res.status === 201, res.body);
    return res.body.person.id;
  };
  const living = await add({ givenName: 'Lebendig', surname: 'Hausmann', sex: 'male', birthDate: soon(1988, 5), livingStatus: 'living' });
  const livingWife = await add({ givenName: 'Lebendgattin', surname: 'Hausmann', sex: 'female', birthDate: soon(1990, 6), livingStatus: 'living' });
  const deadA = await add({ givenName: 'Altvater', surname: 'Hausmann', sex: 'male', birthDate: '1900', deathDate: '1970', livingStatus: 'deceased' });
  const deadB = await add({ givenName: 'Altmutter', surname: 'Hausmann', sex: 'female', birthDate: '1902', deathDate: '1975', livingStatus: 'deceased' });
  await add({ givenName: 'Geheim', surname: 'Verborgen', sex: 'male', birthDate: '1910', deathDate: '1980', livingStatus: 'deceased', privacyStatus: 'private' });
  const gone = await add({ givenName: 'Geloescht', surname: 'Weg', sex: 'male', birthDate: '1915', deathDate: '1985', livingStatus: 'deceased' });
  r = await request('DELETE', `/trees/${treeId}/people/${gone}`);
  check('персона удалена в корзину', r.status === 204 || r.status === 200, r.body);

  const marry = async (a, b, date) => {
    const res = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: a, toPersonId: b, relationType: 'spouse' });
    check('брак добавлен', res.status === 201, res.body);
    await getDb().query('update relationships set marriage_date = $2 where id = $1', [res.body.relationship.id, date]);
  };
  await marry(living, livingWife, soon(2015, 7));
  await marry(deadA, deadB, soon(1925, 8));

  r = await request('POST', `/trees/${treeId}/invitations`, { email: INVITED });
  check('приглашение отправлено', r.status === 201, r.body);
  r = await request('POST', `/trees/${treeId}/access`, { email: MEMBER.email });
  check('участнику выдан доступ', r.status === 201, r.body);

  console.log('Владелец видит всё');
  r = await request('GET', `/trees/${treeId}/anniversaries`);
  const ownBirthdays = (r.body.anniversaries || []).filter((a) => a.type === 'birthday');
  check('владелец видит дни рождения живых', ownBirthdays.length === 2, r.body);
  r = await request('GET', `/trees/${treeId}/activity`);
  check('владелец видит в ленте имена и адрес', leaks(r.body).length === SECRET.length, leaks(r.body));

  console.log('Участник: годовщины');
  current = MEMBER;
  r = await request('GET', `/trees/${treeId}/anniversaries`);
  check('/anniversaries — 200', r.status === 200, r.body);
  const items = r.body.anniversaries || [];
  check('дней рождения нет', !items.some((a) => a.type === 'birthday'), items);
  check('свадьба умерших есть', items.some((a) => a.type === 'anniversary' && /Altvater/.test(a.name)), items);
  check('свадьбы живых нет', !items.some((a) => a.type === 'anniversary' && !/Altvater/.test(a.name)), items);
  check('годовщины: секретов нет', leaks(r.body).length === 0, leaks(r.body));

  console.log('Участник: лента');
  r = await request('GET', `/trees/${treeId}/activity`);
  check('/activity — 200', r.status === 200, r.body);
  const feed = r.body.activity || [];
  check('лента: записи на месте', feed.length >= 8, feed.length);
  check('лента: секретов нет', leaks(r.body).length === 0, leaks(r.body));
  check('лента: живой как «<Private> Hausmann»', feed.some((a) => a.summary === '<Private> Hausmann'), feed.map((a) => a.summary));
  check('лента: умерший — с именем', feed.some((a) => a.summary === 'Altvater Hausmann'), feed.map((a) => a.summary));

  console.log('Удаление своего дерева');
  current = OWNER;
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
