// Второй родитель и фамилия отца при добавлении сына или дочери.
//
// Замечание владельца 04.10.2026: «при втором и последующих браках
// пользователь при добавлении детей может в пустом окне выбрать отца или сам
// добавить; по мужской линии вносить в графу „фамилия“ автоматически
// фамилию отца». Решения: один брак — супруг подставлен; два и больше —
// пусто, в списке супруги по дате брака и «+ Добавить нового»; фамилия
// отца — сыну и дочери, дочери и как девичья.
//
// Запуск: node --test apps/web-tree/tests/add-child-parent.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  NEW_PARENT,
  spousesByMarriage,
  defaultSecondParent,
  secondParentRole,
  fatherSurname
} = await import('../src/features/add-person/model/childParents.ts');

const person = (id, fullName, surname, sex) => ({ id, fullName, surname, sex });

const PEOPLE = [
  person('gennadi', 'Gennadi Martens', 'Martens', 'male'),
  person('elena', 'Elena Sotnikova', 'Sotnikova', 'female'),
  person('heinrich', 'Heinrich Klassen', 'Klassen', 'male'),
  person('anna', 'Anna Wiebe', 'Wiebe', 'female'),
  person('maria', 'Maria Dyck', 'Dyck', 'female'),
  person('katharina', 'Katharina Penner', 'Penner', 'female'),
  person('kind', 'Peter Klassen', 'Klassen', 'male')
];

const spouse = (id, from, to, marriageDate) => ({ id, type: 'spouse', fromPersonId: from, toPersonId: to, marriageDate });

const RELATIONSHIPS = [
  spouse('r1', 'gennadi', 'elena', '1991'),
  // Три брака Heinrich — записаны не по порядку, у одного нет года.
  spouse('r2', 'katharina', 'heinrich', undefined),
  spouse('r3', 'heinrich', 'maria', '12.05.1925'),
  spouse('r4', 'heinrich', 'anna', '1919'),
  { id: 'r5', type: 'parent', fromPersonId: 'heinrich', toPersonId: 'kind' }
];

test('один брак — супруг подставлен вторым родителем', () => {
  const spouses = spousesByMarriage(PEOPLE, RELATIONSHIPS, 'gennadi');
  assert.deepEqual(spouses.map((p) => p.id), ['elena']);
  assert.equal(defaultSecondParent(spouses), 'elena');
});

test('несколько браков — по дате брака, без года в конце; поле пустое', () => {
  const spouses = spousesByMarriage(PEOPLE, RELATIONSHIPS, 'heinrich');
  assert.deepEqual(spouses.map((p) => p.id), ['anna', 'maria', 'katharina']);
  assert.equal(defaultSecondParent(spouses), '');
});

test('нет браков — пусто; связи родителей супругами не считаются', () => {
  const spouses = spousesByMarriage(PEOPLE, RELATIONSHIPS, 'kind');
  assert.deepEqual(spouses, []);
  assert.equal(defaultSecondParent(spouses), '');
});

test('поле второго родителя называется по полу того, у кого нажали «+»', () => {
  assert.equal(secondParentRole(PEOPLE[0]), 'mother');
  assert.equal(secondParentRole(PEOPLE[1]), 'father');
  assert.equal(secondParentRole(person('x', 'X', 'X', 'unknown')), 'parent');
  assert.equal(secondParentRole(undefined), 'parent');
});

test('фамилия отца: от отца, у которого нажали «+», или от выбранного отца', () => {
  const [gennadi, elena, heinrich, anna] = PEOPLE;
  // «+» у отца — его фамилия, кто бы ни был матерью.
  assert.equal(fatherSurname(gennadi, elena), 'Martens');
  assert.equal(fatherSurname(heinrich, undefined), 'Klassen');
  // «+» у матери — фамилия выбранного отца.
  assert.equal(fatherSurname(elena, gennadi), 'Martens');
  assert.equal(fatherSurname(anna, heinrich), 'Klassen');
  // Отца нет или не выбран — пусто, а не фамилия матери.
  assert.equal(fatherSurname(elena, undefined), '');
  assert.equal(fatherSurname(anna, person('w', 'W', 'Wiebe', 'female')), '');
});

