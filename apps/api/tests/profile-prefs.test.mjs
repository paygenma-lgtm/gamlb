// Личные предпочтения пользователя (миграция 033): чистые правила — возраст на границах, имя для не семьи,
// проверка изменения настроек, длина комментария и запроса, текст миграции. Без базы.
// Запуск: node --test apps/api/tests/profile-prefs.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rules = () => import('../src/profilePrefs.js');
const migration = () => readFileSync(new URL('../data/migrations/033_profile_preferences.sql', import.meta.url), 'utf8');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();
const TODAY = '2026-10-18';

test('миграция 033 только добавляет колонки и таблицу, все флаги выключены по умолчанию', () => {
  const sql = code(migration());
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column|\binsert\b/);
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    assert.match(statement, /^(alter table users add column if not exists |create table if not exists profile_comments|create index if not exists)/, statement.slice(0, 70));
  }
  for (const column of ['profile_public', 'show_real_name', 'show_age_range', 'allow_profile_comments', 'notify_profile_comments']) {
    assert.match(sql, new RegExp(`add column if not exists ${column} boolean not null default false`), column);
  }
  assert.match(sql, /add column if not exists birth_date date;/);
  assert.match(sql, /profile_user_id\s+uuid not null references users\(id\) on delete cascade/);
  assert.match(sql, /author_id\s+uuid not null references users\(id\) on delete cascade/);
  assert.match(sql, /check \(char_length\(btrim\(body\)\) between 1 and 1000\)/);
  assert.match(sql, /deleted_at\s+timestamptz/);
  assert.doesNotMatch(migration(), /\r/, 'окончания строк LF');
});

test('возраст на границах: 17, 18, 29, 30, 39, 40', async () => {
  const { ageYears, isAdult, ageRange } = await rules();
  assert.equal(ageYears('2008-10-19', TODAY), 17);
  assert.equal(isAdult('2008-10-19', TODAY), false);
  assert.equal(ageRange('2008-10-19', TODAY), null);
  assert.equal(ageYears('2008-10-18', TODAY), 18);
  assert.equal(ageRange('2008-10-18', TODAY), '18–19');
  assert.equal(ageRange('2006-10-19', TODAY), '18–19'); // 19 лет
  assert.equal(ageRange('2006-10-18', TODAY), '20–29'); // 20 лет
  assert.equal(ageRange('1997-10-18', TODAY), '20–29'); // 29
  assert.equal(ageRange('1996-10-18', TODAY), '30–39'); // 30
  assert.equal(ageRange('1987-10-18', TODAY), '30–39'); // 39
  assert.equal(ageRange('1986-10-18', TODAY), '40–49'); // 40
  assert.equal(ageRange(null, TODAY), null);
});

test('29 февраля: день рождения в невисокосный год — с 1 марта', async () => {
  const { ageYears, isAdult } = await rules();
  assert.equal(ageYears('2008-02-29', '2026-02-28'), 17);
  assert.equal(ageYears('2008-02-29', '2026-03-01'), 18);
  assert.equal(isAdult('2008-02-29', '2026-02-28'), false);
  assert.equal(isAdult('2008-02-29', '2026-03-01'), true);
  assert.equal(ageYears('2008-02-29', '2028-02-29'), 20);
});

test('дата рождения: строгий формат, существующий день, не в будущем, не старше 120 лет', async () => {
  const { validateBirthDate } = await rules();
  assert.deepEqual(validateBirthDate('1990-05-17', TODAY), { ok: true });
  for (const bad of ['2026-02-30', '2026-13-01', '2008-1-1', '2025-02-29', '1990', '', '17.05.1990', '2026-10-19', '1900-01-01', null, 5]) {
    assert.deepEqual(validateBirthDate(bad, TODAY), { ok: false, error: 'INVALID_BIRTH_DATE' }, String(bad));
  }
  assert.deepEqual(validateBirthDate('2026-10-18', TODAY), { ok: true }, 'сегодня — допустимо (профиль не откроется как несовершеннолетний)');
  assert.deepEqual(validateBirthDate('1906-10-18', TODAY), { ok: true }, 'ровно 120 лет');
  assert.deepEqual(validateBirthDate('1906-10-17', TODAY), { ok: true }, '120 лет и день');
  assert.deepEqual(validateBirthDate('1905-10-18', TODAY), { ok: false, error: 'INVALID_BIRTH_DATE' }, '121 год');
});

