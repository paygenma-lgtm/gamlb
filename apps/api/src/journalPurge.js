// Очистка журналов панели администратора (D59, решение владельца 23.10.2026).
//
// Кнопка «Очистить» на вкладках «Действия администраторов» (audit_log) и «Изменения
// в деревьях» (change_log) физически удаляет записи старше 7 дней — исключение из
// AGENTS §6 по прямой команде владельца. Последние 7 дней не удаляются никогда;
// сама очистка пишется в журнал действий в той же транзакции.

import { writeAuditEntry } from './auditLog.js';

// 168 часов, а не «7 days»: интервал в днях Postgres считает по часовому поясу
// сессии, и через переход на зимнее время 7 дней стали бы 169 часами.
export const JOURNAL_KEEP_HOURS = 168;
const KEEP = `interval '${JOURNAL_KEEP_HOURS} hours'`;

// Имя таблицы только из этого списка: строка запроса в SQL не подставляется.
const TABLES = { audit: 'audit_log', changes: 'change_log' };

function tableOf(kind) {
  const table = Object.hasOwn(TABLES, kind) ? TABLES[kind] : null;
  if (!table) throw new Error('UNKNOWN_JOURNAL');
  return table;
}

const iso = value => new Date(value).toISOString();

/** Сколько записей удалит очистка и граница (из часов базы). */
export async function previewPurge(db, kind) {
  const table = tableOf(kind);
  const { rows } = await db.query(
    `select count(*)::int as n, now() - ${KEEP} as before from ${table} where created_at < now() - ${KEEP}`);
  return { kind, count: rows[0].n, before: iso(rows[0].before) };
}

/**
 * Удаляет записи старше границы из предпросмотра. Граница не бывает моложе 7 дней:
 * между предпросмотром и нажатием «Удалить» под неё не попадёт ничего сверх показанного.
 */
export async function purgeJournal(db, kind, before, actorId) {
  const table = tableOf(kind);
  const client = await db.connect();
  try {
    await client.query('begin');
    const cutoff = iso((await client.query(`select least($1::timestamptz, now() - ${KEEP}) as cutoff`, [before])).rows[0].cutoff);
    const removed = (await client.query(`delete from ${table} where created_at < $1`, [cutoff])).rowCount;
    await writeAuditEntry({ actorId, action: 'JOURNAL_PURGED', targetType: 'journal', targetId: kind, details: { journal: kind, olderThan: cutoff, removed } }, client);
    await client.query('commit');
    return { kind, removed, before: cutoff };
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
