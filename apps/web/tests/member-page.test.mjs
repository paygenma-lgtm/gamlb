// Личные предпочтения и страница «Участники» (миграция 033, слова владельца 18.10.2026): без базы —
// чистые правила формы поведением, разметка и ключи i18n по исходникам.
// Запуск: node --test apps/web/tests/member-page.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, web), 'utf8');
const model = () => import('../src/features/cabinet/privacyModel.js');

const LOADED = { profilePublic: false, showRealName: false, displayName: '', showAgeRange: false, birthDate: '', allowComments: false, notifyComments: false };

test('форма: выключение профиля сбрасывает комментарии и письма, выключение комментариев — письма', async () => {
  const { nextPreferences } = await model();
  const on = { ...LOADED, profilePublic: true, allowComments: true, notifyComments: true, birthDate: '1990-05-17' };
  const off = nextPreferences(on, { profilePublic: false });
  assert.equal(off.allowComments, false);
  assert.equal(off.notifyComments, false);
  const noComments = nextPreferences(on, { allowComments: false });
  assert.equal(noComments.notifyComments, false);
  assert.equal(noComments.profilePublic, true);
});

test('форма: без даты рождения возраст выключен', async () => {
  const { nextPreferences } = await model();
  const withAge = { ...LOADED, birthDate: '1990-05-17', showAgeRange: true };
  assert.equal(nextPreferences(withAge, { birthDate: '' }).showAgeRange, false);
  assert.equal(nextPreferences(withAge, { displayName: 'Max' }).showAgeRange, true);
});

test('в запрос уходят только изменённые поля; пустые строки — это null', async () => {
  const { preferencesPatch } = await model();
  assert.deepEqual(preferencesPatch(LOADED, LOADED), {});
  assert.deepEqual(preferencesPatch(LOADED, { ...LOADED, profilePublic: true }), { profilePublic: true });
  assert.deepEqual(preferencesPatch({ ...LOADED, birthDate: '1990-05-17' }, { ...LOADED, birthDate: '' }), { birthDate: null });
  assert.deepEqual(preferencesPatch({ ...LOADED, displayName: 'Max' }, { ...LOADED, displayName: 'Max' }), {});
});

test('каждый код ошибки API настроек имеет подпись', async () => {
  const { PREF_ERROR_KEYS } = await model();
  assert.deepEqual(Object.keys(PREF_ERROR_KEYS).sort(),
    ['BIRTH_DATE_REQUIRED', 'COMMENTS_NOT_ALLOWED', 'INVALID_BIRTH_DATE', 'PROFILE_NOT_PUBLIC', 'UNDERAGE_PROFILE']);
});

test('страница подключена: раздел member маршрутизируется, меню не тронуто, подпись крошки есть', () => {
  const main = read('src/main.jsx');
  assert.match(main, /import MemberPage from "\.\/features\/members\/MemberPage\.jsx";/);
  assert.match(main, /'cabinet', 'member'\s*\]\);/);
  assert.match(main, /active === 'member'\s+&& <MemberPage\/>/);
  assert.match(main, /if \(id === 'member'\) return t\('mem-title'\);/);
});

test('страница участников не показывает дату рождения и не использует опасную вставку разметки', () => {
  const page = read('src/features/members/MemberPage.jsx');
  assert.doesNotMatch(page, /birthDate|birth_date|dangerouslySetInnerHTML|innerHTML/);
});

test('карточка личных предпочтений на странице «Конфиденциальность» и ввод только через PATCH /profile-prefs', () => {
  const page = read('src/features/cabinet/PrivacyPage.jsx');
  assert.match(page, /<PersonalPrefsCard userId=/);
  assert.match(page, /apiFetch\('\/profile-prefs', \{ method: 'PATCH'/);
  assert.match(page, /disabled=\{!form\.profilePublic\}/);
  assert.match(page, /disabled=\{!form\.allowComments\}/);
  assert.match(page, /disabled=\{!form\.birthDate\}/);
});

test('запросы на присоединение: письма только при включённом приёме, каждый код ошибки имеет подпись', async () => {
  const { nextJoinSettings, JOIN_ERROR_KEYS } = await model();
  const on = { allowJoinRequests: true, notifyJoinRequests: true };
  assert.deepEqual(nextJoinSettings(on, { allowJoinRequests: false }), { allowJoinRequests: false, notifyJoinRequests: false });
  assert.deepEqual(nextJoinSettings(on, { notifyJoinRequests: false }), { allowJoinRequests: true, notifyJoinRequests: false });
  assert.deepEqual(Object.keys(JOIN_ERROR_KEYS).sort(), [
    'ADULT_REQUIRED', 'ALREADY_MEMBER', 'ALREADY_PENDING', 'INVALID_MESSAGE', 'JOIN_COOLDOWN', 'OWN_TREE',
    'TOO_MANY_PENDING', 'TOO_MANY_REQUESTS', 'TREE_NOT_FOUND'
  ]);
});

test('карточка запросов подключена на странице «Доступ к дереву» только для владельца; блок запроса — на странице участника', () => {
  const page = read('src/features/cabinet/PrivacyPage.jsx');
  assert.match(page, /\{ownsTree\(tree\) && <JoinRequestsCard tree=\{tree\}\/>\}/);
  assert.match(page, /\/access-settings'/);
  assert.match(page, /\/join-requests'/);
  assert.match(page, /disabled=\{!form\.allowJoinRequests\}/);
  assert.match(page, /\+ action/, 'принять и отклонить через один маршрут решения');
  const member = read('src/features/members/MemberPage.jsx');
  assert.match(member, /<JoinBlock trees=\{profile\.joinableTrees\}/);
  assert.match(member, /\/join-requests'/);
  assert.match(member, /disabled=\{!viewerAdult\}/);
  assert.doesNotMatch(member + page, /dangerouslySetInnerHTML|innerHTML/);
});

test('ключи страницы участников, личных предпочтений и окна удаления есть ровно на трёх языках', () => {
  const i18n = read('src/i18n.jsx');
  const sources = read('src/features/members/MemberPage.jsx') + read('src/features/cabinet/PrivacyPage.jsx')
    + read('src/features/cabinet/privacyModel.js') + read('src/features/cabinet/CabinetView.jsx') + read('src/main.jsx');
  const keys = [...new Set((sources.match(/'((?:mem|cab-priv-pp|cab-priv-err|cab-priv-jr)-[a-z0-9-]+|cab-priv-access-note|cab-ck-browser|acc-del-comments|acc-del-join-requests)'/g) || []))]
    .map((k) => k.replace(/'/g, ''));
  assert.ok(keys.length >= 30, 'ключей: ' + keys.length);
  for (const key of keys) {
    const found = i18n.match(new RegExp("'" + key + "':", 'g')) || [];
    assert.equal(found.length, 3, key);
  }
});
