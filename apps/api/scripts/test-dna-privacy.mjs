// Проверка приватности совпадений ДНК и Y-ДНК с чужими деревьями
// (dna.js GET /trees/:treeId/dna/profiles/:profileId/matches, ydna.js
// GET /trees/:treeId/ydna). До 02.10 совпадения отдавали имя, фамилию и
// полные даты рождения и смерти людей из чужих деревьев — в том числе живых,
// скрытых владельцем и из приватных деревьев.
//
// Решение владельца 02.10: чужим живые не показываются нигде. Ожидается для
// людей из чужого дерева:
//   - умерший и не скрытый — как раньше: имя и даты;
//   - живой или скрытый — «<Private> Фамилия», без имени, дат и возраста.
// Свои люди (из своего же дерева) показываются полностью.
//
// Совпадения вставляются в базу напрямую — так их пишет фоновое сравнение
// (dnaQueue.js), сырые файлы ДНК для теста не нужны. Скрипт создаёт свои
// деревья и удаляет только их.

import express from 'express';
import { getDb } from '../src/db.js';
import genealogyRouter from '../src/genealogy.js';
import dnaRouter from '../src/dna.js';
import ydnaRouter from '../src/ydna.js';
import dnaToolsRouter from '../src/dnaTools.js';
import { DNA_CONSENT_VERSION } from '../src/dnaConsent.js';
import { DNA_MATCH_ALGORITHM_VERSION } from '../src/dnaMatcher.js';

const target = new URL(process.env.DATABASE_URL || 'postgres://invalid/');
if (!['localhost','127.0.0.1'].includes(target.hostname) || target.port !== '55439' ||
    target.pathname !== '/gamlb_dna_audit_test' || target.username !== 'dna_audit') {
  throw Error('Use only isolated localhost:55439/gamlb_dna_audit_test as dna_audit');
}

const { startDnaTestKms } = await import('../tests/helpers/dnaTestKms.mjs');
const kms = await startDnaTestKms();
const OWNER = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', role: 'user' };
const OTHER = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', role: 'user' };
let current = OWNER;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', genealogyRouter);
app.use('/api', dnaRouter);
app.use('/api', ydnaRouter);
app.use('/api', dnaToolsRouter);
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

