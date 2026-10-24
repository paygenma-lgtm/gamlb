// Показатели панели администратора: прирост пользователей, время решения жалоб,
// заполнение диска, последняя загрузка справочника. Расчёты — чистые функции,
// чтение — с перехватом ошибок: сбой одного показателя не ломает обзор.

import fs from 'node:fs/promises';

const round = (value) => (Math.abs(value) >= 10 ? Math.round(value) : Math.round(value * 10) / 10);

/** Прирост за 30 дней в процентах: (сейчас − было) / было. Не с чем сравнить — null. */
export function growthPercent(now, before) {
  if (!Number.isFinite(now) || !Number.isFinite(before) || before <= 0) return null;
  return round(((now - before) / before) * 100);
}

/** Среднее время от подачи жалобы до решения (решена или отклонена), в часах. */
export function averageResponseHours(reports) {
  if (!Array.isArray(reports)) return null;
  const hours = [];
  for (const report of reports) {
    if (!report || (report.status !== 'resolved' && report.status !== 'rejected')) continue;
    const start = Date.parse(report.createdAt);
    const end = Date.parse(report.updatedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
    hours.push((end - start) / 3600000);
  }
  if (!hours.length) return null;
  return round(hours.reduce((sum, value) => sum + value, 0) / hours.length);
}

/** Заполнение диска как у df: занято / (занято + доступно приложению), без резерва root. */
export function diskUsage(stat) {
  if (!stat) return null;
  const { bsize, blocks, bfree, bavail } = stat;
  if (![bsize, blocks, bfree, bavail].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)) return null;
  const used = (blocks - bfree) * bsize;
  const available = bavail * bsize;
  if (blocks <= 0 || used + available <= 0) return null;
  const percent = Math.min(100, Math.max(0, Math.round((used / (used + available)) * 1000) / 10));
  return { total: blocks * bsize, used, available, percent };
}

/** Диск, на котором лежат загрузки. Это общий диск сервера, а не отдельная квота. */
export async function readDiskUsage(dir) {
  try {
    return diskUsage(await fs.statfs(dir));
  } catch (error) {
    console.error('Admin disk stats failed:', error.message);
    return null;
  }
}

/** Пользователи сейчас и 30 дней назад, связи. */
export async function readGrowth(db) {
  try {
    const { rows } = await db.query(`
      select count(*)::int as users_now,
             count(*) filter (where created_at <= now() - interval '30 days')::int as users_before,
             (select count(*)::int from relationships where deleted_at is null) as relationships
      from users`);
    return { usersNow: rows[0].users_now, usersBefore: rows[0].users_before, relationships: rows[0].relationships };
  } catch (error) {
    console.error('Admin growth query failed:', error.message);
    return null;
  }
}

/** Последняя загрузка справочника GRanDMA; таблицы нет (миграция 021 не применена) — null. */
export async function readLastImport(db) {
  try {
    const exists = (await db.query("select to_regclass('public.gm_imports') is not null as ok")).rows[0].ok;
    if (!exists) return null;
    // Скрытые (миграция 025) и удалённые (миграция 036, D60) загрузки в карточке не показываются.
    const column = async (name) => (await db.query(
      "select exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'gm_imports' and column_name = $1) as ok", [name]
    )).rows[0].ok;
    const filters = [(await column('deleted_at')) && 'deleted_at is null', (await column('purged_at')) && 'purged_at is null'].filter(Boolean);
    const { rows } = await db.query(`
      select file_name as "fileName", people, loaded_at as "loadedAt"
      from gm_imports ${filters.length ? `where ${filters.join(' and ')}` : ''} order by loaded_at desc, id desc limit 1`);
    return rows[0] || null;
  } catch (error) {
    console.error('Admin last import query failed:', error.message);
    return null;
  }
}
