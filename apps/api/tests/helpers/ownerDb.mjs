// Соединение владельца схемы для тестов, которым нужны права, недоступные роли
// приложения gamlb_app (ops/db/app-role.sql): refresh materialized view, создание
// и удаление индекса. Само приложение так не делает: оно вызывает только
// refresh_search_index(), которая объявлена как security definer.
//
// Адрес берётся из OWNER_DATABASE_URL; без него используется DATABASE_URL, поэтому
// на базе, где приложение и тест подключены владельцем, ничего не меняется.
// Проверки тестов остаются теми же: владельцем делается только подготовка.

import { createPool } from '../../src/db.js';

export function createOwnerDb(env = process.env) {
  return createPool({ ...env, DATABASE_URL: env.OWNER_DATABASE_URL || env.DATABASE_URL });
}
