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

/**
 * Дерево, принадлежащее указанному владельцу. 404 (TREE_NOT_FOUND), если не найдено
 * или принадлежит другому — замена dna.js:assertTree, та же проверка и ошибка.
 * @param {string} ownerId
 * @param {string} treeId
 */
export async function getOwnedTree(ownerId, treeId, database = getDb) {
  const { rows } = await database().query('select * from trees where id=$1 and owner_id=$2', [treeId, ownerId]);
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

/**
 * Описание людей пачкой для карточки совпадения ДНК (dna.js, матчи): имя, даты
 * рождения/смерти (первое событие по id — так же, как в прежнем прямом JOIN),
 * фото и статусы видимости. Удалённые персоны не возвращаются.
 * @param {string[]} personIds
 */
export async function describePersonsForMatch(personIds, database = getDb) {
  const ids = [...new Set(personIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { rows } = await database().query(
    `select p.id,
            n.given_name,
            n.surname,
            (select e.date_original from events e where e.person_id = p.id and e.event_type = 'birth' order by e.id limit 1) as birth_date,
            (select e.date_original from events e where e.person_id = p.id and e.event_type = 'death' order by e.id limit 1) as death_date,
            p.avatar_document_id,
            p.living_status,
            p.privacy_status
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
      where p.id = any($1::uuid[]) and p.deleted_at is null`,
    [ids]
  );
  const result = new Map();
  for (const row of rows) {
    const { id, ...rest } = row;
    result.set(id, rest);
  }
  return result;
}

/**
 * Фамилии (в нижнем регистре, без пустых) по списку деревьев пачкой.
 * Возвращает Map(treeId -> string[]). Замена прямых JOIN persons/person_names
 * по tree_id (dna.js: фамилии своего дерева и фамилии чужих деревьев).
 * @param {string[]} treeIds
 */
export async function listSurnamesInTrees(treeIds, database = getDb) {
  const ids = [...new Set(treeIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { rows } = await database().query(
    `select distinct p.tree_id, lower(n.surname) as surname
       from person_names n
       join persons p on p.id = n.person_id
      where p.tree_id = any($1::uuid[]) and p.deleted_at is null and n.surname <> ''`,
    [ids]
  );
  const result = new Map();
  for (const row of rows) {
    if (!result.has(row.tree_id)) result.set(row.tree_id, []);
    result.get(row.tree_id).push(row.surname);
  }
  return result;
}
