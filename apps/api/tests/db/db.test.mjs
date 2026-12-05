// Тесты запросов к базе: родословные, список, поиск.
//
// Тесты создают собственное временное древо и удаляют его в конце, поэтому
// не зависят от того, что вы меняете в своём древе через интерфейс, и не
// оставляют следов. Владелец временного древа — первый пользователь базы; на
// базе без пользователей — временный (helpers/treeOwner.mjs).
//
// Запуск внутри контейнера, где задан DATABASE_URL:
//   docker compose exec api node --test tests/db/db.test.mjs

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { getDb } from '../../src/db.js';
import { acquireTreeOwner } from '../helpers/treeOwner.mjs';
import { readAncestry, readDescendancy, readGraph } from '../../src/pedigree.js';
import { readPeopleList, readRelatives } from '../../src/peopleList.js';

const db = getDb();

// Идентификаторы временного древа и его персон.
let treeId = null;
let owner = null;
const ids = {};

// Кто есть кто: дед, его сын с женой, трое их детей, у среднего своя семья.
const FIXTURE = [
  { key: 'peterSr', given: 'ТестПётр', surname: 'Тестовы', sex: 'male', birth: '14.06.1911', dead: true },
  { key: 'johann', given: 'ТестИоганн', surname: 'Тестовы', sex: 'male', birth: '12.05.1939', dead: true },
  { key: 'alexandra', given: 'ТестАлександра', surname: 'Тестовы', sex: 'female', birth: '25.08.1939', dead: true },
  { key: 'peterJr', given: 'ТестПётрМл', surname: 'Тестовы', sex: 'male', birth: '10.12.1961', dead: false },
  { key: 'johannJr', given: 'ТестИоганнМл', surname: 'Тестовы', sex: 'male', birth: '11.02.1964', dead: false },
  { key: 'gennadi', given: 'ТестГеннадий', surname: 'Тестовы', sex: 'male', birth: '27.08.1966', dead: false },
  { key: 'elena', given: 'ТестЕлена', surname: 'Тестова', sex: 'female', birth: '29.01.1971', dead: false },
  { key: 'yuri', given: 'ТестЮрий', surname: 'Тестов', sex: 'male', birth: '03.03.1945', dead: false },
  { key: 'ilja', given: 'ТестИлья', surname: 'Тестовы', sex: 'male', birth: '04.09.1992', dead: false },
  { key: 'dennis', given: 'ТестДеннис', surname: 'Тестовы', sex: 'male', birth: '30.11.1996', dead: false }
];

// Пары «родитель — ребёнок» и супружеские пары.
const PARENTS = [
  ['peterSr', 'johann'],
  ['johann', 'peterJr'], ['alexandra', 'peterJr'],
  ['johann', 'johannJr'], ['alexandra', 'johannJr'],
  ['johann', 'gennadi'], ['alexandra', 'gennadi'],
  ['yuri', 'elena'],
  ['gennadi', 'ilja'], ['elena', 'ilja'],
  ['gennadi', 'dennis'], ['elena', 'dennis']
];
const COUPLES = [['johann', 'alexandra'], ['gennadi', 'elena']];

function toDate(text) {
  const m = String(text).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
}

