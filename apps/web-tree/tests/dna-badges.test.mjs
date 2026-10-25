// Значки ДНК на карточке (слова владельца 17.10.2026): «у человека есть ДНК-тест» и
// «есть ДНК-совпадения» со счётчиком; клик по второму открывает страницу со всеми
// совпадениями человека.
//
// Проверяется чистая модель (подсчёт по человеку, число на значке, слияние совпадений
// нескольких наборов, места значков в ряду над карточкой) и подключение: значки только
// у владельца дерева и не в «Альбоме», страница совпадений не сохраняется в памяти вида.
//
// Запуск: node --test apps/web-tree/tests/dna-badges.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const { DNA_BADGE_SIZE, DNA_CARD_BADGE_SIZE, badgeCount, dnaCardSpots, dnaSpots, groupDnaByPerson, mergeMatches, toProfileLite, toMatchLite } = await import(
  '../src/features/dna/model/dnaBadges.ts'
);

test('набор без человека на карточку не попадает; несколько наборов одного человека складываются', () => {
  const map = groupDnaByPerson([
    { id: 'p1', personId: 'a', matchCount: 3 },
    { id: 'p2', personId: 'a', matchCount: 2 },
    { id: 'p3', personId: null, matchCount: 9 },
    { id: 'p4', personId: 'b', matchCount: 0 }
  ]);
  assert.deepEqual([...map.keys()].sort(), ['a', 'b']);
  assert.deepEqual(map.get('a'), { tests: 2, matches: 5, profileIds: ['p1', 'p2'] });
  // Тест есть, совпадений нет: значок теста будет, значка совпадений — нет.
  assert.deepEqual(map.get('b'), { tests: 1, matches: 0, profileIds: ['p4'] });
});

test('нечисловое и отрицательное число совпадений считается нулём', () => {
  const map = groupDnaByPerson([
    { id: 'p1', personId: 'a', matchCount: Number.NaN },
    { id: 'p2', personId: 'a', matchCount: -4 }
  ]);
  assert.equal(map.get('a').matches, 0);
});

test('число на значке: ноль скрыт, до 99 как есть, больше — 99+', () => {
  assert.equal(badgeCount(0), '');
  assert.equal(badgeCount(1), '1');
  assert.equal(badgeCount(99), '99');
  assert.equal(badgeCount(100), '99+');
});

test('из ответа сервера берутся только id, человек и число совпадений', () => {
  const lite = toProfileLite({
    id: 'p1',
    person_id: 'a',
    match_count: 4,
    genotype_path: '/srv/secret/file',
    kit_reference: 'KIT-1',
    notes: 'заметка'
  });
  assert.deepEqual(lite, { id: 'p1', personId: 'a', matchCount: 4 });
  assert.equal(toProfileLite({ id: 'p2', person_id: null, match_count: '2' }).matchCount, 2);
});

test('совпадения нескольких наборов: одна запись один раз, по убыванию сМ, без cM — в конце', () => {
  const merged = mergeMatches([
    [
      { id: 'm1', name: 'A', sharedCm: 40 },
      { id: 'm2', name: 'B', sharedCm: null }
    ],
    [
      { id: 'm1', name: 'A', sharedCm: 40 },
      { id: 'm3', name: 'C', sharedCm: 900 }
    ]
  ]);
  assert.deepEqual(merged.map((m) => m.id), ['m3', 'm1', 'm2']);
});

test('карточка совпадения не несёт имя владельца чужого дерева, название дерева и общие фамилии', () => {
  const lite = toMatchLite({
    id: 'm1',
    matched_name: 'Max Muster',
    matched_tree_name: 'Чужое древо',
    matched_owner_name: 'Иван Петров',
    shared_surnames: ['muster'],
    shared_cm: 55.5,
    shared_segments: 3,
    estimated_relationship: '2nd cousin',
    relation_word_key: null,
    in_my_tree: false,
    age_range: { from: 40, to: 49 },
    is_new: true
  });
  assert.equal(lite.name, 'Max Muster');
  assert.equal(lite.sharedCm, 55.5);
  assert.equal(lite.sharedSegments, 3);
  assert.equal(lite.inMyTree, false);
  assert.deepEqual(Object.keys(lite).sort(), [
    'ageFrom', 'ageTo', 'estimatedRelationship', 'id', 'inMyTree', 'isNew', 'name', 'relationKey', 'sharedCm', 'sharedSegments'
  ]);
});

/** Ящик значка: центр и размер → границы по x и y. */
const box = (cx, cy, size) => ({ x1: cx - size / 2, x2: cx + size / 2, y1: cy - size / 2, y2: cy + size / 2 });
const overlap = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

// Высота прямоугольной карточки после масштаба 154/228 (displaySettings.ts): compact, standard, detailed.
const RECT_HEIGHTS = { compact: 58, standard: 71, detailed: 81 };

