#!/usr/bin/env node
// Команда управления миграциями. Запускается вручную, при обычном старте
// сервера миграции больше не применяются.
//
//   node scripts/migrate.js status     — что применено, что ожидает
//   node scripts/migrate.js check      — то же плюс проверка контрольных сумм, код 1 при расхождении
//   node scripts/migrate.js up --dry-run — план без выполнения
//   node scripts/migrate.js up         — применить ожидающие миграции
//   node scripts/migrate.js up --force-baseline — принять неполную начальную схему вручную
//
// В контейнере:
//   docker compose exec api node scripts/migrate.js status

import { getDb } from '../src/db.js';
import { migrate, status, partialBaselineMessage } from '../src/migrator.js';

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toISOString().replace('T', ' ').slice(0, 19);
}

async function printStatus() {
  const result = await status();
  console.log(`Применено: ${result.applied.length}`);
  for (const item of result.applied) console.log(`  ${item.version}  ${formatDate(item.appliedAt)}`);

  console.log(`Ожидают: ${result.pending.length}`);
  for (const item of result.pending) console.log(`  ${item.version}`);

  if (result.changed.length > 0) {
    console.log(`Изменены после применения: ${result.changed.length}`);
    for (const item of result.changed) {
      console.log(`  ${item.version}`);
      console.log(`    в базе:  ${item.expected}`);
      console.log(`    в файле: ${item.actual}`);
    }
  }
  if (result.missing.length > 0) {
    console.log(`Записаны в базе, но отсутствуют в репозитории: ${result.missing.length}`);
    for (const item of result.missing) console.log(`  ${item.version}`);
  }
  if (result.baseline && result.baseline.state === 'partial') {
    console.error('\n' + partialBaselineMessage(result.baseline));
  }
  return result;
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv.find(arg => !arg.startsWith('-')) || 'status';
  const dryRun = argv.includes('--dry-run');
  const forceBaseline = argv.includes('--force-baseline');

  if (command === 'status') {
    const result = await printStatus();
    // Неполная начальная схема — состояние, при котором применять нельзя.
    if (result.baseline && result.baseline.state === 'partial') process.exitCode = 1;
    return;
  }

  if (command === 'check') {
    const result = await printStatus();
    if (result.baseline && result.baseline.state === 'partial') process.exitCode = 1;
    if (result.changed.length > 0) {
      console.error('\nОбнаружено расхождение контрольных сумм. Применённая миграция изменяться не должна.');
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'up') {
    const result = await migrate({ dryRun, forceBaseline });
    if (dryRun) return;
    console.log(`Применено миграций: ${result.applied.length}`);
    if (result.skipped.length > 0) {
      console.log(`Отмечено без выполнения: ${result.skipped.join(', ')}`);
    }
    return;
  }

  console.error(`Неизвестная команда: ${command}`);
  console.error('Доступны: status, check, up [--dry-run] [--force-baseline]');
  process.exitCode = 1;
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await getDb().end(); } catch { /* пул мог не открываться */ }
  });
