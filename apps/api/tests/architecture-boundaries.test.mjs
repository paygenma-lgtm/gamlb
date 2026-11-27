// Границы модулей (шаг 3 плана, ADR-DEP-001): dna.js и dnaQueue.js больше не
// читают persons/person_names напрямую — только через публичный интерфейс
// дерева (treePublic.js). Источник, не поведение: это не доказывает отсутствие
// иных обходных путей (динамические имена таблиц, SQL из функций-сборщиков —
// см. ограничения GAMLB-AUDIT-AS_IS.md), но ловит прямой регресс в этих файлах.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

async function read(name) {
  return fs.readFile(fileURLToPath(new URL('../src/' + name, import.meta.url)), 'utf8');
}

test('dnaQueue.js не упоминает persons/person_names — только treePublic.getPersonNames', async () => {
  const source = await read('dnaQueue.js');
  assert.doesNotMatch(source, /\bpersons\b/i, 'ADR-DEP-001: чтение persons переведено на treePublic.js');
  assert.doesNotMatch(source, /person_names/i, 'ADR-DEP-001: чтение person_names переведено на treePublic.js');
  assert.match(source, /from '\.\/treePublic\.js'/, 'dnaQueue.js должен брать имена через публичный интерфейс дерева');
});

test('dna.js не упоминает persons/person_names вне комментариев — только treePublic.js', async () => {
  const source = await read('dna.js');
  const withoutComments = source.split('\n').filter(line => !line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(withoutComments, /\bpersons\b/i, 'ADR-DEP-001: чтение persons переведено на treePublic.js');
  assert.doesNotMatch(withoutComments, /person_names/i, 'ADR-DEP-001: чтение person_names переведено на treePublic.js');
  assert.match(source, /from '\.\/treePublic\.js'/, 'dna.js должен брать имена/даты людей через публичный интерфейс дерева');
});

test('не завершено этим шагом: dna.js ещё читает trees/users напрямую (название дерева, имя владельца)', async () => {
  // ADR-DEP-001 ограничивал обязательный перенос persons/person_names (основная
  // приватность людей дерева); trees (название) и users (имя владельца) для
  // карточки совпадения — отдельное, менее срочное решение (не в этом шаге).
  const source = await read('dna.js');
  assert.match(source, /left join trees t/, 'если это упало — trees тоже вынесено за интерфейс, обновите DECISIONS.md и этот тест');
});
