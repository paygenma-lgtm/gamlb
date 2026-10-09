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
const { searchPeople, matchRanges } = searchModule;

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-tree-search-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/visibility.ts', import.meta.url), 'utf8');
writeFileSync(
  join(outDir, 'visibility.js'),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);
const { visiblePersonIds, nextPillState } = await import(
  `file://${join(outDir, 'visibility.js')}`
);

function person(id, givenName, surname, { maidenName = undefined, patronymic = undefined } = {}) {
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
    ...(patronymic ? { patronymic } : {}),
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

// Замечание владельца 04.10: список обрезался на 20 строках.
test('список показывает всех найденных, а не первые 20', () => {
  const many = Array.from({ length: 27 }, (_, i) =>
    person(`p${String(i).padStart(3, '0')}`, `Name${String(i).padStart(3, '0')}`, 'Martens')
  );
  const found = searchPeople(many, 'Martens');
  assert.equal(found.total, 27);
  assert.equal(found.people.length, 27);
});

// Замечание владельца 04.10: «если задаёшь имя и фамилию — находит, а если
// фамилию, а потом имя — нет»; «люди в древе есть, но поиск их не находит».
test('слова запроса — в любом порядке, лишние пробелы не мешают', () => {
  const ids = (q) => searchPeople(PEOPLE, q).people.map((p) => p.id);
  assert.deepEqual(ids('Peter Martens'), ['ded']);
  assert.deepEqual(ids('Martens Peter'), ['ded']);
  assert.deepEqual(ids('  martens   PETER '), ['ded']);
  assert.deepEqual(ids('Peter Mar'), ['ded']);
  assert.deepEqual(ids('Martens Pet'), ['ded']);
  assert.deepEqual(ids('Anna Wiebe'), ['zhena']);
  assert.deepEqual(ids('Martens Dyck'), []);
});

// Решение владельца 04.10: несколько слов — «строго по заданным именам и
// фамилиям, не всех подряд»; одно слово — все с таким именем или фамилией;
// последнее слово, пока его печатают, — по началу.
test('несколько слов — строго по именам и фамилии, одно слово — все', () => {
  const people = [
    person('p', 'Peter', 'Martens'),
    person('jp', 'Johann Peter', 'Martens'),
    person('ph', 'Peter Heinrich', 'Martens'),
    person('pm', 'Peter Heinrich', 'Mahntz'),
    person('ps', 'Peterson', 'Martens'),
    person('iv', 'Ivan', 'Martens', { patronymic: 'Petrowitsch' }),
    person('an', 'Anna', 'Martens', { maidenName: 'Wiebe' })
  ];
  const ids = (q) => searchPeople(people, q).people.map((p) => p.id).sort();
  assert.deepEqual(ids('Peter Martens'), ['p']);
  assert.deepEqual(ids('Martens Peter'), ['p']);
  assert.deepEqual(ids('Peter Heinrich Mahntz'), ['pm']);
  assert.deepEqual(ids('Heinrich peter Martens'), ['ph']);
  assert.deepEqual(ids('Johann Martens'), []);
  assert.deepEqual(ids('Johann Peter Martens'), ['jp']);
  assert.deepEqual(ids('Martens'), ['an', 'iv', 'jp', 'p', 'ph', 'ps']);
  assert.deepEqual(ids('Peter'), ['jp', 'p', 'ph', 'pm']);
  assert.deepEqual(ids('Pete'), ['jp', 'p', 'ph', 'pm', 'ps']);
  assert.deepEqual(ids('Martens Pet'), ['p', 'ps']);
  assert.deepEqual(ids('Petrowitsch'), []);
  assert.deepEqual(ids('Anna Wiebe'), ['an']);
  assert.deepEqual(ids('Anna Martens'), ['an']);
  assert.deepEqual(ids('Peter Heinrich Mah'), ['pm']);
});

// Решение владельца 04.10: искать можно и кириллицей.
test('запрос кириллицей находит имя латиницей', () => {
  const people = [
    ...PEOPLE,
    person('jak', 'Jacob', 'Janzen'),
    person('sie', 'Helena', 'Siemens'),
    person('sch', 'Dennis', 'Schmidt'),
    person('vik', 'Viktoria', 'Martens'),
    person('ale', 'Alexandra', 'Manachos'),
    person('sot', 'Elena', 'Sotnikova'),
    person('neu', 'Ilja', 'Neufeld')
  ];
  const ids = (q) => searchPeople(people, q).people.map((p) => p.id).sort();
  assert.equal(searchPeople(people, 'Мартенс').total, 6);
  assert.deepEqual(ids('Петер Мартенс'), ['ded']);
  assert.deepEqual(ids('Мартенс Петер'), ['ded']);
  assert.deepEqual(ids('Якоб Янзен'), ['jak']);
  assert.deepEqual(ids('Сименс'), ['sie']);
  assert.deepEqual(ids('Деннис Шмидт'), ['sch']);
  assert.deepEqual(ids('Виктория'), ['vik']);
  assert.deepEqual(ids('Александра Манахос'), ['ale']);
  assert.deepEqual(ids('Елена Сотникова'), ['sot']);
  assert.deepEqual(ids('Илья Нойфельд'), ['neu']);
  assert.deepEqual(ids('Вибе'), ['zhena']);
  assert.deepEqual(ids('Классен'), ['sosed']);
  assert.deepEqual(ids('Иванов'), []);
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

  // С 09.10 найденный встаёт в центр по правилу пилюли: ползунок не
  // двигается, из линии (не ползунка) — положение 1.
  const state = nextPillState({ lineFor: 'ya', lineMode: 'line', genUp: 1, genDown: 1 }, 'ur');
  assert.deepEqual(state, { lineFor: 'ur', lineMode: 'clan', genUp: 1, genDown: 1 });
  const after = visiblePersonIds(PEOPLE, REL, { ...state, genLimit: 5, anchorId: 'ya' });
  assert.equal(after.has('ur'), true);
});

test('подсветка совпадения: места слов запроса в строке', () => {
  assert.deepEqual(matchRanges('Heinrich Martens', 'mart'), [[9, 13]]);
  assert.deepEqual(matchRanges('Heinrich Martens', '  HEIN '), [[0, 4]]);
  assert.deepEqual(matchRanges('Heinrich Martens', 'martens heinrich'), [[0, 8], [9, 16]]);
  assert.deepEqual(matchRanges('Heinrich Martens', 'Dyck'), []);
  assert.deepEqual(matchRanges('Heinrich Martens', ''), []);
  assert.deepEqual(matchRanges('Heinrich Martens', 'Мартенс'), []);
});

// Замечание владельца 04.10: при введённой фамилии древо «уходит на второй
// план и становится мутным». Поиск больше не приглушает карточки.
test('поиск не приглушает древо; после выбора поле очищается', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  assert.doesNotMatch(node, /dimmed/);
  assert.doesNotMatch(node, /opacity-30/);
  const hook = read('../src/widgets/tree-canvas/model/useFamilyTree.ts');
  assert.doesNotMatch(hook, /dimmed|matchedIds/);
  const field = read('../src/features/search-person/ui/PersonSearch.tsx');
  assert.match(field, /focusPerson\(personId\);\s*setQuery\(''\);/);
  assert.doesNotMatch(field, /searchRefine/);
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