test('todayUtc берёт дату в UTC', async () => {
  const { todayUtc } = await rules();
  assert.equal(todayUtc(new Date('2026-10-18T23:30:00Z')), '2026-10-18');
  assert.equal(todayUtc(new Date('2026-10-18T22:30:00-03:00')), '2026-10-19');
});

test('инициалы и имя для зрителя', async () => {
  const { initials, visibleName } = await rules();
  assert.equal(initials('Константин', 'Мартенс'), 'К. М.');
  assert.equal(initials('anna', ''), 'A.');
  assert.equal(initials('', ''), '?');
  assert.equal(initials('😀x', 'Ä'), '😀. Ä.', 'суррогатная пара не режется');
  const user = { name: 'Мартенс Константин', firstName: 'Константин', lastName: 'Мартенс', displayName: 'Konstantin M.', showRealName: true };
  assert.equal(visibleName(user, {}), 'Konstantin M.');
  assert.equal(visibleName({ ...user, showRealName: false }, {}), 'К. М.');
  assert.equal(visibleName({ ...user, displayName: '   ' }, {}), 'К. М.', 'пустое имя — инициалы');
  assert.equal(visibleName({ ...user, showRealName: false }, { isFamily: true }), 'Мартенс Константин');
  assert.equal(visibleName({ ...user, showRealName: false }, { isSelf: true }), 'Мартенс Константин');
});

test('кто виден, кого можно комментировать, о ком уведомлять', async () => {
  const { isProfileVisible, canComment, shouldNotify } = await rules();
  const base = { profilePublic: true, status: 'active', birthDate: '1990-05-17', allowComments: true, notifyComments: true };
  assert.equal(isProfileVisible(base, TODAY), true);
  assert.equal(isProfileVisible({ ...base, profilePublic: false }, TODAY), false);
  assert.equal(isProfileVisible({ ...base, status: 'blocked' }, TODAY), false);
  assert.equal(isProfileVisible({ ...base, birthDate: null }, TODAY), false, 'нет даты — не показываем');
  assert.equal(isProfileVisible({ ...base, birthDate: '2008-10-19' }, TODAY), false, '17 лет — не показываем');
  assert.equal(isProfileVisible(null, TODAY), false);
  assert.equal(canComment(base, TODAY), true);
  assert.equal(canComment({ ...base, allowComments: false }, TODAY), false);
  assert.equal(canComment({ ...base, profilePublic: false }, TODAY), false);
  assert.equal(shouldNotify(base, TODAY), true);
  assert.equal(shouldNotify({ ...base, allowComments: false }, TODAY), false);
  assert.equal(shouldNotify({ ...base, notifyComments: false }, TODAY), false);
});

const CURRENT = { profilePublic: false, showRealName: false, displayName: null, showAgeRange: false, birthDate: null, allowComments: false, notifyComments: false };

test('изменение настроек: включение профиля требует дату рождения и возраст 18+', async () => {
  const { applyPreferences } = await rules();
  assert.deepEqual(applyPreferences(CURRENT, { profilePublic: true }, TODAY), { ok: false, error: 'BIRTH_DATE_REQUIRED' });
  assert.deepEqual(applyPreferences(CURRENT, { profilePublic: true, birthDate: '2008-10-19' }, TODAY), { ok: false, error: 'UNDERAGE_PROFILE' });
  assert.deepEqual(applyPreferences(CURRENT, { birthDate: '2026-02-30' }, TODAY), { ok: false, error: 'INVALID_BIRTH_DATE' });
  const ok = applyPreferences(CURRENT, { profilePublic: true, birthDate: '1990-05-17' }, TODAY);
  assert.equal(ok.ok, true);
  assert.equal(ok.merged.birthDate, '1990-05-17');
  // дата рождения, делающая открытый профиль несовершеннолетним, отклоняется
  const open = { ...CURRENT, profilePublic: true, birthDate: '1990-05-17' };
  assert.deepEqual(applyPreferences(open, { birthDate: '2010-01-01' }, TODAY), { ok: false, error: 'UNDERAGE_PROFILE' });
  assert.deepEqual(applyPreferences(open, { birthDate: null }, TODAY), { ok: false, error: 'BIRTH_DATE_REQUIRED' });
});

