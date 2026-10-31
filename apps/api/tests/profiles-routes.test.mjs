// Маршруты личных предпочтений и профилей участников (миграция 033): без базы — по тексту исходников.
// Что проверяется: монтирование за requireUser (гостей нет, D13), дата рождения и e-mail не уходят в чужие
// ответы, поиск ограничен, комментарии удаляются мягко, письмо не содержит текста комментария.
// Поведение на данных проверит scripts/test-profile-prefs.mjs (нужна копия БД и отдельное разрешение владельца).
// Запуск: node --test apps/api/tests/profiles-routes.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf исходники читаются с CRLF, а разбор ищет '\n}\n'.
const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function routeBody(source, header) {
  const start = source.indexOf(header);
  assert.ok(start >= 0, 'нет маршрута ' + header);
  const end = source.indexOf('\nrouter.', start + header.length);
  return source.slice(start, end < 0 ? undefined : end);
}

test('роутер профилей смонтирован за requireUser', () => {
  const server = read('server.js');
  assert.match(server, /import profilesRouter from '\.\/profiles\.js';/);
  assert.match(server, /app\.use\('\/api', requireUser, profilesRouter\);/);
});

test('дата рождения не входит в общий список колонок и в publicUser', () => {
  const store = read('store.js');
  assert.doesNotMatch(store, /birth_date|birthDate|profile_public|display_name/, 'store.js не знает новых колонок');
});

