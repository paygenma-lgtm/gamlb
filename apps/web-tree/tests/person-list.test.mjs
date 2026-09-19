// Порядок списка персон.
//
// Список — единственное место, где человек видит всё дерево целиком, поэтому
// из него не должен выпадать никто: ни человек без родителей, ни человек без
// даты рождения, ни запись внутри цикла в данных. Второе требование —
// устойчивость: одинаковый ввод даёт одинаковый порядок, иначе список будет
// перескакивать при каждой перерисовке.
//
// Модуль на TypeScript импортируется напрямую: node 22 снимает типы сам.
//
// Запуск: node --test apps/web-tree/tests/person-list.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { generationOf, sortAlphabetically, sortByKinship, orderedPeople, displayName } = await import(
  '../src/features/person-list/model/ordering.ts'
);

function person(id, { name = id, birthDate = undefined, maidenName = undefined } = {}) {
  return {
    id,
    number: 1,
    treeId: 'tree',
    givenName: name,
    surname: '',
    fullName: name,
    sex: 'unknown',
    livingStatus: 'unknown',
    privacyStatus: 'private',
    ...(birthDate ? { birthDate } : {}),
    ...(maidenName ? { maidenName } : {}),
    avatar: { offsetX: 50, offsetY: 50, scale: 100 },
    createdAt: '2026-01-01'
  };
}

function link(id, from, to, type) {
  return { id, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01' };
}

const idsOf = (list) => list.map((p) => p.id);

test('поколение считается по самому глубокому родителю', () => {
  const people = ['ded', 'otec', 'ya', 'syn'].map((id) => person(id));
  const relationships = [
    link('r1', 'ded', 'otec', 'parent'),
    link('r2', 'otec', 'ya', 'parent'),
    link('r3', 'ya', 'syn', 'parent')
  ];

  const generation = generationOf(people, relationships);
  assert.equal(generation.get('ded'), 0);
  assert.equal(generation.get('otec'), 1);
  assert.equal(generation.get('ya'), 2);
  assert.equal(generation.get('syn'), 3);
});

test('родитель без своих родителей встаёт в ряд к другому родителю', () => {
  // У отца в дереве есть дед, у матери родителей нет. Без правила «родитель
  // поднимается к своим детям» мать осталась бы в верхнем ряду, рядом с дедом,
  // хотя её ребёнок стоит двумя рядами ниже.
  const people = ['ded', 'otec', 'mat', 'ya'].map((id) => person(id));
  const relationships = [
    link('r1', 'ded', 'otec', 'parent'),
    link('r2', 'otec', 'ya', 'parent'),
    link('r3', 'mat', 'ya', 'parent')
  ];

  const generation = generationOf(people, relationships);
  assert.equal(generation.get('ded'), 0);
  assert.equal(generation.get('otec'), 1);
  assert.equal(generation.get('mat'), 1, 'мать в одном ряду с отцом');
  assert.equal(generation.get('ya'), 2);
});

test('цикл в данных не съедает людей из списка', () => {
  // Данные испорчены: человек оказался собственным предком. Список обязан
  // показать всех — это записи, внесённые людьми.
  const people = ['a', 'b', 'c'].map((id) => person(id));
  const relationships = [
    link('r1', 'a', 'b', 'parent'),
    link('r2', 'b', 'c', 'parent'),
    link('r3', 'c', 'a', 'parent')
  ];

  const generation = generationOf(people, relationships);
  assert.equal(generation.size, 3);

  const ordered = sortByKinship(people, relationships);
  assert.equal(ordered.length, 3);
  assert.deepEqual(idsOf(ordered).sort(), ['a', 'b', 'c']);
});

test('супруги стоят рядом внутри своего поколения', () => {
  const people = [
    person('ya', { birthDate: '1950' }),
    person('brat', { birthDate: '1955' }),
    person('zhena', { birthDate: '1952' })
  ];
  const relationships = [link('r1', 'ya', 'zhena', 'spouse')];

  // Жена родилась позже мужа, но раньше брата: без склейки пар она встала бы
  // между ними.
  assert.deepEqual(idsOf(sortByKinship(people, relationships)), ['ya', 'zhena', 'brat']);
});

test('супруг из другого поколения не перетаскивается наверх', () => {
  const people = ['otec', 'ya', 'zhena'].map((id) => person(id));
  const relationships = [link('r1', 'otec', 'ya', 'parent'), link('r2', 'ya', 'zhena', 'spouse')];

  const ordered = idsOf(sortByKinship(people, relationships));
  assert.equal(ordered[0], 'otec', 'отец — верхнее поколение');
  assert.deepEqual(ordered.slice(1), ['ya', 'zhena']);
});

test('человек без даты рождения идёт после тех, у кого она есть', () => {
  const people = [person('bez'), person('s', { birthDate: '1900' })];
  assert.deepEqual(idsOf(sortByKinship(people, [])), ['s', 'bez']);
});

test('алфавитный порядок не зависит от исходного', () => {
  const people = [
    person('c', { name: 'Виктор' }),
    person('a', { name: 'Анна' }),
    person('b', { name: 'Борис' })
  ];

  assert.deepEqual(idsOf(sortAlphabetically(people)), ['a', 'b', 'c']);
  assert.deepEqual(idsOf(sortAlphabetically([...people].reverse())), ['a', 'b', 'c']);
});

test('безымянный человек получает подпись, а не пустую строку', () => {
  assert.equal(displayName(person('x', { name: '' })), 'Без имени');
});

test('поиск отбирает и по имени, и по девичьей фамилии', () => {
  const people = [
    person('a', { name: 'Анна Мартенс', maidenName: 'Классен' }),
    person('b', { name: 'Борис Дюк' })
  ];

  assert.deepEqual(idsOf(orderedPeople(people, [], 'alpha', 'классен')), ['a']);
  assert.deepEqual(idsOf(orderedPeople(people, [], 'alpha', 'дюк')), ['b']);
  assert.deepEqual(idsOf(orderedPeople(people, [], 'alpha', '   ')), ['a', 'b']);
});

test('исходные массивы не изменяются', () => {
  const people = [person('b'), person('a')];
  const relationships = [link('r1', 'a', 'b', 'parent')];
  const peopleCopy = idsOf(people);
  const relationshipsCopy = relationships.map((r) => r.id);

  sortByKinship(people, relationships);
  sortAlphabetically(people);

  assert.deepEqual(idsOf(people), peopleCopy);
  assert.deepEqual(relationships.map((r) => r.id), relationshipsCopy);
});