test('изменение настроек: возраст, комментарии и письма зависят друг от друга; выключение не блокируется', async () => {
  const { applyPreferences } = await rules();
  assert.deepEqual(applyPreferences(CURRENT, { showAgeRange: true }, TODAY), { ok: false, error: 'BIRTH_DATE_REQUIRED' });
  assert.equal(applyPreferences({ ...CURRENT, birthDate: '1990-05-17' }, { showAgeRange: true }, TODAY).ok, true);
  assert.deepEqual(applyPreferences(CURRENT, { allowComments: true }, TODAY), { ok: false, error: 'PROFILE_NOT_PUBLIC' });
  const open = { ...CURRENT, profilePublic: true, birthDate: '1990-05-17' };
  assert.deepEqual(applyPreferences(open, { notifyComments: true }, TODAY), { ok: false, error: 'COMMENTS_NOT_ALLOWED' });
  assert.equal(applyPreferences({ ...open, allowComments: true }, { notifyComments: true }, TODAY).ok, true);
  // выключить профиль можно, даже если комментарии остались включёнными
  assert.equal(applyPreferences({ ...open, allowComments: true, notifyComments: true }, { profilePublic: false }, TODAY).ok, true);
  assert.equal(applyPreferences({ ...open, allowComments: true }, { allowComments: false }, TODAY).ok, true);
  // пустое имя превращается в null
  assert.equal(applyPreferences(CURRENT, { displayName: '   ' }, TODAY).merged.displayName, null);
  assert.equal(applyPreferences(CURRENT, { displayName: ' Max M. ' }, TODAY).merged.displayName, 'Max M.');
});

test('схема настроек: только известные поля, только булевы значения', async () => {
  const { preferencesSchema } = await rules();
  assert.equal(preferencesSchema.safeParse({ profilePublic: true }).success, true);
  assert.equal(preferencesSchema.safeParse({}).success, true);
  assert.equal(preferencesSchema.safeParse({ profilePublic: 'true' }).success, false);
  assert.equal(preferencesSchema.safeParse({ role: 'admin' }).success, false, 'чужие поля отклоняются');
  assert.equal(preferencesSchema.safeParse({ status: 'active' }).success, false);
  assert.equal(preferencesSchema.safeParse({ displayName: 'a'.repeat(101) }).success, false);
  assert.equal(preferencesSchema.safeParse({ displayName: 'a'.repeat(100) }).success, true);
  assert.equal(preferencesSchema.safeParse({ displayName: null, birthDate: null }).success, true);
});

test('комментарий: 1..1000 символов, пробелы обрезаются, эмодзи считается одним символом', async () => {
  const { normalizeComment } = await rules();
  assert.equal(normalizeComment('Привет'), 'Привет');
  assert.equal(normalizeComment('  Привет  '), 'Привет');
  assert.equal(normalizeComment('   '), null);
  assert.equal(normalizeComment(''), null);
  assert.equal(normalizeComment(null), null);
  assert.equal(normalizeComment('a'.repeat(1000)), 'a'.repeat(1000));
  assert.equal(normalizeComment('a'.repeat(1001)), null);
  assert.equal(normalizeComment('😀'.repeat(1000)), '😀'.repeat(1000));
});

// Не-семье фото показывается, только если открыто имя (N), профиль публичный (P), аккаунт активен (A) и
// возраст 18+ с датой рождения (R): из 16 комбинаций показ даёт ровно одна.
test('фото не-семье: таблица истинности N·P·A·R — показ только при всех четырёх', async () => {
  const { canShowPhoto } = await rules();
  let shown = 0;
  for (let mask = 0; mask < 16; mask++) {
    const [N, P, A, R] = [mask & 1, mask & 2, mask & 4, mask & 8].map(Boolean);
    const user = {
      showRealName: N, displayName: N ? 'Max M.' : null, profilePublic: P,
      status: A ? 'active' : 'blocked', birthDate: R ? '1990-05-17' : '2015-01-01'
    };
    const result = canShowPhoto(user, {}, TODAY);
    if (result) shown++;
    assert.equal(result, N && P && A && R, `N=${N} P=${P} A=${A} R=${R}`);
  }
  assert.equal(shown, 1);
});

test('фото не-семье: имя включено, но пустое или из пробелов; нет даты рождения; null', async () => {
  const { canShowPhoto } = await rules();
  const base = { showRealName: true, displayName: 'Max M.', profilePublic: true, status: 'active', birthDate: '1990-05-17' };
  assert.equal(canShowPhoto(base, {}, TODAY), true);
  assert.equal(canShowPhoto({ ...base, displayName: null }, {}, TODAY), false);
  assert.equal(canShowPhoto({ ...base, displayName: '   ' }, {}, TODAY), false);
  assert.equal(canShowPhoto({ ...base, birthDate: null }, {}, TODAY), false, 'без даты рождения — нет');
  assert.equal(canShowPhoto(null, {}, TODAY), false);
});