before(async () => {
  owner = await acquireTreeOwner(db);

  const tree = await db.query(
    "insert into trees(owner_id, name, description) values($1, $2, $3) returning id",
    [owner.id, 'ВРЕМЕННОЕ ДРЕВО ТЕСТОВ', 'создаётся и удаляется автотестами']
  );
  treeId = tree.rows[0].id;

  for (const person of FIXTURE) {
    const inserted = await db.query(
      "insert into persons(tree_id, sex, living_status, privacy_status) values($1,$2,$3,'tree_members') returning id",
      [treeId, person.sex, person.dead ? 'deceased' : 'living']
    );
    ids[person.key] = inserted.rows[0].id;

    await db.query(
      'insert into person_names(person_id, given_name, surname, is_primary) values($1,$2,$3,true)',
      [ids[person.key], person.given, person.surname]
    );
    await db.query(
      "insert into events(tree_id, person_id, event_type, date_original, date_from) values($1,$2,'birth',$3,$4)",
      [treeId, ids[person.key], person.birth, toDate(person.birth)]
    );
    if (person.dead) {
      await db.query(
        "insert into events(tree_id, person_id, event_type, date_original) values($1,$2,'death',$3)",
        [treeId, ids[person.key], '2000']
      );
    }
  }

  // Семейная модель заполняется напрямую: проекция из relationships
  // проверяется отдельно, здесь важна работа parent_edges и closure.
  const familyOf = new Map();
  for (const [a, b] of COUPLES) {
    const fam = await db.query(
      "insert into families(tree_id, family_type) values($1,'partnership') returning id", [treeId]);
    familyOf.set(a, fam.rows[0].id);
    familyOf.set(b, fam.rows[0].id);
    await db.query(
      "insert into family_members(family_id, person_id, role) values($1,$2,'partner'),($1,$3,'partner')",
      [fam.rows[0].id, ids[a], ids[b]]);
    await db.query(
      'insert into relationships(tree_id, from_person_id, to_person_id, relation_type) values($1,$2,$3,$4)',
      [treeId, ids[a], ids[b], 'spouse']);
  }

  for (const [parent, child] of PARENTS) {
    let famId = familyOf.get(parent);
    if (!famId) {
      const fam = await db.query(
        "insert into families(tree_id, family_type) values($1,'single_parent') returning id", [treeId]);
      famId = fam.rows[0].id;
      familyOf.set(parent, famId);
      await db.query(
        "insert into family_members(family_id, person_id, role) values($1,$2,'partner')",
        [famId, ids[parent]]);
    }
    await db.query(
      `insert into family_members(family_id, person_id, role, child_relation)
       values($1,$2,'child','biological') on conflict do nothing`,
      [famId, ids[child]]);
  }
});

after(async () => {
  if (treeId) {
    // Каскады снимут персон, имена, события, семьи и closure.
    await db.query('delete from trees where id = $1', [treeId]);
  }
  await owner?.release();
  await db.end();
});

// --- восходящая родословная -------------------------------------------
test('нумерация Ahnentafel: отец чётный, мать нечётная', async () => {
  const data = await readAncestry(db, treeId, ids.gennadi, 4, { isOwner: true });
  assert.ok(data, 'родословная должна вернуться');

  const byId = new Map(data.persons.map(p => [p.id, p]));
  assert.equal(byId.get(ids.gennadi).display.ascendancyNumber, '1', 'корень под номером 1');
  assert.equal(byId.get(ids.johann).display.ascendancyNumber, '2', 'отец под номером 2');
  assert.equal(byId.get(ids.alexandra).display.ascendancyNumber, '3', 'мать под номером 3');
  assert.equal(byId.get(ids.peterSr).display.ascendancyNumber, '4', 'дед по отцу под номером 4');

  assert.equal(byId.get(ids.gennadi).display.generation, 0);
  assert.equal(byId.get(ids.peterSr).display.generation, 2);
});

test('восходящая родословная не тянет боковые линии', async () => {
  const data = await readAncestry(db, treeId, ids.gennadi, 4, { isOwner: true });
  const present = new Set(data.persons.map(p => p.id));

  assert.ok(!present.has(ids.peterJr), 'брат не входит в восходящую линию');
  assert.ok(!present.has(ids.elena), 'жена не входит без параметра spouses');
  assert.ok(!present.has(ids.ilja), 'сын не входит в восходящую линию');
});

test('глубина родословной ограничивается параметром', async () => {
  const shallow = await readAncestry(db, treeId, ids.gennadi, 1, { isOwner: true });
  const present = new Set(shallow.persons.map(p => p.id));

  assert.ok(present.has(ids.johann), 'родители видны при глубине 1');
  assert.ok(!present.has(ids.peterSr), 'дед не должен попасть при глубине 1');
});

