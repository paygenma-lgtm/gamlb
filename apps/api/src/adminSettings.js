// Настройки панели администратора (миграция 026) и учёт загрузок GEDCOM в деревья.
// Без миграции настройки берутся по умолчанию, а учёт загрузок просто не ведётся:
// загрузка дерева от этого не ломается.

import { getDb } from './db.js';

// Поиск людей во всех деревьях только для сверки совпадений: разрешён по решению
// владельца 17.10.2026, администратор может его выключить.
export const SEARCH_TREE_PERSONS = 'search_tree_persons';
// Список разрешённых IP для панели администратора (D50); пустой — проверка выключена.
export const ADMIN_IP_ALLOWLIST = 'admin_ip_allowlist';
const DEFAULTS = { [SEARCH_TREE_PERSONS]: true, [ADMIN_IP_ALLOWLIST]: [] };

const settingsTable = async (db) => (await db.query("select to_regclass('public.admin_settings') is not null as ok")).rows[0].ok;

/** Значение настройки: из таблицы или по умолчанию; available — есть ли таблица (можно ли менять). */
export async function readSetting(db, key) {
  if (!(key in DEFAULTS)) throw new Error(`Unknown admin setting: ${key}`);
  if (!(await settingsTable(db))) return { value: DEFAULTS[key], available: false };
  const row = (await db.query('select value from admin_settings where key = $1', [key])).rows[0];
  return { value: row ? row.value : DEFAULTS[key], available: true };
}

export async function writeSetting(db, key, value, actorId) {
  if (!(key in DEFAULTS)) throw new Error(`Unknown admin setting: ${key}`);
  const previous = await readSetting(db, key);
  if (!previous.available) return { error: 'MIGRATION_REQUIRED' };
  await db.query(
    `insert into admin_settings(key, value, updated_at, updated_by) values ($1, $2::jsonb, now(), $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [key, JSON.stringify(value), actorId]
  );
  return { before: previous.value, after: value };
}

/** Запись о загрузке GEDCOM в дерево; сбой или отсутствие таблицы — только в журнал сервера. */
export async function recordGedcomImport({ treeId, userId, fileName, sizeBytes, people, families, relationships }, db = null) {
  try {
    const target = db || getDb();
    if (!(await target.query("select to_regclass('public.gedcom_imports') is not null as ok")).rows[0].ok) return;
    await target.query(
      `insert into gedcom_imports(tree_id, user_id, file_name, size_bytes, people, families, relationships)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [treeId, userId, String(fileName || 'gedcom.ged').slice(0, 255), sizeBytes, people, families, relationships]
    );
  } catch (error) {
    console.error('GEDCOM import not recorded:', error.message);
  }
}

/** Последние загрузки GEDCOM в деревья; без миграции 026 — null. */
export async function listGedcomImports(db, limit = 100) {
  if (!(await db.query("select to_regclass('public.gedcom_imports') is not null as ok")).rows[0].ok) return null;
  const { rows } = await db.query(`
    select g.id::text, g.file_name as "fileName", g.size_bytes::text as "sizeBytes", g.people, g.families,
           g.relationships, g.created_at as "createdAt", t.name as "treeName", u.name as "userName"
    from gedcom_imports g left join trees t on t.id = g.tree_id left join users u on u.id = g.user_id
    order by g.created_at desc, g.id desc limit $1`, [limit]);
  return rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) }));
}
