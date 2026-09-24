// Чистка старых копий в ops/gamlb-backup.sh.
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
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readdirSync, utimesSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../../ops/gamlb-backup.sh', import.meta.url));

/** Есть ли в системе bash: на Windows это Git Bash, в CI и на сервере — обычный. */
function bashAvailable() {
  try {
    execFileSync('bash', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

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
  execFileSync('bash', [script], {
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

const skip = bashAvailable() ? false : 'нет bash в системе';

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