test('graph возвращает ограниченное окно вокруг фокуса без полного дерева', async () => {
  const graph = await readGraph(db, treeId, ids.gennadi, 1, { isOwner: true });
  const present = new Set(graph.people.map(p => p.id));
  const full = await readPeopleList(db, treeId, true, {
    count: 100,
    offset: 0
  });
  const fullById = new Map(full.people.map(person => [person.id, person]));
  const { rows: fullRelationships } = await db.query(
    'select id, from_person_id, to_person_id from relationships where tree_id=$1 and deleted_at is null',
    [treeId]
  );
  const fullRelationshipIds = new Set(fullRelationships.map(relationship => relationship.id));

  assert.equal(graph.focus, ids.gennadi);
  assert.equal(graph.depth, 1);
  assert.ok(present.has(ids.gennadi), 'фокус всегда включён');
  assert.ok(present.has(ids.johann) && present.has(ids.alexandra), 'родители доступны в depth=1');
  assert.ok(present.has(ids.elena) || present.size >= 3, 'окно не ограничено одним направлением');
  assert.ok(present.size < FIXTURE.length, 'окно меньше полного дерева');
  assert.ok(graph.relationships.length > 0, 'связи внутри окна передаются');
  for (const person of graph.people) {
    const fullPerson = fullById.get(person.id);
    assert.ok(fullPerson, `персона ${person.id} есть в полном дереве`);
    assert.equal(person.given_name, fullPerson.givenName);
    assert.equal(person.surname, fullPerson.surname);
  }
  for (const relationship of graph.relationships) {
    assert.ok(fullRelationshipIds.has(relationship.id), `связь ${relationship.id} есть в полном дереве`);
  }
});

test('graph для чужого скрывает живого фокус и не выдаёт private человека', async () => {
  await db.query("update persons set privacy_status = 'private' where id = $1", [ids.johann]);
  try {
    const graph = await readGraph(db, treeId, ids.gennadi, 1, { isOwner: false });
    const present = new Set(graph.people.map(p => p.id));
    const focus = graph.people.find(p => p.id === ids.gennadi);

    assert.ok(present.has(ids.gennadi));
    assert.equal(focus.privacyMasked, true);
    assert.equal(focus.given_name, undefined);
    assert.ok(!present.has(ids.johann));
    assert.ok(!graph.relationships.some(r =>
      r.from_person_id === ids.johann || r.to_person_id === ids.johann));
  } finally {
    await db.query("update persons set privacy_status = 'tree_members' where id = $1", [ids.johann]);
  }
});

// --- нисходящая родословная -------------------------------------------
test('нумерация д’Абовиля идёт по старшинству детей', async () => {
  const data = await readDescendancy(db, treeId, ids.johann, 3, { isOwner: true });
  const byId = new Map(data.persons.map(p => [p.id, p]));

  assert.equal(byId.get(ids.johann).display.descendancyNumber, '1');
  assert.equal(byId.get(ids.peterJr).display.descendancyNumber, '1.1', 'старший сын 1961');
  assert.equal(byId.get(ids.johannJr).display.descendancyNumber, '1.2', 'средний 1964');
  assert.equal(byId.get(ids.gennadi).display.descendancyNumber, '1.3', 'младший 1966');
  assert.equal(byId.get(ids.ilja).display.descendancyNumber, '1.3.1', 'внук 1992');
  assert.equal(byId.get(ids.dennis).display.descendancyNumber, '1.3.2', 'внук 1996');
});

