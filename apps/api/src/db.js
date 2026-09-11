import pg from 'pg';
const { Pool } = pg;
let pool;

export function getDb() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set for genealogy API');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
  }
  return pool;
}

// Миграции вынесены в src/migrator.js и запускаются отдельной командой
// (scripts/migrate.js). Ручной список файлов здесь больше не ведётся: он
// не отслеживал, что уже применено, и не замечал изменения применённых файлов.

export async function withTransaction(callback) {
  const client = await getDb().connect();
  try { await client.query('begin'); const result = await callback(client); await client.query('commit'); return result; }
  catch (error) { await client.query('rollback'); throw error; }
  finally { client.release(); }
}
