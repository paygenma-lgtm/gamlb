// Кабинет и древо: данные каждого пользователя отделены от чужих (решение владельца
// 17.10.2026: «никто другой не должен иметь доступ к чужим данным»).
//
// В отличие от других скриптов, здесь настоящий вход по паролю через работающий
// API (куки, CSRF-токен), а не подставленный req.user. Скрипт создаёт двух своих
// пользователей со случайными паролями (в вывод не попадают) и их деревья, проверяет
// ответы и удаляет всё своё в конце. Работает только на базе с "test" в имени.
//
// Запуск в контейнере тестовой копии:
//   docker compose -f docker-compose.test.yml exec -T api node scripts/test-cabinet-isolation.mjs

import crypto from 'node:crypto';
import { getDb } from '../src/db.js';
import { createUser } from '../src/store.js';
import { hashPassword } from '../src/auth.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет пользователей и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
const tag = crypto.randomBytes(4).toString('hex');
const emails = [`iso-a-${tag}@example.test`, `iso-b-${tag}@example.test`];
const passwords = [crypto.randomBytes(12).toString('base64url') + 'aA1', crypto.randomBytes(12).toString('base64url') + 'aA1'];

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

class Client {
  constructor() { this.jar = new Map(); this.csrf = null; }
  cookieHeader() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  absorb(res) {
    for (const line of res.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      this.jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  async call(method, url, body) {
    const headers = { Cookie: this.cookieHeader() };
    if (body) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-CSRF-Token'] = this.csrf;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    this.absorb(res);
    const text = await res.text();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text.slice(0, 80) }; }
    return { status: res.status, body: parsed };
  }
  async login(email, password) {
    const t = await this.call('GET', '/api/csrf-token');
    this.csrf = t.body.csrfToken;
    return this.call('POST', '/api/auth/login', { email, password });
  }
}

const createdUserIds = [];
const A = new Client();
const B = new Client();
const anonymous = new Client();

