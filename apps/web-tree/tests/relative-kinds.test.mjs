// Правила кнопок «добавить родственника» вокруг карточки.
//
// Правила перенесены из виджета на главной, и разойтись они не должны:
// пользователь видит один и тот же набор кнопок в обоих местах. Отдельного
// внимания требуют две вещи — когда кнопку показывать и какие связи заводить.
// Ошибка во второй приводит к неверным данным в дереве, а не к кривой картинке.
//
// Модуль на TypeScript импортируется напрямую: node 22 снимает типы сам,
// а все импорты типов в relativeKinds.ts помечены `import type` и стираются.
//
// Запуск: node --test apps/web-tree/tests/relative-kinds.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  RELATIVE_KINDS,
  GHOST_GROUP_ORDER,
  kindByName,
  relativesOf,
  filledCount,
  isOffered,
  offeredKinds,
  defaultSexFor,
  linksForNewRelative
} = await import('../src/entities/relationship/model/relativeKinds.ts');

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

function peopleMap(entries) {
  return new Map(entries.map((p) => [p.id, p]));
}

function link(id, from, to, type) {
  return { id, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01' };
}

const kind = (name) => {
  const definition = kindByName(name);
  assert.ok(definition, `нет вида родства «${name}»`);
  return definition;
};

test('виды родства разложены по четырём сторонам карточки', () => {
  const sides = new Set(RELATIVE_KINDS.map((definition) => definition.group));
  assert.deepEqual([...sides].sort(), [...GHOST_GROUP_ORDER].sort());
  assert.equal(kind('father').group, 'top');
  assert.equal(kind('mother').group, 'top');
  assert.equal(kind('son').group, 'bottom');
  assert.equal(kind('daughter').group, 'bottom');
  assert.equal(kind('brother').group, 'left');
  assert.equal(kind('spouse').group, 'right');
});

test('родня выбирается по направлению связи, а не по её порядку', () => {
  const relationships = [
    link('r1', 'dad', 'me', 'parent'),
    link('r2', 'me', 'kid', 'parent'),
    link('r3', 'me', 'wife', 'spouse'),
    link('r4', 'sis', 'me', 'sibling')
  ];

  assert.deepEqual([...relativesOf(relationships, 'me', 'parent')], ['dad']);
  assert.deepEqual([...relativesOf(relationships, 'me', 'child')], ['kid']);
  // Супруг и брат направления не несут: связь может быть записана в любую сторону.
  assert.deepEqual([...relativesOf(relationships, 'me', 'spouse')], ['wife']);
  assert.deepEqual([...relativesOf(relationships, 'me', 'sibling')], ['sis']);
});

test('отца и мать различает пол родителя, а не тип связи', () => {
  const people = peopleMap([person('me'), person('dad', 'male'), person('mom', 'female')]);
  const relationships = [link('r1', 'dad', 'me', 'parent')];

  assert.equal(filledCount(relationships, people, 'me', kind('father')), 1);
  assert.equal(filledCount(relationships, people, 'me', kind('mother')), 0);

  // Отец уже есть — кнопку не предлагаем, мать предлагаем.
  assert.equal(isOffered(relationships, people, 'me', kind('father')), false);
  assert.equal(isOffered(relationships, people, 'me', kind('mother')), true);

  const withMother = [...relationships, link('r2', 'mom', 'me', 'parent')];
  assert.equal(isOffered(withMother, people, 'me', kind('mother')), false);
});

test('детей и братьев предлагаем всегда: их может быть сколько угодно', () => {
  const people = peopleMap([person('me'), person('son1', 'male'), person('bro', 'male')]);
  const relationships = [link('r1', 'me', 'son1', 'parent'), link('r2', 'me', 'bro', 'sibling')];

  assert.equal(isOffered(relationships, people, 'me', kind('son')), true);
  assert.equal(isOffered(relationships, people, 'me', kind('daughter')), true);
  assert.equal(isOffered(relationships, people, 'me', kind('brother')), true);
  assert.equal(isOffered(relationships, people, 'me', kind('sister')), true);
});

test('другой партнёр появляется только после первого брака', () => {
  const people = peopleMap([person('me'), person('wife', 'female')]);

  assert.equal(isOffered([], people, 'me', kind('partner2')), false);
  assert.equal(isOffered([], people, 'me', kind('spouse')), true);

  const married = [link('r1', 'me', 'wife', 'spouse')];
  assert.equal(isOffered(married, people, 'me', kind('partner2')), true);
  // Первая кнопка «супруг» при этом пропадает: брак уже заведён.
  assert.equal(isOffered(married, people, 'me', kind('spouse')), false);
});

test('у одинокого человека предлагаются все виды, кроме второго партнёра', () => {
  const people = peopleMap([person('me')]);
  const names = offeredKinds([], people, 'me').map((definition) => definition.kind);

  assert.deepEqual(names, ['father', 'mother', 'son', 'daughter', 'brother', 'sister', 'spouse']);
});

test('пол новой карточки следует из вида родства', () => {
  const me = person('me', 'male');

  assert.equal(defaultSexFor(kind('father'), me), 'male');
  assert.equal(defaultSexFor(kind('daughter'), me), 'female');
  // Супруг — противоположного пола; если пол неизвестен, форма спросит.
  assert.equal(defaultSexFor(kind('spouse'), me), 'female');
  assert.equal(defaultSexFor(kind('spouse'), person('me', 'female')), 'male');
  assert.equal(defaultSexFor(kind('spouse'), person('me')), 'unknown');
  assert.equal(defaultSexFor(kind('spouse'), undefined), 'unknown');
});

test('родитель, ребёнок и супруг — это одна связь в нужную сторону', () => {
  assert.deepEqual([...linksForNewRelative([], 'me', 'new', kind('father'))], [
    { fromPersonId: 'new', toPersonId: 'me', relationType: 'parent' }
  ]);
  assert.deepEqual([...linksForNewRelative([], 'me', 'new', kind('son'))], [
    { fromPersonId: 'me', toPersonId: 'new', relationType: 'parent' }
  ]);
  assert.deepEqual([...linksForNewRelative([], 'me', 'new', kind('spouse'))], [
    { fromPersonId: 'me', toPersonId: 'new', relationType: 'spouse' }
  ]);
});

test('брату и сестре достаются те же родители, что у выбранного человека', () => {
  const relationships = [
    link('r1', 'dad', 'me', 'parent'),
    link('r2', 'mom', 'me', 'parent'),
    // Чужие связи в расчёт попасть не должны.
    link('r3', 'granny', 'mom', 'parent'),
    link('r4', 'me', 'kid', 'parent')
  ];

  const links = [...linksForNewRelative(relationships, 'me', 'new', kind('brother'))];

  assert.deepEqual(links, [
    { fromPersonId: 'me', toPersonId: 'new', relationType: 'sibling' },
    { fromPersonId: 'dad', toPersonId: 'new', relationType: 'parent' },
    { fromPersonId: 'mom', toPersonId: 'new', relationType: 'parent' }
  ]);
});

test('брат без родителей связывается только с братом', () => {
  const links = [...linksForNewRelative([], 'me', 'new', kind('sister'))];
  assert.deepEqual(links, [{ fromPersonId: 'me', toPersonId: 'new', relationType: 'sibling' }]);
});
