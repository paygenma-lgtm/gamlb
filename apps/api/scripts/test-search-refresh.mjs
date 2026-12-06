// Проверка обновления поискового индекса (план работ, п. 1.23).
//
// Поиск по сайту берёт людей из материализованного представления
// search_index. До правки оно заполнялось один раз при миграции и больше не
// обновлялось: refresh_search_index() делает refresh ... concurrently, а
// уникального индекса у представления нет, и функция падает. Новые,
// изменённые и удалённые люди в поиске не менялись.
//
// Ожидается:
//   - refresh_search_index() работает, у представления есть уникальный индекс;
//   - после добавления, правки и удаления человека поиск это видит сам,
//     без ручной перестройки (обновление в фоне после изменяющего запроса);
//   - человек со вторым событием рождения — одна строка в индексе, год —
//     самого раннего события;
//   - приватность из п. 1.1 не сломана: чужой не находит живого;
//   - server.js подключает обновление после изменений и при запуске.
//
// Роутеры поднимаются отдельным приложением, пользователь подставляется
// вручную — как в test-search-privacy.mjs. Скрипт создаёт свои деревья и
// удаляет только их.

import express from 'express';
import { readFileSync } from 'node:fs';
import { getDb } from '../src/db.js';
import { createOwnerDb } from '../tests/helpers/ownerDb.mjs';
import genealogyRouter from '../src/genealogy.js';
import searchRouter from '../src/search.js';

// Тест удаляет свои деревья через API. Чтобы его нельзя было направить на
// живую базу, имя базы обязано содержать "test" (как в test-genealogy.mjs).
// refresh materialized view — право владельца схемы (OWNER_DATABASE_URL), не роли приложения.
const ownerDb = createOwnerDb();
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: '7a7a7a7a-7a7a-7a7a-7a7a-7a7a7a7a7a7a', role: 'user', email: 'refresh-owner@example.com' };
const OTHER = { id: '7b7b7b7b-7b7b-7b7b-7b7b-7b7b7b7b7b7b', role: 'user', email: 'refresh-other@example.com' };
let current = OWNER;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

// На старом коде модуля нет — тогда приложение собирается без обновления,
// и проверки ниже показывают, что поиск не видит изменений.
let refreshAfterChanges = (_req, _res, next) => next();
try {
  ({ searchRefreshAfterChanges: refreshAfterChanges } = await import('../src/searchRefresh.js'));
} catch (error) {
  failures++;
  console.log(`  FAIL модуль src/searchRefresh.js не загружается — ${error.message}`);
}

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', refreshAfterChanges);
app.use('/api', genealogyRouter);
app.use('/api', searchRouter);
app.use((err, _req, res, _next) => { res.status(err.status || 500).json({ error: err.message }); });

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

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
    [OWNER.id, OWNER.email, 'Владелец (обновление поиска)'],
    [OTHER.id, OTHER.email, 'Чужой (обновление поиска)']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

function namesOf(r) {
  return (r.body?.results || []).map((p) => `${p.given_name} ${p.surname}`);
}

