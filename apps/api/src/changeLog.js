// Журнал изменений «было → стало» (таблица change_log, есть в схеме с начала).
//
// В отличие от activity_log (короткая лента для дерева) и audit_log (действия
// администратора) здесь у каждого изменения человека или связи хранится
// состояние до и после. Схема не меняется. Записи старше 7 дней администратор может
// удалить кнопкой «Очистить» (D59, journalPurge.js).
// Читается панелью администратора (GET /api/admin/changes).

import { z } from 'zod';
import { getDb } from './db.js';

const LOG_ERROR_PREFIX = '[change_log] запись не сохранена:';
const SNAPSHOT_ERROR_PREFIX = '[change_log] снимок не снят:';

// Пределы параметров журнала. Без них offset 1e300 и дата с шестизначным годом
// доходили до SQL и давали ответ 500 вместо 400.
const MAX_OFFSET = 1_000_000;
const MIN_DATE_MS = Date.UTC(1970, 0, 1);
const MAX_DATE_MS = Date.UTC(9999, 0, 1); // строго меньше: «до даты» прибавляет сутки

const blankToUndefined = (schema) => z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
const dateParam = z
  .string()
  .max(40)
  .refine((value) => {
    const ms = Date.parse(value);
    return Number.isFinite(ms) && ms >= MIN_DATE_MS && ms < MAX_DATE_MS;
  }, 'INVALID_DATE');

/** Общие параметры страниц и фильтров журналов (audit_log и change_log). */
export const journalPageQuery = z.object({
  limit: blankToUndefined(z.coerce.number().int()),
  offset: blankToUndefined(z.coerce.number().int().min(0).max(MAX_OFFSET)),
  actorId: blankToUndefined(z.string().uuid()),
  from: blankToUndefined(dateParam),
  to: blankToUndefined(dateParam)
});

/**
 * Снимок человека для журнала, который не бросает исключение: сбой снимка не
 * должен отменять правку или удаление человека. Вызывать вне транзакции с
 * данными: сбойный запрос внутри транзакции Postgres прерывает её целиком.
 */
export async function safeSnapshot(db, personId) {
  try {
    return await personSnapshot(db, personId);
  } catch (err) {
    console.error(SNAPSHOT_ERROR_PREFIX, err.message);
    return null;
  }
}

/**
 * Состояние человека для журнала: основное имя, пол, статусы, номер GRANDMA,
 * рождение, смерть и захоронение — ровно то, что меняет форма правки.
 * @param {{ query: Function }} db  клиент транзакции или getDb()
 */
export async function personSnapshot(db, personId) {
  const { rows } = await db.query(
    `select p.sex, p.living_status, p.privacy_status, p.grandma_number,
            n.given_name, n.surname, n.patronymic, n.maiden_name
     from persons p
     left join person_names n on n.person_id = p.id and n.is_primary = true
     where p.id = $1`,
    [personId]
  );
  const p = rows[0];
  if (!p) return null;
  const events = (
    await db.query(
      `select event_type, date_original, description
       from events
       where person_id = $1 and event_type in ('birth', 'death', 'burial')
       order by event_type, id`,
      [personId]
    )
  ).rows;
  const pick = (type) => events.find((e) => e.event_type === type) || null;
  const birth = pick('birth');
  const death = pick('death');
  const burial = pick('burial');
  return {
    givenName: p.given_name,
    surname: p.surname,
    patronymic: p.patronymic,
    maidenName: p.maiden_name,
    sex: p.sex,
    livingStatus: p.living_status,
    privacyStatus: p.privacy_status,
    grandmaNumber: p.grandma_number,
    birthDate: birth ? birth.date_original : null,
    birthPlace: birth ? birth.description : null,
    deathDate: death ? death.date_original : null,
    deathPlace: death ? death.description : null,
    burialPlace: burial ? burial.description : null
  };
}

/**
 * Запись в журнал изменений. Как logActivity, никогда не роняет основной
 * запрос: сбой журнала не должен отменять уже выполненное изменение данных.
 */
export async function recordChange({ treeId, actorId, entityType, entityId, action, before, after }) {
  try {
    await getDb().query(
      `insert into change_log(tree_id, actor_id, entity_type, entity_id, action, before_state, after_state)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
      [
        treeId,
        actorId,
        entityType,
        entityId,
        action,
        before === undefined || before === null ? null : JSON.stringify(before),
        after === undefined || after === null ? null : JSON.stringify(after)
      ]
    );
  } catch (err) {
    console.error(LOG_ERROR_PREFIX, err.message);
  }
}

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;

/** Условие «до даты»: дата без времени включает весь этот день. */
export function upperBound(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const next = new Date(`${value}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return { sql: '<', value: next.toISOString() };
  }
  return { sql: '<=', value: new Date(value).toISOString() };
}

export function clampPage({ limit, offset }) {
  const l = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), MAX_LIMIT) : DEFAULT_LIMIT;
  const o = Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  return { limit: l, offset: o };
}

/**
 * Страница журнала изменений с фильтрами.
 * @param {object} f  treeId, actorId, entityType, action, from, to, limit, offset
 */
export async function readChanges(f = {}) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.treeId) add('c.tree_id = ?', f.treeId);
  if (f.actorId) add('c.actor_id = ?', f.actorId);
  if (f.entityType) add('c.entity_type = ?', f.entityType);
  if (f.action) add('c.action = ?', f.action);
  if (f.from) add('c.created_at >= ?::timestamptz', new Date(f.from).toISOString());
  if (f.to) {
    const bound = upperBound(f.to);
    add(`c.created_at ${bound.sql} ?::timestamptz`, bound.value);
  }
  const { limit, offset } = clampPage(f);
  const clause = where.length ? `where ${where.join(' and ')}` : '';
  const db = getDb();
  const total = (await db.query(`select count(*)::int as n from change_log c ${clause}`, params)).rows[0].n;
  const { rows } = await db.query(
    `select c.id, c.created_at as "createdAt", c.tree_id as "treeId", t.name as "treeName",
            c.actor_id as "actorId", u.name as "actorName", u.email as "actorEmail",
            c.entity_type as "entityType", c.entity_id as "entityId", c.action,
            c.before_state as before, c.after_state as after
     from change_log c
     left join users u on u.id = c.actor_id
     left join trees t on t.id = c.tree_id
     ${clause}
     order by c.created_at desc, c.id desc
     limit ${limit} offset ${offset}`,
    params
  );
  return { entries: rows, total, limit, offset };
}
