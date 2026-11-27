// Публичный интерфейс дерева для других модулей (ADR-DEP-001, D1).
//
// Зачем. dna.js/dnaQueue.js напрямую читали persons/person_names (прямые
// JOIN в своих запросах) — нарушение границы «модуль читает только свои
// таблицы» (архитектура §2, §7). Здесь — тонкие функции со стабильной
// сигнатурой, которые ДНК (и другие модули) вызывают вместо прямого чтения.
//
// Пакетная выдача: один SELECT на список id, не по одному на персону —
// иначе вызывающий код незаметно получает N+1 при росте числа профилей.
import { getDb } from './db.js';

/**
 * Имена персон пачкой. Возвращает Map(personId -> {given_name, surname}).
 * Удалённые персоны (deleted_at) не возвращаются — как и в прежних прямых JOIN.
 * @param {string[]} personIds
 * @param {() => import('pg').Pool} database — для тестов с подменой БД.
 */
export async function getPersonNames(personIds, database = getDb) {
  const ids = [...new Set(personIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { rows } = await database().query(
    `select p.id, n.given_name, n.surname
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
      where p.id = any($1::uuid[]) and p.deleted_at is null`,
    [ids]
  );
  const result = new Map();
  for (const row of rows) result.set(row.id, { given_name: row.given_name, surname: row.surname });
  return result;
}
