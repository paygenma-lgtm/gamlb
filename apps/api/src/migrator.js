// Учёт применённых миграций.
//
// Раньше список миграций был захардкожен в db.js и прогонялся при каждом старте
// сервера. У такого подхода две беды, обе уже случались на этом проекте:
// файл, забытый в списке, молча не применялся, а изменение уже применённого
// файла никак не отслеживалось — схема на сервере расходилась с репозиторием.
//
// Теперь состояние хранится в таблице schema_migrations: версия, контрольная
// сумма файла и время применения. Каждая миграция выполняется в собственной
// транзакции: если она упала, её изменения откатываются целиком, а следующие
// не выполняются.
//
// Файл schema.sql остаётся начальной схемой. Он записывается как версия
// 000_schema.sql. На базе, где таблицы уже созданы прежним способом, он
// отмечается как применённый без повторного выполнения.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const BASELINE_VERSION = '000_schema.sql';
export const BASELINE_FILE = path.resolve(HERE, '../data/schema.sql');
export const MIGRATIONS_DIR = path.resolve(HERE, '../data/migrations');

/** Формат имени файла миграции. Номер трёхзначный: он определяет порядок. */
export const MIGRATION_NAME_PATTERN = /^\d{3}_[a-z0-9_]+\.sql$/;

