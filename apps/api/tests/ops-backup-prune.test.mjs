// Разрушающие и тревожные места ops/gamlb-backup.sh: чистка копий и сравнение
// с прошлой ночью.
//
// Почему это вообще под тестом. Во всём скрипте ровно одно место, которое
// что-то удаляет, — чистка копий старше срока хранения. Двадцатого сентября
// 2026 года этот проект уже потерял данные от одной неосторожной команды
// удаления, поэтому единственная разрушающая строка обязана быть проверена:
// удаляются только файлы самого скрипта, только в его каталоге, и ровно
// сверх четырнадцати последних.
//
// Скрипт запускается в режиме GAMLB_BACKUP_PRUNE_ONLY=1: он делает только
// чистку, без Docker и без почты. Каталоги подменяются переменными окружения,
// настоящие копии на сервере тест не видит.
//
// Запуск: node --test apps/api/tests/ops-backup-prune.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readdirSync, utimesSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../../ops/gamlb-backup.sh', import.meta.url));

/**
 * Может ли найденный bash запустить скрипт: видит ли он сам скрипт и
 * временный каталог по их путям. В CI и на сервере это обычный bash, на
 * Windows — Git Bash. Но в PowerShell на Windows по имени `bash` может
 * найтись `C:\Windows\System32\bash.exe` — запуск WSL: он есть, а пути
 * `C:\...` не видит, и все проверки падали, хотя скрипт исправен
 * (домашний ПК владельца, 09.10.2026). Такой bash считается отсутствующим.
 */
