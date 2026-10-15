// Проверка отзыва сессий на базе (план 1.9, кабинет администратора, пункт 2).
// Сам вход и куку проверяет tests/session-revoke.test.mjs (разбор текста);
// здесь — миграция 022, счётчик в store.js и маршруты админки.
//
// Скрипт создаёт своих пользователей и удаляет только их (и записи журнала от
// имени своего администратора).

import express from 'express';
import { getDb } from '../src/db.js';
import adminRouter from '../src/admin.js';
import { findUserById, bumpSessionVersion } from '../src/store.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет записи и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const ADMIN = { id: 'b1b1b1b1-b1b1-b1b1-b1b1-b1b1b1b1b1b1', role: 'admin', email: 'revoke-admin@example.com', name: 'Админ (сессии)' };
const TARGET = { id: 'b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2', role: 'user', email: 'revoke-target@example.com', name: 'Цель (сессии)' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = ADMIN; next(); });
app.use('/api/admin', adminRouter);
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

async function run() {
  for (const u of [ADMIN, TARGET]) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, $4, 'active') on conflict (id) do nothing`,
      [u.id, u.email, u.name, u.role]
    );
  }

  console.log('Счётчик версии сессии');
  let user = await findUserById(TARGET.id);
  check('у нового пользователя версия 0', user?.sessionVersion === 0, user?.sessionVersion);
  const next = await bumpSessionVersion(TARGET.id);
  check('bumpSessionVersion возвращает 1', next === 1, next);
  user = await findUserById(TARGET.id);
  check('в базе версия 1', user.sessionVersion === 1, user.sessionVersion);
  check('неизвестный пользователь — null', (await bumpSessionVersion('00000000-0000-0000-0000-000000000000')) === null);

  console.log('Админка: принудительный выход');
  let r = await request('POST', `/admin/users/${TARGET.id}/logout`);
  check('POST /users/:id/logout — 200', r.status === 200, r.body);
  check('версия выросла до 2', (await findUserById(TARGET.id)).sessionVersion === 2);
  check('в ответе нет номера версии', r.body?.user && !('sessionVersion' in r.body.user), r.body);
  const entry = (await getDb().query("select details from audit_log where action = 'SESSIONS_REVOKED' and target_id = $1", [TARGET.id])).rows[0];
  check('действие записано в журнал', entry?.details?.before?.sessionVersion === 1 && entry?.details?.after?.sessionVersion === 2, entry);
  r = await request('POST', '/admin/users/00000000-0000-0000-0000-000000000000/logout');
  check('неизвестный пользователь — 404', r.status === 404, r.body);

  console.log('Админка: блокировка отзывает сессии');
  r = await request('PATCH', `/admin/users/${TARGET.id}`, { status: 'blocked' });
  check('блокировка — 200', r.status === 200, r.body);
  check('версия выросла до 3', (await findUserById(TARGET.id)).sessionVersion === 3);
  check('в ответе блокировки нет номера версии', r.body?.user && !('sessionVersion' in r.body.user), r.body);
  r = await request('PATCH', `/admin/users/${TARGET.id}`, { status: 'active' });
  check('разблокировка — 200', r.status === 200, r.body);
  check('разблокировка версию не меняет', (await findUserById(TARGET.id)).sessionVersion === 3);
  r = await request('PATCH', `/admin/users/${TARGET.id}`, { role: 'support' });
  check('смена роли версию не меняет', (await findUserById(TARGET.id)).sessionVersion === 3);
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    const db = getDb();
    await db.query('delete from audit_log where actor_id=$1', [ADMIN.id]).catch((e) => console.log('  уборка журнала:', e.message));
    await db.query('delete from users where id = any($1::uuid[])', [[ADMIN.id, TARGET.id]]).catch((e) => console.log('  уборка пользователей:', e.message));
    server.close();
    await db.end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
