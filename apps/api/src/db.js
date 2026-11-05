import pg from 'pg';
const { Pool } = pg;
let pool;

// Таймауты пула (решение владельца 05.11.2026): ожидание свободного соединения 10 с, один запрос 120 с.
// statement_timeout действует на каждый запрос отдельно, а не на всю транзакцию; миграции снимают
// его командой set local внутри своей транзакции (migrator.js).
export const DB_CONNECTION_TIMEOUT_MS = 10000;
export const DB_STATEMENT_TIMEOUT_MS = 120000;

// Пул создаётся здесь, чтобы конфигурацию и обработчик ошибок можно было проверить без базы.
export function createPool(env = process.env, PoolClass = Pool) {
  const created = new PoolClass({
    connectionString: env.DATABASE_URL,
    ssl: env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: DB_CONNECTION_TIMEOUT_MS,
    statement_timeout: DB_STATEMENT_TIMEOUT_MS
  });
  // Без слушателя ошибка простаивающего клиента (перезапуск Postgres, обрыв сети) роняет процесс.
  // В журнал — только код: в тексте ошибки может быть строка подключения.
  created.on('error', (error) => {
    console.error('[db] ошибка соединения пула:', (error && error.code) || 'DB_POOL_ERROR');
  });
  return created;
}

export function getDb() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set for genealogy API');
    pool = createPool();
  }
  return pool;
}

// Миграции вынесены в src/migrator.js и запускаются отдельной командой
// (scripts/migrate.js). Ручной список файлов здесь больше не ведётся: он
// не отслеживал, что уже применено, и не замечал изменения применённых файлов.

// Если сам rollback не удался (соединение оборвано), исходная ошибка не теряется,
// а клиент уничтожается (release(true)) и не возвращается в пул мёртвым.
export async function runInTransaction(dbPool, callback) {
  const client = await dbPool.connect();
  let broken = false;
  // Пока клиент выдан из пула, его ошибки idle-событием пула не ловятся: без слушателя обрыв соединения
  // между запросами внутри транзакции был бы необработанным событием и ронял процесс.
  const onClientError = (error) => { console.error('[db] ошибка соединения в транзакции:', (error && error.code) || 'DB_CLIENT_ERROR'); };
  client.on?.('error', onClientError);
  try { await client.query('begin'); const result = await callback(client); await client.query('commit'); return result; }
  catch (error) {
    try { await client.query('rollback'); } catch { broken = true; }
    throw error;
  }
  finally {
    client.removeListener?.('error', onClientError);
    client.release(broken ? true : undefined);
  }
}

export function withTransaction(callback) {
  return runInTransaction(getDb(), callback);
}
