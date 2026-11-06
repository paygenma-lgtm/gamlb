// Значок ДНК на карточке (слова владельца 28.10.2026): один маленький серый круг с белой прямой
// двойной спиралью у человека с ДНК-тестом; красный и золотой круги и счётчик совпадений убраны,
// нажатие на значок открывает страницу совпадений человека.
//
// Проверяется чистая модель (подсчёт по человеку, слияние совпадений нескольких наборов, место
// значка на прямоугольной и круглой карточке) и подключение: значок только у владельца дерева
// и не в «Альбоме», страница совпадений не сохраняется в памяти вида.
//
// Запуск: node --test apps/web-tree/tests/dna-badges.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const { DNA_BADGE_SIZE, dnaCardSpot, dnaRoundSpot, groupDnaByPerson, mergeMatches, toProfileLite, toMatchLite } = await import(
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

test('значок один, диаметр 20 px, спираль тоньше прежней (слова владельца 29.10.2026)', () => {
  assert.equal(DNA_BADGE_SIZE, 20);
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  const icon = node.slice(node.indexOf('function DnaIcon'), node.indexOf('function Silhouette'));
  assert.match(icon, /width="13" height="13" viewBox="0 0 16 16"/);
  assert.doesNotMatch(icon, /strokeWidth="1\.5"/, 'прежняя толщина 1,5 убрана');
  for (const m of icon.matchAll(/strokeWidth="([\d.]+)"/g)) assert.ok(Number(m[1]) <= 1.3, 'линии не толще 1,3');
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

test('прямоугольная карточка: один значок внутри, в правом верхнем углу, не выступает за скруглённый угол', () => {
  const width = 154;
  const spot = dnaCardSpot(width, true);
  assert.ok(spot);
  const mine = box(spot.x, spot.y, DNA_BADGE_SIZE);
  for (const [template, height] of Object.entries(RECT_HEIGHTS)) {
    assert.ok(mine.x1 >= 0 && mine.x2 <= width, `${template}: внутри ширины`);
    assert.ok(mine.y1 >= 0 && mine.y2 <= height, `${template}: внутри высоты`);
  }
  assert.ok(spot.x > width / 2, 'правая половина карточки');
  // Угол скруглён радиусом 12 px, центр дуги — (ширина − 12; 12). Самая дальняя от центра дуги точка круга значка
  // должна быть внутри скруглённого угла: расстояние до центра дуги + радиус значка не больше 12 + расстояние от угла.
  const arcCx = width - 12;
  const arcCy = 12;
  const toArc = Math.hypot(spot.x - arcCx, spot.y - arcCy) + DNA_BADGE_SIZE / 2;
  assert.ok(toArc <= 12 + 12, 'значок вписан в угловую область карточки');
  assert.ok(spot.x + DNA_BADGE_SIZE / 2 <= width - 4 && spot.y - DNA_BADGE_SIZE / 2 >= 4, 'отступ 4 px от краёв');
});

test('прямоугольная карточка: нет теста — нет значка', () => {
  assert.equal(dnaCardSpot(154, false), null);
});

test('круглая карточка: один значок внизу слева дуги, вне фото, ниже линии брака и вне других значков', () => {
  const width = 108;
  const avatar = 60;
  const arc = { cx: width / 2, cy: avatar / 2, r: avatar / 2 + 11 };
  const on = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return { x: arc.cx + arc.r * Math.sin(rad), y: arc.cy - arc.r * Math.cos(rad) };
  };
  const others = [-54, -28, 0].map((deg) => box(on(deg).x, on(deg).y, 24));
  others.push({ ...box(on(42).x, on(42).y, 24), x1: on(42).x - 20, x2: on(42).x + 20 });
  const spot = dnaRoundSpot(width);
  const mine = box(spot.x, spot.y, DNA_BADGE_SIZE);
  const marriageLineY = avatar / 2;
  assert.ok(mine.x1 >= 0 && mine.x2 <= width, 'внутри ширины узла 108 px');
  assert.ok(mine.y1 >= marriageLineY + 4, 'ниже линии брака с зазором');
  for (const other of others) assert.ok(!overlap(mine, other), 'не налезает на другие значки');
  const distance = Math.hypot(spot.x - width / 2, spot.y - avatar / 2);
  assert.ok(distance >= avatar / 2 + DNA_BADGE_SIZE / 2, 'не залезает на фото');
  assert.ok(spot.x < width / 2, 'слева');
});

test('PersonNode: серый значок с белой спиралью, один, только при наличии теста, в «Альбоме» его нет', () => {
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  assert.match(node, /dnaRoundSpot\(metrics\.width\)/);
  assert.match(node, /dnaCardSpot\(metrics\.width, showDnaTest\)/);
  assert.match(node, /bg-\[#5d6b7b\]/, 'значок серый');
  assert.match(node, /text-white/, 'спираль белая');
  assert.doesNotMatch(node, /bg-\[#d63b3b\]/, 'красного круга нет');
  assert.doesNotMatch(node, /badgeCount|matchCountLabel|showDnaMatches|card\.dnaMatches/, 'значка совпадений со счётчиком нет');
  assert.match(node, /onOpenDna/);
  assert.match(node, /t\('card\.dnaTest'\)/);
  assert.match(node, /!album && dna\b/);
  assert.match(node, /!person\.privacyMasked/);
  assert.match(node, /showDnaTest \? 'pl-3 pr-12' : 'px-3'/, 'у человека с тестом текст сужен справа под значок');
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
  assert.match(app, /view: state\.view === 'dna' \? 'canvas' : state\.view === 'relationships' \? 'canvas' : state\.view/);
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
