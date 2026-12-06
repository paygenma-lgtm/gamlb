// Запросы на присоединение к дереву (миграция 034): чистые правила и проверка исходников роутера. Без базы.
// Поведение на данных проверит scripts/test-join-requests.mjs (нужна копия БД и отдельное разрешение владельца).
// Запуск: node --test apps/api/tests/join-requests.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf исходники читаются с CRLF.
const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const migration = () => readFileSync(new URL('../data/migrations/034_join_requests.sql', import.meta.url), 'utf8');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();
const rules = () => import('../src/joinRules.js');

function routeBody(source, header) {
  const start = source.indexOf(header);
  assert.ok(start >= 0, 'нет маршрута ' + header);
  const end = source.indexOf('\nrouter.', start + header.length);
  return source.slice(start, end < 0 ? undefined : end);
}

test('миграция 034 только добавляет; настройки выкл. по умолчанию; каскады и один pending на пару', () => {
  const sql = code(migration());
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|\binsert\b/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(alter table trees add column if not exists |create table if not exists tree_join_requests|create (unique )?index if not exists)/, statement.slice(0, 70));
  }
  assert.match(sql, /add column if not exists allow_join_requests boolean not null default false/);
  assert.match(sql, /add column if not exists notify_join_requests boolean not null default false/);
  assert.match(sql, /tree_id\s+uuid not null references trees\(id\) on delete cascade/);
  assert.match(sql, /user_id\s+uuid not null references users\(id\) on delete cascade/);
  assert.match(sql, /decided_by\s+uuid references users\(id\) on delete set null/);
  assert.match(sql, /check \(message is null or char_length\(message\) between 1 and 300\)/);
  assert.match(sql, /check \(status in \('pending', 'accepted', 'declined'\)\)/);
  assert.match(sql, /create unique index if not exists \w+ on tree_join_requests \(tree_id, user_id\) where status = 'pending'/);
  assert.match(sql, /on tree_join_requests \(user_id, created_at desc\)/);
  assert.doesNotMatch(migration(), /\r/, 'окончания строк LF');
});

test('сообщение: 300 символов, эмодзи считаются символами, пустое — null', async () => {
  const { normalizeJoinMessage } = await rules();
  assert.deepEqual(normalizeJoinMessage('а'.repeat(300)), { ok: true, value: 'а'.repeat(300) });
  assert.deepEqual(normalizeJoinMessage('а'.repeat(301)), { ok: false });
  assert.deepEqual(normalizeJoinMessage('😀'.repeat(300)), { ok: true, value: '😀'.repeat(300) });
  assert.deepEqual(normalizeJoinMessage('😀'.repeat(301)), { ok: false });
  assert.deepEqual(normalizeJoinMessage('  ' + 'а'.repeat(300) + '  '), { ok: true, value: 'а'.repeat(300) });
  assert.deepEqual(normalizeJoinMessage('   '), { ok: true, value: null });
  assert.deepEqual(normalizeJoinMessage(undefined), { ok: true, value: null });
  assert.deepEqual(normalizeJoinMessage(null), { ok: true, value: null });
  assert.deepEqual(normalizeJoinMessage(5), { ok: false });
});

const OK = { treeAllows: true, isOwner: false, isMember: false, requesterAdult: true, hasPending: false, inCooldown: false, hourlyCount: 0, pendingCount: 0 };

test('можно ли подать запрос: порядок проверок и коды', async () => {
  const { decideJoin } = await rules();
  assert.deepEqual(decideJoin(OK), { ok: true });
  assert.deepEqual(decideJoin({ ...OK, treeAllows: false }), { ok: false, status: 404, error: 'TREE_NOT_FOUND' });
  assert.deepEqual(decideJoin({ ...OK, isOwner: true }), { ok: false, status: 400, error: 'OWN_TREE' });
  assert.deepEqual(decideJoin({ ...OK, isMember: true }), { ok: false, status: 409, error: 'ALREADY_MEMBER' });
  assert.deepEqual(decideJoin({ ...OK, requesterAdult: false }), { ok: false, status: 403, error: 'ADULT_REQUIRED' });
  assert.deepEqual(decideJoin({ ...OK, hasPending: true }), { ok: false, status: 409, error: 'ALREADY_PENDING' });
  assert.deepEqual(decideJoin({ ...OK, inCooldown: true }), { ok: false, status: 429, error: 'JOIN_COOLDOWN' });
  // существование и настройка чужого дерева не раскрываются проверками запросившего
  assert.equal(decideJoin({ ...OK, treeAllows: false, isOwner: true, requesterAdult: false }).status, 404);
});