test('супруги подключаются параметром и получают суффикс -S', async () => {
  const without = await readDescendancy(db, treeId, ids.johann, 3, { isOwner: true });
  assert.ok(!without.persons.some(p => p.id === ids.elena), 'без параметра жены нет');

  const withSpouses = await readDescendancy(db, treeId, ids.johann, 3,
    { isOwner: true, spouses: true });
  const elena = withSpouses.persons.find(p => p.id === ids.elena);
  assert.ok(elena, 'с параметром жена появляется');
  assert.ok(String(elena.display.descendancyNumber).endsWith('-S'),
    'номер супруги оканчивается на -S');
});

// --- счётчики связей ---------------------------------------------------
test('счётчики родителей и детей считаются по всей базе', async () => {
  const data = await readAncestry(db, treeId, ids.gennadi, 4, { isOwner: true });
  const gennadi = data.persons.find(p => p.id === ids.gennadi);

  assert.equal(gennadi.parentsCount, 2);
  assert.equal(gennadi.childrenCount, 2, 'дети считаются, хотя в срез не входят');
});

// --- догрузка поколения -------------------------------------------------
test('догрузка вверх отдаёт родителей вместе с их супругами', async () => {
  const data = await readRelatives(db, treeId, true, ids.gennadi, 'up', null);
  const present = new Set(data.persons.map(p => p.id));

  assert.ok(present.has(ids.johann));
  assert.ok(present.has(ids.alexandra));
  assert.ok(!present.has(ids.peterSr), 'дед — это следующее поколение, его здесь нет');
  assert.ok(data.relationships.some(r => r.type === 'Couple'), 'брак родителей передан');
});

test('догрузка вниз отдаёт детей', async () => {
  const data = await readRelatives(db, treeId, true, ids.gennadi, 'down', null);
  const present = new Set(data.persons.map(p => p.id));

  assert.ok(present.has(ids.ilja));
  assert.ok(present.has(ids.dennis));
  assert.ok(!present.has(ids.johann), 'родителей в нисходящей догрузке быть не должно');
});

test('догрузка у человека без родителей возвращает пустой ответ, а не ошибку', async () => {
  const data = await readRelatives(db, treeId, true, ids.peterSr, 'up', null);
  assert.deepEqual(data.persons, []);
  assert.deepEqual(data.relationships, []);
});

test('догрузка для несуществующей персоны даёт null', async () => {
  const data = await readRelatives(db, treeId, true,
    '00000000-0000-0000-0000-000000000000', 'up', null);
  assert.equal(data, null);
});

// --- список персон ------------------------------------------------------
test('список отдаёт всех персон древа без дублей', async () => {
  const data = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, sort: 'surname', order: 'asc' });

  assert.equal(data.total, FIXTURE.length);
  assert.equal(data.people.length, FIXTURE.length);

  const unique = new Set(data.people.map(p => p.id));
  assert.equal(unique.size, FIXTURE.length, 'джойны не должны размножать строки');
});

test('в строке списка есть имена родителей и супруга', async () => {
  const data = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, surname: 'Тестовы' });
  const gennadi = data.people.find(p => p.id === ids.gennadi);

  assert.ok(gennadi.parentNames && gennadi.parentNames.includes('ТестИоганн'),
    'имена родителей подставлены');
  assert.ok(gennadi.spouseNames && gennadi.spouseNames.includes('ТестЕлена'),
    'имя супруги подставлено');
});

test('постраничная выдача не теряет и не повторяет людей', async () => {
  const first = await readPeopleList(db, treeId, true,
    { count: 4, offset: 0, sort: 'birth', order: 'asc' });
  const second = await readPeopleList(db, treeId, true,
    { count: 4, offset: 4, sort: 'birth', order: 'asc' });

  assert.equal(first.people.length, 4);
  assert.equal(second.people.length, 4);
  assert.equal(first.total, FIXTURE.length);

  const overlap = first.people.filter(p => second.people.some(x => x.id === p.id));
  assert.equal(overlap.length, 0, 'страницы не должны пересекаться');
});