async function run() {
  const db = getDb();
  const before = (await db.query('select (select count(*) from users) u, (select count(*) from trees) t, (select count(*) from persons) p')).rows[0];

  for (let i = 0; i < 2; i++) {
    const user = await createUser({
      email: emails[i], name: `Isolation ${i === 0 ? 'A' : 'B'}`, firstName: 'Isolation', lastName: i === 0 ? 'A' : 'B',
      passwordHash: await hashPassword(passwords[i]), emailVerified: true
    });
    createdUserIds.push(user.id);
  }

  console.log('Вход по паролю');
  let r = await A.login(emails[0], passwords[0]);
  check('A входит по паролю', r.status === 200 && r.body && r.body.user, { status: r.status });
  r = await B.login(emails[1], passwords[1]);
  check('B входит по паролю', r.status === 200 && r.body && r.body.user, { status: r.status });
  r = await A.login(emails[0], passwords[1]);
  check('чужой пароль не подходит', r.status === 401, { status: r.status });
  await A.login(emails[0], passwords[0]);

  console.log('Каждый создаёт своё дерево и человека');
  r = await A.call('POST', '/api/trees', { name: `Изоляция A ${tag}` });
  const treeA = r.body && r.body.tree && r.body.tree.id;
  check('дерево A создано', r.status === 201 && treeA, { status: r.status });
  r = await B.call('POST', '/api/trees', { name: `Изоляция B ${tag}` });
  const treeB = r.body && r.body.tree && r.body.tree.id;
  check('дерево B создано', r.status === 201 && treeB, { status: r.status });
  r = await A.call('POST', `/api/trees/${treeA}/people`, { givenName: 'Живой', surname: 'Изоляция' });
  check('человек в дереве A создан', r.status === 201, { status: r.status });
  r = await B.call('POST', `/api/trees/${treeB}/people`, { givenName: 'Другой', surname: 'Изоляция' });
  check('человек в дереве B создан', r.status === 201, { status: r.status });

  console.log('Список деревьев: только свои');
  r = await A.call('GET', '/api/trees');
  const idsA = (r.body.trees || []).map(t => t.id);
  check('A видит своё дерево', idsA.includes(treeA));
  check('A не видит дерево B', !idsA.includes(treeB));
  r = await B.call('GET', '/api/trees');
  const idsB = (r.body.trees || []).map(t => t.id);
  check('B видит своё дерево и не видит дерево A', idsB.includes(treeB) && !idsB.includes(treeA));

  console.log('Маршруты кабинета: чужое дерево — 404 в обе стороны');
  const routes = ['summary', 'stats', 'activity', 'people', 'relationships', 'anniversaries?days=90', 'documents', 'members', 'sources', 'events'];
  for (const [who, client, foreign] of [['A', A, treeB], ['B', B, treeA]]) {
    for (const route of routes) {
      r = await client.call('GET', `/api/trees/${foreign}/${route}`);
      check(`${who}: чужое дерево /${route.split('?')[0]} → 404`, r.status === 404, { status: r.status });
    }
  }
  r = await A.call('POST', `/api/trees/${treeB}/people`, { givenName: 'Подмена', surname: 'Чужой' });
  check('A не может добавить человека в дерево B', r.status === 404, { status: r.status });
  r = await A.call('DELETE', `/api/trees/${treeB}`);
  check('A не может удалить дерево B', r.status === 404, { status: r.status });
  r = await B.call('GET', `/api/trees/${treeB}/people`);
  check('человек B на месте после попыток A', (r.body.people || []).length === 1, { status: r.status });

  console.log('Свои данные доступны');
  r = await A.call('GET', `/api/trees/${treeA}/summary`);
  check('A: summary своего дерева', r.status === 200 && r.body.summary && r.body.summary.people === 1, r.body);
  r = await A.call('GET', `/api/trees/${treeA}/stats`);
  check('A: stats своего дерева', r.status === 200 && r.body.people === 1, r.body);

  console.log('Служебные маршруты закрыты для обычного пользователя');
  r = await A.call('GET', '/api/admin/overview');
  check('A: /api/admin/overview недоступен', r.status === 403 || r.status === 401, { status: r.status });
  r = await anonymous.call('GET', '/api/trees');
  check('без входа /api/trees → 401', r.status === 401, { status: r.status });

  console.log('Дерево, открытое B на просмотр: живые скрыты, владельческое закрыто');
  await db.query('insert into tree_access(tree_id, user_id, granted_by) values ($1, $2, $3) on conflict do nothing', [treeA, createdUserIds[1], createdUserIds[0]]);
  r = await B.call('GET', '/api/trees');
  const viewerTree = (r.body.trees || []).find(t => t.id === treeA);
  check('B видит дерево A в списке как viewer', viewerTree && viewerTree.role === 'viewer', viewerTree);
  r = await B.call('GET', `/api/trees/${treeA}/summary`);
  check('B (viewer): summary → 404', r.status === 404, { status: r.status });
  r = await B.call('GET', `/api/trees/${treeA}/stats`);
  check('B (viewer): stats → 404', r.status === 404, { status: r.status });
  r = await B.call('GET', `/api/trees/${treeA}/documents`);
  check('B (viewer): documents → 404', r.status === 404, { status: r.status });
  r = await B.call('GET', `/api/trees/${treeA}/people`);
  const seen = (r.body.people || [])[0] || {};
  check('B (viewer): живой человек скрыт (метка вместо имени)', r.status === 200 && seen.privacyMasked === true && !seen.given_name, seen);
  r = await B.call('GET', `/api/trees/${treeA}/anniversaries?days=366`);
  check('B (viewer): дней рождения живых нет', r.status === 200 && !(r.body.anniversaries || []).some(a => a.type === 'birthday'), r.body);
  r = await B.call('GET', `/api/trees/${treeA}/activity`);
  check('B (viewer): в ленте нет имени живого', r.status === 200 && !JSON.stringify(r.body).includes('Живой'), r.body);
  r = await B.call('POST', `/api/trees/${treeA}/people`, { givenName: 'Запись', surname: 'Viewer' });
  check('B (viewer) не может писать в дерево A', r.status === 404, { status: r.status });

  return before;
}

async function cleanup(before) {
  const db = getDb();
  try {
    if (createdUserIds.length) {
      await db.query('delete from tree_access where user_id = any($1::uuid[])', [createdUserIds]);
      await db.query('delete from trees where owner_id = any($1::uuid[])', [createdUserIds]);
      await db.query('delete from users where id = any($1::uuid[])', [createdUserIds]);
    }
    const after = (await db.query('select (select count(*) from users) u, (select count(*) from trees) t, (select count(*) from persons) p')).rows[0];
    if (before) {
      const same = before.u === after.u && before.t === after.t && before.p === after.p;
      check(`записи после уборки как до теста (users ${after.u}, trees ${after.t}, persons ${after.p})`, same, { before, after });
    }
  } catch (e) {
    failures++;
    console.log(`  FAIL уборка не удалась: ${e.message}`);
  }
}

let before = null;
try {
  before = await run();
} catch (e) {
  failures++;
  console.log(`  FAIL ${e.stack || e.message}`);
} finally {
  await cleanup(before);
}
console.log(failures ? `\nПровалено проверок: ${failures}` : '\nВсе проверки прошли');
process.exit(failures ? 1 : 0);
