// Проверка личных предпочтений, поиска участников и комментариев на базе (миграция 033 должна быть применена).
// Запуск (только по слову владельца, на тестовой копии, после бэкапа): из apps/api —
//   node scripts/test-profile-prefs.mjs
// Скрипт создаёт СВОИХ синтетических пользователей (@example.test) и дерево, в конце удаляет только их.
// Существующие пользователи не читаются и не меняются. Отказ, если в имени базы нет "test".

import express from 'express';
import { getDb } from '../src/db.js';
import profilesRouter from '../src/profiles.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Скрипт пишет в базу и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const ID = (n) => `99999999-0000-4000-8000-00000000000${n}`;
const U = { adult: ID(1), family: ID(2), stranger: ID(3), minor: ID(4), hidden: ID(5) };
let current = { id: U.stranger, role: 'user' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', profilesRouter);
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

async function seed() {
  const rows = [
    [U.adult, 'pp-adult@example.test', 'Мартенс Анна', 'Анна', 'Мартенс'],
    [U.family, 'pp-family@example.test', 'Мартенс Борис', 'Борис', 'Мартенс'],
    [U.stranger, 'pp-stranger@example.test', 'Чужой Виктор', 'Виктор', 'Чужой'],
    [U.minor, 'pp-minor@example.test', 'Юный Георг', 'Георг', 'Юный'],
    [U.hidden, 'pp-hidden@example.test', 'Скрытый Давид', 'Давид', 'Скрытый']
  ];
  for (const [id, email, name, first, last] of rows) {
    await q(`insert into users(id, email, name, first_name, last_name, role, status) values ($1,$2,$3,$4,$5,'user','active') on conflict (id) do nothing`, [id, email, name, first, last]);
  }
}

async function cleanup() {
  // Только деревья синтетического владельца: чужое дерево с похожим именем не затрагивается.
  await q(`delete from trees where owner_id = $1`, [U.adult]);
  await q(`delete from users where id = any($1::uuid[])`, [Object.values(U)]);
}

try {
  const before = (await q('select count(*)::int as n from users')).rows[0].n;
  await seed();

  console.log('— настройки');
  as(U.adult);
  let r = await call('GET', '/profile-prefs');
  check('по умолчанию всё выключено', r.status === 200 && Object.entries(r.body.preferences).every(([k, v]) => ['displayName', 'birthDate'].includes(k) ? v === null : v === false), r.body);
  r = await call('PATCH', '/profile-prefs', { profilePublic: true });
  check('профиль без даты рождения не включается', r.status === 400 && r.body.error === 'BIRTH_DATE_REQUIRED', r.body);
  r = await call('PATCH', '/profile-prefs', { role: 'admin' });
  check('чужие поля отклоняются', r.status === 400, r.body);
  r = await call('PATCH', '/profile-prefs', { birthDate: '1990-05-17', profilePublic: true, showRealName: true, displayName: 'Anna M.', showAgeRange: true, allowComments: true });
  check('взрослый включает профиль, имя, возраст и комментарии', r.status === 200 && r.body.preferences.profilePublic && r.body.preferences.allowComments, r.body);
  const role = (await q('select role from users where id=$1', [U.adult])).rows[0].role;
  check('роль не изменилась', role === 'user');

  as(U.minor);
  const today = new Date().toISOString().slice(0, 10);
  const y = Number(today.slice(0, 4)) - 17;
  r = await call('PATCH', '/profile-prefs', { birthDate: `${y}-01-01`, profilePublic: true });
  check('несовершеннолетний профиль включить не может', r.status === 400 && r.body.error === 'UNDERAGE_PROFILE', r.body);

  as(U.hidden);
  await call('PATCH', '/profile-prefs', { birthDate: '1985-03-03', profilePublic: true });

  console.log('— семья: общее дерево');
  await q(`insert into trees(id, owner_id, name) values ('99999999-0000-4000-8000-0000000000a1', $1, 'pp-test-tree') on conflict (id) do nothing`, [U.adult]);
  await q(`insert into tree_access(tree_id, user_id, granted_by) values ('99999999-0000-4000-8000-0000000000a1', $1, $2) on conflict do nothing`, [U.family, U.adult]);

  console.log('— поиск');
  as(U.stranger);
  r = await call('GET', '/members/search?q=A');
  check('1 символ — 400', r.status === 400, r.body);
  r = await call('GET', '/members/search?q=' + encodeURIComponent('Anna'));
  check('чужой находит по открытому имени', r.status === 200 && r.body.members.some((m) => m.id === U.adult && m.name === 'Anna M.'), r.body);
  r = await call('GET', '/members/search?q=' + encodeURIComponent('Мартенс'));
  check('чужой не находит по скрытому настоящему имени', r.status === 200 && !r.body.members.some((m) => m.id === U.adult), r.body);
  r = await call('GET', '/members/search?q=' + encodeURIComponent('Скрыт'));
  check('профиль без открытого имени чужому не находится', r.status === 200 && !r.body.members.some((m) => m.id === U.hidden), r.body);
  check('в выдаче нет e-mail и даты рождения', !JSON.stringify(r.body).match(/example\.test|1985|1990/));
  r = await call('GET', '/members/search?q=' + encodeURIComponent('Юный'));
  check('несовершеннолетний не находится', r.status === 200 && r.body.members.length === 0, r.body);
  as(U.family);
  r = await call('GET', '/members/search?q=' + encodeURIComponent('Мартенс'));
  check('семья находит по настоящему имени', r.status === 200 && r.body.members.some((m) => m.id === U.adult && m.name === 'Мартенс Анна'), r.body);
  r = await call('GET', '/members/search?q=' + encodeURIComponent('%'));
  check('символ % не работает как шаблон', r.status === 400 || (r.status === 200 && r.body.members.length === 0), r.body);

  console.log('— профиль');
  as(U.stranger);
  r = await call('GET', '/members/' + U.adult);
  check('чужой видит открытое имя и диапазон возраста', r.status === 200 && r.body.profile.name === 'Anna M.' && /^\d\d–\d\d$/.test(r.body.profile.ageRange), r.body);
  check('в профиле нет даты рождения и e-mail', !JSON.stringify(r.body).match(/1990|example\.test|birth_date|"birthDate"/));
  r = await call('GET', '/members/' + U.minor);
  check('профиль несовершеннолетнего — 404', r.status === 404, r.body);
  r = await call('GET', '/members/' + ID(9));
  check('несуществующий — 404', r.status === 404, r.body);
  r = await call('GET', '/members/не-uuid');
  check('неверный id — 404', r.status === 404, r.body);
  as(U.family);
  r = await call('GET', '/members/' + U.adult);
  check('семья видит полное имя', r.status === 200 && r.body.profile.name === 'Мартенс Анна' && r.body.profile.isFamily === true, r.body);

  console.log('— фото не-семье (правило выдачи картинки)');
  const { memberPhotoAllowed } = await import('../src/avatarAccess.js');
  check('открытое имя + публичный взрослый профиль → фото разрешено', (await memberPhotoAllowed(U.stranger, U.adult)) === true);
  check('профиль публичный, но имя не открыто → нет', (await memberPhotoAllowed(U.stranger, U.hidden)) === false);
  check('себе — всегда', (await memberPhotoAllowed(U.adult, U.adult)) === true);
  await q('update users set profile_public = false where id = $1', [U.adult]);
  check('имя открыто, профиль закрыт → нет', (await memberPhotoAllowed(U.stranger, U.adult)) === false);
  check('семье — независимо от публичности профиля', (await memberPhotoAllowed(U.family, U.adult)) === true);
  await q('update users set profile_public = true, status = \'blocked\' where id = $1', [U.adult]);
  check('заблокированный аккаунт → нет', (await memberPhotoAllowed(U.stranger, U.adult)) === false);
  check('заблокированный аккаунт → нет и семье', (await memberPhotoAllowed(U.family, U.adult)) === false);
  await q('update users set status = \'active\', birth_date = $2 where id = $1', [U.adult, `${y}-01-01`]);
  check('младше 18 → нет', (await memberPhotoAllowed(U.stranger, U.adult)) === false);
  await q('update users set birth_date = null where id = $1', [U.adult]);
  check('без даты рождения → нет', (await memberPhotoAllowed(U.stranger, U.adult)) === false);
  await q('update users set birth_date = \'1990-05-17\' where id = $1', [U.adult]);
  check('всё восстановлено → снова разрешено', (await memberPhotoAllowed(U.stranger, U.adult)) === true);
  check('чужого пользователя нет → нет', (await memberPhotoAllowed(U.stranger, ID(9))) === false);

  console.log('— комментарии');
  as(U.stranger);
  r = await call('POST', `/members/${U.adult}/comments`, { body: 'Привет!' });
  check('автор без даты рождения комментировать не может', r.status === 403 && r.body.error === 'AUTHOR_NOT_ADULT', r.body);
  await call('PATCH', '/profile-prefs', { birthDate: '1980-01-01' });
  as(U.minor);
  await call('PATCH', '/profile-prefs', { birthDate: `${y}-01-01` });
  r = await call('POST', `/members/${U.adult}/comments`, { body: 'Привет!' });
  check('несовершеннолетний автор комментировать не может', r.status === 403 && r.body.error === 'AUTHOR_NOT_ADULT', r.body);
  as(U.stranger);
  r = await call('POST', `/members/${U.adult}/comments`, { body: '   ' });
  check('пустой комментарий — 400', r.status === 400, r.body);
  r = await call('POST', `/members/${U.adult}/comments`, { body: 'a'.repeat(1001) });
  check('1001 знак — 400', r.status === 400, r.body);
  r = await call('POST', `/members/${U.adult}/comments`, { body: 'Привет!' });
  check('комментарий создан', r.status === 201 && r.body.comment.id, r.body);
  const commentId = r.body.comment && r.body.comment.id;
  r = await call('POST', `/members/${U.hidden}/comments`, { body: 'Привет' });
  check('там, где комментарии выключены — 403', r.status === 403 && r.body.error === 'COMMENTS_DISABLED', r.body);
  r = await call('POST', `/members/${U.minor}/comments`, { body: 'Привет' });
  check('несовершеннолетнему — 404', r.status === 404, r.body);
  r = await call('GET', '/members/' + U.adult);
  check('сам автор видит свой комментарий под полным именем', r.body.profile.comments.length === 1 && r.body.profile.comments[0].mine === true && r.body.profile.comments[0].authorName === 'Чужой Виктор', r.body.profile && r.body.profile.comments);
  as(U.adult);
  r = await call('GET', '/members/' + U.adult);
  check('владелец профиля (не семья автора) видит автора по правилам имён — инициалами', r.body.profile.comments.length === 1 && r.body.profile.comments[0].authorName === 'В. Ч.' && r.body.profile.comments[0].canDelete === true, r.body.profile && r.body.profile.comments);
  as(U.stranger);
  as(U.family);
  r = await call('DELETE', '/members/comments/' + commentId);
  check('чужой комментарий (не автор, не владелец профиля) не удалить', r.status === 404, r.body);
  as(U.adult);
  r = await call('DELETE', '/members/comments/' + commentId);
  check('владелец профиля удаляет — 204', r.status === 204, r.body);
  const row = (await q('select deleted_at from profile_comments where id=$1', [commentId])).rows[0];
  check('строка осталась, deleted_at проставлен (мягкое удаление)', row && row.deleted_at, row);
  r = await call('DELETE', '/members/comments/' + commentId);
  check('повторное удаление — 404', r.status === 404, r.body);

  console.log('— выключение профиля скрывает его');
  as(U.adult);
  await call('PATCH', '/profile-prefs', { profilePublic: false });
  as(U.stranger);
  r = await call('GET', '/members/' + U.adult);
  check('закрытый профиль — 404', r.status === 404, r.body);

  const after = (await q('select count(*)::int as n from users')).rows[0].n;
  console.log(`— пользователей до ${before}, после (с тестовыми) ${after}`);
} catch (error) {
  failures++;
  console.log('FAIL исключение:', error.message);
} finally {
  await cleanup().catch((e) => console.log('очистка не удалась:', e.message));
  const rest = (await q('select count(*)::int as n from users where id = any($1::uuid[])', [Object.values(U)])).rows[0].n;
  check('тестовые пользователи удалены', rest === 0);
  server.close();
  await getDb().end();
}

console.log(failures ? `\nПровалов: ${failures}` : '\nВсе проверки пройдены');
process.exit(failures ? 1 : 0);
