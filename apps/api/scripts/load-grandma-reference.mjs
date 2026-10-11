// Загрузка выгрузки GRanDMA в закрытый справочник (таблицы gm_*, миграция 021).
//
// Решение владельца 12.10.2026: весь файл, живые тоже. Правила, раздел 51:
// значения переносятся как лежат в файле; исходный файл не изменяется.
//
// Без ключа --apply скрипт только читает файл и строит отчёт: ничего не пишет.
// Запись — только на базе с «test» в имени; на боевую — отдельным решением
// владельца после бэкапа и пробного прогона.
//
// Пример (в контейнере api домашней копии):
//   node scripts/load-grandma-reference.mjs --file /tmp/gm2610.ged --report /tmp/otchet-gm.json
//   node scripts/load-grandma-reference.mjs --file /tmp/gm2610.ged --report /tmp/otchet-gm.json --apply

import fs from 'node:fs';
import { getDb } from '../src/db.js';
import { loadGrandmaReference } from '../src/grandmaReferenceLoad.js';

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) { args.set(a, next); i++; } else args.set(a, true);
}
const file = args.get('--file');
const reportPath = args.get('--report');
const apply = args.get('--apply') === true;
const asOfYear = Number.parseInt(args.get('--as-of-year') ?? new Date().getFullYear(), 10);

if (!file) {
  console.error('Нужен --file. Запись — только с --apply.');
  process.exit(1);
}
if (apply) {
  const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
  if (!dbName.includes('test')) {
    console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Запись запускается только на базе с "test" в имени.`);
    process.exit(1);
  }
}

const started = Date.now();
const report = await loadGrandmaReference({ file, apply, asOfYear, log: (line) => console.log(line) });
report.seconds = Math.round((Date.now() - started) / 1000);
const text = JSON.stringify(report, null, 2);
if (reportPath) fs.writeFileSync(reportPath, text);
console.log(text);
if (apply) await getDb().end();