test('поиск: 2–60 знаков, не больше 20, отдельный лимит, в выдачу не идут e-mail и дата рождения', () => {
  const profiles = read('profiles.js');
  const body = routeBody(profiles, "router.get('/members/search'");
  assert.match(body, /searchLimiter/);
  assert.match(body, /normalizeSearch\(req\.query\.q\)/);
  assert.match(body, /INVALID_QUERY/);
  assert.match(body, /limit \$\{SEARCH_LIMIT\}/);
  const selectList = body.slice(body.indexOf('select u.id'), body.indexOf('from users u'));
  assert.doesNotMatch(selectList, /email/);
  // дата рождения выбирается строкой только для правила фото (18+), в ответ клиенту не попадает
  const response = body.slice(body.indexOf('res.json('), body.indexOf('} catch (error)'));
  assert.doesNotMatch(response, /birth|email/i);
  assert.match(response, /avatarUrl: avatarUrlFor\(/);
  assert.match(body, /u\.profile_public/);
  assert.match(body, /interval '18 years'/, 'несовершеннолетние не находятся');
  assert.match(body, /u\.birth_date is not null/);
  assert.match(body, /coalesce\(u\.status, 'active'\) = 'active'/);
  assert.match(body, /not f\.is_family and u\.show_real_name and u\.display_name is not null and u\.display_name ilike/);
  assert.match(body, /escapeLike/);
  assert.match(profiles, /SEARCH_LIMIT = 20|SEARCH_LIMIT,/);
});

test('профиль: чужой видит только публичный взрослый; дата рождения и e-mail в ответ не попадают', () => {
  const body = routeBody(read('profiles.js'), "router.get('/members/:userId'");
  assert.match(body, /isProfileVisible\(user, today\)/);
  assert.match(body, /PROFILE_NOT_FOUND/);
  assert.doesNotMatch(body, /birthDate\s*:|email\s*:|birth_date/);
  assert.match(body, /ageRange\(user\.birthDate, today\)/);
});

test('настройки: схема строгая, отдельный белый список колонок, дата рождения только владельцу', () => {
  const profiles = read('profiles.js');
  const get = routeBody(profiles, "router.get('/profile-prefs'");
  assert.match(get, /loadUser\(req\.user\.id\)/);
  const patch = routeBody(profiles, "router.patch('/profile-prefs'");
  assert.match(patch, /preferencesSchema\.safeParse/);
  assert.match(patch, /applyPreferences\(/);
  assert.doesNotMatch(profiles, /updateUser\(/, 'общий updateUser не используется: роль и статус не перезаписать');
  for (const column of ['profile_public', 'show_real_name', 'display_name', 'show_age_range', 'birth_date', 'allow_profile_comments', 'notify_profile_comments']) {
    assert.match(profiles, new RegExp(`'${column}'`), column);
  }
});

test('комментарии: лимит, мягкое удаление, проверка прав, закрытый профиль отвечает 404/403', () => {
  const profiles = read('profiles.js');
  const post = routeBody(profiles, "router.post('/members/:userId/comments'");
  assert.match(post, /commentLimiter/);
  assert.match(post, /normalizeComment\(/);
  assert.match(post, /CANNOT_COMMENT_SELF/);
  assert.match(post, /isProfileVisible\(target, today\)/);
  assert.match(post, /COMMENTS_DISABLED/);
  assert.match(post, /shouldNotify\(target, today\)/);
  const del = routeBody(profiles, "router.delete('/members/comments/:commentId'");
  assert.match(del, /update profile_comments set deleted_at = now\(\)/);
  assert.match(del, /author_id = \$2 or profile_user_id = \$2/);
  assert.doesNotMatch(profiles, /delete from profile_comments/i, 'удаление только мягкое');
  assert.match(profiles, /c\.deleted_at is null/);
});

test('автор комментария: только с датой рождения и 18+, в списке прячутся и прежние комментарии неподходящих авторов', () => {
  const profiles = read('profiles.js');
  const post = routeBody(profiles, "router.post('/members/:userId/comments'");
  assert.match(post, /canAuthorComment\(await loadUser\(req\.user\.id\), today\)/);
  assert.match(post, /AUTHOR_NOT_ADULT/);
  assert.ok(post.indexOf('AUTHOR_NOT_ADULT') < post.indexOf('insert into profile_comments'), 'проверка до записи');
  const start = profiles.indexOf('async function commentsOf');
  const sql = profiles.slice(start, profiles.indexOf('\n}\n', start));
  assert.match(sql, /a\.birth_date is not null/);
  assert.match(sql, /a\.birth_date <= \(\(now\(\) at time zone 'utc'\)::date - interval '18 years'\)::date/);
  const get = routeBody(profiles, "router.get('/members/:userId'");
  assert.match(get, /needsBirthDate:/);
  assert.match(get, /commentsAllowed: Boolean\(commentsOpen\) && !isSelf && viewerMayWrite/);
});

test('фото не-семье: правило и на странице, и на выдаче картинки (прямую ссылку не обойти)', () => {
  const profiles = read('profiles.js');
  assert.match(profiles, /canViewAvatar\(user, viewerId\) && canShowPhoto\(user, rel, todayUtc\(\)\)/);
  // поиск должен выбирать профиль и дату рождения строкой, иначе фото пропадут у всех не-семьи
  const search = routeBody(profiles, "router.get('/members/search'");
  assert.match(search, /u\.avatar_file, u\.avatar_visibility, u\.profile_public,/);
  assert.match(search, /to_char\(u\.birth_date, 'YYYY-MM-DD'\) as birth_date/);
  assert.match(profiles, /avatarUrlFor\(user, req\.user\.id, \{ isFamily: row\.is_family \}\)/, 'поиск');
  assert.match(routeBody(profiles, "router.get('/members/:userId'"), /avatarUrlFor\(user, req\.user\.id, \{ isFamily, isSelf \}\)/, 'профиль');
  const avatar = read('user-avatar.js');
  assert.match(avatar, /import \{ memberPhotoAllowed \} from '\.\/avatarAccess\.js';/);
  assert.match(avatar, /owner\.id !== req\.user\.id && !\(await memberPhotoAllowed\(req\.user\.id, owner\.id\)\)/);
  const access = read('avatarAccess.js');
  assert.match(access, /viewerId === ownerId\) return true/);
  assert.match(access, /canShowPhoto\(owner, \{ isFamily \}, todayUtc\(\)\)/);
  // выдача картинки читает профиль, активность и дату рождения строкой (иначе возраст не посчитать)
  assert.match(access, /select show_real_name, display_name, profile_public, coalesce\(status, 'active'\) as status/);
  assert.match(access, /to_char\(birth_date, 'YYYY-MM-DD'\) as birth_date/);
  assert.match(access, /profilePublic: rows\[0\]\.profile_public/);
  // без миграции 033 (нет колонок, код 42703) чужое фото не отдаётся, а не 500
  assert.match(access, /error\.code === '42703'\) return false/);
  assert.match(access, /familyOf\(viewerId, \[ownerId\]\)/);
});

test('картинка кэшируется у зрителя на 60 секунд (не 300): после закрытия профиля фото пропадает быстрее', () => {
  const avatar = read('user-avatar.js');
  assert.match(avatar, /res\.setHeader\('Cache-Control', 'private, max-age=60'\)/);
  assert.doesNotMatch(avatar, /max-age=300/);
});

test('«семья» живёт в одном модуле family.js, без записи в базу', () => {
  const family = read('family.js');
  assert.match(family, /t\.owner_id = \$1 or exists \(select 1 from tree_access a/);
  assert.match(family, /t\.owner_id = x\.id or exists \(select 1 from tree_access b/);
  assert.doesNotMatch(family, /insert into|update |delete from/i);
  assert.match(read('profiles.js'), /import \{ familyOf \} from '\.\/family\.js';/);
});

test('письмо о комментарии без текста комментария и без имени автора', () => {
  const mailer = read('mailer.js');
  const start = mailer.indexOf('export async function sendProfileCommentEmail');
  assert.ok(start >= 0);
  const body = mailer.slice(start, mailer.indexOf('\n}\n', start));
  assert.match(body, /sendProfileCommentEmail\(email\)/);
  assert.doesNotMatch(body, /\$\{/, 'в письмо ничего не подставляется');
});

test('«семья» вычисляется запросом по общему дереву и нигде не записывается', () => {
  const profiles = read('profiles.js');
  assert.match(profiles, /t\.owner_id = \$1 or exists \(select 1 from tree_access a/);
  assert.doesNotMatch(profiles, /insert into (tree_access|relationships|tree_invitations)/i);
});

test('предупреждение об удалении аккаунта считает комментарии, а без миграции не падает', () => {
  const account = read('account.js');
  assert.match(account, /from profile_comments where deleted_at is null and \(author_id = \$1 or profile_user_id = \$1\)/);
  assert.match(account, /error\.code !== '42P01'/);
  assert.match(account, /profileComments,/);
  // запросы на присоединение: один count с OR (строка считается один раз), без миграции 034 — нули, окно не ломается
  assert.match(account, /select count\(\*\)::int as n from tree_join_requests r\s+where r\.user_id = \$1 or exists \(select 1 from trees t where t\.id = r\.tree_id and t\.owner_id = \$1\)/);
  assert.match(account, /joinRequests = Number\(j\.rows\[0\]\.n \|\| 0\)/);
  assert.match(account, /joinRequests,/);
  assert.equal((account.match(/error\.code !== '42P01'/g) || []).length, 2, 'оба необязательных счётчика ловят отсутствие таблицы');
});