// Решение владельца 04.10: пол почти ни у кого не указан — тогда фамилия
// того, у кого нажали «+»; выбранный вторым родителем мужчина главнее.
test('пол не указан — фамилия того, у кого нажали «+»', () => {
  const johann = person('j', 'Johann Johann Martens', 'Martens', 'unknown');
  const swetlana = person('s', 'Swetlana Baranova', 'Baranova', 'unknown');
  assert.equal(fatherSurname(johann, undefined), 'Martens');
  assert.equal(fatherSurname(johann, swetlana), 'Martens');
  assert.equal(fatherSurname(johann, person('k', 'Kornelius Klassen', 'Klassen', 'male')), 'Klassen');
  assert.equal(fatherSurname(undefined, undefined), '');
});

test('форма: в режиме «сын/дочь» — супруги, «+ Добавить нового», фамилия отца, девичья не теряется', () => {
  const modal = readFileSync(
    new URL('../src/features/add-person/ui/AddPersonModal.tsx', import.meta.url),
    'utf8'
  );
  assert.equal(NEW_PARENT, '__new__');
  assert.match(modal, /spousesByMarriage\(people, relationships, anchorId\)/);
  assert.match(modal, /<option value=\{NEW_PARENT\}>\+ Добавить нового<\/option>/);
  assert.match(modal, /secondParentId: initialSecond/);
  // Ручной ввод отмечается отдельно: dirtyFields считает поле изменённым и
  // после подстановки — тогда фамилия переставала следовать за отцом.
  assert.match(modal, /if \(!typedByHand\.current\.surname\) setValue\('surname', surname\)/);
  assert.match(modal, /isDaughter && !typedByHand\.current\.maidenName/);
  assert.match(modal, /register\('surname', \{ onChange: \(\) => \(typedByHand\.current\.surname = true\) \}\)/);
  assert.doesNotMatch(modal, /formState: \{[^}]*dirtyFields/);
  // Решения владельца 04.10 — «слишком много „не указан“»: поля связей по
  // виду родни. Сын и дочь — одно поле второго родителя; брат и сестра — без
  // полей; отец и мать — «Супруг(а)» из родителей человека; супруг — «Дети»
  // из детей человека; без «+» — все поля, как раньше.
  assert.match(modal, /const showParentFields = !definition;/);
  assert.match(modal, /const showSpouseField = !definition \|\| role === 'parent';/);
  assert.match(modal, /const showChildrenField = !definition \|\| \(role === 'spouse' && childOptions\.length > 0\);/);
  assert.match(modal, /const showLinks = childMode \|\| showParentFields \|\| showSpouseField \|\| showChildrenField;/);
  assert.match(modal, /anchorParents\.includes\(option\.id\) \|\| option\.id === spouseOfId/);
  assert.match(modal, /\{showSpouseField \? \(\s*<Field label="Супруг\(а\)"/);
  assert.match(modal, /\{showChildrenField \? \(\s*<Field label="Дети"/);
  assert.match(modal, /\) : showParentFields \? \(\s*<>\s*<Field label="Мать"/);
  assert.match(modal, /updatePerson\(treeId, personId, \{ maidenName \}\)/);
  // Пол первого родителя не указан — новым вторым предлагается мать.
  assert.match(modal, /onAddSecondParent\?\.\(personId, anchorId, secondRole === 'father' \? 'father' : 'mother'\)/);
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /onAddSecondParent=\{\(childId, parentOf, parentKind\) => openAddPerson\(childId, parentKind, parentOf\)\}/);
  assert.match(app, /spouseOfId=\{relativeSpouseId\}/);
});
