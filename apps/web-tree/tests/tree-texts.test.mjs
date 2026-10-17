// Пакет 2 (решение владельца 09.10.2026): надписи первого входа и панели —
// на выбранном языке, подпись пилюли, дата в форме правки не наезжает на место.
//
// Замечания владельца 09.10:
//   - у нового пользователя после предложения создать первого человека
//     надпись «в дереве ещё нет людей» — по-русски при немецком и английском;
//   - в форме правки год даты наезжает на место рождения и смерти
//     («2024» поверх «Bad Lippspringe»);
//   - подпись пилюли «Vorfahren zuklappen», хотя с 09.10 пилюля ставит
//     человека в центр с его семьёй.
//
// Запуск: node --test apps/web-tree/tests/tree-texts.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const { de } = await import('../src/shared/i18n/de.ts');
const { en } = await import('../src/shared/i18n/en.ts');
const { ru } = await import('../src/shared/i18n/ru.ts');

const CYRILLIC = /[А-Яа-яЁё]/;

/**
 * Код без комментариев: строки `//`, блоки `/* … *\/` и `{/* … *\/}` в JSX.
 * Комментарии в проекте по-русски — они пользователю не видны.
 */
function codeOnly(source) {
  return source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:'"`])\/\/.*$/, '$1'))
    .filter((line) => !/console\.(error|warn|log)/.test(line))
    .join('\n');
}

function cyrillicLines(path) {
  return codeOnly(read(path))
    .split('\n')
    .map((line, index) => ({ line: line.trim(), index }))
    .filter(({ line }) => CYRILLIC.test(line))
    .map(({ line }) => line);
}

for (const file of [
  '../src/widgets/tree-canvas/ui/TreeCanvas.tsx',
  '../src/widgets/tree-toolbar/ui/TreeToolbar.tsx',
  '../src/main.tsx'
]) {
  test(`${file.split('/').pop()}: русских строк мимо словаря нет`, () => {
    assert.deepEqual(cyrillicLines(file), []);
  });
}

const KEYS = [
  'canvas.empty', 'canvas.loadFailed', 'canvas.unknownError', 'canvas.retry',
  'canvas.peopleCount', 'canvas.found', 'canvas.of',
  'boot.loading', 'boot.noTree', 'boot.failed',
  'toolbar.visibilityTitle', 'toolbar.showCousinsLong', 'toolbar.showCousinsHint',
  'card.showFamily',
  'card.dnaTest', 'card.dnaMatches',
  'dna.back', 'dna.title', 'dna.loading', 'dna.failed', 'dna.retry', 'dna.empty', 'dna.count',
  'dna.sharedCm', 'dna.segments', 'dna.relationship', 'dna.age', 'dna.inMyTree', 'dna.new', 'dna.noName'
];

test('новые и подключённые строки есть во всех трёх словарях; немецкий и английский без кириллицы', () => {
  for (const key of KEYS) {
    for (const [name, dict] of [['de', de], ['en', en], ['ru', ru]]) {
      assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `${name}: нет ключа ${key}`);
    }
    assert.ok(!CYRILLIC.test(de[key]), `de.${key} по-русски`);
    assert.ok(!CYRILLIC.test(en[key]), `en.${key} по-русски`);
  }
});

test('пустое древо при немецком — по-немецки (сценарий владельца)', () => {
  const canvas = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
  assert.match(canvas, /t\('canvas\.empty'\)/);
  assert.ok(!CYRILLIC.test(de['canvas.empty']));
});

test('подпись пилюли — «Familie anzeigen», старых «Vorfahren zu-/aufklappen» нет', () => {
  assert.equal(de['card.showFamily'], 'Familie anzeigen');
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  assert.match(node, /t\('card\.showFamily'\)/);
  assert.doesNotMatch(node, /card\.(collapse|expand)Ancestors/);
});

test('форма правки: дата рождения и смерти — во всю ширину, место не в одной строке с ней', () => {
  const form = read('../src/features/edit-person/ui/EditPersonModal.tsx');
  const fullWidthDates = form.match(/<div className="sm:col-span-2">\s*<DateField/g) ?? [];
  assert.equal(fullWidthDates.length, 2, 'обе даты (рождения и смерти) обёрнуты в sm:col-span-2');
});
