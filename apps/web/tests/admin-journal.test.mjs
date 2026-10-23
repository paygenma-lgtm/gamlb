// «Журнал действий», вкладка «Действия администраторов»: вместо кодов, uuid и
// названий полей — понятные надписи на языке сайта (владелец 23.10.2026, «Да, 1–6»).
// Запуск: node --test apps/web/tests/admin-journal.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AUDIT_ACTIONS, auditFeedLine, auditField, auditSubject, auditTitle, auditValue } from '../src/adminJournal.js';
import { ADMIN_LANGS, ADMIN_TEXTS, adminTranslator } from '../src/adminI18n.js';

const ru = adminTranslator('ru');

test('каждый код, который пишет сервер, переведён во всех языках; незнакомый — как есть', () => {
  assert.equal(AUDIT_ACTIONS.length, 19);
  for (const lang of ADMIN_LANGS) {
    const text = adminTranslator(lang);
    for (const code of AUDIT_ACTIONS) assert.notEqual(auditTitle(text, code), code, `${lang}: ${code}`);
  }
  assert.equal(auditTitle(ru, 'ADMIN_FILE_RESTORED'), 'Файл восстановлен');
  assert.equal(auditTitle(ru, 'OLD_UNKNOWN_CODE'), 'OLD_UNKNOWN_CODE');
});

test('цель — тип и название вместо uuid; без названия — прежний идентификатор', () => {
  assert.equal(auditSubject(ru, { targetType: 'admin_file', targetId: 'df76a137-37e2-4009-90d3-9ef765fdc7ff', targetName: 'Johann Martens 4009 Match List.xlsx' }), 'Файл: Johann Martens 4009 Match List.xlsx');
  assert.equal(auditSubject(ru, { targetType: 'user', targetId: 'd3bec88a-5f07-458c-bfb2-1ce68ca31ecf', targetName: 'Anna Muster' }), 'Пользователь: Anna Muster');
  assert.equal(auditSubject(ru, { targetType: 'tree', targetId: 'db551bae-3cc6-4117-b63a-09af78e10ef9', targetName: 'Martens' }), 'Дерево: Martens');
  assert.equal(auditSubject(ru, { targetType: 'admin_setting', targetId: 'search_tree_persons' }), 'Настройка: Поиск людей в деревьях пользователей');
  assert.equal(auditSubject(ru, { targetType: 'user', targetId: 'ALL' }), 'Пользователь: всем');
  assert.equal(auditSubject(ru, { targetType: 'tree', targetId: 'db551bae-3cc6-4117-b63a-09af78e10ef9', targetName: null }), 'Дерево: db551bae-3cc6-4117-b63a-09af78e10ef9');
  assert.equal(auditSubject(ru, { targetType: 'login_records', targetId: null }), 'Записи входов');
  assert.equal(auditSubject(ru, { targetType: 'odd_type', targetId: 'x1' }), 'odd_type: x1');
  assert.equal(auditSubject(ru, {}), '');
});

test('названия полей переведены; незнакомое поле — как есть', () => {
  assert.equal(auditField(ru, 'fileName'), 'Имя файла');
  assert.equal(auditField(ru, 'declaredMime'), 'Тип файла от браузера');
  assert.equal(auditField(ru, 'role'), 'Роль');
  assert.equal(auditField(ru, 'strangeKey'), 'strangeKey');
});

test('значения: роли, видимость, статусы, вкл/выкл, размер, список IP; остальное как есть', () => {
  assert.equal(auditValue(ru, 'USER_UPDATED', 'role', 'moderator'), 'Модератор');
  assert.equal(auditValue(ru, 'USER_UPDATED', 'status', 'blocked'), 'Заблокирован');
  assert.equal(auditValue(ru, 'MODERATION_REPORT_UPDATED', 'status', 'resolved'), 'Решена');
  assert.equal(auditValue(ru, 'TREE_VISIBILITY_UPDATED', 'visibility', 'tree_members'), 'Участникам дерева');
  assert.equal(auditValue(ru, 'ADMIN_SETTING_UPDATED', 'value', true), 'вкл');
  assert.equal(auditValue(ru, 'ADMIN_SETTING_UPDATED', 'value', false), 'выкл');
  assert.equal(auditValue(ru, 'ADMIN_FILE_UPLOADED', 'size', 366969), '358 КБ');
  assert.equal(auditValue(adminTranslator('en'), 'ADMIN_FILE_UPLOADED', 'size', 366969), '358 KB');
  assert.equal(auditValue(ru, 'ADMIN_SETTING_UPDATED', 'list', ['10.0.0.1', '10.0.0.2']), '10.0.0.1, 10.0.0.2');
  assert.equal(auditValue(ru, 'ADMIN_SETTING_UPDATED', 'list', []), '—');
  assert.equal(auditValue(ru, 'SYSTEM_MESSAGE_SENT', 'email', 'ALL'), 'всем');
  assert.equal(auditValue(ru, 'GM_IMPORT_LOADED', 'people', 1688018), '1688018');
  assert.equal(auditValue(ru, 'ADMIN_FILE_UPLOADED', 'extension', '.xlsx'), '.xlsx');
  assert.equal(auditValue(ru, 'USER_UPDATED', 'role', 'superhero'), 'superhero');
  assert.equal(auditValue(ru, 'USER_UPDATED', 'role', null), '—');
});

test('строка ленты «Мониторинг безопасности» на дашборде: перевод действия и цели вместо кода и uuid', () => {
  const item = { actorName: 'Тест Иван 1', action: 'ADMIN_FILE_UPLOADED', targetType: 'admin_file', targetId: 'df76a137-37e2-4009-90d3-9ef765fdc7ff', targetName: 'Перепись_тест.xlsx' };
  assert.deepEqual(auditFeedLine(ru, item), { title: 'Тест Иван 1 — Файл загружен', note: 'Файл: Перепись_тест.xlsx' });
  assert.deepEqual(auditFeedLine(ru, { actorId: null, action: 'LOGIN_RECORDS_PURGED', targetType: 'login_records' }), { title: 'система — Старые записи входов удалены', note: 'Записи входов' });
  assert.deepEqual(auditFeedLine(ru, { actorEmail: 'a@example.test', action: 'OLD_CODE' }), { title: 'a@example.test — OLD_CODE', note: '' });
});

test('словари: ключи журнала есть во всех языках', () => {
  for (const lang of ADMIN_LANGS) {
    const missing = Object.keys(ADMIN_TEXTS.ru).filter(key => key.startsWith('journal.') && !ADMIN_TEXTS[lang][key]);
    assert.deepEqual(missing, [], lang);
  }
});