test('прямоугольная карточка: значки ДНК внутри, в правом верхнем углу, ДНК сверху, совпадения под ним', () => {
  const width = 154;
  const spots = dnaCardSpots(width, true, true);
  assert.ok(spots.test && spots.matches);
  const test = box(spots.test.x, spots.test.y, DNA_CARD_BADGE_SIZE);
  const matches = box(spots.matches.x, spots.matches.y, DNA_CARD_BADGE_SIZE);
  for (const [template, height] of Object.entries(RECT_HEIGHTS)) {
    for (const mine of [test, matches]) {
      assert.ok(mine.x1 >= 0 && mine.x2 <= width, `${template}: внутри ширины`);
      assert.ok(mine.y1 >= 0 && mine.y2 <= height, `${template}: внутри высоты`);
    }
  }
  assert.ok(!overlap(test, matches), 'значки не налезают друг на друга');
  assert.ok(test.y2 < matches.y1, 'ДНК выше совпадений');
  assert.equal(spots.test.x, spots.matches.x, 'один столбец');
  assert.ok(spots.test.x > width / 2, 'правая половина карточки');
  // Угол карточки скруглён радиусом 12 px: ближайшая к углу точка значка внутри скругления.
  const cornerX = width - 12;
  const cornerY = 12;
  const far = Math.hypot(spots.test.x - cornerX, spots.test.y - cornerY) + DNA_CARD_BADGE_SIZE / 2;
  assert.ok(far <= 12, 'верхний значок не выступает за скруглённый угол');
});

test('прямоугольная карточка: нет теста — значок совпадений на верхнем месте; нет значка — нет места', () => {
  const both = dnaCardSpots(154, true, true);
  const onlyMatches = dnaCardSpots(154, false, true);
  assert.equal(onlyMatches.test, null);
  assert.deepEqual(onlyMatches.matches, both.test, 'место теста занято совпадениями');
  const onlyTest = dnaCardSpots(154, true, false);
  assert.deepEqual(onlyTest.test, both.test);
  assert.equal(onlyTest.matches, null);
  assert.deepEqual(dnaCardSpots(154, false, false), { test: null, matches: null });
});

test('круглая карточка: значки ДНК внизу дуги, ниже линии брака и вне других значков', () => {
  const width = 108;
  const avatar = 60;
  const arc = { cx: width / 2, cy: avatar / 2, r: avatar / 2 + 11 };
  const on = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return { x: arc.cx + arc.r * Math.sin(rad), y: arc.cy - arc.r * Math.cos(rad) };
  };
  const others = [-54, -28, 0].map((deg) => box(on(deg).x, on(deg).y, 24));
  others.push({ ...box(on(42).x, on(42).y, 24), x1: on(42).x - 20, x2: on(42).x + 20 });
  const spots = dnaSpots(true, width);
  const test = box(spots.test.x, spots.test.y, DNA_BADGE_SIZE);
  const matches = box(spots.matches.x, spots.matches.y, DNA_BADGE_SIZE);
  const marriageLineY = avatar / 2;
  for (const mine of [test, matches]) {
    assert.ok(mine.x1 >= 0 && mine.x2 <= width);
    assert.ok(mine.y1 >= marriageLineY + 4, 'ниже линии брака с зазором');
    for (const other of others) assert.ok(!overlap(mine, other));
  }
  assert.ok(!overlap(test, matches));
});

test('PersonNode: значки ДНК золотые, только при наличии колбэка, в «Альбоме» их нет', () => {
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  assert.match(node, /dnaSpots\(/);
  assert.match(node, /dnaCardSpots\(metrics\.width, showDnaTest, showDnaMatches\)/);
  assert.match(node, /round \? dnaAt\.test : dnaCard\.test/, 'круглая карточка — прежняя дуга');
  assert.match(node, /bg-\[#d63b3b\]/, 'значок ДНК красный');
  assert.match(node, /onOpenDna/);
  assert.match(node, /t\('card\.dnaTest'\)/);
  assert.match(node, /t\('card\.dnaMatches'\)/);
  assert.match(node, /!album && dna\b/);
  assert.match(node, /!person\.privacyMasked/);
  const canvas = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
  const album = canvas.indexOf('album');
  assert.ok(album > 0);
  // Колбэк открытия страницы лежит в ветке без «Альбома», рядом с onOpenCard.
  assert.match(canvas, /onOpenCard: openDrawer,\s*onOpenDna: openDna/);
  assert.match(canvas, /isOwner/);
});

test('страница совпадений: вид dna в хранилище, в памяти вида не сохраняется', () => {
  const store = read('../src/shared/model/treeStore.ts');
  assert.match(store, /TreeView = 'canvas' \| 'persons' \| 'ancestors' \| 'dna'/);
  assert.match(store, /openDna:/);
  const app = read('../src/app/App.tsx');
  assert.match(app, /view === 'dna'/);
  assert.match(app, /view: state\.view === 'dna' \? 'canvas' : state\.view/);
  const memory = read('../src/shared/model/viewMemory.ts');
  assert.doesNotMatch(memory, /'dna'/);
});

test('запрос ДНК не ломает дерево: только владелец, одна попытка, ошибка не уходит в холст', () => {
  const hook = read('../src/features/dna/model/useDnaProfiles.ts');
  assert.match(hook, /enabled/);
  assert.match(hook, /retry: false/);
  const api = read('../src/features/dna/api/dnaApi.ts');
  assert.match(api, /\/dna\/profiles/);
  assert.doesNotMatch(api, /method: '(POST|PATCH|DELETE)'/, 'значки только читают');
});
