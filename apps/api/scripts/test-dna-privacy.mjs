// Проверка приватности совпадений ДНК и Y-ДНК с чужими деревьями
// (dna.js GET /trees/:treeId/dna/profiles/:profileId/matches, ydna.js
// GET /trees/:treeId/ydna). До 02.10 совпадения отдавали имя, фамилию и
// полные даты рождения и смерти людей из чужих деревьев — в том числе живых,
// скрытых владельцем и из приватных деревьев.
//
// Решение владельца 02.10: чужим живые не показываются нигде. Ожидается для
// людей из чужого дерева:
//   - умерший и не скрытый — как раньше: имя и даты;
//   - живой или скрытый — «<Private> Фамилия», без имени, дат и возраста.
// Свои люди (из своего же дерева) показываются полностью.
//
// Совпадения вставляются в базу напрямую — так их пишет фоновое сравнение
// (dnaQueue.js), сырые файлы ДНК для теста не нужны. Скрипт создаёт свои
// деревья и удаляет только их.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';
import dnaRouter from '../src/dna.js';
import ydnaRouter from '../src/ydna.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', role: 'user' };
const OTHER = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', role: 'user' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', dnaRouter);
app.use('/api', ydnaRouter);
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
    [OWNER.id, 'dna-owner@example.com', 'Владелец (ДНК)'],
    [OTHER.id, 'dna-other@example.com', 'Чужой (ДНК)']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

const created = [];

async function createTree(user, name) {
  current = user;
  const r = await request('POST', '/trees', { name, description: 'скрипт test-dna-privacy' });
  check(`дерево «${name}» создано`, r.status === 201 && r.body?.tree?.id, r.body);
  created.push([user, r.body.tree.id]);
  return r.body.tree.id;
}

async function addPerson(treeId, person) {
  const r = await request('POST', `/trees/${treeId}/people`, person);
  check(`персона ${person.givenName} ${person.surname} добавлена`, r.status === 201 && r.body?.person?.id, r.body);
  return r.body?.person?.id;
}

async function addProfile(treeId, personId) {
  const r = await request('POST', `/trees/${treeId}/dna/profiles`, {
    personId, testingCompany: 'Testlabor', yHaplogroup: 'R1a-M417'
  });
  check('набор ДНК добавлен', r.status === 201 && r.body?.profile?.id, r.body);
  return r.body?.profile?.id;
}

// Совпадение так, как его записывает dnaQueue.js: подпись — имя и фамилия.
async function addMatch(profileId, otherProfileId, name) {
  await getDb().query(
    `insert into dna_matches (profile_id, matched_profile_id, matched_name, shared_cm, is_auto, computed_at)
     values ($1, $2, $3, 120, true, now())`,
    [profileId, otherProfileId, name]
  );
}

async function run() {
  await seedTestUsers();

  console.log('Моё дерево');
  const mine = await createTree(OWNER, 'Тестовое древо (ДНК, моё)');
  const me = await addPerson(mine, { givenName: 'Ich', surname: 'Eigen', sex: 'male', birthDate: '1970', livingStatus: 'living' });
  const myBrother = await addPerson(mine, { givenName: 'Bruder', surname: 'Eigen', sex: 'male', birthDate: '1972', livingStatus: 'living' });
  current = OWNER;
  const myProfile = await addProfile(mine, me);
  const brotherProfile = await addProfile(mine, myBrother);

  console.log('Чужое дерево');
  const theirs = await createTree(OTHER, 'Тестовое древо (ДНК, чужое)');
  const dead = await addPerson(theirs, { givenName: 'Tot', surname: 'Fremd', sex: 'male', birthDate: '1900', deathDate: '1960', livingStatus: 'deceased' });
  const living = await addPerson(theirs, { givenName: 'Lebend', surname: 'Fremd', sex: 'male', birthDate: '1980', livingStatus: 'living' });
  const hidden = await addPerson(theirs, { givenName: 'Versteckt', surname: 'Fremd', sex: 'male', birthDate: '1905', deathDate: '1970', livingStatus: 'deceased', privacyStatus: 'private' });
  current = OTHER;
  const deadProfile = await addProfile(theirs, dead);
  const livingProfile = await addProfile(theirs, living);
  const hiddenProfile = await addProfile(theirs, hidden);

  await addMatch(myProfile, deadProfile, 'Tot Fremd');
  await addMatch(myProfile, livingProfile, 'Lebend Fremd');
  await addMatch(myProfile, hiddenProfile, 'Versteckt Fremd');
  await addMatch(myProfile, brotherProfile, 'Bruder Eigen');

  console.log('Совпадения ДНК');
  current = OWNER;
  let r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('запрос совпадений — 200', r.status === 200 && Array.isArray(r.body?.matches), r.body);
  const matches = r.body?.matches || [];
  const byProfile = (id) => matches.find((m) => m.matched_profile_id === id) || {};
  const json = JSON.stringify(matches);

  const deadMatch = byProfile(deadProfile);
  check('умерший из чужого дерева — с именем', deadMatch.matched_name === 'Tot Fremd', deadMatch);
  check('умерший из чужого дерева — с датами', deadMatch.matched_birth_date === '1900', deadMatch);

  for (const [label, id, given, birth] of [['живой', livingProfile, 'Lebend', '1980'], ['скрытый', hiddenProfile, 'Versteckt', '1905']]) {
    const m = byProfile(id);
    check(`${label}: вместо имени <Private>, фамилия осталась`, m.matched_name === '<Private> Fremd', m);
    check(`${label}: имени нет нигде в ответе`, !json.includes(given), m);
    check(`${label}: даты рождения и смерти нет`, !m.matched_birth_date && !m.matched_death_date, m);
    check(`${label}: возраста нет`, m.age_range === null, m);
    check(`${label}: год рождения не утёк в ответ`, !JSON.stringify(m).includes(birth), m);
  }

  const brother = byProfile(brotherProfile);
  check('свой живой брат — с именем и датой', brother.matched_name === 'Bruder Eigen' && brother.matched_birth_date === '1972', brother);

  console.log('Совпадения Y-ДНК');
  r = await request('GET', `/trees/${mine}/ydna`);
  check('запрос Y-ДНК — 200', r.status === 200, r.body);
  const people = (r.body?.matches || []).map((m) => m.person);
  check('Y-ДНК: умерший — с именем', people.includes('Tot Fremd'), people);
  // Своих наборов два (я и брат), поэтому каждый чужой встречается дважды.
  check('Y-ДНК: живой и скрытый — <Private> Fremd', people.filter((p) => p === '<Private> Fremd').length === 4, people);
  check('Y-ДНК: имён живого и скрытого нет', !people.some((p) => /Lebend|Versteckt/.test(p || '')), people);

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
