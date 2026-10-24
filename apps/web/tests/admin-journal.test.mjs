// «Журнал действий», вкладка «Действия администраторов»: вместо кодов, uuid и
// названий полей — понятные надписи на языке сайта (владелец 23.10.2026, «Да, 1–6»).
// Запуск: node --test apps/web/tests/admin-journal.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import * as journal from '../src/adminJournal.js';

const { AUDIT_ACTIONS, auditFeedLine, auditField, auditSubject, auditTitle, auditValue } = journal;
import { ADMIN_LANGS, ADMIN_TEXTS, adminTranslator } from '../src/adminI18n.js';

const ru = adminTranslator('ru');

test('каждый код, который пишет сервер, переведён во всех языках; незнакомый — как есть', () => {
  assert.equal(AUDIT_ACTIONS.length, 21);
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
  // Решение владельца 23.10.2026 (таблица журнала, п. 2): счётчики — с разделителями разрядов.
  assert.equal(auditValue(ru, 'GM_IMPORT_LOADED', 'people', 1688018), '1 688 018');
  assert.equal(auditValue(adminTranslator('de'), 'GM_IMPORT_LOADED', 'people', 1688018), '1.688.018');
  assert.equal(auditValue(ru, 'SOURCE_RECORDS_SAVED', 'headerRow', 1750), '1750');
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

test('запись об очистке журнала (D59): название, вкладка и граница на языке сайта', () => {
  assert.equal(auditTitle(ru, 'JOURNAL_PURGED'), 'Журнал очищен');
  assert.equal(auditSubject(ru, { targetType: 'journal', targetId: 'changes' }), 'Журнал: Изменения в деревьях');
  assert.equal(auditSubject(ru, { targetType: 'journal', targetId: 'audit' }), 'Журнал: Действия администраторов');
  assert.equal(auditValue(ru, 'JOURNAL_PURGED', 'journal', 'audit'), 'Действия администраторов');
  assert.equal(auditValue(ru, 'JOURNAL_PURGED', 'olderThan', '2026-10-16T12:00:00.000Z'), ru.dateTime('2026-10-16T12:00:00.000Z'));
  assert.equal(auditField(ru, 'removed'), 'Удалено записей');
});

test('группы по дням: местная дата, порядок сохраняется, день не дробится', () => {
  assert.equal(typeof journal.groupByDay, 'function', 'нет groupByDay');
  const at = (y, m, d, h) => new Date(y, m - 1, d, h, 30).toISOString();
  const entries = [{ id: 1, createdAt: at(2026, 10, 23, 23) }, { id: 2, createdAt: at(2026, 10, 23, 0) }, { id: 3, createdAt: at(2026, 10, 22, 12) }, { id: 4, createdAt: at(2026, 9, 1, 9) }];
  const groups = journal.groupByDay(entries);
  assert.deepEqual(groups.map(g => [g.key, g.items.map(i => i.id)]), [['2026-10-23', [1, 2]], ['2026-10-22', [3]], ['2026-09-01', [4]]]);
  assert.deepEqual(journal.groupByDay([]), []);
  // Лента дашборда хранит время в поле at (владелец 24.10.2026: лента складывается по дате).
  const feed = [{ id: 'a', at: at(2026, 10, 23, 15) }, { id: 'f', at: at(2026, 10, 23, 9) }, { id: 'b', at: at(2026, 10, 17, 11) }];
  assert.deepEqual(journal.groupByDay(feed, 'at').map(g => [g.key, g.items.map(i => i.id)]), [['2026-10-23', ['a', 'f']], ['2026-10-17', ['b']]]);
});

test('день в «Последних входах»: входы и неудачи; неудачи — только если есть', () => {
  assert.equal(typeof journal.loginDayLabel, 'function', 'нет loginDayLabel');
  const day = [...Array(11).fill({ kind: 'ok' }), { kind: 'failed' }, { kind: 'failed' }];
  assert.equal(journal.loginDayLabel(ru, day), 'Входов: 11, неудач: 2');
  assert.equal(journal.loginDayLabel(ru, [{ kind: 'ok' }]), 'Входов: 1');
  assert.equal(journal.loginDayLabel(ru, [{ kind: 'failed' }]), 'Входов: 0, неудач: 1');
  assert.equal(journal.loginDayLabel(adminTranslator('de'), [{ kind: 'ok' }, { kind: 'failed' }]), 'Anmeldungen: 1, Fehlversuche: 1');
});

test('строка таблицы журнала: до трёх главных полей в строке, остальное — «ещё N»', () => {
  assert.equal(typeof journal.journalRow, 'function', 'нет journalRow');
  const gm = { actorName: 'Martens Gennadi', action: 'GM_IMPORT_LOADED', targetType: 'gm_import', targetId: '1', createdAt: '2026-10-18T06:21:00Z',
    details: { size: 536358950, notes: 3896333, events: 2952739, living: 828358, people: 1688018, sources: 12121, families: 540381, fileName: 'gm2610.ged', citations: 2540619, skippedPeople: 0, skippedFamilies: 0 } };
  const row = journal.journalRow(ru, 'audit', gm);
  assert.equal(row.who, 'Martens Gennadi');
  assert.equal(row.action, 'Справочник GRanDMA загружен');
  assert.equal(row.object, 'Загрузка справочника: 1');
  assert.deepEqual(row.shown.map(line => [line.label, line.after]), [['Людей', '1 688 018'], ['Семей', '540 381'], ['Имя файла', 'gm2610.ged']]);
  assert.equal(row.more, 8);
  assert.equal(row.lines.length, 11);

  const role = journal.journalRow(ru, 'audit', { actorName: 'A', action: 'USER_UPDATED', targetType: 'user', targetId: 'u1', targetName: 'Anna', details: { before: { role: 'moderator' }, after: { role: 'user' } } });
  assert.deepEqual(role.shown.map(line => [line.label, line.before, line.after]), [['Роль', 'Модератор', 'Пользователь']]);
  assert.equal(role.more, 0);
});

test('вкладка «Изменения в деревьях»: объект — дерево и имя человека из снимка, не uuid', () => {
  const row = journal.journalRow(ru, 'changes', { actorName: 'A', action: 'update', entityType: 'person', entityId: '9f1c0000-0000-4000-8000-000000000000', treeName: 'Martens',
    before: { givenName: 'Johann', surname: 'Martens', birthDate: '1804' }, after: { givenName: 'Johann', surname: 'Martens', birthDate: 'ABT 1804' } });
  assert.equal(row.action, 'Правка человека');
  assert.equal(row.object, 'Martens · Johann Martens');
  assert.deepEqual(row.shown.map(line => [line.label, line.before, line.after]), [['birthDate', '1804', 'ABT 1804']]);
  const gone = journal.journalRow(ru, 'changes', { action: 'delete', entityType: 'person', entityId: 'p-1', treeName: 'T', before: null, after: null });
  assert.equal(gone.object, 'T · p-1');
});

test('удаление загрузки справочника (D60): своё действие журнала, числа видны первыми', () => {
  assert.ok(AUDIT_ACTIONS.includes('GM_IMPORT_DELETED'));
  assert.equal(auditTitle(ru, 'GM_IMPORT_DELETED'), 'Загрузка справочника удалена');
  const row = journal.journalRow(ru, 'audit', { action: 'GM_IMPORT_DELETED', targetType: 'gm_import', targetId: '1', targetName: '', createdAt: '2026-10-24T06:00:00Z',
    details: { fileName: 'gm2610.ged', people: 1688018, families: 540381 } });
  assert.deepEqual(row.shown.map(line => line.key), ['people', 'families', 'fileName']);
  assert.equal(row.shown[0].after, ru.number(1688018));
  // Отчёт загрузки: новые, изменённые и без изменений — счётчики с разделителями.
  assert.equal(auditValue(ru, 'GM_IMPORT_LOADED', 'updatedPeople', 1688018), ru.number(1688018));
  assert.notEqual(ru.number(1688018), '1688018');
});

test('страница «БД»: у загрузки справочника «Удалить» с окном по настоящим числам, у скрытой — «Восстановить»', () => {
  const page = readFileSync(new URL('../src/admin.jsx', import.meta.url), 'utf8');
  assert.match(page, /\/db\/imports\/\$\{item\.id\}\/delete-preview/);
  assert.match(page, /t\('db\.deleteText', \{ name: preview\.fileName, people: number\(preview\.people\), families: number\(preview\.families\) \}\)/);
  assert.doesNotMatch(page, /db\.hideTitle|db\.hideText/);
  for (const lang of ADMIN_LANGS) {
    for (const key of ['db.delete', 'db.deleteTitle', 'db.deleteText', 'db.deleted', 'db.deletedBy', 'db.noPurge', 'db.reportAdded', 'db.reportUpdated', 'db.reportUnchanged',
      'db.err.IMPORT_PURGED', 'db.err.UPDATE_MIGRATION_REQUIRED', 'journal.act.GM_IMPORT_DELETED']) assert.ok(ADMIN_TEXTS[lang][key], `${lang}: ${key}`);
  }
});

test('словари: ключи журнала есть во всех языках', () => {
  for (const lang of ADMIN_LANGS) {
    const missing = Object.keys(ADMIN_TEXTS.ru).filter(key => key.startsWith('journal.') && !ADMIN_TEXTS[lang][key]);
    assert.deepEqual(missing, [], lang);
  }
});
