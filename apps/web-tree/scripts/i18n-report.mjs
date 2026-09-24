#!/usr/bin/env node
// Отчёт о состоянии словарей экрана древа.
//
// Зачем при наличии теста: тест отвечает «да» или «нет», а при добавлении
// нового языка нужен список того, что именно осталось дописать. Скрипт его и
// печатает — ключ за ключом, с текстом на языке-образце рядом, чтобы можно
// было переводить прямо из вывода.
//
// Запуск:
//   node apps/web-tree/scripts/i18n-report.mjs
//   node apps/web-tree/scripts/i18n-report.mjs --lang pl   — заготовка нового языка
//
// С `--lang` печатается готовый кусок файла словаря: все ключи образца с
// немецким текстом в комментарии. Остаётся перевести строки и сохранить как
// `src/shared/i18n/<код>.ts`.

const { DICTIONARIES, SUPPORTED_LANGS, REFERENCE_LANG } = await import(
  new URL('../src/shared/i18n/index.ts', import.meta.url)
);

const argv = process.argv.slice(2);
const langIndex = argv.indexOf('--lang');
const newLang = langIndex >= 0 && argv[langIndex + 1] ? argv[langIndex + 1] : null;

const reference = DICTIONARIES[REFERENCE_LANG];
const referenceKeys = Object.keys(reference);

if (newLang) {
  console.log(`// Заготовка словаря для языка «${newLang}».`);
  console.log(`// Переведите строки и сохраните как src/shared/i18n/${newLang}.ts,`);
  console.log(`// затем добавьте язык в SUPPORTED_LANGS и в DICTIONARIES.`);
  console.log(`import type { Dictionary } from './types.ts';\n`);
  console.log(`export const ${newLang}: Dictionary = {`);
  for (const key of referenceKeys) {
    console.log(`  '${key}': '', // ${REFERENCE_LANG}: ${reference[key]}`);
  }
  console.log('};');
  process.exit(0);
}

console.log(`Язык-образец: ${REFERENCE_LANG}, ключей: ${referenceKeys.length}`);
console.log(`Языков в сборке: ${SUPPORTED_LANGS.join(', ')}\n`);

let problems = 0;

for (const lang of SUPPORTED_LANGS) {
  if (lang === REFERENCE_LANG) continue;
  const dictionary = DICTIONARIES[lang] ?? {};
  const keys = Object.keys(dictionary);
  const missing = referenceKeys.filter((key) => !(key in dictionary));
  const extra = keys.filter((key) => !(key in reference));
  const empty = keys.filter((key) => !String(dictionary[key]).trim());

  const done = referenceKeys.length - missing.length;
  const percent = Math.round((done / referenceKeys.length) * 100);
  console.log(`${lang}: ${done} из ${referenceKeys.length} (${percent}%)`);

  if (missing.length) {
    problems += missing.length;
    console.log('  не переведено:');
    for (const key of missing) console.log(`    ${key} — ${reference[key]}`);
  }
  if (extra.length) {
    problems += extra.length;
    console.log('  лишние ключи (нет в образце):');
    for (const key of extra) console.log(`    ${key}`);
  }
  if (empty.length) {
    problems += empty.length;
    console.log('  пустые значения:');
    for (const key of empty) console.log(`    ${key}`);
  }
  console.log('');
}

if (problems === 0) console.log('Словари полны: расхождений нет.');
process.exitCode = problems === 0 ? 0 : 1;
