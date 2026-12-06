#!/usr/bin/env node
// Заполняет sha256 у документов, загруженных до миграции 046. Только читает файлы и
// пишет sha256 там, где он пуст. Повторный запуск безопасен.
//
//   node scripts/backfill-document-hashes.js --dry-run   — посчитать, ничего не записывая
//   node scripts/backfill-document-hashes.js             — заполнить
//
// В контейнере:
//   docker compose exec -T api node scripts/backfill-document-hashes.js --dry-run

import { getDb } from '../src/db.js';
import { backfillDocumentHashes } from '../src/documentHashBackfill.js';

const dryRun = process.argv.includes('--dry-run');

try {
  const stats = await backfillDocumentHashes(getDb(), { dryRun, log: console.log });
  console.log(`${dryRun ? 'Пробный запуск, ничего не записано. ' : ''}Хеш ${dryRun ? 'можно посчитать' : 'записан'}: ${stats.filled}`);
  console.log(`Пропущено документов ДНК: ${stats.skippedDna}`);
  console.log(`Файл не найден: ${stats.missing.length}`);
  for (const m of stats.missing) console.log(`  ${m.id}  ${m.path}`);
  console.log(`Размер файла не совпадает с базой: ${stats.sizeMismatch.length}`);
  for (const m of stats.sizeMismatch) console.log(`  ${m.id}  в базе ${m.expected}, на диске ${m.actual}`);
  console.log(`Не удалось прочитать: ${stats.failed.length}`);
  for (const f of stats.failed) console.log(`  ${f.id}  ${f.error}`);
  process.exitCode = stats.failed.length > 0 ? 1 : 0;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  try { await getDb().end(); } catch { /* пул мог не открываться */ }
}
