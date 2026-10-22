// Тест меню колоний: целостность ссылок в загруженных данных плюс сквозная
// проверка API — дерево, фильтры тем, предложения и их модерация.
// Разрушающий (создаёт тестовые темы/предложения), поэтому запускается только
// на базе с "test" в имени — та же защита, что в test-forum.mjs.

import express from 'express';
import { getDb } from '../src/db.js';
import communityRouter from '../src/community.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт тестовые темы и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const AUTHOR = { id: '11111111-1111-1111-1111-111111111111', role: 'user' };
const ADMIN = { id: '22222222-2222-2222-2222-222222222222', role: 'admin' };
let current = AUTHOR;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', communityRouter);
app.use((err, _req, res, _next) => { res.status(500).json({ error: err.message }); });
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}
async function json(method, url, body) {
  const res = await fetch(base + url, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
}

// Тестовый автор заводится здесь же: на копии с дампом продакшна этого uuid
// нет, и предложения по селениям падали бы на внешнем ключе created_by.
async function seedTestUsers() {
  await getDb().query(
    'insert into users (id, email, name, password_hash, role) values ($1,$2,$3,$4,$5) on conflict do nothing',
    [AUTHOR.id, 'a@example.com', 'Автор', 'x', 'user']);
}

async function main() {
  await seedTestUsers();
  console.log('Целостность загруженных данных (прямой SQL, без API)');
  const headings = (await getDb().query('select id from forum_colony_headings')).rows.map(r => r.id);
  const mothers = (await getDb().query('select id, heading_id from forum_mother_colonies')).rows;
  const settlements = (await getDb().query('select id, mother_colony_id, name_de, name_ru from forum_settlements')).rows;

  check('12 заголовков', headings.length === 12, headings.length);
  check('36 материнских колоний', mothers.length === 36, mothers.length);
  check('573 села', settlements.length === 573, settlements.length);

  const headingSet = new Set(headings);
  const badMotherRefs = mothers.filter(m => !headingSet.has(m.heading_id));
  check('все mother_colonies ссылаются на существующий heading', badMotherRefs.length === 0, badMotherRefs);

  const motherSet = new Set(mothers.map(m => m.id));
  const badSettlementRefs = settlements.filter(s => !motherSet.has(s.mother_colony_id));
  check('все settlements ссылаются на существующую mother_colony', badSettlementRefs.length === 0, badSettlementRefs);

  const namelessSettlements = settlements.filter(s => !s.name_de && !s.name_ru);
  check('у каждого села есть хотя бы одно название', namelessSettlements.length === 0, namelessSettlements);

  const ids = settlements.map(s => s.id);
  check('id сёл уникальны', new Set(ids).size === ids.length);

  console.log('Дерево через API');
  let r = await json('GET', '/forum/colonies');
  check('дерево отдаёт 12 заголовков', r.body.headings.length === 12, r.body.headings.length);
  const khortitsa = r.body.headings.find(h => h.id === 'khortitsa');
  check('у Хортицы одна материнская колония', khortitsa.motherColonies.length === 1, khortitsa.motherColonies.length);
  check('у колонии Хортица 21 село', khortitsa.motherColonies[0].settlements.length === 21, khortitsa.motherColonies[0].settlements.length);
  const flatSettlements = r.body.headings.flatMap(h => h.motherColonies.flatMap(m => m.settlements));
  check('дерево целиком отдаёт все 573 села', flatSettlements.length === 573, flatSettlements.length);
  const molochnaLutheran = r.body.headings.find(h => h.id === 'molochna').motherColonies
    .find(m => m.id === 'mc_22');
  check('needs_verification виден через API', molochnaLutheran.settlements.some(s => s.status === 'needs_verification'));

  console.log('Привязка темы к селу и фильтрация');
  const settlementId = 'st_215'; // Chortitza, основана в 1789
  r = await json('POST', '/forum/topics', { title: 'Тема про Хортицу', category: 'volga', settlementId, rubricIds: ['black_sea'] });
  check('тема с привязкой к селу создана', r.status === 201, r.body);
  const topicWithSettlement = r.body.topic;
  check('заголовок выведен из села на сервере', topicWithSettlement.colony_heading_id === 'khortitsa', topicWithSettlement.colony_heading_id);
  check('settlement_id сохранён', topicWithSettlement.settlement_id === settlementId);

  r = await json('POST', '/forum/topics', { title: 'Подделанный заголовок', category: 'volga', settlementId, colonyHeadingId: 'prussia', rubricIds: ['black_sea'] });
  check('заголовок из тела запроса игнорируется, берётся из села', r.body.topic.colony_heading_id === 'khortitsa', r.body.topic.colony_heading_id);

  r = await json('POST', '/forum/topics', { title: 'Плохое село', category: 'volga', settlementId: 'st_nonexistent', rubricIds: ['black_sea'] });
  check('несуществующее село отклонено', r.status === 400 && r.body.error === 'UNKNOWN_SETTLEMENT', r.body);

  r = await json('GET', '/forum/topics?settlement=' + settlementId);
  check('фильтр по селу находит тему', r.body.total_count === 2, r.body.total_count);
  r = await json('GET', '/forum/topics?heading=khortitsa');
  check('фильтр по заголовку находит те же темы', r.body.total_count === 2, r.body.total_count);
  r = await json('GET', '/forum/topics?heading=prussia');
  check('фильтр по чужому заголовку ничего не находит', r.body.total_count === 0, r.body.total_count);
  r = await json('GET', '/forum/topics?heading=nowhere');
  check('неизвестный заголовок отклонён', r.status === 400 && r.body.error === 'UNKNOWN_HEADING', r.body);

  r = await json('GET', '/forum/topics?mother=mc_19');
  check('фильтр по материнской колонии находит темы её сёл', r.body.total_count === 2, r.body.total_count);
  r = await json('GET', '/forum/topics?mother=mc_20');
  check('фильтр по чужой материнской колонии ничего не находит', r.body.total_count === 0, r.body.total_count);
  r = await json('GET', '/forum/topics?mother=mc_nonexistent');
  check('неизвестная материнская колония отклонена', r.status === 400 && r.body.error === 'UNKNOWN_MOTHER_COLONY', r.body);
  r = await json('GET', '/forum/topics?settlement=' + settlementId + '&mother=mc_20');
  check('село сильнее материнской колонии при одновременном задании', r.body.total_count === 2, r.body.total_count);

  console.log('Предложения населённых пунктов');
  r = await json('POST', '/forum/colony-suggestions', { motherColonyId: 'mc_19', nameDe: 'Testdorf', note: 'из старой газеты' });
  check('предложение принято', r.status === 201, r.body);
  const suggestionId = r.body.suggestion.id;
  check('статус pending', r.body.suggestion.status === 'pending');

  r = await json('POST', '/forum/colony-suggestions', { motherColonyId: 'mc_19' });
  check('предложение без названия отклонено', r.status === 400 && r.body.error === 'INVALID_INPUT', r.body);

  r = await json('POST', '/forum/colony-suggestions', { motherColonyId: 'mc_nonexistent', nameDe: 'X' });
  check('предложение с несуществующей колонией отклонено', r.status === 400 && r.body.error === 'UNKNOWN_MOTHER_COLONY', r.body);

  r = await json('GET', '/forum/colony-suggestions');
  check('обычный пользователь не видит общую очередь', r.status === 403, r.body);
  r = await json('GET', '/forum/colony-suggestions?mine=1');
  check('свои предложения пользователь видит', r.body.suggestions.some(s => s.id === suggestionId));

  current = ADMIN;
  r = await json('GET', '/forum/colony-suggestions');
  check('админ видит очередь на рассмотрении', r.body.suggestions.some(s => s.id === suggestionId), r.body.suggestions.length);

  r = await json('POST', '/forum/colony-suggestions/' + suggestionId + '/accept');
  check('админ принимает предложение', r.status === 200, r.body);
  const newSettlementId = r.body.settlementId;

  r = await json('GET', '/forum/colonies');
  const mc19 = r.body.headings.find(h => h.id === 'khortitsa').motherColonies.find(m => m.id === 'mc_19');
  check('принятое село появилось в дереве', mc19.settlements.some(s => s.id === newSettlementId), mc19.settlements.map(s => s.id));
  check('в дереве теперь 574 села', r.body.headings.flatMap(h => h.motherColonies.flatMap(m => m.settlements)).length === 574);

  r = await json('POST', '/forum/colony-suggestions/' + suggestionId + '/accept');
  check('повторное принятие того же предложения отклонено', r.status === 404, r.body);

  current = AUTHOR;
  r = await json('POST', '/forum/colony-suggestions', { motherColonyId: 'mc_19', nameDe: 'Второе' });
  const secondId = r.body.suggestion.id;
  current = ADMIN;
  r = await json('POST', '/forum/colony-suggestions/' + secondId + '/reject');
  check('админ отклоняет предложение', r.status === 204, r.body);
  r = await json('GET', '/forum/colony-suggestions');
  check('отклонённое предложение ушло из очереди', !r.body.suggestions.some(s => s.id === secondId));

  current = AUTHOR;
  r = await json('POST', '/forum/colony-suggestions/' + secondId + '/reject');
  check('обычный пользователь не может решать за админа', r.status === 403, r.body);

  // очистка тестовых данных
  await getDb().query("delete from forum_topics where title in ('Тема про Хортицу', 'Подделанный заголовок')");
  await getDb().query("delete from forum_settlements where id in ($1, $2)", [newSettlementId, 'st_nonexistent']);
  await getDb().query("delete from forum_settlement_suggestions where mother_colony_id = 'mc_19'");

  console.log(failures === 0 ? '\nВсе проверки пройдены' : `\nПровалов: ${failures}`);
  server.close();
  await getDb().end();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
