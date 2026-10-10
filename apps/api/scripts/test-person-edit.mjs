// Правка человека: приватность сохраняется, очищенные поля очищаются.
// genealogy.js PATCH /trees/:treeId/people/:personId.
//
// До 03.10 форма правки отправляла privacyStatus, сервер его принимал, но
// нигде не записывал: выбор «Приватность» молча терялся. А очищенная дата
// или место рождения оставляли в базе прежнюю дату (date_from) и привязку
// места (place_id) — их «пустота» записывалась только в текст.
//
// Скрипт создаёт своё дерево и удаляет только его. Место берёт из уже
// имеющихся в базе, чтобы не добавлять записи в общий справочник мест и не
// ходить в сеть за геокодированием.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: 'f5f5f5f5-f5f5-f5f5-f5f5-f5f5f5f5f5f5', role: 'user', name: 'Владелец (правка человека)' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = OWNER; next(); });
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

let treeId = null;

async function run() {
  await getDb().query(
    `insert into users(id, email, name, role, status) values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
    [OWNER.id, 'person-edit-owner@example.com', OWNER.name]
  );
  const place = (await getDb().query('select name from places order by id limit 1')).rows[0];

  console.log('Своё дерево и человек');
  let r = await request('POST', '/trees', { name: 'Тестовое древо (правка человека)', description: 'скрипт test-person-edit' });
  check('дерево создано', r.status === 201, r.body);
  treeId = r.body?.tree?.id ?? r.body?.id;
  r = await request('POST', `/trees/${treeId}/people`, {
    givenName: 'Testperson', surname: 'Bearbeitet', birthDate: '1950', livingStatus: 'deceased',
    privacyStatus: 'tree_members', ...(place ? { birthPlace: place.name } : {})
  });
  check('человек создан', r.status === 201, r.body);
  const personId = r.body?.person?.id ?? r.body?.id;

  console.log('Приватность сохраняется');
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { privacyStatus: 'private' });
  check('PATCH — 200', r.status === 200, r.body);
  const privacy = (await getDb().query('select privacy_status from persons where id=$1', [personId])).rows[0]?.privacy_status;
  check('в базе private', privacy === 'private', privacy);

  console.log('Номер GRANDMA (миграция 019)');
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { grandmaNumber: '#1605340' });
  check('PATCH с «#» — 200', r.status === 200, r.body);
  let gm = (await getDb().query('select grandma_number from persons where id=$1', [personId])).rows[0]?.grandma_number;
  check('в базе без «#»', gm === '1605340', gm);
  r = await request('GET', `/trees/${treeId}/people`);
  check('номер отдаётся', (r.body?.people || []).find((p) => p.id === personId)?.grandma_number === '1605340', r.body);
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { grandmaNumber: '12ab' });
  check('буквы — 400', r.status === 400, r.body);
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { grandmaNumber: '' });
  gm = (await getDb().query('select grandma_number from persons where id=$1', [personId])).rows[0]?.grandma_number;
  check('пустая строка очищает', gm === null, gm);

  console.log('Очищенная дата и место рождения очищаются');
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { birthDate: '', birthPlace: '' });
  check('PATCH — 200', r.status === 200, r.body);
  const birth = (await getDb().query("select date_original, date_from, description, place_id from events where person_id=$1 and event_type='birth'", [personId])).rows[0];
  check('текст даты пуст', !birth?.date_original, birth);
  check('дата (date_from) пуста', birth?.date_from === null, birth);
  check('место (текст) пусто', !birth?.description, birth);
  check('привязка места (place_id) пуста', birth?.place_id === null, birth);

  console.log('Неизменённые поля не трогаются');
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { birthDate: '1951' });
  const again = (await getDb().query("select date_original from events where person_id=$1 and event_type='birth'", [personId])).rows[0];
  const still = (await getDb().query('select privacy_status from persons where id=$1', [personId])).rows[0]?.privacy_status;
  check('дата записана заново', again?.date_original === '1951', again);
  check('приватность не сбросилась', still === 'private', still);

  console.log('Этап Б: отчество, девичья фамилия, точность дат, захоронение');
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, {
    patronymic: 'Petrowitsch', maidenName: 'Geborene', birthDatePrecision: 'after',
    deathDate: '1999', deathDatePrecision: 'before', burialPlace: place ? place.name : 'Testfriedhof'
  });
  check('PATCH этапа Б — 200', r.status === 200, r.body);
  r = await request('GET', `/trees/${treeId}/people`);
  const row = (r.body?.people || []).find((p) => p.id === personId);
  check('отчество отдаётся', row?.patronymic === 'Petrowitsch', row);
  check('девичья фамилия сохранена', row?.maiden_name === 'Geborene', row);
  check('точность рождения «после»', row?.birth_date_precision === 'after', row);
  check('точность смерти «до»', row?.death_date_precision === 'before', row);
  check('место захоронения сохранено и отдаётся', row?.burial_place === (place ? place.name : 'Testfriedhof'), row);
  r = await request('PATCH', `/trees/${treeId}/people/${personId}`, { burialPlace: '' });
  r = await request('GET', `/trees/${treeId}/people`);
  const cleared = (r.body?.people || []).find((p) => p.id === personId);
  check('место захоронения очищается', !cleared?.burial_place, cleared);

  console.log('Брак: статус снимается');
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Testgattin', surname: 'Bearbeitet' });
  const spouseId = r.body?.person?.id ?? r.body?.id;
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: personId, toPersonId: spouseId, relationType: 'spouse' });
  check('брак создан', r.status === 201, r.body);
  const relationshipId = r.body?.relationship?.id ?? r.body?.id;
  r = await request('PATCH', `/trees/${treeId}/relationships/${relationshipId}`, { status: 'married', marriageDate: '1970' });
  check('статус поставлен', r.body?.relationship?.status === 'married', r.body);
  r = await request('PATCH', `/trees/${treeId}/relationships/${relationshipId}`, { status: null });
  check('статус снят', r.status === 200 && r.body?.relationship?.status === null, r.body);
  check('дата свадьбы не тронута', r.body?.relationship?.marriage_date === '1970', r.body);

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