// Обновление идёт в фоне с задержкой, поэтому поиск опрашивается, пока
// условие не выполнится. Предел — с запасом на задержку и само обновление.
const WAIT_LIMIT_MS = 20000;
async function searchUntil(user, url, predicate) {
  const started = Date.now();
  let last;
  while (Date.now() - started < WAIT_LIMIT_MS) {
    current = user;
    last = await request('GET', url);
    if (predicate(namesOf(last))) return { ok: true, names: namesOf(last) };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return { ok: false, names: namesOf(last) };
}

// [владелец, id дерева] — чтобы удалить каждое дерево от имени его владельца.
const created = [];

async function run() {
  await seedTestUsers();

  console.log('Функция обновления и уникальный индекс');
  try {
    await getDb().query('select refresh_search_index()');
    check('refresh_search_index() выполняется', true);
  } catch (error) {
    check('refresh_search_index() выполняется', false, error.message);
  }
  const { rows: uniq } = await getDb().query(
    `select indexname from pg_indexes
      where tablename = 'search_index' and indexdef ilike 'create unique index%'`
  );
  check('у search_index есть уникальный индекс', uniq.length === 1, uniq);

  console.log('Добавление человека');
  current = OWNER;
  let r = await request('POST', '/trees', { name: 'Тестовое древо (обновление поиска)', description: 'скрипт test-search-refresh' });
  check('дерево создано', r.status === 201 && r.body?.tree?.id, r.body);
  const treeId = r.body.tree.id;
  created.push([OWNER, treeId]);
  r = await request('PATCH', `/trees/${treeId}`, { visibility: 'public' });
  check('дерево сделано публичным', r.status === 200, r.body);

  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Оскар', surname: 'Обновлёнов', sex: 'male', birthDate: '1900', deathDate: '1960', livingStatus: 'deceased' });
  check('умерший добавлен', r.status === 201 && r.body?.person?.id, r.body);
  const deadId = r.body?.person?.id;
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Лиза', surname: 'Обновлёнова', sex: 'female', birthDate: '1990', livingStatus: 'living' });
  check('живая добавлена', r.status === 201 && r.body?.person?.id, r.body);

  let found = await searchUntil(OWNER, '/search?q=Обновлёнов', (n) => n.includes('Оскар Обновлёнов') && n.includes('Лиза Обновлёнова'));
  check('новые люди находятся без ручной перестройки', found.ok, found.names);

  console.log('Приватность (п. 1.1)');
  found = await searchUntil(OTHER, '/search?q=Обновлёнов', (n) => n.includes('Оскар Обновлёнов'));
  check('чужой находит умершего', found.ok, found.names);
  check('чужой не находит живую', !found.names.some((n) => n.startsWith('Лиза')), found.names);

  console.log('Правка человека');
  current = OWNER;
  r = await request('PATCH', `/trees/${treeId}/people/${deadId}`, { surname: 'Переименов' });
  check('фамилия изменена', r.status === 200, r.body);
  found = await searchUntil(OWNER, '/search?q=Переименов', (n) => n.includes('Оскар Переименов'));
  check('после правки находится по новой фамилии', found.ok, found.names);

  console.log('Второе событие рождения');
  current = OWNER;
  // API событий убран из проекта (13.11.2026): второе рождение добавляется прямой записью в events,
  // как его создавал бы импорт GEDCOM.
  const secondBirth = await getDb().query(
    `insert into events (tree_id, person_id, event_type, date_original, date_from)
     values ($1, $2, 'birth', '1895', '1895-01-01') returning id`,
    [treeId, deadId]
  );
  check('второе рождение добавлено', secondBirth.rowCount === 1);
  try {
    await getDb().query('select refresh_search_index()');
    check('обновление не падает при двух рождениях', true);
  } catch (error) {
    check('обновление не падает при двух рождениях', false, error.message);
  }
  const { rows: personRows } = await getDb().query(
    'select extract(year from birth_year)::int as year from search_index where person_id = $1',
    [deadId]
  );
  check('в индексе одна строка на человека', personRows.length === 1, personRows);
  check('год рождения — самого раннего события', personRows[0]?.year === 1895, personRows);

  console.log('Удаление человека');
  current = OWNER;
  r = await request('DELETE', `/trees/${treeId}/people/${deadId}`);
  check('человек удалён', r.status === 204 || r.status === 200, r.body);
  found = await searchUntil(OWNER, '/search?q=Переименов', (n) => !n.includes('Оскар Переименов'));
  check('удалённый пропадает из поиска', found.ok, found.names);

  console.log('Подключение в server.js');
  const serverSource = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  check('server.js подключает обновление после изменений', /app\.use\(\s*'\/api'\s*,\s*searchRefreshAfterChanges\s*\)/.test(serverSource));
  check('server.js обновляет индекс при запуске', serverSource.includes('refreshSearchIndexOnStart('));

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
    for (const [user, id] of created) {
      await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, user.id])
        .catch((error) => console.log(`  не удалось удалить дерево ${id}: ${error.message}`));
    }
    // Индекс тестовой базы приводится в соответствие после удаления деревьев.
    await ownerDb.query('refresh materialized view search_index')
      .catch((error) => console.log(`  не удалось обновить search_index: ${error.message}`));
    server.close();
    await getDb().end();
    await ownerDb.end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
