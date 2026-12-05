// Проверка журнала администратора «было → стало» с фильтрами (план 1.14,
// порядок работ по кабинету администратора, пункт 1).
//
// До правки в журнал попадало только новое значение (details: patch), на экране
// было 100 записей без поиска и фильтров, а действия пользователей в журнал
// не писались. Ожидается:
//   - USER_UPDATED и TREE_VISIBILITY_UPDATED хранят before и after;
//   - GET /api/admin/audit принимает limit, offset, action, actorId,
//     targetType, q, from, to и возвращает total и имя автора;
//   - создание, правка и удаление человека и связи пишутся в change_log
//     (before_state / after_state), GET /api/admin/changes читает их с
//     фильтрами и страницами.
//
// Скрипт создаёт своих пользователей и своё дерево и удаляет только их
// (и записи журнала, написанные от имени своего администратора).

import express from 'express';
import { getDb } from '../src/db.js';
import adminRouter from '../src/admin.js';
import genealogyRouter from '../src/genealogy.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет записи и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const ADMIN = { id: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', role: 'admin', email: 'journal-admin@example.com', name: 'Админ (журнал)' };
const OWNER = { id: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', role: 'user', email: 'journal-owner@example.com', name: 'Владелец (журнал)' };
const TARGET = { id: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', role: 'user', email: 'journal-target@example.com', name: 'Цель (журнал)' };
let current = ADMIN;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api/admin', adminRouter);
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

async function seedUsers() {
  for (const u of [ADMIN, OWNER, TARGET]) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, $4, 'active') on conflict (id) do nothing`,
      [u.id, u.email, u.name, u.role]
    );
  }
}

let treeId = null;

async function run() {
  await seedUsers();

  console.log('Журнал администратора: было → стало');
  current = ADMIN;
  let r = await request('PATCH', `/admin/users/${TARGET.id}`, { status: 'blocked' });
  check('блокировка пользователя — 200', r.status === 200, r.body);
  r = await request('PATCH', `/admin/users/${TARGET.id}`, { role: 'moderator' });
  check('смена роли — 200', r.status === 200, r.body);

  r = await request('GET', `/admin/audit?action=USER_UPDATED&targetType=user&q=${TARGET.id}`);
  check('/audit — 200', r.status === 200, r.body);
  const userEntries = r.body?.entries || [];
  check('две записи о пользователе', userEntries.length === 2, userEntries.length);
  const blockEntry = userEntries.find((e) => e.details?.after?.status === 'blocked');
  const roleEntry = userEntries.find((e) => e.details?.after?.role === 'moderator');
  check('блокировка: было active → стало blocked', blockEntry?.details?.before?.status === 'active', blockEntry?.details);
  check('роль: было user → стало moderator', roleEntry?.details?.before?.role === 'user', roleEntry?.details);
  check('в записи имя автора', userEntries.every((e) => e.actorName === ADMIN.name), userEntries.map((e) => e.actorName));

  console.log('Журнал администратора: фильтры и страницы');
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&limit=1`);
  check('limit=1 — одна запись', (r.body?.entries || []).length === 1, r.body);
  check('total больше страницы', r.body?.total >= 2, r.body?.total);
  check('в ответе limit и offset', r.body?.limit === 1 && r.body?.offset === 0, r.body);
  const firstId = r.body?.entries?.[0]?.id;
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&limit=1&offset=1`);
  check('offset=1 — другая запись', r.body?.entries?.[0]?.id && r.body.entries[0].id !== firstId, r.body);
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&limit=100000`);
  check('limit ограничен 200', r.body?.limit === 200, r.body?.limit);
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&from=2999-01-01`);
  check('from в будущем — пусто', r.body?.total === 0 && (r.body?.entries || []).length === 0, r.body);
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&to=2000-01-01`);
  check('to в прошлом — пусто', r.body?.total === 0, r.body);
  r = await request('GET', `/admin/audit?actorId=${ADMIN.id}&action=NO_SUCH_ACTION`);
  check('чужое действие — пусто', r.body?.total === 0, r.body);
  r = await request('GET', `/admin/audit?from=не-дата`);
  check('неверная дата — 400', r.status === 400, r.body);
  r = await request('GET', `/admin/audit?actorId=не-uuid`);
  check('неверный actorId — 400', r.status === 400, r.body);

  console.log('Видимость дерева: было → стало');
  current = OWNER;
  r = await request('POST', '/trees', { name: 'Тестовое древо (журнал)', description: 'скрипт test-admin-journal' });
  check('дерево создано', r.status === 201, r.body);
  treeId = r.body.tree.id;
  current = ADMIN;
  r = await request('PATCH', `/admin/trees/${treeId}`, { visibility: 'public' });
  check('видимость изменена — 200', r.status === 200, r.body);
  r = await request('GET', `/admin/audit?action=TREE_VISIBILITY_UPDATED&q=${treeId}`);
  const visEntry = (r.body?.entries || [])[0];
  check('видимость: было private → стало public', visEntry?.details?.before?.visibility === 'private' && visEntry?.details?.after?.visibility === 'public', visEntry?.details);

  console.log('Действия пользователей: change_log');
  current = OWNER;
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Journalvater', surname: 'Altbach', sex: 'male', birthDate: '1900', livingStatus: 'deceased', deathDate: '1970' });
  check('человек добавлен', r.status === 201, r.body);
  const personA = r.body.person.id;
  r = await request('POST', `/trees/${treeId}/people`, { givenName: 'Journalmutter', surname: 'Altbach', sex: 'female', birthDate: '1902', livingStatus: 'deceased', deathDate: '1975' });
  const personB = r.body.person.id;
  r = await request('PATCH', `/trees/${treeId}/people/${personA}`, { givenName: 'Journalvater2', birthDate: '1901' });
  check('человек изменён', r.status === 200, r.body);
  r = await request('POST', `/trees/${treeId}/relationships`, { fromPersonId: personA, toPersonId: personB, relationType: 'spouse' });
  check('связь добавлена', r.status === 201, r.body);
  const relId = r.body.relationship.id;
  r = await request('DELETE', `/trees/${treeId}/relationships/${relId}`);
  check('связь удалена', r.status === 204, r.body);
  r = await request('DELETE', `/trees/${treeId}/people/${personB}`);
  check('человек удалён', r.status === 204 || r.status === 200, r.body);

  current = ADMIN;
  r = await request('GET', `/admin/changes?treeId=${treeId}&limit=200`);
  check('/changes — 200', r.status === 200, r.body);
  const ch = r.body?.entries || [];
  check('в журнале 6 записей: 2 создания, правка, связь+, связь−, удаление', ch.length === 6 && r.body?.total === 6, { len: ch.length, total: r.body?.total });
  check('в записи имя автора и название дерева', ch.every((e) => e.actorName === OWNER.name && e.treeName === 'Тестовое древо (журнал)'), ch[0]);
  const created = ch.find((e) => e.action === 'create' && e.entityType === 'person' && e.entityId === personA);
  check('создание: before пусто, after с именем', created && created.before === null && created.after?.givenName === 'Journalvater', created);
  const updated = ch.find((e) => e.action === 'update' && e.entityId === personA);
  check('правка: имя было Journalvater → стало Journalvater2', updated?.before?.givenName === 'Journalvater' && updated?.after?.givenName === 'Journalvater2', updated);
  check('правка: дата рождения было 1900 → стало 1901', updated?.before?.birthDate === '1900' && updated?.after?.birthDate === '1901', updated);
  const removed = ch.find((e) => e.action === 'delete' && e.entityId === personB);
  check('удаление: before с именем, after пусто', removed?.before?.givenName === 'Journalmutter' && removed?.after === null, removed);
  const relAdded = ch.find((e) => e.entityType === 'relationship' && e.action === 'create');
  const relRemoved = ch.find((e) => e.entityType === 'relationship' && e.action === 'delete');
  check('связь: создание и удаление записаны', relAdded?.after?.relationType === 'spouse' && relRemoved?.before?.relationType === 'spouse', { relAdded, relRemoved });

  console.log('change_log: фильтры и страницы');
  r = await request('GET', `/admin/changes?treeId=${treeId}&entityType=relationship`);
  check('entityType=relationship — 2 записи', r.body?.total === 2, r.body?.total);
  r = await request('GET', `/admin/changes?treeId=${treeId}&action=delete`);
  check('action=delete — 2 записи', r.body?.total === 2, r.body?.total);
  r = await request('GET', `/admin/changes?treeId=${treeId}&actorId=${OWNER.id}&limit=2&offset=4`);
  check('страница: offset=4, limit=2 — 2 записи из 6', (r.body?.entries || []).length === 2 && r.body?.total === 6, r.body?.total);
  r = await request('GET', `/admin/changes?treeId=${treeId}&actorId=${ADMIN.id}`);
  check('чужой автор — пусто', r.body?.total === 0, r.body?.total);
  r = await request('GET', `/admin/changes?treeId=не-uuid`);
  check('неверный treeId — 400', r.status === 400, r.body);

  console.log('Удаление своего дерева');
  current = OWNER;
  r = await request('DELETE', `/trees/${treeId}`);
  check('дерево удалено', r.status === 204, r.body);
  if (r.status === 204) treeId = null;
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    const db = getDb();
    if (treeId) await db.query('delete from trees where id=$1 and owner_id=$2', [treeId, OWNER.id]).catch((e) => console.log('  уборка дерева:', e.message));
    await db.query('delete from audit_log where actor_id=$1', [ADMIN.id]).catch((e) => console.log('  уборка журнала:', e.message));
    await db.query('delete from users where id = any($1::uuid[])', [[ADMIN.id, OWNER.id, TARGET.id]]).catch((e) => console.log('  уборка пользователей:', e.message));
    server.close();
    await db.end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
