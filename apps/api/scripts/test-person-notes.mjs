// Заметки человека: GET /trees/:treeId/people/:personId/notes (миграция 020).
//
// Решение владельца 11.10.2026: заметки из GRanDMA показываются во вкладке
// «Заметки» боковой панели. Приватность та же, что у списка людей: владелец
// видит всё; участник — заметки умерших, но не живых; скрытого человека и
// чужое дерево не видно вовсе. Служебные записи импорта (refn, chan, fgrave)
// наружу не отдаются.
//
// Скрипт создаёт своё дерево и удаляет только его.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет деревья и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const OWNER = { id: 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1', role: 'user', name: 'Владелец (заметки)' };
const MEMBER = { id: 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2', role: 'user', email: 'notes-member@example.com' };
const STRANGER = { id: 'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3', role: 'user', email: 'notes-stranger@example.com' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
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

const created = [];

async function run() {
  for (const [id, email, name] of [
    [OWNER.id, 'notes-owner@example.com', OWNER.name],
    [MEMBER.id, MEMBER.email, 'Участник (заметки)'],
    [STRANGER.id, STRANGER.email, 'Чужой (заметки)']
  ]) {
    await getDb().query(
      `insert into users(id, email, name, role, status) values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }

  console.log('Дерево владельца');
  let r = await request('POST', '/trees', { name: 'Тестовое древо (заметки)', description: 'скрипт test-person-notes' });
  check('дерево создано', r.status === 201, r.body);
  const tree = r.body.tree.id;
  created.push(tree);
  r = await request('POST', '/trees', { name: 'Другое древо (заметки)', description: 'скрипт test-person-notes' });
  const otherTree = r.body.tree.id;
  created.push(otherTree);

  const add = async (treeId, person) => (await request('POST', `/trees/${treeId}/people`, person)).body.person.id;
  const dead = await add(tree, { givenName: 'Verstorben', surname: 'Notiz', sex: 'male', birthDate: '1900', deathDate: '1970', livingStatus: 'deceased' });
  const living = await add(tree, { givenName: 'Lebendig', surname: 'Notiz', sex: 'male', birthDate: '1990', livingStatus: 'living' });
  const hidden = await add(tree, { givenName: 'Versteckt', surname: 'Notiz', sex: 'male', birthDate: '1890', deathDate: '1950', livingStatus: 'deceased', privacyStatus: 'private' });
  const foreign = await add(otherTree, { givenName: 'Fremd', surname: 'Notiz', sex: 'male', livingStatus: 'deceased', deathDate: '1960' });

  const db = getDb();
  const deathEvent = (await db.query("select id from events where person_id = $1 and event_type = 'death'", [dead])).rows[0].id;
  const note = (personId, eventId, kind, body) =>
    db.query('insert into person_notes(tree_id, person_id, event_id, kind, body) values ($1,$2,$3,$4,$5)', [tree, personId, eventId, kind, body]);
  await note(dead, null, 'note', 'Er wanderte aus.\nZweite Zeile.');
  await note(dead, deathEvent, 'event_note', 'Beerdigt in Halbstadt.');
  await note(dead, null, 'refn', '160ve');
  await note(dead, null, 'chan', '1 OCT 2026');
  await note(dead, null, 'fgrave', '147246771');
  await note(living, null, 'note', 'Geheime Notiz eines Lebenden');
  await note(hidden, null, 'note', 'Notiz einer versteckten Person');

  r = await request('POST', `/trees/${tree}/access`, { email: MEMBER.email });
  check('участнику выдан доступ', r.status === 201, r.body);

  console.log('Владелец');
  r = await request('GET', `/trees/${tree}/people/${dead}/notes`);
  check('200', r.status === 200, r.body);
  const kinds = (r.body.notes || []).map((n) => n.kind).sort();
  check('отдаются заметка человека и заметка события', JSON.stringify(kinds) === JSON.stringify(['event_note', 'note']), kinds);
  check('служебные refn, chan, fgrave не отдаются', !JSON.stringify(r.body).match(/160ve|1 OCT 2026|147246771/), r.body);
  check('текст заметки как есть, с переводом строки', r.body.notes.find((n) => n.kind === 'note')?.body === 'Er wanderte aus.\nZweite Zeile.', r.body);
  check('у заметки события виден тип события', r.body.notes.find((n) => n.kind === 'event_note')?.eventType === 'death', r.body);
  r = await request('GET', `/trees/${tree}/people/${living}/notes`);
  check('владелец видит заметку своего живого', r.status === 200 && r.body.notes.length === 1, r.body);
  r = await request('GET', `/trees/${tree}/people/${hidden}/notes`);
  check('владелец видит заметку скрытого человека', r.status === 200 && r.body.notes.length === 1, r.body);

  console.log('Участник');
  current = MEMBER;
  r = await request('GET', `/trees/${tree}/people/${dead}/notes`);
  check('заметки умершего видны', r.status === 200 && r.body.notes.length === 2, r.body);
  r = await request('GET', `/trees/${tree}/people/${living}/notes`);
  check('заметок живого нет, и никакого текста', r.status === 200 && r.body.notes.length === 0 && !JSON.stringify(r.body).includes('Geheime'), r.body);
  r = await request('GET', `/trees/${tree}/people/${hidden}/notes`);
  check('скрытый человек — 404', r.status === 404, r.body);

  console.log('Чужой и неверные адреса');
  current = STRANGER;
  r = await request('GET', `/trees/${tree}/people/${dead}/notes`);
  check('чужому дерево недоступно — 404', r.status === 404, r.body);
  current = OWNER;
  r = await request('GET', `/trees/${tree}/people/${foreign}/notes`);
  check('человек из другого дерева — 404', r.status === 404, r.body);
  r = await request('GET', `/trees/${tree}/people/не-uuid/notes`);
  check('неверный идентификатор — 404, а не 500', r.status === 404, r.body);

  console.log('Удаление своих деревьев');
  for (const id of [...created]) {
    r = await request('DELETE', `/trees/${id}`);
    check('дерево удалено', r.status === 204, r.body);
  }
  created.length = 0;
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    for (const id of created) await getDb().query('delete from trees where id=$1', [id]).catch(() => {});
    server.close();
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