test('лимиты: 5 в час проходят, 6-й нет; открытых — 19 проходит, 20-й нет', async () => {
  const { decideJoin } = await rules();
  assert.equal(decideJoin({ ...OK, hourlyCount: 4 }).ok, true);
  assert.deepEqual(decideJoin({ ...OK, hourlyCount: 5 }), { ok: false, status: 429, error: 'TOO_MANY_REQUESTS' });
  assert.equal(decideJoin({ ...OK, pendingCount: 19 }).ok, true);
  assert.deepEqual(decideJoin({ ...OK, pendingCount: 20 }), { ok: false, status: 429, error: 'TOO_MANY_PENDING' });
});

test('письмо владельцу: включено, активен, не больше 10 за сутки', async () => {
  const { shouldMailOwner } = await rules();
  assert.equal(shouldMailOwner({ notifyEnabled: true, ownerActive: true, countLast24h: 1 }), true);
  assert.equal(shouldMailOwner({ notifyEnabled: true, ownerActive: true, countLast24h: 10 }), true);
  assert.equal(shouldMailOwner({ notifyEnabled: true, ownerActive: true, countLast24h: 11 }), false);
  assert.equal(shouldMailOwner({ notifyEnabled: false, ownerActive: true, countLast24h: 1 }), false);
  assert.equal(shouldMailOwner({ notifyEnabled: true, ownerActive: false, countLast24h: 1 }), false);
});

test('настройки: письма только при включённом приёме; выключение приёма выключает письма', async () => {
  const { applyJoinSettings } = await rules();
  const off = { allowJoinRequests: false, notifyJoinRequests: false };
  assert.deepEqual(applyJoinSettings(off, { notifyJoinRequests: true }), { ok: false, error: 'REQUESTS_NOT_ALLOWED' });
  assert.equal(applyJoinSettings(off, { allowJoinRequests: true, notifyJoinRequests: true }).ok, true);
  const on = { allowJoinRequests: true, notifyJoinRequests: true };
  assert.deepEqual(applyJoinSettings(on, { allowJoinRequests: false }).merged, { allowJoinRequests: false, notifyJoinRequests: false });
  assert.deepEqual(applyJoinSettings(on, { notifyJoinRequests: false }).merged, { allowJoinRequests: true, notifyJoinRequests: false });
});

test('модуль роутера загружается без ошибок выполнения (ловит необъявленные имена, которые не видит node --check)', async () => {
  process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@127.0.0.1:1/gamlb_test_import_only';
  const module = await import('../src/joinRequests.js');
  assert.equal(typeof module.default, 'function', 'экспортируется express-роутер');
  assert.equal(typeof module.default.handle, 'function');
  const routes = module.default.stack.filter((layer) => layer.route).map((layer) => Object.keys(layer.route.methods)[0] + ' ' + layer.route.path);
  assert.deepEqual(routes.sort(), [
    'get /trees/:treeId/access-settings',
    'get /trees/:treeId/join-requests',
    'patch /trees/:treeId/access-settings',
    'post /trees/:treeId/join-requests',
    'post /trees/:treeId/join-requests/:requestId/accept',
    'post /trees/:treeId/join-requests/:requestId/decline'
  ]);
});

