// Проверка того, что запросы к своему дереву не принимают id людей и событий
// из чужого дерева. Аудит 01.10.2026, п. 4: до правки связь, слияние дублей,
// документы, ДНК-профили и цитаты проверяли только «дерево моё», но не
// «человек из этого дерева». Так можно было прицепить к своему дереву чужого
// человека и затем прочитать его через /ancestry, а слияние дублей стирало
// записи семьи в чужом дереве.
//
// Ожидается: чужой id — 404, данные чужого дерева не меняются.
//
// Роутеры поднимаются отдельным приложением, пользователь подставляется
// вручную — как в test-genealogy.mjs. Скрипт создаёт свои деревья и удаляет
// только их.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';
import treeToolsRouter from '../src/treeTools.js';
import dnaRouter from '../src/dna.js';
import sourcesRouter from '../src/sources.js';

// Тест удаляет свои деревья через API. Чтобы его нельзя было направить на
// живую базу, имя базы обязано содержать "test" (как в test-genealogy.mjs).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: '88888888-8888-8888-8888-888888888888', role: 'user' };
const OTHER = { id: '99999999-9999-9999-9999-999999999999', role: 'user' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', treeToolsRouter);
app.use('/api', dnaRouter);
app.use('/api', sourcesRouter);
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

// Картинка 1×1 PNG — минимальный допустимый документ.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function uploadDocument(tree, personId) {
  const form = new FormData();
  form.append('file', new Blob([PNG_1X1], { type: 'image/png' }), 'test.png');
  if (personId) form.append('personId', personId);
  const res = await fetch(`${base}/trees/${tree}/documents`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function seedTestUsers() {
  const rows = [
    [OWNER.id, 'foreign-ids-owner@example.com', 'Владелец (чужие id)'],
    [OTHER.id, 'foreign-ids-other@example.com', 'Чужой (чужие id)']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

const created = []; // [treeId, ownerId] — деревья, которые надо удалить в конце

async function person(tree, givenName, extra = {}) {
  const r = await request('POST', `/trees/${tree}/people`, { givenName, surname: 'Чужеидовы', ...extra });
  check(`персона ${givenName} добавлена`, r.status === 201 && r.body?.person?.id, r.body);
  return r.body.person.id;
}

async function run() {
  await seedTestUsers();

  console.log('Чужое дерево');
  current = OTHER;
  let r = await request('POST', '/trees', { name: 'Тестовое древо (чужие id, чужое)' });
  check('чужое дерево создано', r.status === 201, r.body);
  const foreignTree = r.body.tree.id;
  created.push([foreignTree, OTHER.id]);
  const foreignFather = await person(foreignTree, 'Чужой-отец', { sex: 'male', birthDate: '1900', livingStatus: 'deceased' });
  const foreignChild = await person(foreignTree, 'Чужой-сын', { sex: 'male', birthDate: '1930', livingStatus: 'deceased' });
  r = await request('POST', `/trees/${foreignTree}/relationships`, { fromPersonId: foreignFather, toPersonId: foreignChild, relationType: 'parent' });
  check('в чужом дереве связь отец — сын', r.status === 201, r.body);
  const foreignEvent = (await getDb().query("select id from events where person_id=$1 and event_type='birth'", [foreignChild])).rows[0]?.id;
  check('у чужого сына есть событие рождения', !!foreignEvent);
  const foreignFamilyBefore = (await getDb().query('select count(*)::int as n from family_members where person_id=$1', [foreignChild])).rows[0].n;

  console.log('Моё дерево');
  current = OWNER;
  r = await request('POST', '/trees', { name: 'Тестовое древо (чужие id, моё)' });
  check('моё дерево создано', r.status === 201, r.body);
  const myTree = r.body.tree.id;
  created.push([myTree, OWNER.id]);
  const me = await person(myTree, 'Свой', { sex: 'male', birthDate: '1960', livingStatus: 'deceased' });
  const twin = await person(myTree, 'Свой-дубль', { sex: 'male', birthDate: '1960', livingStatus: 'deceased' });

  console.log('Связи');
  r = await request('POST', `/trees/${myTree}/relationships`, { fromPersonId: foreignFather, toPersonId: me, relationType: 'parent' });
  check('связь с чужим родителем — 404', r.status === 404, r.body);
  r = await request('POST', `/trees/${myTree}/relationships`, { fromPersonId: me, toPersonId: foreignChild, relationType: 'parent' });
  check('связь с чужим ребёнком — 404', r.status === 404, r.body);
  r = await request('GET', `/trees/${myTree}/ancestry?person=${me}&generations=3`);
  const ancestryIds = JSON.stringify(r.body || {});
  check('/ancestry не отдаёт чужого человека', r.status === 200 && !ancestryIds.includes(foreignFather), r.body);
  r = await request('POST', `/trees/${myTree}/relationships`, { fromPersonId: me, toPersonId: twin, relationType: 'sibling' });
  check('связь своих людей работает', r.status === 201, r.body);

  console.log('Слияние дублей');
  r = await request('POST', `/trees/${myTree}/duplicates/merge`, { keepId: foreignChild, removeId: twin });
  check('слияние в чужого — 404', r.status === 404, r.body);
  r = await request('POST', `/trees/${myTree}/duplicates/merge`, { keepId: me, removeId: foreignChild });
  check('слияние чужого — 404', r.status === 404, r.body);
  const foreignFamilyAfter = (await getDb().query('select count(*)::int as n from family_members where person_id=$1', [foreignChild])).rows[0].n;
  check('семья в чужом дереве не тронута', foreignFamilyAfter === foreignFamilyBefore && foreignFamilyBefore > 0, { foreignFamilyBefore, foreignFamilyAfter });
  const twinAlive = (await getDb().query('select deleted_at from persons where id=$1', [twin])).rows[0];
  check('свой дубль не удалён отказанным слиянием', twinAlive && !twinAlive.deleted_at, twinAlive);

  console.log('Документы');
  r = await uploadDocument(myTree, foreignChild);
  check('документ с чужим человеком — 404', r.status === 404, r.body);
  r = await uploadDocument(myTree, me);
  check('документ со своим человеком — 201', r.status === 201, r.body);
  const documentId = r.body?.document?.id;
  r = await request('PATCH', `/trees/${myTree}/documents/${documentId}`, { personId: foreignChild });
  check('перенос документа на чужого — 404', r.status === 404, r.body);
  r = await request('PATCH', `/trees/${myTree}/documents/${documentId}`, { personId: twin });
  check('перенос документа на своего — 200', r.status === 200 && r.body?.document?.person_id === twin, r.body);

  console.log('ДНК');
  r = await request('POST', `/trees/${myTree}/dna/profiles`, { personId: foreignChild, testingCompany: 'Тест' });
  check('ДНК-профиль чужого человека — 404', r.status === 404, r.body);
  r = await request('POST', `/trees/${myTree}/dna/profiles`, { personId: me, testingCompany: 'Тест' });
  check('ДНК-профиль своего — 201', r.status === 201, r.body);
  const profileId = r.body?.profile?.id;
  r = await request('PATCH', `/trees/${myTree}/dna/profiles/${profileId}`, { personId: foreignChild });
  check('перенос ДНК-профиля на чужого — 404', r.status === 404, r.body);
  r = await request('PATCH', `/trees/${myTree}/dna/profiles/${profileId}`, { notes: 'без смены человека' });
  check('правка ДНК-профиля без человека — 200', r.status === 200, r.body);

  console.log('Цитаты');
  r = await request('POST', `/trees/${myTree}/sources`, { title: 'Метрическая книга', sourceType: 'church' });
  check('источник создан', r.status === 201, r.body);
  const sourceId = r.body?.source?.id;
  r = await request('POST', `/trees/${myTree}/sources/${sourceId}/citations`, { personId: foreignChild });
  check('цитата с чужим человеком — 404', r.status === 404, r.body);
  r = await request('POST', `/trees/${myTree}/sources/${sourceId}/citations`, { eventId: foreignEvent });
  check('цитата с чужим событием — 404', r.status === 404, r.body);
  r = await request('POST', `/trees/${myTree}/sources/${sourceId}/citations`, { personId: me, page: '12' });
  check('цитата со своим человеком — 201', r.status === 201, r.body);

  console.log('Удаление своих деревьев');
  for (const [id, ownerId] of created.splice(0)) {
    current = ownerId === OWNER.id ? OWNER : OTHER;
    r = await request('DELETE', `/trees/${id}`);
    check(`дерево ${id.slice(0, 8)} удалено`, r.status === 204, r.body);
  }
  current = OWNER;
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    for (const [id, ownerId] of created) await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, ownerId]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