test('фото не-семье: границы возраста 17/18 и 29 февраля', async () => {
  const { canShowPhoto } = await rules();
  const user = (birthDate) => ({ showRealName: true, displayName: 'Max M.', profilePublic: true, status: 'active', birthDate });
  assert.equal(canShowPhoto(user('2008-10-18'), {}, '2026-10-18'), true, 'ровно 18');
  assert.equal(canShowPhoto(user('2008-10-19'), {}, '2026-10-18'), false, '17 лет');
  assert.equal(canShowPhoto(user('2008-02-29'), {}, '2026-02-28'), false);
  assert.equal(canShowPhoto(user('2008-02-29'), {}, '2026-03-01'), true);
  assert.equal(canShowPhoto(user('2010-02-28'), {}, '2028-02-29'), true);
  assert.equal(canShowPhoto(user('2010-03-01'), {}, '2028-02-29'), false);
});

test('фото семье — если аккаунт активен, независимо от публичности, имени и возраста; себе — всегда', async () => {
  const { canShowPhoto } = await rules();
  const closed = { showRealName: false, displayName: null, profilePublic: false, status: 'active', birthDate: null };
  assert.equal(canShowPhoto(closed, { isFamily: true }, TODAY), true, 'семья, аккаунт активен, профиль закрыт');
  assert.equal(canShowPhoto({ ...closed, birthDate: '2015-01-01' }, { isFamily: true }, TODAY), true, 'семья, владелец моложе 18');
  assert.equal(canShowPhoto({ ...closed, status: undefined }, { isFamily: true }, TODAY), true, 'нет статуса считается активным');
  assert.equal(canShowPhoto({ ...closed, status: 'blocked' }, { isFamily: true }, TODAY), false, 'семья, аккаунт заблокирован');
  assert.equal(canShowPhoto(null, { isFamily: true }, TODAY), false, 'нет пользователя');
  assert.equal(canShowPhoto({ ...closed, status: 'blocked' }, { isSelf: true }, TODAY), true, 'себе — всегда');
  assert.equal(canShowPhoto(closed, {}, TODAY), false, 'не-семье закрытый профиль — нет');
});

test('фото зрителю: 48 комбинаций зритель × статус × имя × публичность × 18+ — показ ровно в 25', async () => {
  const { canShowPhoto } = await rules();
  let shown = 0;
  for (const viewer of ['self', 'family', 'stranger']) {
    for (const active of [true, false]) for (const name of [true, false]) for (const open of [true, false]) for (const adult of [true, false]) {
      const user = {
        showRealName: name, displayName: name ? 'Max M.' : null, profilePublic: open,
        status: active ? 'active' : 'blocked', birthDate: adult ? '1990-05-17' : '2015-01-01'
      };
      const rel = viewer === 'self' ? { isSelf: true } : viewer === 'family' ? { isFamily: true } : {};
      const expected = viewer === 'self' ? true : viewer === 'family' ? active : (active && name && open && adult);
      const result = canShowPhoto(user, rel, TODAY);
      assert.equal(result, expected, `${viewer} active=${active} name=${name} public=${open} adult=${adult}`);
      if (result) shown++;
    }
  }
  assert.equal(shown, 16 + 8 + 1);
});

test('комментировать могут только участники с датой рождения и 18+', async () => {
  const { canAuthorComment } = await rules();
  assert.equal(canAuthorComment({ birthDate: '1990-05-17' }, TODAY), true);
  assert.equal(canAuthorComment({ birthDate: '2008-10-18' }, TODAY), true, 'ровно 18 лет');
  assert.equal(canAuthorComment({ birthDate: '2008-10-19' }, TODAY), false, '17 лет');
  assert.equal(canAuthorComment({ birthDate: null }, TODAY), false, 'без даты рождения');
  assert.equal(canAuthorComment(null, TODAY), false);
});

test('запрос поиска: 2..60 символов', async () => {
  const { normalizeSearch } = await rules();
  assert.equal(normalizeSearch('a'), null);
  assert.equal(normalizeSearch(' a '), null);
  assert.equal(normalizeSearch('ab'), 'ab');
  assert.equal(normalizeSearch('a'.repeat(60)), 'a'.repeat(60));
  assert.equal(normalizeSearch('a'.repeat(61)), null);
  assert.equal(normalizeSearch(undefined), null);
});
