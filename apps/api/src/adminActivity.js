// Входы для панели администратора: время последнего входа, неудачные попытки
// (миграция 024) и успешные входы с IP и страной (миграция 029, решение владельца D50).
// Запись идёт отдельным запросом и никогда не роняет сам вход: без миграции или при
// сбое базы остаётся строка в журнале сервера.
//
// Срок хранения записей входов — 30 дней: раз в сутки записи старше удаляются
// физически (исключение из AGENTS §6 по прямой команде владельца, D50).

import { getDb } from './db.js';
import { writeAuditEntry } from './auditLog.js';
import { countryOf, normalizeIp } from './geoip.js';

export const LOGIN_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const clip = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
// Адрес в единой записи («::ffff:1.2.3.4» → «1.2.3.4»); не адрес — как пришёл, обрезанный.
const ipText = (ip) => clip(normalizeIp(ip) ?? ip, 64);

export function failureRow({ email, userId, ip, reason } = {}) {
  return {
    email: clip(email, 254)?.toLowerCase() ?? null,
    userId: userId || null,
    ip: ipText(ip),
    country: countryOf(ip),
    reason: clip(reason, 40) ?? 'UNKNOWN'
  };
}

export const LOGIN_METHODS = Object.freeze(['password', 'google', 'email_verified']);

export function loginRow({ userId, method, ip } = {}) {
  return {
    userId: userId || null,
    method: LOGIN_METHODS.includes(method) ? method : 'unknown',
    ip: ipText(ip),
    country: countryOf(ip)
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
  const client = db || getDb();
  try {
    await client.query(
      'insert into login_failures(email, user_id, ip, reason, country) values ($1, $2, $3, $4, $5)',
      [row.email, row.userId, row.ip, row.reason, row.country]
    );
  } catch (error) {
    // До миграции 029 колонки страны нет: попытка всё равно записывается.
    if (error.code === '42703') {
      try {
        await client.query('insert into login_failures(email, user_id, ip, reason) values ($1, $2, $3, $4)', [row.email, row.userId, row.ip, row.reason]);
        return;
      } catch (retry) { error = retry; }
    }
    console.error('Login failure not recorded:', error.message);
  }
}

/** Успешный вход с IP и страной; без миграции 029 — только строка в журнале сервера. */
export async function recordLogin(login, db = null) {
  const row = loginRow(login);
  try {
    await (db || getDb()).query(
      'insert into login_events(user_id, method, ip, country) values ($1, $2, $3, $4)',
      [row.userId, row.method, row.ip, row.country]
    );
  } catch (error) {
    console.error('Login not recorded:', error.message);
  }
}

const tableExists = async (db, name) => (await db.query('select to_regclass($1) is not null as ok', [`public.${name}`])).rows[0].ok;

/** Удаляет записи входов старше 30 дней (обе таблицы); итог — в журнал администратора. */
export async function purgeOldLogins(db = getDb()) {
  const removed = { loginEvents: 0, loginFailures: 0 };
  for (const [key, table] of [['loginEvents', 'login_events'], ['loginFailures', 'login_failures']]) {
    if (!(await tableExists(db, table))) continue;
    removed[key] = (await db.query(`delete from ${table} where created_at < now() - make_interval(days => $1)`, [LOGIN_RETENTION_DAYS])).rowCount;
  }
  if (removed.loginEvents || removed.loginFailures) {
    await writeAuditEntry({ action: 'LOGIN_RECORDS_PURGED', targetType: 'login_records', details: { olderThanDays: LOGIN_RETENTION_DAYS, ...removed } }, db);
  }
  return removed;
}

/** Очистка при старте и раз в сутки; сбой — строка в журнале сервера, сервер работает дальше. */
export function startLoginRetention() {
  const run = () => purgeOldLogins().catch((error) => console.error('Login records not purged:', error.message));
  run();
  return setInterval(run, DAY_MS).unref();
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
  if (!(await tableExists(db, 'login_failures'))) return null;
  const { rows } = await db.query(
    'select id::text, email, ip, reason, created_at as "createdAt" from login_failures order by created_at desc, id desc limit $1',
    [limit]);
  return rows;
}

/** Страны за период: входы, неудачные входы, разные пользователи; без миграции 029 — null. */
export async function readCountryStats(db, days) {
  if (!(await tableExists(db, 'login_events')) || !(await columnExists(db, 'login_failures', 'country'))) return null;
  // Обе таблицы — одним набором и одна группировка: страна может быть пустой (null),
  // а полное соединение по «is not distinct from» PostgreSQL не выполняет.
  const { rows } = await db.query(`
    select country,
           count(*) filter (where ok)::int as logins,
           count(*) filter (where not ok)::int as failures,
           count(distinct user_id) filter (where ok)::int as users
    from (
      select country, user_id, true as ok from login_events where created_at >= now() - make_interval(days => $1)
      union all
      select country, user_id, false from login_failures where created_at >= now() - make_interval(days => $1)
    ) x
    group by country
    order by logins desc, failures desc, country nulls last`, [days]);
  return rows;
}

/** Последние входы (успешные и неудачные вместе) с полным IP и страной; без миграции 029 — null. */
export async function readRecentLogins(db, { limit, offset }) {
  if (!(await tableExists(db, 'login_events')) || !(await columnExists(db, 'login_failures', 'country'))) return null;
  const union = `
    select 'ok' as kind, e.id::text as id, e.created_at, e.ip, e.country, e.method as detail, u.name as "userName", u.email as email
    from login_events e left join users u on u.id = e.user_id
    union all
    select 'failed', f.id::text, f.created_at, f.ip, f.country, f.reason, u.name, f.email
    from login_failures f left join users u on u.id = f.user_id`;
  const total = (await db.query(`select count(*)::int as n from (${union}) x`)).rows[0].n;
  const { rows } = await db.query(`
    select kind, id, created_at as "createdAt", ip, country, detail, "userName", email
    from (${union}) x order by created_at desc, id desc limit $1 offset $2`, [limit, offset]);
  return { entries: rows, total, limit, offset };
}

export { columnExists };
