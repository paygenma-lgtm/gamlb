// Проверка раскладки древа на настоящем коде, а не по тексту файла.
//
// `layout.ts` — чистые функции, но написаны они на TypeScript, а node их
// не исполняет. Отдельный прогон сборки ради тестов здесь не нужен: файл
// не импортирует ничего, кроме типов (они стираются), поэтому компилятор,
// который уже есть в зависимостях пакета, переводит его в JavaScript прямо
// в памяти.
//
// Что проверяется, и почему именно это: 13.09.2026 новый экран древа впервые
// открылся на копии, и стало видно, что карточки в ряду стоят по алфавиту.
// Дети четырёх разных пар перемешивались, линии родства шли через всё дерево
// и пересекались. Тесты ниже закрывают именно это.
//
// Запуск: node --test apps/web-tree/tests/layout.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/widgets/tree-canvas/model/layout.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;

const { computeLayout, birthSortKey, compareByBirth } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled, 'utf8').toString('base64')}`
);

/** Человек с минимумом полей, которых хватает раскладке. */
function person(id, fullName, birthDate) {
  return {
    id,
    treeId: 'tree',
    givenName: fullName,
    surname: '',
    fullName,
    sex: 'unknown',
    livingStatus: 'unknown',
    privacyStatus: 'private',
    birthDate,
    avatar: { offsetX: 0, offsetY: 0, scale: 1 },
    createdAt: '2026-01-01'
  };
}

function link(id, from, to, type) {
  return { id, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01' };
}

/**
 * Семья из трёх поколений: дед с бабкой, два их сына с жёнами и по двое
 * детей у каждой пары. Имена подобраны так, что алфавит и родство дают
 * разный порядок — иначе тест не отличил бы одно от другого.
 */
function sampleFamily() {
  const people = [
    person('op', 'Opa', '1910'),
    person('om', 'Oma', '1912'),
    person('s1', 'Zeb', '1940'),
    person('w1', 'Wera', '1942'),
    person('s2', 'Abel', '1945'),
    person('w2', 'Bea', '1947'),
    person('c1', 'Yan', '1970'),
    person('c2', 'Ada', '1972'),
    person('c3', 'Mia', '1975'),
    person('c4', 'Boris', '1971')
  ];
  const relationships = [
    link('a1', 'op', 'om', 'spouse'),
    link('a2', 's1', 'w1', 'spouse'),
    link('a3', 's2', 'w2', 'spouse'),
    link('b1', 'op', 's1', 'parent'),
    link('b2', 'om', 's1', 'parent'),
    link('b3', 'op', 's2', 'parent'),
    link('b4', 'om', 's2', 'parent'),
    link('c1p', 's1', 'c1', 'parent'),
    link('c1m', 'w1', 'c1', 'parent'),
    link('c2p', 's1', 'c2', 'parent'),
    link('c2m', 'w1', 'c2', 'parent'),
    link('c3p', 's2', 'c3', 'parent'),
    link('c3m', 'w2', 'c3', 'parent'),
    link('c4p', 's2', 'c4', 'parent'),
    link('c4m', 'w2', 'c4', 'parent')
  ];
  return { people, relationships };
}

/** Имена одного поколения слева направо. */
function rowNames(layout, generation) {
  return [...layout.positions.values()]
    .filter((entry) => entry.generation === generation)
    .sort((left, right) => left.x - right.x)
    .map((entry) => entry.person.fullName);
}

test('братья и сёстры стоят по старшинству, а не по алфавиту', () => {
  const { people, relationships } = sampleFamily();
  const layout = computeLayout(people, relationships);
  const row = rowNames(layout, 1);
  assert.ok(row.indexOf('Zeb') < row.indexOf('Abel'), `Zeb (1940) должен стоять раньше Abel (1945): ${row.join(', ')}`);
});

test('дети стоят под своими родителями, семьи не перемешиваются', () => {
  const { people, relationships } = sampleFamily();
  const row = rowNames(computeLayout(people, relationships), 2);
  const family1 = [row.indexOf('Yan'), row.indexOf('Ada')];
  const family2 = [row.indexOf('Boris'), row.indexOf('Mia')];
  assert.ok(
    Math.max(...family1) < Math.min(...family2),
    `дети Zeb должны идти подряд перед детьми Abel: ${row.join(', ')}`
  );
});

test('супруг встаёт рядом, даже если его родителей нет в дереве', () => {
  const { people, relationships } = sampleFamily();
  const row = rowNames(computeLayout(people, relationships), 1);
  assert.equal(row.indexOf('Wera') - row.indexOf('Zeb'), 1, `Wera должна стоять сразу за мужем: ${row.join(', ')}`);
  assert.equal(row.indexOf('Bea') - row.indexOf('Abel'), 1, `Bea должна стоять сразу за мужем: ${row.join(', ')}`);
});

test('раскладка детерминирована: порядок входных данных ничего не меняет', () => {
  const { people, relationships } = sampleFamily();
  const straight = computeLayout(people, relationships);
  const reversed = computeLayout([...people].reverse(), [...relationships].reverse());
  for (const generation of [0, 1, 2]) {
    assert.deepEqual(rowNames(reversed, generation), rowNames(straight, generation), `поколение ${generation}`);
  }
});

test('дата рождения разбирается в трёх обычных записях', () => {
  assert.equal(birthSortKey(person('x', 'X', '1911-06-14')), 19110614);
  assert.equal(birthSortKey(person('x', 'X', '14.06.1911')), 19110614);
  assert.equal(birthSortKey(person('x', 'X', '1911')), 19110000);
  assert.equal(birthSortKey(person('x', 'X', 'около Пасхи')), Number.MAX_SAFE_INTEGER);
});

test('человек без даты рождения встаёт после тех, у кого она есть', () => {
  const known = person('k', 'Anna', '1950');
  const unknown = person('u', 'Boris', undefined);
  assert.ok(compareByBirth(known, unknown) < 0);
  assert.ok(compareByBirth(unknown, known) > 0);
});
