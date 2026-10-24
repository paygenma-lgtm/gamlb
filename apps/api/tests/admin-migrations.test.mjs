// Миграции панели администратора (D48) только добавляют: ни удаления, ни изменения
// существующих строк, ни правки применённых миграций. Без базы — по тексту файлов.
// Запуск: node --test apps/api/tests/admin-migrations.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../data/migrations/', import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), 'utf8');
// Комментарии (в том числе строки отката) не исполняются — их не проверяем.
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').toLowerCase();

const ADDED = ['024_admin_activity.sql', '025_gm_import_admin.sql', '026_admin_settings_gedcom.sql', '027_admin_files.sql', '028_source_records.sql', '029_login_events.sql'];

test('024–029 идут следом за 023, имена по правилу мигратора', () => {
  const names = readdirSync(dir).filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort();
  const at = names.indexOf('023_admin_totp.sql');
  assert.deepEqual(names.slice(at + 1, at + 1 + ADDED.length), ADDED);
});

test('миграции только добавляют колонки, таблицы и индексы', () => {
  for (const name of ADDED) {
    const sql = code(read(name));
    assert.doesNotMatch(sql, /\bdrop\b|\bdelete\s+from\b|\bupdate\s+\w+\s+set\b|\btruncate\b|\brename\b|alter column/, name);
    for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
      assert.match(statement, /^(alter table \w+ add column if not exists|create table if not exists|create (unique )?index if not exists)/, `${name}: ${statement.slice(0, 60)}`);
    }
  }
});

test('новые ссылки на пользователя не мешают удалению аккаунта: on delete set null', () => {
  for (const name of ADDED) {
    for (const ref of code(read(name)).match(/references users\(id\)[^,\n;]*/g) || []) {
      assert.match(ref, /on delete set null/, `${name}: ${ref}`);
    }
  }
});

test('окончания строк LF: контрольная сумма не зависит от платформы', () => {
  for (const name of ADDED) assert.doesNotMatch(read(name), /\r\n/, name);
});

test('035: только индекс журнала изменений под сортировку и очистку (решение владельца 23.10.2026)', () => {
  const raw = read('035_change_log_created_index.sql');
  assert.doesNotMatch(raw, /\r\n/);
  const statements = code(raw).split(';').map((part) => part.trim()).filter(Boolean);
  assert.deepEqual(statements, ['create index if not exists change_log_created_idx on change_log (created_at desc, id desc)']);
  // Мигратор выполняет файл в транзакции: concurrently там недопустим.
  assert.doesNotMatch(code(raw), /concurrently/);
});

test('записи источника не удаляются вместе с файлом архива: on delete restrict, файл скрывается мягко', () => {
  const sql = code(read('028_source_records.sql'));
  assert.match(sql, /references admin_files\(id\) on delete restrict/);
  assert.doesNotMatch(sql, /on delete cascade/);
  assert.match(code(read('027_admin_files.sql')), /deleted_at\s+timestamptz/);
});
