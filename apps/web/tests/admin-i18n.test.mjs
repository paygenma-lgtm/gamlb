// Панель администратора переведена на языки сайта (DE / EN / RU): каждый ключ,
// который использует admin.jsx, есть во всех трёх словарях, и словари одинаковы
// по составу. Замечание владельца 16.10.2026: «перевод в админке не работает».
// Запуск: node --test apps/web/tests/admin-i18n.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ADMIN_TEXTS, ADMIN_LANGS, adminTranslator } from '../src/adminI18n.js';
import { AUDIT_ACTIONS } from '../src/adminJournal.js';

const source = readFileSync(new URL('../src/admin.jsx', import.meta.url), 'utf8');

// Ключи вида t('nav.users') и строки 'journal.audit' в таблицах настроек экранов.
const usedKeys = new Set([...source.matchAll(/['`]((?:mode|common|nav|status|screen|top|search|report|bell|mfa|denied|hero|kpi|queue|security|pager|users|trees|visibility|moderation|media|db|privacy|journal|settings|ip)\.[a-zA-Z_.]+)['`]/g)].map(match => match[1]));

test('все ключи из admin.jsx есть во всех трёх языках и не пустые', () => {
  assert.ok(usedKeys.size > 150, `найдено ключей: ${usedKeys.size}`);
  for (const lang of ADMIN_LANGS) {
    const missing = [...usedKeys].filter(key => !ADMIN_TEXTS[lang][key]);
    assert.deepEqual(missing, [], `${lang}: нет ключей`);
  }
});

test('ключи, собранные из шаблонов (статусы, экраны, видимость, журнал), тоже переведены', () => {
  const dynamic = [
    ...['new', 'reviewing', 'resolved', 'rejected'].map(s => `report.${s}`),
    ...['private', 'tree_members', 'public'].map(s => `visibility.${s}`),
    ...['create', 'update', 'delete'].map(s => `journal.${s}`),
    ...['person', 'relationship'].map(s => `journal.of.${s}`),
    ...AUDIT_ACTIONS.map(s => `journal.act.${s}`),
    ...['user', 'tree', 'admin_file', 'gm_import', 'gm_person', 'report', 'admin_setting', 'login_records'].map(s => `journal.target.${s}`),
    ...['user', 'moderator', 'support', 'content', 'admin'].map(s => `journal.role.${s}`),
    ...['status', 'role', 'sessionVersion', 'visibility', 'list', 'value', 'backupCodes', 'backupCodesLeft', 'fileName', 'size', 'extension', 'declaredMime',
      'sheet', 'headerRow', 'endRow', 'columns', 'records', 'inserted', 'skipped', 'people', 'families', 'sources', 'events', 'notes', 'citations', 'living',
      'skippedPeople', 'skippedFamilies', 'email', 'title', 'recipients', 'olderThanDays', 'loginEvents', 'loginFailures'].map(s => `journal.field.${s}`),
    'journal.allUsers', 'journal.on', 'journal.off', 'top.clearSearch',
    'journal.target.journal', 'journal.field.journal', 'journal.field.olderThan', 'journal.field.removed',
    ...['time', 'who', 'action', 'object', 'details'].map(s => `journal.col.${s}`),
    'ip.dayCount', 'ip.dayCountFailed',
    ...['environment', 'database', 'uploads', 'adminEmail'].map(s => `settings.${s}`),
    ...['INVALID_CREDENTIALS', 'EMAIL_NOT_VERIFIED', 'INVALID_GOOGLE_TOKEN', 'INVALID_GOOGLE_CODE', 'INVALID_2FA_CODE'].flatMap(s => [`security.reason.${s}`, `ip.reason.${s}`]),
    ...['password', 'google', 'email_verified', 'unknown'].map(s => `ip.method.${s}`),
    ...['off', 'loading', 'failed'].map(s => `ip.geoip.${s}`),
    ...['INVALID_ALLOWLIST', 'INVALID_IP_ENTRY', 'ALLOWLIST_TOO_LONG', 'OWN_IP_REQUIRED', 'MIGRATION_REQUIRED'].map(s => `settings.ipErr.${s}`),
    ...['FILE_TOO_LARGE', 'GEDCOM_REQUIRED', 'JOB_BUSY', 'REFERENCE_NOT_INSTALLED', 'MIGRATION_REQUIRED', 'IMPORT_NOT_FOUND', 'JOB_NOT_READY', 'JOB_NOT_CANCELLABLE', 'IMPORT_HIDDEN', 'ALREADY_HIDDEN', 'NOT_HIDDEN', 'LOAD_FAILED',
      'UNSUPPORTED_FILE_TYPE', 'FILE_CONTENT_MISMATCH', 'FILE_DUPLICATE', 'FILE_HIDDEN', 'FILE_NOT_FOUND', 'FILE_REQUIRED', 'ARCHIVE_NOT_INSTALLED', 'NOT_XLSX', 'INVALID_MAPPING', 'RECORDS_NOT_INSTALLED',
      'XLSX_DAMAGED', 'XLSX_ZIP64', 'XLSX_ENCRYPTED', 'XLSX_METHOD', 'XLSX_TOO_LARGE', 'XLSX_NOT_WORKBOOK', 'XLSX_SHEET_NOT_FOUND', 'INVALID_INPUT'].map(s => `db.err.${s}`),
    ...['GM_EMPTY', 'GM_NOT_EXACT', 'GM_NOT_FOUND', 'REFERENCE_NOT_INSTALLED'].map(s => `db.rec.reason.${s}`),
    ...['village', 'name', 'gm', 'p', 'father', 'comment'].map(s => `db.rec.col.${s}`)
  ];
  for (const lang of ADMIN_LANGS) for (const key of dynamic) assert.ok(ADMIN_TEXTS[lang][key], `${lang}: ${key}`);
});

test('надписей «Ультраширокий экран» и «Панель управления · размер окна» нет (владелец 17.10.2026: удалить)', () => {
  assert.doesNotMatch(source, /screen\.|hero\.eyebrow|adm-mode-pill|adm-hero-eyebrow/);
  // Размер окна в подвале боковой панели — тоже убран (владелец 17.10.2026).
  assert.doesNotMatch(source, /useViewport|adm-size|status\.screen/);
  for (const lang of ADMIN_LANGS) {
    assert.deepEqual(Object.keys(ADMIN_TEXTS[lang]).filter(key => key.startsWith('screen.') || key === 'hero.eyebrow' || key === 'status.screen'), [], lang);
  }
});

test('словари одинаковы по составу', () => {
  const ru = Object.keys(ADMIN_TEXTS.ru).sort();
  for (const lang of ['de', 'en']) assert.deepEqual(Object.keys(ADMIN_TEXTS[lang]).sort(), ru, lang);
});

test('переводчик подставляет значения и форматирует по языку; неизвестный язык — немецкий', () => {
  assert.equal(adminTranslator('ru').t('users.count', { count: 7 }), 'Пользователей: 7');
  assert.equal(adminTranslator('en').t('hero.queue', { count: 2 }), 'Edit queue (2)');
  assert.equal(adminTranslator('xx').lang, 'de');
  assert.equal(adminTranslator('de').bytes(1536), '1,5 KB');
  assert.equal(adminTranslator('en').number(1234567), '1,234,567');
  assert.equal(adminTranslator('ru').date('не дата'), '—');
});