function bashCanRunScript(bash) {
  try {
    execFileSync(bash, ['-c', 'test -r "$1" && test -d "$2"', 'bash', script, tmpdir()], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Какой bash запускает скрипт: сначала `bash` из PATH (CI и сервер), затем
 * Git Bash по обычному пути установки на Windows. Подходящего нет — null,
 * тесты пропускаются с причиной.
 */
function findBash() {
  const candidates = ['bash'];
  if (process.platform === 'win32') {
    candidates.push(join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe'));
  }
  return candidates.find(bashCanRunScript) ?? null;
}

const bash = findBash();

/**
 * Каталог с копиями за `days` последних дней: по одному файлу каждого вида
 * на день. Время изменения расставляется явно, потому что чистка сортирует
 * файлы по нему, а не по имени.
 */
function makeBackupDir(days) {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-backup-'));
  for (let i = 0; i < days; i += 1) {
    const stamp = new Date(Date.UTC(2026, 8, 24) - i * 86400000).toISOString().slice(0, 10);
    const when = new Date(Date.UTC(2026, 8, 24) - i * 86400000);
    for (const name of [`db-${stamp}.sql.gz`, `uploads-${stamp}.tar.gz`]) {
      const file = join(dir, name);
      writeFileSync(file, 'x');
      utimesSync(file, when, when);
    }
  }
  return dir;
}

function runPrune(dir, keep) {
  const log = join(dir, 'prune.log');
  execFileSync(bash, [script], {
    env: {
      ...process.env,
      GAMLB_BACKUP_PRUNE_ONLY: '1',
      GAMLB_BACKUP_DIR: dir,
      GAMLB_BACKUP_STATE_DIR: join(dir, 'state'),
      GAMLB_BACKUP_LOG: log,
      ...(keep === undefined ? {} : { GAMLB_BACKUP_KEEP: String(keep) })
    },
    stdio: 'ignore'
  });
}

const skip = bash ? false :'нет bash, который видит скрипт и временный каталог';

test('остаётся четырнадцать последних копий каждого вида', { skip }, () => {
  const dir = makeBackupDir(20);
  try {
    runPrune(dir);
    const files = readdirSync(dir);
    const db = files.filter((f) => f.startsWith('db-')).sort();
    const uploads = files.filter((f) => f.startsWith('uploads-')).sort();
    assert.equal(db.length, 14, 'копий базы должно остаться четырнадцать');
    assert.equal(uploads.length, 14, 'копий загрузок должно остаться четырнадцать');
    // Остаться обязаны новые, а не какие попало: старейшая из двадцати ушла.
    assert.ok(!db.includes('db-2026-09-05.sql.gz'), 'удалена должна быть старая копия');
    assert.ok(db.includes('db-2026-09-24.sql.gz'), 'сегодняшняя копия должна остаться');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('копии Vault чистятся по тому же сроку, чужие файлы остаются', { skip }, () => {
  // С 13.11.2026 ночной скрипт снимает и копию данных Vault (vault-*.tar.gz).
  const dir = makeBackupDir(1);
  for (let i = 0; i < 20; i += 1) {
    const when = new Date(Date.UTC(2026, 8, 24) - i * 86400000);
    const file = join(dir, `vault-${when.toISOString().slice(0, 10)}.tar.gz`);
    writeFileSync(file, 'x');
    utimesSync(file, when, when);
  }
  const foreign = join(dir, 'vault-notes.txt');
  writeFileSync(foreign, 'заметка');
  try {
    runPrune(dir);
    const vault = readdirSync(dir).filter((f) => /^vault-.*\.tar\.gz$/.test(f)).sort();
    assert.equal(vault.length, 14, 'копий Vault должно остаться четырнадцать');
    assert.ok(!vault.includes('vault-2026-09-05.tar.gz'), 'старая копия Vault должна уйти');
    assert.ok(vault.includes('vault-2026-09-24.tar.gz'), 'свежая копия Vault должна остаться');
    assert.ok(existsSync(foreign), 'файл не по шаблону имени удалять нельзя');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('когда копий меньше срока хранения, не удаляется ничего', { skip }, () => {
  const dir = makeBackupDir(3);
  try {
    runPrune(dir);
    const files = readdirSync(dir);
    assert.equal(files.filter((f) => f.startsWith('db-')).length, 3);
    assert.equal(files.filter((f) => f.startsWith('uploads-')).length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('чужие файлы в каталоге копий не трогаются', { skip }, () => {
  // Каталог копий может быть не пуст: рядом лежит дамп, снятый руками перед
  // миграцией, как `gamlb-before-017-2026-09-20.sql` двадцатого сентября.
  // Такой файл не подходит под шаблон имени и обязан пережить чистку.
  const dir = makeBackupDir(20);
  const manual = join(dir, 'gamlb-before-017-2026-09-20.sql');
  const readme = join(dir, 'README.txt');
  writeFileSync(manual, 'ручной дамп');
  writeFileSync(readme, 'заметка');
  try {
    runPrune(dir);
    assert.ok(existsSync(manual), 'ручной дамп удалять нельзя');
    assert.ok(existsSync(readme), 'посторонний файл удалять нельзя');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('срок хранения берётся из настройки, а не зашит в код', { skip }, () => {
  const dir = makeBackupDir(20);
  try {
    runPrune(dir, 5);
    const files = readdirSync(dir);
    assert.equal(files.filter((f) => f.startsWith('db-')).length, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── Сравнение с прошлой ночью ──────────────────────────────────────────────
//
// Первая версия скрипта считала сбоем сам факт пустого тома загрузок. На
// боевом 24.09 выяснилось, что том пуст с 20.09, и такая проверка слала бы
// письмо о сбое каждую ночь бесконечно. Письмо, которое приходит всегда,
// перестают читать, и настоящую тревогу в нём не заметят.
//
// Поэтому проверка сравнивает с прошлой ночью: тревога на убыль, а не на
// состояние. Она поймала бы 20.09 (было двенадцать файлов, стало ноль) и
// молчит, когда файлов просто ещё нет.

/** Один прогон сравнения с подставленными числами вместо настоящей копии. */
function runCompare(dir, { dbSize, uploadsCount }) {
  const log = join(dir, 'compare.log');
  const res = spawnSync(bash, [script], {
    env: {
      ...process.env,
      GAMLB_BACKUP_COMPARE_ONLY: '1',
      GAMLB_BACKUP_DIR: dir,
      GAMLB_BACKUP_STATE_DIR: join(dir, 'state'),
      GAMLB_BACKUP_LOG: log,
      GAMLB_TEST_DB_SIZE: String(dbSize),
      GAMLB_TEST_UPLOADS_COUNT: String(uploadsCount)
    },
    encoding: 'utf8'
  });
  return { code: res.status, out: res.stdout ?? '' };
}

test('первая ночь только запоминает числа и не тревожит', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    const first = runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    assert.equal(first.code, 0, 'на первой ночи тревоги быть не должно');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('пустой том сам по себе не тревога, пока он был пуст и вчера', { skip }, () => {
  // Положение боевого на 24.09.2026: файлов нет с 20.09, и это уже известно.
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    const second = runCompare(dir, { dbSize: 1383700, uploadsCount: 0 });
    assert.equal(second.code, 0, 'повторный ноль не должен слать письмо каждую ночь');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('пропажа файлов — тревога, это случай 20.09', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 12 });
    const second = runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    assert.equal(second.code, 1, 'убыль файлов обязана быть сбоем');
    assert.match(second.out, /было 12, стало 0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('после тревоги запоминается новое число, письмо не повторяется', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 12 });
    runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    const third = runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    assert.equal(third.code, 0, 'вторая ночь подряд с тем же числом молчит');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('прибавление файлов тревогой не считается', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 12 });
    const second = runCompare(dir, { dbSize: 1383651, uploadsCount: 30 });
    assert.equal(second.code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('дамп базы, похудевший вдвое, — тревога', { skip }, () => {
  // Дамп вдвое меньше вчерашнего означает, что из базы пропали данные.
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    const second = runCompare(dir, { dbSize: 400000, uploadsCount: 0 });
    assert.equal(second.code, 1);
    assert.match(second.out, /дамп базы/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('обычные колебания размера дампа тревогой не считаются', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-compare-'));
  try {
    runCompare(dir, { dbSize: 1383651, uploadsCount: 0 });
    const second = runCompare(dir, { dbSize: 1300000, uploadsCount: 0 });
    assert.equal(second.code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
