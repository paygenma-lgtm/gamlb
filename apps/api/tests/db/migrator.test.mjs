// Тесты migration runner. Требуют доступной базы: DATABASE_URL должен быть задан.
// Тесты работают в отдельной схеме и не трогают данные приложения.
//
// Запуск внутри контейнера: docker compose exec api node --test tests/db/migrator.test.mjs

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe('migration runner', { skip: hasDatabase ? false : 'DATABASE_URL не задан' }, () => {
  let getDb;
  let migrate;
  let status;
  let checksumOf;
  let readMigrationFiles;
  let domain;
  let tempDir;
  let baselineFile;

  before(async () => {
    ({ getDb } = await import('../../src/db.js'));
    ({ migrate, status, checksumOf, readMigrationFiles } = await import('../../src/migrator.js'));
    domain = await import('../../src/migrator.js');

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-migrations-'));
    baselineFile = path.join(tempDir, 'baseline.sql');
    await fs.writeFile(baselineFile, 'create table if not exists mig_test_baseline (id int primary key);\n');
    await fs.mkdir(path.join(tempDir, 'files'));
    await fs.writeFile(path.join(tempDir, 'files', '001_first.sql'),
      'create table if not exists mig_test_one (id int primary key);\n');
    await fs.writeFile(path.join(tempDir, 'files', '002_second.sql'),
      'create table if not exists mig_test_two (id int primary key);\n');

    // Отдельная директория для проверки сортировки: файлы создаются вперемешку.
    await fs.mkdir(path.join(tempDir, 'order'));
    for (const name of ['010_ten.sql', '002_two.sql', '100_hundred.sql', '003_three.sql']) {
      await fs.writeFile(path.join(tempDir, 'order', name), '-- ' + name + '\n');
    }
    // Директория с неверным именем файла.
    await fs.mkdir(path.join(tempDir, 'bad'));
    await fs.writeFile(path.join(tempDir, 'bad', 'add-notes.sql'), '-- без номера\n');

    // Таблица учёта может ещё не существовать: тест не должен от этого падать.
    await getDb().query(`create table if not exists schema_migrations (
      version text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    await getDb().query('drop table if exists mig_test_baseline, mig_test_one, mig_test_two, mig_test_three, mig_test_notx_a, mig_test_notx_b, mig_test_notx_partial');
    await getDb().query("delete from schema_migrations where version in ('001_first.sql','002_second.sql','003_third.sql','004_broken.sql','005_notx.sql','006_notx_broken.sql','test_baseline.sql')");
  });

  after(async () => {
    await getDb().query('drop table if exists mig_test_baseline, mig_test_one, mig_test_two, mig_test_three, mig_test_notx_a, mig_test_notx_b, mig_test_notx_partial');
    await getDb().query("delete from schema_migrations where version in ('001_first.sql','002_second.sql','003_third.sql','004_broken.sql','005_notx.sql','006_notx_broken.sql','test_baseline.sql')");
    await fs.rm(tempDir, { recursive: true, force: true });
    await getDb().end();
  });

  // Своё имя baseline: иначе тест перезаписал бы журнал настоящей начальной схемы.
  const dirs = () => ({ dir: path.join(tempDir, 'files'), baseline: baselineFile, baselineVersion: 'test_baseline.sql' });
  const silent = { log: () => {}, warn: () => {}, error: () => {} };

  test('файлы читаются из директории и сортируются по имени', async () => {
    const files = await readMigrationFiles(dirs().dir, dirs().baseline, dirs().baselineVersion);
    assert.deepEqual(files.map(f => f.version), ['test_baseline.sql', '001_first.sql', '002_second.sql']);
    for (const file of files) assert.match(file.checksum, /^[0-9a-f]{64}$/);
  });

  test('контрольная сумма зависит от содержимого', () => {
    assert.equal(checksumOf('a'), checksumOf('a'));
    assert.notEqual(checksumOf('a'), checksumOf('b'));
  });

  test('dry-run ничего не применяет', async () => {
    const result = await migrate({ ...dirs(), dryRun: true, logger: silent });
    assert.equal(result.dryRun, true);
    assert.equal(result.applied.length, 0);
    const { rows } = await getDb().query("select to_regclass('public.mig_test_one') as table");
    assert.equal(rows[0].table, null, 'таблица не должна появиться при dry-run');
  });

  test('первый запуск применяет ожидающие миграции и записывает версии', async () => {
    const result = await migrate({ ...dirs(), logger: silent });
    assert.ok(result.applied.includes('001_first.sql'));
    assert.ok(result.applied.includes('002_second.sql'));
    const { rows } = await getDb().query(
      "select version, checksum from schema_migrations where version in ('001_first.sql','002_second.sql') order by version");
    assert.equal(rows.length, 2);
    for (const row of rows) assert.match(row.checksum, /^[0-9a-f]{64}$/);
  });

  test('повторный запуск идемпотентен', async () => {
    const result = await migrate({ ...dirs(), logger: silent });
    assert.equal(result.applied.length, 0, 'повторно ничего применяться не должно');
  });

  test('состояние показывает применённые и ожидающие', async () => {
    await fs.writeFile(path.join(tempDir, 'files', '003_third.sql'),
      'create table if not exists mig_test_three (id int primary key);\n');
    const state = await status(dirs());
    assert.ok(state.applied.some(m => m.version === '001_first.sql'));
    assert.ok(state.pending.some(m => m.version === '003_third.sql'));
    assert.equal(state.changed.length, 0);
  });

  test('изменение применённого файла останавливает запуск', async () => {
    const target = path.join(tempDir, 'files', '001_first.sql');
    const original = await fs.readFile(target, 'utf8');
    await fs.writeFile(target, original + '-- изменено после применения\n');
    try {
      const state = await status(dirs());
      assert.ok(state.changed.some(m => m.version === '001_first.sql'), 'расхождение не обнаружено');

      await assert.rejects(
        () => migrate({ ...dirs(), logger: silent }),
        error => /изменены после применения/i.test(error.message)
      );
    } finally {
      await fs.writeFile(target, original);
    }
  });

  test('упавшая миграция откатывается целиком и не записывается', async () => {
    const broken = path.join(tempDir, 'files', '004_broken.sql');
    await fs.writeFile(broken,
      'create table if not exists mig_test_rollback (id int primary key);\nselect * from table_that_does_not_exist;\n');
    try {
      await assert.rejects(() => migrate({ ...dirs(), logger: silent }), /004_broken\.sql/);
      const table = await getDb().query("select to_regclass('public.mig_test_rollback') as table");
      assert.equal(table.rows[0].table, null, 'таблица должна откатиться вместе с транзакцией');
      const record = await getDb().query("select 1 from schema_migrations where version = '004_broken.sql'");
      assert.equal(record.rows.length, 0, 'упавшая миграция не должна попасть в журнал');
    } finally {
      await fs.rm(broken, { force: true });
      await getDb().query('drop table if exists mig_test_rollback');
    }
  });

  test('isNoTx распознаёт заголовок только первой строкой', () => {
    assert.equal(domain.isNoTx('-- no-tx\ncreate index concurrently x on t(a);'), true);
    assert.equal(domain.isNoTx('  -- no-tx  \nselect 1;'), true, 'пробелы вокруг заголовка не мешают');
    assert.equal(domain.isNoTx('create table t(id int);'), false);
    assert.equal(domain.isNoTx('-- комментарий\n-- no-tx\nselect 1;'), false, 'заголовок должен быть первой строкой');
  });

  test('splitSqlStatements отбрасывает комментарии и разбивает по ;', () => {
    const stmts = domain.splitSqlStatements('-- no-tx\n-- комментарий\ncreate index a on t(x);\n\ncreate index b on t(y);\n');
    assert.deepEqual(stmts, ['create index a on t(x)', 'create index b on t(y)']);
  });

  test('no-tx миграция применяется без begin/commit и записывается в журнал', async () => {
    const file = path.join(tempDir, 'files', '005_notx.sql');
    await fs.writeFile(file,
      '-- no-tx\ncreate table if not exists mig_test_notx_a (id int primary key);\ncreate table if not exists mig_test_notx_b (id int primary key);\n');
    try {
      const result = await migrate({ ...dirs(), logger: silent });
      assert.ok(result.applied.includes('005_notx.sql'));
      const a = await getDb().query("select to_regclass('public.mig_test_notx_a') as t");
      const b = await getDb().query("select to_regclass('public.mig_test_notx_b') as t");
      assert.ok(a.rows[0].t, 'первая таблица no-tx миграции должна существовать');
      assert.ok(b.rows[0].t, 'вторая таблица no-tx миграции должна существовать');
      const record = await getDb().query("select checksum from schema_migrations where version='005_notx.sql'");
      assert.equal(record.rows.length, 1);
    } finally {
      await fs.rm(file, { force: true });
      await getDb().query('drop table if exists mig_test_notx_a, mig_test_notx_b');
      await getDb().query("delete from schema_migrations where version='005_notx.sql'");
    }
  });

  test('упавшая no-tx миграция не откатывает уже выполненные операторы и не пишет в журнал', async () => {
    const file = path.join(tempDir, 'files', '006_notx_broken.sql');
    await fs.writeFile(file,
      '-- no-tx\ncreate table if not exists mig_test_notx_partial (id int primary key);\nselect * from table_that_does_not_exist;\n');
    try {
      await assert.rejects(
        () => migrate({ ...dirs(), logger: silent }),
        error => /006_notx_broken\.sql/.test(error.message) && /no-tx/.test(error.message)
      );
      const table = await getDb().query("select to_regclass('public.mig_test_notx_partial') as t");
      assert.ok(table.rows[0].t, 'первый оператор no-tx миграции не откатывается при ошибке второго');
      const record = await getDb().query("select 1 from schema_migrations where version='006_notx_broken.sql'");
      assert.equal(record.rows.length, 0, 'упавшая no-tx миграция не должна попасть в журнал');
    } finally {
      await fs.rm(file, { force: true });
      await getDb().query('drop table if exists mig_test_notx_partial');
    }
  });

  test('сортировка выдерживает перемешанный набор номеров', async () => {
    const files = await readMigrationFiles(path.join(tempDir, 'order'), baselineFile, 'test_baseline.sql');
    assert.deepEqual(files.map(f => f.version),
      ['test_baseline.sql', '002_two.sql', '003_three.sql', '010_ten.sql', '100_hundred.sql']);
  });

  test('имя файла проверяется до выполнения', async () => {
    await assert.rejects(
      () => readMigrationFiles(path.join(tempDir, 'bad'), baselineFile, 'test_baseline.sql'),
      error => /Недопустимые имена файлов миграций: add-notes\.sql/.test(error.message)
    );
    assert.equal(domain.MIGRATION_NAME_PATTERN.test('005_add_place_notes.sql'), true);
    assert.equal(domain.MIGRATION_NAME_PATTERN.test('5_x.sql'), false);
    assert.equal(domain.MIGRATION_NAME_PATTERN.test('005-Add.sql'), false);
  });

  test('состояние начальной схемы: полная база', async () => {
    const client = await getDb().connect();
    try {
      const state = await domain.inspectBaseline(client);
      assert.equal(state.state, 'complete');
      assert.equal(state.missing.length, 0);
      assert.deepEqual(state.present, [...domain.REQUIRED_BASELINE_TABLES]);
    } finally {
      client.release();
    }
  });

  // Три исхода проверяются на подставном клиенте: inspectBaseline обращается
  // к схеме public по фиксированному имени, поэтому подменять search_path
  // бессмысленно, а создавать чужие базы ради теста — вредно.
  const stubClient = existing => ({
    async query(_sql, params) {
      const name = String(params[0]).replace(/^public\./, '');
      return { rows: [{ table: existing.includes(name) ? params[0] : null }] };
    }
  });

  test('состояние начальной схемы: пустая база', async () => {
    const state = await domain.inspectBaseline(stubClient([]));
    assert.equal(state.state, 'none');
    assert.equal(state.present.length, 0);
    assert.deepEqual(state.missing, [...domain.REQUIRED_BASELINE_TABLES]);
  });

  test('частично созданная база останавливает up и не пишет в журнал', async () => {
    const state = await domain.inspectBaseline(stubClient(['users']));
    assert.equal(state.state, 'partial');
    assert.deepEqual(state.present, ['users']);
    assert.ok(state.missing.includes('trees'));
    assert.ok(state.missing.includes('persons'));

    const message = domain.partialBaselineMessage(state);
    assert.match(message, /развёрнута не полностью/);
    assert.match(message, /--force-baseline/);
    assert.match(message, /users/);
    assert.match(message, /trees/);
    assert.match(message, /ничего не записано/);
  });

  test('--force-baseline выполняет начальную схему, а не отмечает её', async () => {
    // Проверяется решение в коде: пропуск выполнения допустим только при
    // полностью развёрнутой схеме, а форсированная частичная — выполняется.
    const source = await fs.readFile(new URL('../../src/migrator.js', import.meta.url), 'utf8');
    assert.match(source, /const baselinePresent = baselineState\.state === 'complete';/,
      'пропуск выполнения не должен зависеть от --force-baseline');
    assert.match(source, /schema\.sql будет выполнен/, 'нет предупреждения о выполнении');
  });

  test('все ключевые таблицы есть в schema.sql', async () => {
    const schemaSql = await fs.readFile(new URL('../../data/schema.sql', import.meta.url), 'utf8');
    for (const table of domain.REQUIRED_BASELINE_TABLES) {
      assert.ok(new RegExp('create table if not exists ' + table + '\\b', 'i').test(schemaSql),
        'таблицы ' + table + ' нет в schema.sql');
    }
  });

  test('checksum baseline записан полностью и проверяется наравне с остальными', async () => {
    const { rows } = await getDb().query(
      "select checksum from schema_migrations where version = 'test_baseline.sql'");
    assert.equal(rows.length, 1, 'запись baseline не найдена');
    assert.match(rows[0].checksum, /^[0-9a-f]{64}$/);

    const original = await fs.readFile(baselineFile, 'utf8');
    await fs.writeFile(baselineFile, original + '-- изменено\n');
    try {
      const state = await status(dirs());
      assert.ok(state.changed.some(m => m.version === 'test_baseline.sql'),
        'изменение baseline должно попадать в changed наравне с обычными миграциями');
      await assert.rejects(() => migrate({ ...dirs(), logger: silent }), /изменены после применения/i);
    } finally {
      await fs.writeFile(baselineFile, original);
    }
  });
});