async function seedTestUsers() {
  const rows = [
    [OWNER.id, 'dna-owner@example.com', 'Владелец (ДНК)'],
    [OTHER.id, 'dna-other@example.com', 'Чужой (ДНК)']
  ];
  for (const [id, email, name] of rows) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, 'user', 'active') on conflict (id) do nothing`,
      [id, email, name]
    );
  }
}

const created = [];

async function createTree(user, name) {
  current = user;
  const r = await request('POST', '/trees', { name, description: 'скрипт test-dna-privacy' });
  check(`дерево «${name}» создано`, r.status === 201 && r.body?.tree?.id, r.body);
  created.push([user, r.body.tree.id]);
  return r.body.tree.id;
}

async function addPerson(treeId, person) {
  const r = await request('POST', `/trees/${treeId}/people`, person);
  check(`персона ${person.givenName} ${person.surname} добавлена`, r.status === 201 && r.body?.person?.id, r.body);
  return r.body?.person?.id;
}

// Сравнение и показ совпадений — только при согласии (WORK_PLAN, Безопасность, 1.26),
// поэтому наборы по умолчанию получают его; consent: false оставляет набор без согласия.
async function addProfile(treeId, personId, { consent = true } = {}) {
  const r = await request('POST', `/trees/${treeId}/dna/profiles`, {
    personId, testingCompany: 'Testlabor', yHaplogroup: 'R1a-M417', yHaplogroupSource: 'Synthetic privacy test report'
  });
  check('набор ДНК добавлен', r.status === 201 && r.body?.profile?.id, r.body);
  check('новый набор без согласия и с выключенным сравнением', r.body?.profile?.share_for_matching === false && r.body?.profile?.consent_active === false, r.body?.profile);
  const id = r.body?.profile?.id;
  if (consent) {
    const c = await request('POST', `/trees/${treeId}/dna/profiles/${id}/consent`, { version: DNA_CONSENT_VERSION });
    check('согласие на набор дано', c.status === 201 && c.body?.profile?.consent_active === true, c.body);
    const lineage = await request('PATCH', `/trees/${treeId}/dna/profiles/${id}/lineage-consent/y`, { enabled: true, version: '2026-10-lineage-v1' });
    check('отдельное согласие Y-ДНК дано', lineage.status === 200 && lineage.body.enabled === true, lineage.body);
  }
  return id;
}

// Совпадение так, как его записывает dnaQueue.js: подпись — имя и фамилия.
async function addMatch(profileId, otherProfileId, name) {
  await getDb().query(
    `insert into dna_matches (profile_id, matched_profile_id, matched_name, shared_cm, is_auto, computed_at, algorithm_version)
     values ($1, $2, $3, 120, true, now(), ${DNA_MATCH_ALGORITHM_VERSION})`,
    [profileId, otherProfileId, name]
  );
}

async function run() {
  await seedTestUsers();

  console.log('Моё дерево');
  const mine = await createTree(OWNER, 'Тестовое древо (ДНК, моё)');
  const me = await addPerson(mine, { givenName: 'Ich', surname: 'Eigen', sex: 'male', birthDate: '1970', livingStatus: 'living' });
  const myBrother = await addPerson(mine, { givenName: 'Bruder', surname: 'Eigen', sex: 'male', birthDate: '1972', livingStatus: 'living' });
  current = OWNER;
  const myProfile = await addProfile(mine, me);
  const brotherProfile = await addProfile(mine, myBrother);

  console.log('Чужое дерево');
  const theirs = await createTree(OTHER, 'Тестовое древо (ДНК, чужое)');
  const dead = await addPerson(theirs, { givenName: 'Tot', surname: 'Fremd', sex: 'male', birthDate: '1900', deathDate: '1960', livingStatus: 'deceased' });
  const living = await addPerson(theirs, { givenName: 'Lebend', surname: 'Fremd', sex: 'male', birthDate: '1980', livingStatus: 'living' });
  const hidden = await addPerson(theirs, { givenName: 'Versteckt', surname: 'Fremd', sex: 'male', birthDate: '1905', deathDate: '1970', livingStatus: 'deceased', privacyStatus: 'private' });
  current = OTHER;
  const deadProfile = await addProfile(theirs, dead);
  const livingProfile = await addProfile(theirs, living);
  const hiddenProfile = await addProfile(theirs, hidden);

  await addMatch(myProfile, deadProfile, 'Tot Fremd');
  await addMatch(myProfile, livingProfile, 'Lebend Fremd');
  await addMatch(myProfile, hiddenProfile, 'Versteckt Fremd');
  await addMatch(myProfile, brotherProfile, 'Bruder Eigen');

  console.log('Совпадения ДНК');
  current = OWNER;
  let r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('запрос совпадений — 200', r.status === 200 && Array.isArray(r.body?.matches), r.body);
  const matches = r.body?.matches || [];
  check('privacy fixture includes all four allowed automatic matches', matches.length === 4, matches);
  await getDb().query('update dna_matches set algorithm_version=1 where profile_id=$1 and matched_profile_id=$2', [myProfile, deadProfile]);
  const stale = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('old algorithm version is hidden', !stale.body?.matches?.some(m => m.matched_profile_id === deadProfile), stale.body);
  await getDb().query(`update dna_matches set algorithm_version=${DNA_MATCH_ALGORITHM_VERSION} where profile_id=$1 and matched_profile_id=$2`, [myProfile, deadProfile]);
  const byProfile = (id) => matches.find((m) => m.matched_profile_id === id) || {};
  const json = JSON.stringify(matches);

  const deadMatch = byProfile(deadProfile);
  check('умерший из чужого дерева — с именем', deadMatch.matched_name === 'Tot Fremd', deadMatch);
  check('умерший из чужого дерева — с датами', deadMatch.matched_birth_date === '1900', deadMatch);

  for (const [label, id, given, birth] of [['живой', livingProfile, 'Lebend', '1980'], ['скрытый', hiddenProfile, 'Versteckt', '1905']]) {
    const m = byProfile(id);
    check(`${label}: вместо имени <Private>, фамилия осталась`, m.matched_name === '<Private> Fremd', m);
    check(`${label}: имени нет нигде в ответе`, !json.includes(given), m);
    check(`${label}: даты рождения и смерти нет`, !m.matched_birth_date && !m.matched_death_date, m);
    check(`${label}: возраста нет`, m.age_range === null, m);
    check(`${label}: год рождения не утёк в ответ`, !JSON.stringify(m).includes(birth), m);
  }

  const brother = byProfile(brotherProfile);
  check('свой живой брат — с именем и датой', brother.matched_name === 'Bruder Eigen' && brother.matched_birth_date === '1972', brother);

  console.log('Совпадения Y-ДНК');
  r = await request('GET', `/trees/${mine}/ydna`);
  check('запрос Y-ДНК — 200', r.status === 200, r.body);
  const people = (r.body?.matches || []).map((m) => m.person);
  check('Y-ДНК: умерший — с именем', people.includes('Tot Fremd'), people);
  // Своих наборов два (я и брат), поэтому каждый чужой встречается дважды.
  check('Y-ДНК: живой и скрытый — <Private> Fremd', people.filter((p) => p === '<Private> Fremd').length === 4, people);
  check('Y-ДНК: имён живого и скрытого нет', !people.some((p) => /Lebend|Versteckt/.test(p || '')), people);

  console.log('Согласие на сравнение (1.26)');
  current = OTHER;
  const noConsent = await addPerson(theirs, { givenName: 'Ohne', surname: 'Zustimmung', sex: 'male', birthDate: '1890', deathDate: '1950', livingStatus: 'deceased' });
  const noConsentProfile = await addProfile(theirs, noConsent, { consent: false });
  await addMatch(myProfile, noConsentProfile, 'Ohne Zustimmung');
  current = OWNER;
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('набор без согласия не виден в списке совпадений', !(r.body?.matches || []).some((m) => m.matched_profile_id === noConsentProfile), r.body);
  r = await request('GET', `/trees/${mine}/ydna`);
  check('набор без согласия не участвует в Y-ДНК', !(r.body?.matches || []).some((m) => m.person === 'Ohne Zustimmung'), r.body);

  current = OTHER;
  r = await request('PATCH', `/trees/${theirs}/dna/profiles/${noConsentProfile}`, { shareForMatching: true });
  check('включить сравнение без согласия — 409 CONSENT_REQUIRED', r.status === 409 && r.body?.error === 'CONSENT_REQUIRED', r.body);
  r = await request('POST', `/trees/${theirs}/dna/profiles/${noConsentProfile}/consent`, { version: 'старая' });
  check('согласие на другую версию текста — 409', r.status === 409 && r.body?.error === 'CONSENT_VERSION_MISMATCH', r.body);
  r = await request('POST', `/trees/${theirs}/dna/profiles/${noConsentProfile}/consent`, { version: DNA_CONSENT_VERSION });
  check('согласие дано — 201', r.status === 201 && r.body?.profile?.consent_active === true && r.body?.profile?.share_for_matching === true, r.body);
  r = await request('POST', `/trees/${theirs}/dna/profiles/${noConsentProfile}/consent`, { version: DNA_CONSENT_VERSION });
  check('повторное согласие ничего не меняет — 200', r.status === 200, r.body);
  const active = await getDb().query('select count(*)::int as n from dna_consents where profile_id=$1 and withdrawn_at is null', [noConsentProfile]);
  check('активная запись согласия одна', active.rows[0].n === 1, active.rows[0]);

  current = OWNER;
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('после согласия обеих сторон совпадение видно', (r.body?.matches || []).some((m) => m.matched_profile_id === noConsentProfile), r.body);
  r = await request('GET', `/trees/${mine}/ydna`);
  check('общего согласия недостаточно для Y-ДНК', !(r.body?.matches || []).some((m) => m.person === 'Ohne Zustimmung'), r.body);
  current = OTHER;
  r = await request('PATCH', `/trees/${theirs}/dna/profiles/${noConsentProfile}/lineage-consent/y`, { enabled: true, version: '2026-10-lineage-v1' });
  check('отдельное согласие Y-ДНК принято', r.status === 200 && r.body?.enabled === true, r.body);
  current = OWNER;
  r = await request('GET', `/trees/${mine}/ydna`);
  check('после отдельного согласия набор участвует в Y-ДНК', (r.body?.matches || []).some((m) => m.person === 'Ohne Zustimmung'), r.body);

  current = OTHER;
  r = await request('DELETE', `/trees/${theirs}/dna/profiles/${noConsentProfile}/consent`);
  check('отзыв согласия выключает сравнение', r.status === 200 && r.body?.profile?.consent_active === false && r.body?.profile?.share_for_matching === false, r.body);
  r = await request('POST', `/trees/${theirs}/dna/profiles/${noConsentProfile}/consent`, { version: DNA_CONSENT_VERSION });
  check('повторное согласие после отзыва — новая запись', r.status === 201, r.body);
  r = await request('PATCH', `/trees/${theirs}/dna/profiles/${noConsentProfile}`, { shareForMatching: false });
  check('PATCH shareForMatching:false отзывает согласие', r.status === 200 && r.body?.profile?.consent_active === false, r.body);
  r = await request('PATCH', `/trees/${theirs}/dna/profiles/${noConsentProfile}`, { shareForMatching: true });
  check('после такого отзыва включить без согласия нельзя — 409', r.status === 409, r.body);
  current = OWNER;
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  check('после отзыва другая сторона совпадения не видит', !(r.body?.matches || []).some((m) => m.matched_profile_id === noConsentProfile), r.body);
  const kept = await getDb().query('select count(*)::int as n from dna_matches where profile_id=$1 and matched_profile_id=$2', [myProfile, noConsentProfile]);
  check('сама строка совпадения не удалена', kept.rows[0].n === 1, kept.rows[0]);
  const history = await getDb().query('select count(*)::int as n from dna_consents where profile_id=$1 and withdrawn_at is not null', [noConsentProfile]);
  check('отозванные записи согласия остались историей (отзыв через DELETE и через PATCH)', history.rows[0].n === 2, history.rows[0]);
  r = await request('GET', `/trees/${mine}/dna/profiles`);
  const own = (r.body?.profiles || []).find((p) => p.id === myProfile);
  check('счётчик совпадений профиля учитывает фильтр согласия', own && own.match_count === 4, own);

  console.log('Согласия при загрузке и раскрытие профиля (этап 2)');
  current = OWNER;
  const bare = await addProfile(mine, undefined, { consent: false });
  const upload = async (fields) => {
    const form = new FormData();
    form.append('file', new Blob(['rsid\tchromosome\tposition\tgenotype\n']), 'raw.txt');
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const res = await fetch(`${base}/trees/${mine}/dna/profiles/${bare}/file`, { method: 'POST', body: form });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  let up = await upload({});
  check('загрузка файла без согласий — 409 CONSENT_REQUIRED, нужны оба', up.status === 409 && up.body?.error === 'CONSENT_REQUIRED' && up.body.missing.join() === 'rights,storage', up);
  up = await upload({ rights: 'true', consentVersion: DNA_CONSENT_VERSION });
  check('только право на данные — 409, не хватает хранения', up.status === 409 && up.body?.missing?.join() === 'storage', up);
  const docs = await getDb().query('select count(*)::int as n from documents where tree_id=$1', [mine]);
  check('отклонённая загрузка не оставила документа в базе', docs.rows[0].n === 0, docs.rows[0]);
  up = await upload({ rights: 'true', storage: 'true', consentVersion: 'старая' });
  check('согласия на другую версию текста — 409', up.status === 409 && up.body?.error === 'CONSENT_VERSION_MISMATCH', up);
  up = await upload({ rights: 'true', storage: 'true', consentVersion: DNA_CONSENT_VERSION });
  check('оба согласия даны вместе с файлом — 201', up.status === 201 && up.body?.documentId, up);
  const given = await getDb().query("select kind from dna_consent_grants where profile_id=$1 and withdrawn_at is null order by kind", [bare]);
  check('в базе записаны именно rights и storage, раскрытия нет', given.rows.map((x) => x.kind).join() === 'rights,storage', given.rows);
  r = await request('GET', `/trees/${mine}/dna/profiles`);
  const bareRow = (r.body?.profiles || []).find((p) => p.id === bare);
  check('в списке наборов: rights и storage активны, раскрытие и сравнение выключены', bareRow?.rights_active === true && bareRow?.storage_active === true && bareRow?.disclosure_active === false && bareRow?.consent_active === false, bareRow);

  const foreignFields = (list, id) => list.find((m) => m.matched_profile_id === id) || {};
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  let theirDead = foreignFields(r.body?.matches || [], deadProfile);
  check('без раскрытия: ни владельца, ни названия дерева, ни его id, ни фамилий', theirDead.matched_owner_name === null && theirDead.matched_tree_name === null && theirDead.matched_tree_id === null && theirDead.shared_surnames?.length === 0, theirDead);
  check('без раскрытия остаются имя умершего и сантиморганы', theirDead.matched_name === 'Tot Fremd' && Number(theirDead.shared_cm) === 120, theirDead);

  r = await request('POST', `/trees/${mine}/dna/profiles/${myProfile}/grants/disclosure`, { version: DNA_CONSENT_VERSION });
  check('раскрытие дано только мной — 201', r.status === 201, r.body);
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  theirDead = foreignFields(r.body?.matches || [], deadProfile);
  check('раскрытие только у одной стороны — по-прежнему скрыто', theirDead.matched_owner_name === null && theirDead.matched_tree_name === null, theirDead);

  current = OTHER;
  r = await request('POST', `/trees/${theirs}/dna/profiles/${deadProfile}/grants/disclosure`, { version: DNA_CONSENT_VERSION });
  check('раскрытие дано и второй стороной — 201', r.status === 201, r.body);
  current = OWNER;
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  theirDead = foreignFields(r.body?.matches || [], deadProfile);
  check('раскрытие у обеих сторон — владелец и название дерева видны', theirDead.matched_owner_name === 'Чужой (ДНК)' && theirDead.matched_tree_name === 'Тестовое древо (ДНК, чужое)', theirDead);
  const ownBrother = foreignFields(r.body?.matches || [], brotherProfile);
  check('люди из своего дерева раскрытия не требуют', ownBrother.matched_tree_name === 'Тестовое древо (ДНК, моё)', ownBrother);

  current = OTHER;
  r = await request('DELETE', `/trees/${theirs}/dna/profiles/${deadProfile}/grants/disclosure`);
  check('отзыв раскрытия — 200', r.status === 200 && r.body?.active === false, r.body);
  current = OWNER;
  r = await request('GET', `/trees/${mine}/dna/profiles/${myProfile}/matches`);
  theirDead = foreignFields(r.body?.matches || [], deadProfile);
  check('после отзыва второй стороной снова скрыто', theirDead.matched_owner_name === null && theirDead.matched_tree_name === null, theirDead);
  r = await request('POST', `/trees/${mine}/dna/profiles/${myProfile}/grants/nonsense`, { version: DNA_CONSENT_VERSION });
  check('неизвестный вид согласия — 400', r.status === 400, r.body);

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
    for (const [user, id] of created) await getDb().query('delete from trees where id=$1 and owner_id=$2', [id, user.id]).catch(() => {});
    server.close();
    await getDb().end();
    await kms.close();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