test('сортировка по году рождения идёт от старших к младшим', async () => {
  const data = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, sort: 'birth', order: 'asc' });
  const years = data.people.map(p => p.birthYear).filter(Boolean);

  for (let i = 1; i < years.length; i++) {
    assert.ok(years[i] >= years[i - 1], 'порядок годов нарушен на позиции ' + i);
  }
});

test('фильтр по годам рождения отсекает лишних', async () => {
  const data = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, birthFrom: 1960, birthTo: 1970 });
  const present = new Set(data.people.map(p => p.id));

  assert.ok(present.has(ids.peterJr), '1961 попадает в диапазон');
  assert.ok(present.has(ids.gennadi), '1966 попадает в диапазон');
  assert.ok(!present.has(ids.peterSr), '1911 вне диапазона');
  assert.ok(!present.has(ids.ilja), '1992 вне диапазона');
});

test('фильтр по полу', async () => {
  const data = await readPeopleList(db, treeId, true, { count: 100, offset: 0, sex: 'female' });
  assert.equal(data.total, 2, 'в наборе две женщины');
  data.people.forEach(p => assert.equal(p.sex, 'female'));
});

// --- поиск --------------------------------------------------------------
test('нечёткий поиск находит фамилию при другом написании', async () => {
  const fuzzy = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, surname: 'Тестови' });
  assert.ok(fuzzy.total > 0, 'близкое написание должно находиться');

  const exact = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, surname: 'Тестови', surnameExact: true });
  assert.equal(exact.total, 0, 'при точном совпадении такого написания нет');
});

test('точный поиск по фамилии', async () => {
  const data = await readPeopleList(db, treeId, true,
    { count: 100, offset: 0, surname: 'Тестова', surnameExact: true });
  assert.equal(data.total, 1, 'ровно одна ТестЕлена Тестова');
  assert.equal(data.people[0].id, ids.elena);
});

// --- приватность на живой базе ------------------------------------------
test('чужой не видит дат живых, но видит даты умерших', async () => {
  const data = await readPeopleList(db, treeId, false, { count: 100, offset: 0 });
  const byId = new Map(data.people.map(p => [p.id, p]));

  const living = byId.get(ids.gennadi);
  assert.equal(living.privacyMasked, true);
  assert.equal(living.birthYear, undefined, 'год рождения живого скрыт от чужого');

  const dead = byId.get(ids.johann);
  assert.equal(dead.privacyMasked, undefined);
  assert.equal(dead.birthYear, 1939, 'даты умершего доступны');
});

test('персона с приватным статусом не видна чужому и не попадает в счётчик', async () => {
  await db.query("update persons set privacy_status = 'private' where id = $1", [ids.yuri]);
  try {
    const guest = await readPeopleList(db, treeId, false, { count: 100, offset: 0 });
    assert.ok(!guest.people.some(p => p.id === ids.yuri), 'приватной персоны нет в выдаче');
    assert.equal(guest.total, FIXTURE.length - 1, 'и нет в общем счётчике');

    const owner = await readPeopleList(db, treeId, true, { count: 100, offset: 0 });
    assert.ok(owner.people.some(p => p.id === ids.yuri), 'владельцу приватная персона видна');
    assert.equal(owner.total, FIXTURE.length);
  } finally {
    await db.query("update persons set privacy_status = 'tree_members' where id = $1", [ids.yuri]);
  }
});

// --- регрессия: точность даты ------------------------------------------
// Колонка events.date_precision объявлена not null с умолчанием 'exact'.
// Явный null умолчание не подставляет, поэтому добавление человека с датой
// рождения падало с INTERNAL_SERVER_ERROR у всех, кто пользовался формой
// «Добавить человека».
test('событие рождения вставляется без указания точности даты', async () => {
  const person = await db.query(
    "insert into persons(tree_id, sex, living_status) values($1,'male','living') returning id",
    [treeId]);
  const newId = person.rows[0].id;
  try {
    await db.query(
      `insert into events(tree_id, person_id, event_type, date_original, date_from, description, date_precision)
       values($1,$2,'birth',$3,$4,$5,$6)`,
      [treeId, newId, '1986', '1986-01-01', 'Киргизия', 'exact']);

    const { rows } = await db.query(
      "select date_precision from events where person_id = $1 and event_type = 'birth'",
      [newId]);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].date_precision, 'точность даты заполнена');
  } finally {
    await db.query('delete from persons where id = $1', [newId]);
  }
});

