// Проверка запросов на присоединение к дереву на базе (миграции 033 и 034 должны быть применены).
// Запуск (только по слову владельца, на тестовой копии, после бэкапа): из apps/api —
//   node scripts/test-join-requests.mjs
// Скрипт создаёт СВОИХ синтетических пользователей (@example.test) и деревья «jr-test-*», в конце удаляет только их.
// Существующие пользователи и деревья не читаются и не меняются. Отказ, если в имени базы нет "test".

import express from 'express';
import { getDb } from '../src/db.js';
import joinRequestsRouter from '../src/joinRequests.js';
import genealogyRouter from '../src/genealogy.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Скрипт пишет в базу и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const ID = (n) => `98888888-0000-0000-0000-00000000000${n}`;
const U = { owner: ID(1), adult: ID(2), nodate: ID(3), minor: ID(4) };
const T1 = '98888888-0000-0000-0000-0000000000a1';
let current = { id: U.adult, role: 'user' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', joinRequestsRouter);
app.use('/api', genealogyRouter);
app.use((err, _req, res, _next) => { res.status(err.status || 500).json({ error: err.message }); });
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

let failures = 0;
const check = (name, condition, detail) => {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
};
async function call(method, url, body) {
  const res = await fetch(base + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
}
const as = (id) => { current = { id, role: 'user' }; };
const q = (sql, params) => getDb().query(sql, params);
const yearsAgo = (n) => `${Number(new Date().toISOString().slice(0, 4)) - n}-01-01`;

async function seed() {
  const rows = [
    [U.owner, 'jr-owner@example.test', 'Владелец Дерева', 'Дерева', 'Владелец', '1975-02-02'],
    [U.adult, 'jr-adult@example.test', 'Мартенс Анна', 'Анна', 'Мартенс', '1990-05-17'],
    [U.nodate, 'jr-nodate@example.test', 'Без Даты', 'Даты', 'Без', null],
    [U.minor, 'jr-minor@example.test', 'Юный Георг', 'Георг', 'Юный', yearsAgo(15)]
  ];
  for (const [id, email, name, first, last, birth] of rows) {
    await q(`insert into users(id, email, name, first_name, last_name, role, status, birth_date) values ($1,$2,$3,$4,$5,'user','active',$6) on conflict (id) do nothing`, [id, email, name, first, last, birth]);
  }
  await q(`insert into trees(id, owner_id, name) values ($1, $2, 'jr-test-1') on conflict (id) do nothing`, [T1, U.owner]);
}

async function cleanup() {
  // Только деревья синтетического владельца: чужое дерево с похожим именем не затрагивается.
  await q(`delete from trees where owner_id = $1`, [U.owner]);
  await q(`delete from users where id = any($1::uuid[])`, [Object.values(U)]);
}

try {
  const before = (await q('select count(*)::int as n from users')).rows[0].n;
  await seed();

  console.log('— приём запросов выключен по умолчанию');
  as(U.adult);
  let r = await call('POST', `/trees/${T1}/join-requests`, { message: 'Здравствуйте' });
  check('дерево не принимает запросы — 404', r.status === 404 && r.body.error === 'TREE_NOT_FOUND', r.body);
  r = await call('POST', '/trees/не-uuid/join-requests', {});
  check('неверный id дерева — 404', r.status === 404, r.body);

  console.log('— настройки владельца');
  as(U.adult);
  r = await call('GET', `/trees/${T1}/access-settings`);
  check('чужой не видит настройки — 404', r.status === 404, r.body);
  as(U.owner);
  r = await call('GET', `/trees/${T1}/access-settings`);
  check('по умолчанию всё выключено', r.status === 200 && r.body.settings.allowJoinRequests === false && r.body.settings.notifyJoinRequests === false, r.body);
  r = await call('PATCH', `/trees/${T1}/access-settings`, { notifyJoinRequests: true });
  check('письма без приёма запросов не включаются', r.status === 400 && r.body.error === 'REQUESTS_NOT_ALLOWED', r.body);
  r = await call('PATCH', `/trees/${T1}/access-settings`, { role: 'admin' });
  check('чужие поля отклоняются', r.status === 400, r.body);
  r = await call('PATCH', `/trees/${T1}/access-settings`, { allowJoinRequests: true });
  check('приём запросов включён', r.status === 200 && r.body.settings.allowJoinRequests === true, r.body);

  console.log('— подача запроса');
  as(U.nodate);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('без даты рождения — 403', r.status === 403 && r.body.error === 'ADULT_REQUIRED', r.body);
  as(U.minor);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('несовершеннолетний — 403', r.status === 403 && r.body.error === 'ADULT_REQUIRED', r.body);
  as(U.owner);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('владелец своего дерева — 400', r.status === 400 && r.body.error === 'OWN_TREE', r.body);
  as(U.adult);
  r = await call('POST', `/trees/${T1}/join-requests`, { message: 'a'.repeat(301) });
  check('сообщение 301 знак — 400', r.status === 400 && r.body.error === 'INVALID_MESSAGE', r.body);
  r = await call('POST', `/trees/${T1}/join-requests`, { message: 'Здравствуйте, я родственник' });
  check('взрослый подаёт запрос — 201', r.status === 201 && r.body.request.id, r.body);
  const first = r.body.request && r.body.request.id;
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('второй открытый запрос — 409', r.status === 409 && r.body.error === 'ALREADY_PENDING', r.body);

  console.log('— владелец смотрит и решает');
  as(U.adult);
  r = await call('GET', `/trees/${T1}/join-requests`);
  check('запросивший чужой список не видит — 404', r.status === 404, r.body);
  as(U.owner);
  r = await call('GET', `/trees/${T1}/join-requests`);
  check('владелец видит один запрос с сообщением', r.status === 200 && r.body.requests.length === 1 && r.body.requests[0].message === 'Здравствуйте, я родственник', r.body);
  check('имя — инициалы (имя не открыто), без e-mail', r.body.requests[0].name === 'А. М.' && !JSON.stringify(r.body).match(/example\.test|1990/), r.body);
  as(U.adult);
  r = await call('POST', `/trees/${T1}/join-requests/${first}/accept`);
  check('запросивший сам принять не может — 404', r.status === 404, r.body);
  as(U.owner);
  r = await call('POST', `/trees/${T1}/join-requests/${first}/decline`);
  check('владелец отклоняет — 204', r.status === 204, r.body);
  const declined = (await q('select status, decided_by from tree_join_requests where id=$1', [first])).rows[0];
  check('статус declined, решил владелец', declined.status === 'declined' && declined.decided_by === U.owner, declined);
  await new Promise((resolve) => setTimeout(resolve, 400)); // сообщение пишется после ответа, без ожидания
  const afterDecline = (await q('select sender_id, title, body from messages where recipient_id=$1', [U.adult])).rows;
  check('отказ → ровно одно системное сообщение без отправителя', afterDecline.length === 1 && afterDecline[0].sender_id === null && /abgelehnt/.test(afterDecline[0].title), afterDecline);
  check('в сообщении нет имени владельца, названия дерева и текста запроса', !JSON.stringify(afterDecline).match(/Владелец Дерева|jr-test|Здравствуйте/), afterDecline);
  r = await call('POST', `/trees/${T1}/join-requests/${first}/decline`);
  check('повторное решение — 409', r.status === 409 && r.body.error === 'ALREADY_DECIDED', r.body);
  const noAccess = (await q('select count(*)::int as n from tree_access where tree_id=$1 and user_id=$2', [T1, U.adult])).rows[0].n;
  check('после отказа доступа нет', noAccess === 0);

  console.log('— пауза после решения');
  as(U.adult);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('сразу после отказа — 429 пауза', r.status === 429 && r.body.error === 'JOIN_COOLDOWN', r.body);
  await q(`update tree_join_requests set decided_at = now() - interval '25 hours' where id = $1`, [first]);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('через 25 часов — 201', r.status === 201, r.body);
  const second = r.body.request && r.body.request.id;

  console.log('— принятие');
  as(U.owner);
  r = await call('POST', `/trees/${T1}/join-requests/${second}/accept`);
  check('владелец принимает — 204', r.status === 204, r.body);
  const access = (await q('select granted_by from tree_access where tree_id=$1 and user_id=$2', [T1, U.adult])).rows;
  check('появилась ровно одна строка tree_access, выдал владелец', access.length === 1 && access[0].granted_by === U.owner, access);
  r = await call('POST', `/trees/${T1}/join-requests/${second}/accept`);
  check('повторное принятие — 409', r.status === 409, r.body);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const afterAccept = (await q('select sender_id, title from messages where recipient_id=$1', [U.adult])).rows;
  check('принятие → второе системное сообщение, повторное решение третьего не создаёт', afterAccept.length === 2 && afterAccept.every((m) => m.sender_id === null) && afterAccept.some((m) => /angenommen/.test(m.title)), afterAccept);
  // окно удаления аккаунта: запросы всех статусов (мои и к моим деревьям) считаются один раз
  const { getDeletionPreview } = await import('../src/account.js');
  const previewAdult = await getDeletionPreview(getDb(), U.adult);
  const previewOwner = await getDeletionPreview(getDb(), U.owner);
  check('окно удаления: у запросившего 2 запроса (отклонённый и принятый)', previewAdult.joinRequests === 2, previewAdult.joinRequests);
  check('окно удаления: у владельца дерева те же 2 запроса, без двойного счёта', previewOwner.joinRequests === 2, previewOwner.joinRequests);
  as(U.adult);
  r = await call('POST', `/trees/${T1}/join-requests`, {});
  check('участник дерева — 409 ALREADY_MEMBER', r.status === 409 && r.body.error === 'ALREADY_MEMBER', r.body);
  r = await call('GET', '/trees');
  const seen = (r.body.trees || []).find((t) => t.id === T1);
  check('принятый видит дерево как viewer', seen && seen.role === 'viewer', r.body);
  check('участнику не отдаются настройки приёма запросов', seen && !('allow_join_requests' in seen) && !('notify_join_requests' in seen), seen);
  as(U.owner);
  r = await call('GET', '/trees');
  const mine = (r.body.trees || []).find((t) => t.id === T1);
  check('владельцу настройки отдаются', mine && mine.allow_join_requests === true, mine);

  console.log('— лимит: 5 запросов в час на пользователя');
  for (const n of [2, 3, 4, 5]) {
    await q(`insert into trees(id, owner_id, name, allow_join_requests) values ($1, $2, $3, true) on conflict (id) do nothing`,
      [`98888888-0000-0000-0000-0000000000a${n}`, U.owner, `jr-test-${n}`]);
  }
  as(U.adult);
  for (const n of [2, 3, 4]) {
    r = await call('POST', `/trees/98888888-0000-0000-0000-0000000000a${n}/join-requests`, {});
    check(`запрос к дереву ${n} — 201`, r.status === 201, r.body);
  }
  r = await call('POST', '/trees/98888888-0000-0000-0000-0000000000a5/join-requests', {});
  check('шестой запрос за час — 429', r.status === 429 && r.body.error === 'TOO_MANY_REQUESTS', r.body);

  console.log('— каскад при удалении запросившего');
  await q('delete from users where id = $1', [U.adult]);
  const left = (await q('select count(*)::int as n from tree_join_requests where user_id = $1', [U.adult])).rows[0].n;
  const leftAccess = (await q('select count(*)::int as n from tree_access where user_id = $1', [U.adult])).rows[0].n;
  check('запросы и доступ удалены вместе с пользователем', left === 0 && leftAccess === 0, { left, leftAccess });

  const after = (await q('select count(*)::int as n from users')).rows[0].n;
  console.log(`— пользователей до ${before}, после (с тестовыми) ${after}`);
} catch (error) {
  failures++;
  console.log('FAIL исключение:', error.message);
} finally {
  await cleanup().catch((e) => console.log('очистка не удалась:', e.message));
  const rest = (await q('select count(*)::int as n from users where id = any($1::uuid[])', [Object.values(U)])).rows[0].n;
  const restTrees = (await q('select count(*)::int as n from trees where owner_id = $1', [U.owner])).rows[0].n;
  check('тестовые пользователи и деревья удалены', rest === 0 && restTrees === 0, { rest, restTrees });
  server.close();
  await getDb().end();
}

console.log(failures ? `\nПровалов: ${failures}` : '\nВсе проверки пройдены');
process.exit(failures ? 1 : 0);
