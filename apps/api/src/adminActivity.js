// Время последнего входа и неудачные попытки входа (миграция 024) для панели
// администратора. Запись идёт отдельным запросом и никогда не роняет сам вход:
// без миграции или при сбое базы остаётся строка в журнале сервера.

import { getDb } from './db.js';

const clip = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);

export function failureRow({ email, userId, ip, reason } = {}) {
  return {
    email: clip(email, 254)?.toLowerCase() ?? null,
    userId: userId || null,
    ip: clip(ip, 64),
    reason: clip(reason, 40) ?? 'UNKNOWN'
  };
}

export async function touchLastLogin(userId, db = null) {
  try {
    await (db || getDb()).query('update users set last_login_at = now() where id = $1', [userId]);
  } catch (error) {
    console.error('Last login not recorded:', error.message);
  }
}

export async function recordLoginFailure(attempt, db = null) {
  const row = failureRow(attempt);
  try {
    await (db || getDb()).query(
      'insert into login_failures(email, user_id, ip, reason) values ($1, $2, $3, $4)',
      [row.email, row.userId, row.ip, row.reason]
    );
  } catch (error) {
    console.error('Login failure not recorded:', error.message);
  }
}

const columnExists = async (db, table, column) => (await db.query(
  'select exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = $1 and column_name = $2) as ok',
  [table, column])).rows[0].ok;

/** Вошедших сегодня (сутки по Берлину); без миграции 024 — null. */
export async function readActiveToday(db) {
  try {
    if (!(await columnExists(db, 'users', 'last_login_at'))) return null;
    const { rows } = await db.query(`
      select count(*)::int as n from users
      where last_login_at >= (date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin')`);
    return rows[0].n;
  } catch (error) {
    console.error('Admin active today query failed:', error.message);
    return null;
  }
}

/** Последние неудачные входы; без миграции 024 — null. */
export async function readLoginFailures(db, limit = 10) {
  if (!(await db.query("select to_regclass('public.login_failures') is not null as ok")).rows[0].ok) return null;
  const { rows } = await db.query(
    'select id::text, email, ip, reason, created_at as "createdAt" from login_failures order by created_at desc, id desc limit $1',
    [limit]);
  return rows;
}

export { columnExists };