export function checksumOf(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

async function ensureVersionTable(client) {
  await client.query(`
    create table if not exists schema_migrations (
      version    text primary key,
      checksum   text not null,
      applied_at timestamptz not null default now()
    )
  `);
}

/** Список файлов миграций из фактической директории репозитория, по имени. */
export async function readMigrationFiles(dir = MIGRATIONS_DIR, baseline = BASELINE_FILE, baselineVersion = BASELINE_VERSION) {
  const files = [];
  const baselineText = await fs.readFile(baseline, 'utf8');
  files.push({ version: baselineVersion, file: baseline, sql: baselineText, checksum: checksumOf(baselineText), isBaseline: true });

  const entries = (await fs.readdir(dir))
    .filter(name => name.toLowerCase().endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'));

  // Имя задаёт порядок применения, поэтому проверяется до выполнения:
  // трёхзначный номер, подчёркивание, строчные латинские буквы, цифры и
  // подчёркивания. Файл с другим именем встал бы в неожиданное место очереди.
  const badNames = entries.filter(name => !MIGRATION_NAME_PATTERN.test(name));
  if (badNames.length > 0) {
    throw new Error(
      'Недопустимые имена файлов миграций: ' + badNames.join(', ') +
      '\nОжидается формат ' + MIGRATION_NAME_PATTERN.source + ', например 005_add_place_notes.sql'
    );
  }

  for (const name of entries) {
    const full = path.join(dir, name);
    const sql = await fs.readFile(full, 'utf8');
    files.push({ version: name, file: full, sql, checksum: checksumOf(sql), isBaseline: false });
  }
  return files;
}

async function readApplied(client) {
  await ensureVersionTable(client);
  const { rows } = await client.query('select version, checksum, applied_at from schema_migrations order by version');
  const map = new Map();
  for (const row of rows) map.set(row.version, row);
  return map;
}

/** База, в которой уже есть таблица users, считается развёрнутой ранее. */
/**
 * Ключевые таблицы начальной схемы. Список сверен с data/schema.sql и покрывает
 * все опорные сущности: учётные записи, деревья, людей, связи, события,
 * документы, источники и права доступа к дереву.
 * @type {ReadonlyArray<string>}
 */
export const REQUIRED_BASELINE_TABLES = Object.freeze([
  'users', 'trees', 'tree_access', 'persons', 'person_names',
  'families', 'family_members', 'relationships', 'events',
  'places', 'sources', 'citations', 'documents'
]);

/**
 * Три исхода вместо прежней проверки одной таблицы:
 *   none     — нет ни одной ключевой таблицы, начальную схему нужно выполнить;
 *   complete — есть все, схема развёрнута ранее, baseline отмечается без выполнения;
 *   partial  — есть часть. Это сломанное или недоразвёрнутое состояние: молча
 *              пропустить schema.sql нельзя, иначе журнал будет утверждать, что
 *              начальная схема применена, хотя она не выполнялась.
 * @returns {Promise<{state: 'none'|'complete'|'partial', present: string[], missing: string[]}>}
 */
export async function inspectBaseline(client) {
  const present = [];
  const missing = [];
  for (const table of REQUIRED_BASELINE_TABLES) {
    const { rows } = await client.query('select to_regclass($1) as table', ['public.' + table]);
    if (rows[0] && rows[0].table) present.push(table);
    else missing.push(table);
  }
  if (present.length === 0) return { state: 'none', present, missing };
  if (missing.length === 0) return { state: 'complete', present, missing };
  return { state: 'partial', present, missing };
}

export function partialBaselineMessage(baseline) {
  return (
    'Начальная схема развёрнута не полностью.\n' +
    `  найдены (${baseline.present.length}): ${baseline.present.join(', ') || '—'}\n` +
    `  отсутствуют (${baseline.missing.length}): ${baseline.missing.join(', ')}\n\n` +
    'В schema_migrations ничего не записано. Разберитесь с состоянием базы вручную.\n' +
    'Если состояние заведомо верное, повторите с ключом --force-baseline.'
  );
}

/**
 * Возвращает состояние: что применено, что ожидает применения и где расходятся
 * контрольные суммы. Ничего не изменяет, кроме создания таблицы учёта.
 */
export async function status({ dir, baseline, baselineVersion } = {}) {
  const client = await getDb().connect();
  try {
    const applied = await readApplied(client);
    const files = await readMigrationFiles(dir, baseline, baselineVersion);
    const baselineState = await inspectBaseline(client);
    const result = { applied: [], pending: [], changed: [], missing: [], baseline: baselineState };

    for (const file of files) {
      const record = applied.get(file.version);
      if (!record) {
        result.pending.push({ version: file.version, checksum: file.checksum });
        continue;
      }
      if (record.checksum !== file.checksum) {
        result.changed.push({ version: file.version, expected: record.checksum, actual: file.checksum });
      } else {
        result.applied.push({ version: file.version, appliedAt: record.applied_at });
      }
    }

    const known = new Set(files.map(f => f.version));
    for (const version of applied.keys()) {
      if (!known.has(version)) result.missing.push({ version });
    }
    return result;
  } finally {
    client.release();
  }
}

/**
 * Применяет ожидающие миграции.
 *
 * dryRun — только показать план, ничего не выполнять и ничего не записывать.
 * Изменённый уже применённый файл останавливает запуск: молча переприменять
 * его нельзя, а тихо пропускать — значит скрыть расхождение схемы и кода.
 */
export async function migrate({ dryRun = false, forceBaseline = false, dir, baseline, baselineVersion, logger = console } = {}) {
  const pool = getDb();
  const client = await pool.connect();
  let applied;
  let files;
  let baselineState;
  try {
    applied = await readApplied(client);
    files = await readMigrationFiles(dir, baseline, baselineVersion);
    baselineState = await inspectBaseline(client);
  } finally {
    client.release();
  }

  if (baselineState.state === 'partial') {
    if (!forceBaseline) throw new Error(partialBaselineMessage(baselineState));
    logger.warn('--force-baseline: неполная начальная схема принята вручную. ' +
      `Отсутствуют: ${baselineState.missing.join(', ')}`);
    logger.warn('schema.sql будет выполнен: он идемпотентен и достроит недостающие таблицы.');
  }
  // Пропуск выполнения допустим только при полностью развёрнутой схеме.
  // При частичной схеме с --force-baseline начальный файл именно выполняется:
  // отметить его применённым, не выполнив, значило бы записать в журнал
  // неправду и оставить базу недостроенной.
  const baselinePresent = baselineState.state === 'complete';

  const changed = files.filter(f => {
    const record = applied.get(f.version);
    return record && record.checksum !== f.checksum;
  });
  if (changed.length > 0) {
    const list = changed.map(f => `  ${f.version}\n    в базе:  ${applied.get(f.version).checksum}\n    в файле: ${f.checksum}`).join('\n');
    throw new Error(
      'Уже применённые миграции изменены после применения:\n' + list +
      '\n\nПрименённая миграция неизменяема. Исправление вносится новым файлом с большим номером.\n' +
      'Если файл менялся до первого запуска на этом сервере, удалите его строку из schema_migrations.'
    );
  }

  const pending = files.filter(f => !applied.has(f.version));
  if (pending.length === 0) {
    logger.log('Новых миграций нет.');
    return { applied: [], skipped: [], dryRun };
  }

  if (dryRun) {
    logger.log('Проверка без применения. Будут применены:');
    for (const file of pending) {
      const marker = file.isBaseline && baselinePresent ? ' (будет отмечена как применённая без выполнения)' : '';
      logger.log(`  ${file.version}${marker}`);
    }
    return { applied: [], skipped: pending.map(f => f.version), dryRun: true };
  }

  const done = [];
  const skipped = [];
  for (const file of pending) {
    const runner = await pool.connect();
    try {
      await runner.query('begin');
      // Лимит запроса пула (db.js, 120 с) на миграции не распространяется: тяжёлый DDL не должен откатываться.
      // set local действует только до конца этой транзакции и не остаётся у клиента в пуле.
      await runner.query('set local statement_timeout = 0');
      if (file.isBaseline && baselinePresent) {
        // Схема уже развёрнута прежним способом: фиксируем факт, не выполняя.
        skipped.push(file.version);
      } else {
        await runner.query(file.sql);
        done.push(file.version);
      }
      await runner.query(
        'insert into schema_migrations (version, checksum) values ($1,$2) on conflict (version) do nothing',
        [file.version, file.checksum]
      );
      await runner.query('commit');
      logger.log(`  применено: ${file.version}`);
    } catch (error) {
      await runner.query('rollback').catch(() => {});
      throw new Error(`Миграция ${file.version} не применена: ${error.message}`);
    } finally {
      runner.release();
    }
  }
  return { applied: done, skipped, dryRun: false };
}
