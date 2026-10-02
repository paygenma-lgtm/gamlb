// Поиск по имени на экране древа.
//
// До 02.10.2026 поле поиска только приглушало карточки, не совпавшие с
// запросом, и искало лишь среди тех, кто сейчас на экране. Человек из
// свёрнутого поколения не находился вовсе, а списка найденных не было —
// владелец вводил фамилию и «ничего не происходило».
//
// Теперь поиск идёт по всему дереву и даёт список; выбор из списка делает
// человека корнем линии, чтобы его карточка гарантированно оказалась на
// экране.
//
// Запуск: node --test apps/web-tree/tests/tree-search.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const searchModule = await import(
  '../src/features/search-person/model/searchPeople.ts'
);
const { searchPeople, SEARCH_LIST_LIMIT } = searchModule;

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-tree-search-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/visibility.ts', import.meta.url), 'utf8');
writeFileSync(
  join(outDir, 'visibility.js'),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);
const { visiblePersonIds, focusState, DEFAULT_GEN_UP, DEFAULT_GEN_DOWN } = await import(
  `file://${join(outDir, 'visibility.js')}`
);

function person(id, givenName, surname, { maidenName = undefined } = {}) {
  return {
    id,
    number: 1,
    treeId: 'tree',
    givenName,
    surname,
    fullName: `${givenName} ${surname}`.trim(),
    sex: 'unknown',
    livingStatus: 'deceased',
    privacyStatus: 'tree_members',
    ...(maidenName ? { maidenName } : {}),
    avatar: { offsetX: 50, offsetY: 50, scale: 100 },
    createdAt: '2026-01-01'
  };
}

const PEOPLE = [
  person('ur', 'Johann', 'Martens'),
  person('ded', 'Peter', 'Martens'),
  person('otec', 'Jakob', 'Martens'),
  person('ya', 'Heinrich', 'Martens'),
  person('zhena', 'Anna', 'Martens', { maidenName: 'Wiebe' }),
  person('sosed', 'Kornelius', 'Klassen')
];

const REL = [
  ['r1', 'parent', 'ur', 'ded'],
  ['r2', 'parent', 'ded', 'otec'],
  ['r3', 'parent', 'otec', 'ya'],
  ['r4', 'spouse', 'ya', 'zhena']
].map(([id, type, from, to]) => ({ id, fromPersonId: from, toPersonId: to, type }));

test('пустой запрос — пустой список, а не всё дерево', () => {
  assert.deepEqual(searchPeople(PEOPLE, '   '), { total: 0, people: [] });
});

test('ищет по всему дереву, без учёта регистра, по алфавиту', () => {
  const found = searchPeople(PEOPLE, 'martens');
  assert.equal(found.total, 5);
  assert.deepEqual(
    found.people.map((p) => p.id),
    ['zhena', 'ya', 'otec', 'ur', 'ded']
  );
});

test('находит по девичьей фамилии', () => {
  assert.deepEqual(searchPeople(PEOPLE, 'Wiebe').people.map((p) => p.id), ['zhena']);
});

test('ничего не найдено — ноль', () => {
  assert.deepEqual(searchPeople(PEOPLE, 'Dyck'), { total: 0, people: [] });
});

test('список ограничен, но общее число — полное', () => {
  const many = Array.from({ length: SEARCH_LIST_LIMIT + 7 }, (_, i) =>
    person(`p${String(i).padStart(3, '0')}`, `Name${String(i).padStart(3, '0')}`, 'Martens')
  );
  const found = searchPeople(many, 'Martens');
  assert.equal(found.total, SEARCH_LIST_LIMIT + 7);
  assert.equal(found.people.length, SEARCH_LIST_LIMIT);
});

test('прадед вне видимой линии находится и после выбора виден на экране', () => {
  // Линия «я» на одно поколение вверх: прадеда «ur» на экране нет.
  const before = visiblePersonIds(PEOPLE, REL, {
    lineFor: 'ya',
    lineMode: 'line',
    genLimit: 5,
    genUp: 1,
    genDown: 1,
    anchorId: 'ya'
  });
  assert.equal(before.has('ur'), false);
  assert.ok(searchPeople(PEOPLE, 'Johann').people.some((p) => p.id === 'ur'));

  const state = focusState('ur');
  assert.deepEqual(state, { lineFor: 'ur', lineMode: 'line', genUp: DEFAULT_GEN_UP, genDown: DEFAULT_GEN_DOWN });
  const after = visiblePersonIds(PEOPLE, REL, { ...state, genLimit: 5, anchorId: 'ya' });
  assert.equal(after.has('ur'), true);
});

test('подсветка совпадения: место запроса в строке', () => {
  const { matchRange } = searchModule;
  assert.deepEqual(matchRange('Heinrich Martens', 'mart'), [9, 13]);
  assert.deepEqual(matchRange('Heinrich Martens', '  HEIN '), [0, 4]);
  assert.equal(matchRange('Heinrich Martens', 'Dyck'), null);
  assert.equal(matchRange('Heinrich Martens', ''), null);
});

// Решение владельца 02.10: поиск — последним в панели, список найденных
// раскрывается по правой стороне экрана и тянется на его высоту.
test('поле поиска стоит последним в панели, список прижат вправо', () => {
  const toolbar = readFileSync(
    new URL('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx', import.meta.url),
    'utf8'
  );
  const search = toolbar.indexOf('<PersonSearch');
  const exportButton = toolbar.indexOf("label={t('toolbar.export')}");
  assert.ok(search > 0 && exportButton > 0, 'в панели нет поиска или экспорта');
  assert.ok(search > exportButton, 'поиск должен идти после кнопки экспорта');

  const field = readFileSync(
    new URL('../src/features/search-person/ui/PersonSearch.tsx', import.meta.url),
    'utf8'
  );
  assert.match(field, /absolute right-0 top-full/);
  assert.doesNotMatch(field, /absolute left-0 top-full/);
});

test('поиск — в своей части панели у правого края, кнопки — отдельной частью', () => {
  const toolbar = readFileSync(
    new URL('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx', import.meta.url),
    'utf8'
  );
  assert.match(toolbar, /<div className="ml-auto w-56" data-toolbar-search>\s*<PersonSearch/);
  assert.match(toolbar, /className="flex min-w-0 grow basis-\[22rem\] flex-wrap items-center justify-center gap-2"/);
});
