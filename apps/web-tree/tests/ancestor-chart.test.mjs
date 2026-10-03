// Раскладка «Схемы предков»: выбранный слева, предки веером вправо.
//
// Проверяется то, что видно на образце владельца от 19.09: столбец —
// поколение, отец над матерью, ветви не наезжают, цвет по ветви второго
// поколения, кнопка «›» раскрывает дальше, цикл в данных не зацикливает.
//
// Модуль на TypeScript импортируется напрямую: node 22 снимает типы сам.
//
// Запуск: node --test apps/web-tree/tests/ancestor-chart.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { calculateAncestorLayout, ANCESTOR_METRICS, DEFAULT_ANCESTOR_DEPTH } = await import(
  '../src/features/ancestor-chart/model/ancestorLayout.ts'
);

function person(id, sex = 'unknown') {
  return {
    id,
    number: 1,
    treeId: 'tree',
    givenName: id,
    surname: '',
    fullName: id,
    sex,
    livingStatus: 'unknown',
    privacyStatus: 'private',
    avatar: { offsetX: 50, offsetY: 50, scale: 100 },
    createdAt: '2026-01-01'
  };
}

function parent(from, to, created = '2026-01-01') {
  return { id: `${from}-${to}`, treeId: 'tree', fromPersonId: from, toPersonId: to, type: 'parent', createdAt: created };
}

// Три поколения: я, родители, четверо дедов.
const people = [
  person('me', 'male'),
  person('f', 'male'),
  person('m', 'female'),
  person('ff', 'male'),
  person('fm', 'female'),
  person('mf', 'male'),
  person('mm', 'female')
];
const links = [
  parent('f', 'me'),
  parent('m', 'me'),
  parent('ff', 'f'),
  parent('fm', 'f'),
  parent('mf', 'm'),
  parent('mm', 'm')
];

const slotOf = (layout, id) => layout.slots.find((slot) => slot.person.id === id);
const { cardWidth, cardHeight, columnGap, rowGap } = ANCESTOR_METRICS;

test('поколение — это столбец, выбранный человек в нулевом', () => {
  const layout = calculateAncestorLayout(people, links, 'me');
  assert.equal(slotOf(layout, 'me').x, 0);
  assert.equal(slotOf(layout, 'f').x, cardWidth + columnGap);
  assert.equal(slotOf(layout, 'm').x, cardWidth + columnGap);
  assert.equal(slotOf(layout, 'ff').x, 2 * (cardWidth + columnGap));
  assert.equal(layout.width, 3 * cardWidth + 2 * columnGap);
});

test('отец над матерью, деды в порядке ff, fm, mf, mm сверху вниз', () => {
  const layout = calculateAncestorLayout(people, links, 'me');
  assert.ok(slotOf(layout, 'f').y < slotOf(layout, 'm').y, 'отец выше матери');
  const ys = ['ff', 'fm', 'mf', 'mm'].map((id) => slotOf(layout, id).y);
  assert.deepEqual([...ys].sort((a, b) => a - b), ys, 'деды идут сверху вниз без перестановок');
  // Четыре карточки в столбце — строго через одну строку.
  assert.equal(ys[1] - ys[0], cardHeight + rowGap);
  assert.equal(layout.height, 4 * cardHeight + 3 * rowGap);
});

test('человек стоит по центру блока своих родителей', () => {
  const layout = calculateAncestorLayout(people, links, 'me');
  const f = slotOf(layout, 'f');
  const ff = slotOf(layout, 'ff');
  const fm = slotOf(layout, 'fm');
  assert.equal(f.y, (ff.y + fm.y) / 2, 'отец между своими родителями');
  const me = slotOf(layout, 'me');
  const m = slotOf(layout, 'm');
  assert.equal(me.y, (f.y + m.y) / 2, 'выбранный между отцом и матерью');
});