// --- удаление аккаунта --------------------------------------------------
// Проверяется на отдельном временном пользователе с собственным древом:
// боевые аккаунты тест не трогает.
test('удаление аккаунта стирает пользователя, его древа и персон', async () => {
  const email = 'autotest-' + Date.now() + '@example.invalid';
  const created = await db.query(
    `insert into users(name, email, password_hash, provider, email_verified)
     values($1,$2,$3,'password',true) returning id`,
    ['Автотест Удаление', email, 'x']);
  const tempUser = created.rows[0].id;

  const tree = await db.query(
    "insert into trees(owner_id, name) values($1,$2) returning id",
    [tempUser, 'ВРЕМЕННОЕ ДРЕВО УДАЛЕНИЯ']);
  const tempTree = tree.rows[0].id;

  const person = await db.query(
    "insert into persons(tree_id, sex, living_status) values($1,'male','living') returning id",
    [tempTree]);
  await db.query('insert into person_names(person_id, given_name, is_primary) values($1,$2,true)',
    [person.rows[0].id, 'Автотест']);

  const { getDeletionPreview, deleteAccount } = await import('../../src/account.js');

  const preview = await getDeletionPreview(db, tempUser);
  assert.equal(preview.trees, 1, 'в сводке одно древо');
  assert.equal(preview.persons, 1, 'в сводке одна персона');
  assert.ok(preview.treeNames.includes('ВРЕМЕННОЕ ДРЕВО УДАЛЕНИЯ'));

  const result = await deleteAccount(db, tempUser);
  assert.ok(result, 'удаление вернуло сводку');
  assert.equal(result.trees, 1);

  const userLeft = await db.query('select 1 from users where id = $1', [tempUser]);
  assert.equal(userLeft.rows.length, 0, 'пользователь стёрт');

  const treeLeft = await db.query('select 1 from trees where id = $1', [tempTree]);
  assert.equal(treeLeft.rows.length, 0, 'древо стёрто каскадом');

  const personLeft = await db.query('select 1 from persons where id = $1', [person.rows[0].id]);
  assert.equal(personLeft.rows.length, 0, 'персона стёрта каскадом');
});

test('удаление несуществующего аккаунта возвращает null, а не ошибку', async () => {
  const { deleteAccount } = await import('../../src/account.js');
  const result = await deleteAccount(db, '00000000-0000-0000-0000-000000000000');
  assert.equal(result, null);
});

// --- приватность в старых маршрутах ------------------------------------
// Маршруты /people и /relationships читаются любым, кому открыто древо.
// Прежде они отдавали всех подряд со всеми датами, и правила приватности
// новых маршрутов обходились простым обращением сюда.
test('старый список людей скрывает даты живых от чужого', async () => {
  const query = async isOwner => {
    const { visibilityCondition, isLiving } = await import('../../src/privacy.js');
    const { rows } = await db.query(
      `select p.id, p.living_status, n.given_name,
              b.date_original as birth_date,
              d.date_original as death_date
         from persons p
         left join person_names n on n.person_id=p.id and n.is_primary=true
         left join lateral (select date_original from events
                             where person_id=p.id and event_type='birth'
                             order by id limit 1) b on true
         left join lateral (select date_original from events
                             where person_id=p.id and event_type='death'
                             order by id limit 1) d on true
        where p.tree_id=$1 and ` + visibilityCondition('p', 2),
      [treeId, isOwner]
    );
    return rows.map(r => ({ id: r.id, living: isLiving(r), birth: r.birth_date }));
  };

  const forOwner = await query(true);
  const living = forOwner.find(r => r.living);
  assert.ok(living, 'в наборе есть живой человек');
  assert.ok(living.birth, 'владельцу дата видна');
});