test('роутер смонтирован за requireUser, под общий лимит', () => {
  const server = read('server.js');
  assert.match(server, /import joinRequestsRouter from '\.\/joinRequests\.js';/);
  assert.match(server, /app\.use\('\/api', requireUser, joinRequestsRouter\);/);
  // лимит на каждом маршруте, а не на весь роутер: иначе он задевает соседние маршруты под /api (ДНК и др.)
  const src = read('joinRequests.js');
  assert.doesNotMatch(src, /router\.use\(/);
  const routes = src.match(/^router\.(get|post|patch|delete)\('[^']+'.*$/gm) || [];
  assert.equal(routes.length, 6, 'маршрутов: ' + routes.length);
  for (const line of routes) assert.match(line, /callLimiter/, line);
});

test('настройки и список — только владелец дерева; чужое и неверный id отвечают 404', () => {
  const src = read('joinRequests.js');
  assert.match(src, /select id, name, allow_join_requests, notify_join_requests from trees where id = \$1 and owner_id = \$2/);
  for (const header of ["router.get('/trees/:treeId/access-settings'", "router.patch('/trees/:treeId/access-settings'", "router.get('/trees/:treeId/join-requests'"]) {
    const body = routeBody(src, header);
    assert.match(body, /uuid\.safeParse\(req\.params\.treeId\)/, header);
    assert.match(body, /ownedTree\(id\.data, req\.user\.id\)/, header);
    assert.match(body, /notFound\(res\)/, header);
  }
  assert.match(routeBody(src, "router.patch('/trees/:treeId/access-settings'"), /settingsSchema\.safeParse/);
  assert.match(src, /z\.object\(\{ allowJoinRequests: z\.boolean\(\), notifyJoinRequests: z\.boolean\(\) }\)\.partial\(\)\.strict\(\)/);
});

test('список для владельца: имя по visibleName, без e-mail и даты рождения, только pending и активные', () => {
  const body = routeBody(read('joinRequests.js'), "router.get('/trees/:treeId/join-requests'");
  const select = body.slice(body.indexOf('select r.id'), body.indexOf('from tree_join_requests'));
  assert.doesNotMatch(select, /email|birth_date/);
  assert.match(body, /r\.status = 'pending'/);
  assert.match(body, /coalesce\(u\.status, 'active'\) = 'active'/);
  assert.match(body, /visibleName\(/);
  assert.doesNotMatch(body, /email\s*:|birthDate\s*:/);
});

test('подача: транзакция с замком, взрослый с датой рождения, вставка после проверок, 23505 → 409', () => {
  const body = routeBody(read('joinRequests.js'), "router.post('/trees/:treeId/join-requests'");
  assert.match(body, /createLimiter/);
  assert.match(body, /withTransaction\(/);
  assert.match(body, /pg_advisory_xact_lock\(hashtext\(\$1\)\)/);
  assert.match(body, /canAuthorComment\(\{ birthDate: requester && requester\.birth_date }, today\)/);
  assert.match(body, /decideJoin\(\{/);
  assert.ok(body.indexOf('decideJoin(') < body.indexOf('insert into tree_join_requests'), 'проверки до вставки');
  assert.match(body, /error\.code === '23505'/);
  assert.match(body, /in_cooldown/);
  assert.match(body, /status <> 'pending'\s+and decided_at > now\(\) - interval '24 hours'/);
  assert.match(body, /created_at > now\(\) - interval '1 hour'/);
  assert.match(body, /!treeRow \|\| !treeRow\.allow_join_requests/);
  // письмо — после коммита, без имени и текста
  assert.ok(body.indexOf('sendJoinRequestEmail(') > body.indexOf('withTransaction('));
  assert.doesNotMatch(body.slice(body.indexOf('sendJoinRequestEmail(')), /sendJoinRequestEmail\([^)]*(message|name)/);
});

test('решение владельца: принятие — статус и tree_access в одной транзакции, права только у владельца', () => {
  const src = read('joinRequests.js');
  const start = src.indexOf('async function decide');
  const body = src.slice(start, src.indexOf('router.post(\'/trees/:treeId/join-requests/:requestId/accept\''));
  assert.match(body, /withTransaction\(/);
  assert.match(body, /ownedTree\(treeId\.data, req\.user\.id, db\)/);
  assert.match(body, /for update/);
  assert.match(body, /ALREADY_DECIDED/);
  // вставка — в treeAccessPublic.js; здесь она вызывается на клиенте транзакции решения, до ответа
  assert.match(body, /grantTreeAccess\(db, \{ treeId: tree\.id, userId: row\.user_id, grantedBy: req\.user\.id \}\)/);
  assert.ok(body.indexOf('grantTreeAccess(') > body.indexOf('withTransaction('), 'доступ выдаётся внутри транзакции');
  assert.ok(body.indexOf('grantTreeAccess(') < body.indexOf('return { status: 204'), 'доступ выдаётся до ответа');
  assert.doesNotMatch(body, /insert into tree_access/i, 'в роутере нет собственной вставки доступа');
  assert.match(read('treeAccessPublic.js'), /insert into tree_access\(tree_id,user_id,granted_by\) values\(\$1,\$2,\$3\) on conflict \(tree_id,user_id\) do nothing/);
  assert.match(body, /if \(accept\)/);
  assert.match(src, /router\.post\('\/trees\/:treeId\/join-requests\/:requestId\/accept'/);
  assert.match(src, /router\.post\('\/trees\/:treeId\/join-requests\/:requestId\/decline'/);
  // доступ выдаётся только отсюда
  assert.doesNotMatch(read('profiles.js'), /insert into tree_access/i);
});

test('сообщение запросившему о решении: три языка, без названия дерева, имён и текста запроса', async () => {
  const { decisionMessage } = await rules();
  for (const accepted of [true, false]) {
    const { title, body } = decisionMessage(accepted);
    assert.ok(title.length > 0 && title.length <= 200, 'заголовок до 200 знаков: ' + title.length);
    assert.ok(body.length <= 5000);
    for (const lang of ['Beitrittsanfrage', 'Join request', 'Запрос на присоединение']) assert.match(title, new RegExp(lang), lang);
    assert.equal(body.split('\n\n').length, 3, 'три абзаца: DE, EN, RU');
    assert.doesNotMatch(title + body, /\$\{|undefined|null/);
  }
  const yes = decisionMessage(true); const no = decisionMessage(false);
  // названия раздела совпадают с заголовком блока в интерфейсе (cab-shared-title) на трёх языках
  const i18n = readFileSync(new URL('../../web/src/i18n.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const label of ['Freigegebene Stammbäume', 'Shared with me', 'Деревья с доступом']) {
    assert.ok(i18n.includes(`'cab-shared-title': '${label}'`), 'нет подписи в интерфейсе: ' + label);
    assert.ok(yes.body.includes(label), 'в сообщении нет названия раздела: ' + label);
  }
  assert.match(yes.title, /angenommen/); assert.match(yes.title, /accepted/); assert.match(yes.title, /принят/);
  assert.match(no.title, /abgelehnt/); assert.match(no.title, /declined/); assert.match(no.title, /отклонён/);
  assert.notEqual(yes.body, no.body);
});

test('решение: сообщение запросившему пишется после коммита, без отправителя, без отмены решения при сбое', () => {
  const src = read('joinRequests.js');
  const start = src.indexOf('async function decide');
  const body = src.slice(start, src.indexOf("router.post('/trees/:treeId/join-requests/:requestId/accept'"));
  assert.match(body, /return \{ status: 204, requesterId: row\.user_id }/);
  // вставка — в messagesPublic.js; здесь вызывается после транзакции, без отправителя и только активному получателю
  assert.ok(body.indexOf('sendMessage(') > body.lastIndexOf('withTransaction('), 'сообщение после транзакции');
  assert.ok(body.indexOf('sendMessage(') > body.indexOf('return { status: 204'), 'сообщение после решения');
  assert.match(body, /sendMessage\(getDb\(\), \{\s*recipientId: outcome\.requesterId, senderId: null, title: message\.title, body: message\.body, onlyIfRecipientActive: true\s*\}\)/);
  assert.doesNotMatch(body, /insert into messages/i, 'в роутере нет собственной вставки сообщения');
  const messagesPublic = read('messagesPublic.js');
  assert.match(messagesPublic, /insert into messages \(recipient_id, sender_id, title, body\)\s+select \$1::uuid, \$2::uuid, \$3::text, \$4::text/);
  assert.match(messagesPublic, /coalesce\(status, 'active'\) = 'active'/);
  assert.match(body, /decisionMessage\(accept\)/);
  assert.match(body, /\.catch\(\(error\) => console\.error\(/);
  assert.doesNotMatch(body.slice(body.indexOf('sendMessage(')), /req\.user\.id/, 'отправитель не владелец');
});

test('письмо владельцу без имени запросившего и без текста сообщения', () => {
  const mailer = read('mailer.js');
  const start = mailer.indexOf('export async function sendJoinRequestEmail');
  assert.ok(start >= 0);
  const body = mailer.slice(start, mailer.indexOf('\n}\n', start));
  assert.match(body, /sendJoinRequestEmail\(email\)/);
  assert.doesNotMatch(body, /\$\{/, 'в письмо ничего не подставляется');
});

test('GET /trees не отдаёт настройки приёма запросов участникам дерева', () => {
  const src = read('genealogy.js');
  assert.match(src, /if \(row\.role === 'owner'\) return row;/);
  assert.match(src, /const \{ allow_join_requests, notify_join_requests, \.\.\.rest } = row;/);
});

test('профиль участника: список деревьев только читает, без миграции 034 пуст', () => {
  const profiles = read('profiles.js');
  const start = profiles.indexOf('async function joinableTrees');
  const body = profiles.slice(start, profiles.indexOf('\n}\n', start));
  assert.match(body, /t\.owner_id = \$1 and t\.allow_join_requests/);
  assert.match(body, /not exists \(select 1 from tree_access a where a\.tree_id = t\.id and a\.user_id = \$2\)/);
  assert.match(body, /error\.code === '42P01' \|\| error\.code === '42703'/);
  assert.doesNotMatch(body, /insert into|update |delete from/i);
  const get = routeBody(profiles, "router.get('/members/:userId'");
  assert.match(get, /joinableTrees: isSelf \? \[] : await joinableTrees\(user\.id, req\.user\.id\)/);
  assert.match(get, /viewerAdult: viewerMayWrite/);
});