test('цвет ветви — по второму поколению, глубже наследуется', () => {
  const deeper = [...people, person('fff', 'male'), person('ffff', 'female')];
  const deeperLinks = [...links, parent('fff', 'ff'), parent('ffff', 'fff')];
  const layout = calculateAncestorLayout(deeper, deeperLinks, 'me', 5);
  assert.equal(slotOf(layout, 'me').lineage, 'self');
  assert.equal(slotOf(layout, 'f').lineage, 'ff', 'отец — цвет линии своего отца');
  assert.equal(slotOf(layout, 'm').lineage, 'mf', 'мать — цвет линии своего отца');
  assert.deepEqual(
    ['ff', 'fm', 'mf', 'mm'].map((id) => slotOf(layout, id).lineage),
    ['ff', 'fm', 'mf', 'mm']
  );
  assert.equal(slotOf(layout, 'fff').lineage, 'ff');
  assert.equal(slotOf(layout, 'ffff').lineage, 'ff', 'прапрадед наследует цвет ветви');
});

test('глубина ограничивает поколения, «›» раскрывает ветвь дальше', () => {
  const deeper = [...people, person('fff', 'male')];
  const deeperLinks = [...links, parent('fff', 'ff')];

  const limited = calculateAncestorLayout(deeper, deeperLinks, 'me', 2);
  assert.equal(slotOf(limited, 'fff'), undefined, 'третье поколение скрыто');
  assert.equal(slotOf(limited, 'ff').hasHiddenParents, true, 'у деда есть скрытые предки');
  assert.equal(slotOf(limited, 'fm').hasHiddenParents, false, 'у бабки предков нет вовсе');

  const expanded = calculateAncestorLayout(deeper, deeperLinks, 'me', 2, new Set(['ff']));
  assert.ok(slotOf(expanded, 'fff'), 'раскрытая ветвь показана');
  assert.equal(slotOf(expanded, 'ff').hasHiddenParents, false);
});

test('без пола первый по связи становится отцом, второй — матерью', () => {
  const noSex = [person('me'), person('a'), person('b')];
  const layout = calculateAncestorLayout(noSex, [parent('a', 'me', '2026-01-02'), parent('b', 'me', '2026-01-01')], 'me');
  assert.ok(slotOf(layout, 'b').y < slotOf(layout, 'a').y, 'более ранняя связь — выше');
  assert.equal(layout.slots.length, 3, 'оба родителя на месте');
});

test('цикл в данных не зацикливает обход', () => {
  const cyclic = [person('me'), person('p')];
  const layout = calculateAncestorLayout(cyclic, [parent('p', 'me'), parent('me', 'p')], 'me', 10);
  assert.equal(layout.slots.length, 2);
});

test('нет выбранного или он не из этого дерева — пустая раскладка', () => {
  assert.deepEqual(calculateAncestorLayout(people, links, null), { slots: [], width: 0, height: 0 });
  assert.deepEqual(calculateAncestorLayout(people, links, 'nobody'), { slots: [], width: 0, height: 0 });
});

test('глубина по умолчанию — три поколения предков', () => {
  assert.equal(DEFAULT_ANCESTOR_DEPTH, 3);
});

test('ветку можно свернуть: предки свёрнутого скрыты, сам он остаётся с «›»', () => {
  // Решение владельца 03.10 (№11): схема предков разворачивается и
  // сворачивается, как дерево пилюлями.
  const open = calculateAncestorLayout(people, links, 'me', DEFAULT_ANCESTOR_DEPTH);
  assert.equal(slotOf(open, 'f').hasShownParents, true, 'у отца предки показаны — можно свернуть');
  assert.equal(slotOf(open, 'ff').hasShownParents, false, 'у деда предков нет — сворачивать нечего');

  const folded = calculateAncestorLayout(people, links, 'me', DEFAULT_ANCESTOR_DEPTH, new Set(), ANCESTOR_METRICS, new Set(['f']));
  assert.ok(slotOf(folded, 'f'), 'сам отец на схеме');
  assert.equal(slotOf(folded, 'ff'), undefined, 'его отец скрыт');
  assert.equal(slotOf(folded, 'fm'), undefined, 'его мать скрыта');
  assert.ok(slotOf(folded, 'mf') && slotOf(folded, 'mm'), 'ветка матери не тронута');
  assert.equal(slotOf(folded, 'f').hasHiddenParents, true, 'у свёрнутого — кнопка «›»');
  assert.equal(slotOf(folded, 'f').hasShownParents, false);
});