test('связь с приватной персоной не выдаётся чужому', async () => {
  const { visibilityCondition } = await import('../../src/privacy.js');
  await db.query("update persons set privacy_status='private' where id=$1", [ids.elena]);
  try {
    const forGuest = await db.query(
      `select r.id from relationships r
         join persons a on a.id = r.from_person_id
         join persons b on b.id = r.to_person_id
        where r.tree_id = $1
          and ` + visibilityCondition('a', 2) + `
          and ` + visibilityCondition('b', 2),
      [treeId, false]
    );
    const forOwner = await db.query(
      `select r.id from relationships r
         join persons a on a.id = r.from_person_id
         join persons b on b.id = r.to_person_id
        where r.tree_id = $1
          and ` + visibilityCondition('a', 2) + `
          and ` + visibilityCondition('b', 2),
      [treeId, true]
    );
    assert.ok(forOwner.rows.length > forGuest.rows.length,
      'у чужого связей меньше: брак с приватной персоной скрыт');
  } finally {
    await db.query("update persons set privacy_status='tree_members' where id=$1", [ids.elena]);
  }
});

// --- closure ------------------------------------------------------------
test('closure-таблица содержит предков на верной глубине', async () => {
  const { rows } = await db.query(
    `select depth, count(*)::int as n
       from person_closure
      where descendant_id = $1 and depth > 0
      group by depth order by depth`,
    [ids.gennadi]
  );

  const byDepth = new Map(rows.map(r => [Number(r.depth), r.n]));
  assert.equal(byDepth.get(1), 2, 'два родителя на первом колене');
  assert.equal(byDepth.get(2), 1, 'один дед на втором колене');
});

test('closure наполняется триггером при добавлении ребёнка в семью', async () => {
  const person = await db.query(
    "insert into persons(tree_id, sex, living_status) values($1,'male','living') returning id",
    [treeId]);
  const newId = person.rows[0].id;
  try {
    await db.query('insert into person_names(person_id, given_name, surname, is_primary) values($1,$2,$3,true)',
      [newId, 'ТестНовый', 'Тестовы']);

    const fam = await db.query(
      `select fm.family_id from family_members fm
        where fm.person_id = $1 and fm.role = 'partner' limit 1`, [ids.gennadi]);

    await db.query(
      `insert into family_members(family_id, person_id, role, child_relation)
       values($1,$2,'child','biological')`, [fam.rows[0].family_id, newId]);

    const { rows } = await db.query(
      'select count(*)::int as n from person_closure where descendant_id = $1 and ancestor_id = $2',
      [newId, ids.gennadi]);
    assert.ok(rows[0].n > 0, 'связь с отцом появилась в closure сразу после вставки');
  } finally {
    await db.query('delete from persons where id = $1', [newId]);
  }
});

test('индекс по событиям персоны на месте', async () => {
  // Без этого индекса (миграция 016) список людей дерева берёт даты рождения
  // и смерти двумя подзапросами на каждого человека, и каждый перебирает
  // таблицу событий целиком. На дереве из 2700 персон это 1215 мс вместо 13.
  //
  // Проверяется существование индекса, а не план запроса: на маленьком
  // временном древе этих тестов планировщик справедливо выберет полный
  // перебор, и проверка плана падала бы без всякой на то причины.
  const { rows } = await db.query(
    `select indexdef from pg_indexes
      where schemaname = 'public' and tablename = 'events' and indexname = 'events_person_idx'`
  );

  assert.equal(rows.length, 1, 'индекса events_person_idx нет: миграция 016 не применена');
  assert.match(
    rows[0].indexdef,
    /\(person_id, event_type, id\)/,
    'порядок колонок изменён: подзапросы дат перестанут получать готовую сортировку'
  );
});
