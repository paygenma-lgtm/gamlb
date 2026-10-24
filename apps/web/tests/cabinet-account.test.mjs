// Вкладка «Учётная запись» кабинета (решение владельца 18.10.2026): секции образца MyHeritage, но только
// то, что работает сейчас: профиль (фото, фамилия, имя, отчество, адрес) с кнопкой «Отменить»,
// смена пароля через код на почту (прежние forgot-password и reset-password), «Выйти на всех
// устройствах» (прежний logout-all), удаление аккаунта (прежний диалог). Пустые поля не ломают сохранение.
// Остальное (пол, дата рождения, страна, индекс, язык писем, смена почты, 2FA, устройства) не показывается (D47).
// Запуск: node --test apps/web/tests/cabinet-account.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, web), 'utf8');
const model = () => import('../src/features/cabinet/accountModel.js');

test('тело PATCH профиля: пустые поля не отправляются, чтобы сервер не отвечал 400', async () => {
  const { buildProfileBody } = await model();
  assert.deepEqual(buildProfileBody({ lastName: 'Martens', firstName: 'Gennadi', patronymic: '', address: '' }),
    { lastName: 'Martens', firstName: 'Gennadi' });
  assert.deepEqual(buildProfileBody({ lastName: '  ', firstName: '', patronymic: ' ', address: ' ' }), {});
  assert.deepEqual(buildProfileBody({ lastName: ' A ', firstName: ' B ', patronymic: ' C ', address: ' Weg 4, Stadt ' }),
    { lastName: 'A', firstName: 'B', patronymic: 'C', address: 'Weg 4, Stadt' });
  // адрес короче трёх знаков сервер отклонил бы — на клиенте тоже не отправляется
  assert.deepEqual(buildProfileBody({ lastName: 'A', firstName: 'B', patronymic: '', address: 'ab' }), { lastName: 'A', firstName: 'B' });
  assert.deepEqual(buildProfileBody({}), {});
});

test('форма профиля к пользователю: «Отменить» возвращает прежние значения', async () => {
  const { formFromUser } = await model();
  assert.deepEqual(formFromUser({ lastName: 'M', firstName: 'G', patronymic: null, address: undefined }), { lastName: 'M', firstName: 'G', patronymic: '', address: '' });
  assert.deepEqual(formFromUser(null), { lastName: '', firstName: '', patronymic: '', address: '' });
});

test('смена пароля: длина как на сервере, коды ошибок сводятся к понятным ключам', async () => {
  const { validNewPassword, passwordErrorKey } = await model();
  assert.equal(validNewPassword('1234567'), false);
  assert.equal(validNewPassword('12345678'), true);
  assert.equal(validNewPassword('x'.repeat(129)), false);
  assert.equal(passwordErrorKey('INVALID_OR_EXPIRED_CODE'), 'cab-acc-pw-bad');
  assert.equal(passwordErrorKey('INVALID_INPUT'), 'cab-acc-pw-bad');
  assert.equal(passwordErrorKey('TOO_MANY_EMAIL_REQUESTS'), 'cab-acc-pw-many');
  assert.equal(passwordErrorKey('что-то'), null);
});

test('смена пароля доступна только тем, у кого он есть; неизвестное значение не прячет блок', async () => {
  const { canChangePassword } = await model();
  assert.equal(canChangePassword({ hasPassword: true }), true);
  assert.equal(canChangePassword({ hasPassword: false }), false);
  assert.equal(canChangePassword({}), true, 'сервер без признака — прежнее поведение');
  assert.equal(canChangePassword(null), true);
  const parts = read('src/features/cabinet/AccountParts.jsx');
  assert.match(parts, /cab-acc-pw-google/);
  assert.match(read('src/features/cabinet/CabinetView.jsx'), /<PasswordChange email=\{user && user\.email\} canChange=\{canChangePassword\(user\)\}\/>/);
});

test('смена e-mail: проверка ввода и сведение кодов ошибок сервера к понятным ключам', async () => {
  const { validEmailInput, emailErrorKey } = await model();
  assert.equal(validEmailInput('neu@example.de'), true);
  assert.equal(validEmailInput(' neu@example.de '), true);
  assert.equal(validEmailInput('neu@example'), false);
  assert.equal(validEmailInput('neu example.de'), false);
  assert.equal(validEmailInput(''), false);
  assert.equal(validEmailInput('a'.repeat(250) + '@x.de'), false, 'длиннее 254');
  assert.equal(emailErrorKey('INVALID_PASSWORD', 'form'), 'cab-acc-em-pass-bad');
  assert.equal(emailErrorKey('EMAIL_ALREADY_EXISTS', 'form'), 'cab-acc-em-taken');
  assert.equal(emailErrorKey('SAME_EMAIL', 'form'), 'cab-acc-em-same');
  assert.equal(emailErrorKey('ADMIN_EMAIL_LOCKED', 'form'), 'cab-acc-em-admin');
  assert.equal(emailErrorKey('TOO_MANY_EMAIL_REQUESTS', 'form'), 'cab-acc-pw-many');
  assert.equal(emailErrorKey('TOO_MANY_ATTEMPTS', 'code'), 'cab-acc-pw-many');
  assert.equal(emailErrorKey('INVALID_OR_EXPIRED_CODE', 'code'), 'cab-acc-pw-bad');
  assert.equal(emailErrorKey('INVALID_INPUT', 'form'), 'cab-acc-em-invalid');
  assert.equal(emailErrorKey('INVALID_INPUT', 'code'), 'cab-acc-pw-bad');
  assert.equal(emailErrorKey('что-то', 'form'), null);
});

