// Границы модулей (шаг 3 плана, ADR-DEP-001): dnaQueue.js больше не читает
// persons/person_names напрямую — только через публичный интерфейс дерева
// (treePublic.js). Источник, не поведение: это не доказывает отсутствие иных
// обходных путей (динамические имена таблиц, SQL из функций-сборщиков —
// см. ограничения GAMLB-AUDIT-AS_IS.md), но ловит прямой регресс в этом файле.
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

test('не завершено этим шагом: dna.js (роуты) ещё читает persons/trees напрямую', async () => {
  // Документирует фактическое состояние ADR-DEP-001 (раздел 3, шаг 2): перевод
  // dna.js на интерфейс — отдельный шаг, не выполненный в этом PR. Тест
  // перестанет быть актуальным (и должен быть переписан на противоположный),
  // когда dna.js тоже будет переведён на treePublic.js.
  const source = await read('dna.js');
  assert.match(source, /\bpersons\b/i, 'если это упало — dna.js уже не читает persons, обновите DECISIONS.md и этот тест');
});
