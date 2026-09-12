// Общий журнал событий (таблица audit_log, миграция 012).
//
// Одна точка записи для админки и, позже, для событий пользователей
// (персона добавлена, документ загружен, импорт GEDCOM завершён).
// Читается панелью администратора («Журнал действий») и в будущем —
// «Активностью» пользователя и «Последними действиями» на главной.

import { getDb } from './db.js';

const ENTRY_COLUMNS = `
  id,
  created_at  as "createdAt",
  actor_id    as "actorId",
  action,
  target_type as "targetType",
  target_id   as "targetId",
  tree_id     as "treeId",
  details
`;

/**
 * Записывает событие в журнал.
 * @param {object} entry
 * @param {string|null} [entry.actorId]   кто совершил действие (uuid пользователя); null — система
 * @param {string} entry.action           код действия, например USER_UPDATED
 * @param {string|null} [entry.targetType] над чем: user, tree, person, document, source, place, report, settings
 * @param {string|null} [entry.targetId]   идентификатор объекта
 * @param {string|null} [entry.treeId]     дерево, если событие внутри дерева
 * @param {object} [entry.details]         подробности
 * @returns {Promise<object>} записанная строка в формате ответа API
 */
export async function writeAuditEntry(entry) {
  if (!entry || typeof entry.action !== 'string' || !entry.action.trim()) {
    throw new Error('AUDIT_ACTION_REQUIRED');
  }
  const { rows } = await getDb().query(
    `insert into audit_log (actor_id, action, target_type, target_id, tree_id, details)
     values ($1, $2, $3, $4, $5, $6::jsonb)
     returning ${ENTRY_COLUMNS}`,
    [
      entry.actorId ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId === undefined || entry.targetId === null ? null : String(entry.targetId),
      entry.treeId ?? null,
      JSON.stringify(entry.details ?? {})
    ]
  );
  return rows[0];
}

/**
 * Последние записи журнала, новые первыми.
 * @param {number} [limit=100]
 * @returns {Promise<object[]>}
 */
export async function readAuditEntries(limit = 100) {
  const safeLimit = Number.isInteger(limit) && limit > 0 && limit <= 1000 ? limit : 100;
  const { rows } = await getDb().query(
    `select ${ENTRY_COLUMNS} from audit_log order by created_at desc, id desc limit $1`,
    [safeLimit]
  );
  return rows;
}
