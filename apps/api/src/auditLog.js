// Общий журнал событий (таблица audit_log, миграция 012).
//
// Одна точка записи для админки и, позже, для событий пользователей
// (персона добавлена, документ загружен, импорт GEDCOM завершён).
// Читается панелью администратора («Журнал действий») и в будущем —
// «Активностью» пользователя и «Последними действиями» на главной.

import { getDb } from './db.js';
import { clampPage, upperBound } from './changeLog.js';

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
 * @param {{query: Function}} [executor]    клиент открытой транзакции, чтобы запись в журнал
 *                                          и само действие сохранялись вместе; по умолчанию пул
 * @returns {Promise<object>} записанная строка в формате ответа API
 */
export async function writeAuditEntry(entry, executor = getDb()) {
  if (!entry || typeof entry.action !== 'string' || !entry.action.trim()) {
    throw new Error('AUDIT_ACTION_REQUIRED');
  }
  const { rows } = await executor.query(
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

function likePattern(text) {
  return `%${String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

// target_id — текст: у рассылки там почта или 'ALL', у загрузок справочника — номер.
// В uuid приводится только строка, прошедшая проверку шаблоном, иначе запрос упал бы.
const asUuid = `(case when a.target_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then a.target_id::uuid end)`;

/**
 * Страница журнала с фильтрами; у записи есть имя и почта автора и название цели
 * (пользователь — имя или почта, дерево — название, файл архива — имя файла).
 * @param {object} f  actorId, action, targetType, q, from, to, limit, offset
 * @param {{query: Function}} [db]
 * @returns {Promise<{entries: object[], total: number, limit: number, offset: number}>}
 */
export async function searchAuditEntries(f = {}, db = getDb()) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.actorId) add('a.actor_id = ?', f.actorId);
  if (f.action) add('a.action = ?', f.action);
  if (f.targetType) add('a.target_type = ?', f.targetType);
  if (f.q) {
    params.push(likePattern(f.q));
    const n = params.length;
    where.push(`(a.action ilike $${n} escape '\\' or a.target_id ilike $${n} escape '\\' or a.details::text ilike $${n} escape '\\')`);
  }
  if (f.from) add('a.created_at >= ?::timestamptz', new Date(f.from).toISOString());
  if (f.to) {
    const bound = upperBound(f.to);
    add(`a.created_at ${bound.sql} ?::timestamptz`, bound.value);
  }
  const { limit, offset } = clampPage(f);
  const clause = where.length ? `where ${where.join(' and ')}` : '';
  const total = (await db.query(`select count(*)::int as n from audit_log a ${clause}`, params)).rows[0].n;
  // Таблица файлов архива появляется с миграцией 027; без неё имя файла не ищется.
  const files = (await db.query("select to_regclass('public.admin_files') is not null as ok")).rows[0].ok;
  const { rows } = await db.query(
    `select a.id, a.created_at as "createdAt", a.actor_id as "actorId",
            u.name as "actorName", u.email as "actorEmail",
            a.action, a.target_type as "targetType", a.target_id as "targetId",
            case a.target_type when 'user' then coalesce(nullif(tu.name, ''), tu.email)
                               when 'tree' then tt.name
                               ${files ? "when 'admin_file' then af.file_name" : ''} end as "targetName",
            a.tree_id as "treeId", a.details
     from audit_log a
     left join users u on u.id = a.actor_id
     left join users tu on a.target_type = 'user' and tu.id = ${asUuid}
     left join trees tt on a.target_type = 'tree' and tt.id = ${asUuid}
     ${files ? `left join admin_files af on a.target_type = 'admin_file' and af.id = ${asUuid}` : ''}
     ${clause}
     order by a.created_at desc, a.id desc
     limit ${limit} offset ${offset}`,
    params
  );
  return { entries: rows, total, limit, offset };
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