test('смена e-mail: форма на готовых маршрутах, доступна только аккаунту с паролем', () => {
  const parts = read('src/features/cabinet/AccountParts.jsx');
  assert.match(parts, /export function EmailChange\(/);
  assert.match(parts, /'\/auth\/email-change\/request'/);
  assert.match(parts, /'\/auth\/email-change\/confirm'/);
  assert.match(parts, /password/);
  const cabinet = read('src/features/cabinet/CabinetView.jsx');
  const profile = cabinet.slice(cabinet.indexOf('export function ProfileView('), cabinet.indexOf('function DeleteAccountDialog'));
  assert.match(profile, /<EmailChange canChange=\{canChangePassword\(user\)\}\/>/);
});

test('вкладка использует готовые маршруты и не показывает функции без работающего кода', () => {
  const parts = read('src/features/cabinet/AccountParts.jsx');
  assert.match(parts, /'\/auth\/forgot-password'/);
  assert.match(parts, /'\/auth\/reset-password'/);
  assert.match(parts, /newPassword/);
  assert.match(parts, /'\/auth\/logout-all'/);
  assert.doesNotMatch(parts, /totp|birth|gender|postal|postcode|country|device|trusted/i);
  const cabinet = read('src/features/cabinet/CabinetView.jsx');
  const profile = cabinet.slice(cabinet.indexOf('export function ProfileView('), cabinet.indexOf('function DeleteAccountDialog'));
  assert.match(profile, /buildProfileBody\(/);
  assert.match(profile, /formFromUser\(/);
  assert.match(profile, /<PasswordChange /);
  assert.match(profile, /<SignOutAll/);
  assert.match(profile, /<DeleteAccountDialog /);
  assert.doesNotMatch(profile, /totp|birth|gender|postal|postcode|country|device|trusted/i);
  assert.doesNotMatch(profile, /address: address\b/, 'адрес не отправляется безусловно');
  // «Отменить» возвращает к последнему сохранённому: пользователь из свойств после PATCH устаревает
  assert.match(profile, /setBase\(body\.user\)/);
  assert.match(profile, /formFromUser\(base\)/);
  // пустая форма: запрос не уходит и «Сохранено» не показывается
  assert.match(profile, /Object\.keys\(payload\)\.length === 0/);
  // пределы длины как на сервере (имя и фамилия до 100, адрес до 300)
  assert.match(profile, /maxLength=\{300\}/);
  assert.match(read('src/features/cabinet/AccountParts.jsx'), /\/auth\/logout'/, 'после смены пароля куку стирают явным выходом');
});

test('боковое меню кабинета: «GAMLB Portal» и «Выйти» стоят сразу под последним пунктом, а не прижаты к низу', () => {
  const css = read('src/features/cabinet/cabinet-user.css');
  const rule = css.match(/\.cabinet-user \.admin-side-footer\s*\{([^}]*)\}/);
  assert.ok(rule, 'нужно правило для подвала меню в режиме «Пользователь»');
  assert.doesNotMatch(rule[1], /margin-top:\s*auto/);
  assert.match(rule[1], /margin-top:\s*\d+px/);
  // общее правило оболочки (и панели администратора) не тронуто: там подвал остаётся внизу
  assert.match(read('src/admin.css'), /\.admin-side-footer\{margin-top:auto;/);
});

test('ключи страницы есть ровно на трёх языках', () => {
  const i18n = read('src/i18n.jsx');
  const keys = [...new Set((read('src/features/cabinet/AccountParts.jsx') + read('src/features/cabinet/accountModel.js')
    + read('src/features/cabinet/CabinetView.jsx')).match(/'(cab-acc-[a-z0-9-]+)'/g) || [])].map((k) => k.replace(/'/g, ''));
  assert.ok(keys.length >= 15, 'ключей: ' + keys.length);
  for (const key of keys) {
    const found = i18n.match(new RegExp("'" + key + "':", 'g')) || [];
    assert.equal(found.length, 3, key);
  }
});
