// Генератор тестового древа и замеры скорости.
//
// Зачем: до сих пор всё гонялось на двенадцати персонах, и узкие места
// просто не проявлялись. Здесь строится древо реального размера — по
// умолчанию 2500 человек, как ожидается у активного пользователя, — и
// измеряется, сколько занимают запросы, на которых держится интерфейс.
//
// Запуск внутри контейнера:
//   docker compose exec -T api node scripts/benchmark-tree.mjs
//   docker compose exec -T api node scripts/benchmark-tree.mjs 2500 --keep
//
// Без --keep древо удаляется в конце. С --keep остаётся, чтобы открыть
// его в браузере и посмотреть, как справляется виджет.

import { getDb } from '../src/db.js';
import { readAncestry, readDescendancy } from '../src/pedigree.js';
import { readPeopleList, readRelatives } from '../src/peopleList.js';

const db = getDb();

const TARGET = Number(process.argv[2]) || 2500;
const KEEP = process.argv.includes('--keep');
const TREE_NAME = 'ЗАМЕРЫ ' + new Date().toISOString().slice(0, 16);

const SURNAMES = ['Мартенс', 'Винс', 'Зименс', 'Янцен', 'Квиринг', 'Дик',
  'Тевс', 'Реймер', 'Нейфельд', 'Фризен', 'Панкратц', 'Лёвен'];
const MALE = ['Иоганн', 'Петер', 'Якоб', 'Абрам', 'Генрих', 'Корнелиус',
  'Франц', 'Давид', 'Исаак', 'Герхард'];
const FEMALE = ['Мария', 'Анна', 'Сусанна', 'Елена', 'Катарина', 'Маргарета',
  'Юстина', 'Агата', 'Хелена', 'Тина'];

// Детерминированный генератор: повторный запуск строит то же древо,
// и замеры можно сравнивать между собой.
let seed = 20260830;
function random() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function ms(start) {
  return (Number(process.hrtime.bigint() - start) / 1e6).toFixed(1);
}

async function measure(label, fn) {
  const start = process.hrtime.bigint();
  const result = await fn();
  const took = ms(start);
  const extra = typeof result === 'number' ? ' (' + result + ')' : '';
  console.log('  ' + label.padEnd(46) + took.padStart(8) + ' мс' + extra);
  return Number(took);
}

async function main() {
  const owner = await db.query('select id from users order by created_at limit 1');
  if (!owner.rows[0]) throw new Error('в базе нет ни одного пользователя');

  const tree = await db.query(
    'insert into trees(owner_id, name, description) values($1,$2,$3) returning id',
    [owner.rows[0].id, TREE_NAME, 'создано скриптом замеров']);
  const treeId = tree.rows[0].id;
  console.log('Древо создано:', TREE_NAME);
  console.log('Цель:', TARGET, 'персон\n');

  // Триггеры closure пересчитывают таблицу на каждую вставку. При массовой
  // загрузке это измеряло бы скорость триггеров, а не работу приложения,
  // поэтому на время загрузки они отключаются, а closure строится разом.
  await db.query('alter table family_members disable trigger all');

  const buildStart = process.hrtime.bigint();

  let created = 0;
  const persons = [];

  async function addPerson(sex, surname, birthYear) {
    const p = await db.query(
      "insert into persons(tree_id, sex, living_status, privacy_status) values($1,$2,$3,'tree_members') returning id",
      [treeId, sex, birthYear > 1950 ? 'living' : 'deceased']);
    const id = p.rows[0].id;
    await db.query(
      'insert into person_names(person_id, given_name, surname, is_primary) values($1,$2,$3,true)',
      [id, sex === 'male' ? pick(MALE) : pick(FEMALE), surname]);
    await db.query(
      "insert into events(tree_id, person_id, event_type, date_original, date_from, date_precision) values($1,$2,'birth',$3,$4,'exact')",
      [treeId, id, String(birthYear), birthYear + '-06-15']);
    created++;
    persons.push({ id: id, sex: sex, surname: surname, birthYear: birthYear });
    return id;
  }

  async function addFamily(husbandId, wifeId) {
    const f = await db.query(
      "insert into families(tree_id, family_type) values($1,'partnership') returning id", [treeId]);
    await db.query(
      "insert into family_members(family_id, person_id, role) values($1,$2,'partner'),($1,$3,'partner')",
      [f.rows[0].id, husbandId, wifeId]);
    await db.query(
      "insert into relationships(tree_id, from_person_id, to_person_id, relation_type) values($1,$2,$3,'spouse')",
      [treeId, husbandId, wifeId]);
    return f.rows[0].id;
  }

  async function addChild(familyId, childId, parentIds) {
    await db.query(
      "insert into family_members(family_id, person_id, role, child_relation) values($1,$2,'child','biological')",
      [familyId, childId]);
    for (const parentId of parentIds) {
      await db.query(
        "insert into relationships(tree_id, from_person_id, to_person_id, relation_type) values($1,$2,$3,'parent')",
        [treeId, parentId, childId]);
    }
  }

  // Поколение за поколением: у каждой пары двое-четверо детей, каждый
  // ребёнок вырастает, женится и заводит своих. Так древо ветвится
  // примерно как настоящее.
  const rootSurname = SURNAMES[0];
  const rootHusband = await addPerson('male', rootSurname, 1780);
  const rootWife = await addPerson('female', pick(SURNAMES), 1783);
  let couples = [{ husband: rootHusband, wife: rootWife, surname: rootSurname, year: 1780 }];
  let rootPerson = rootHusband;

  let generation = 0;
  while (created < TARGET && couples.length && generation < 12) {
    const nextCouples = [];
    for (const couple of couples) {
      if (created >= TARGET) break;
      const familyId = await addFamily(couple.husband, couple.wife);
      const childCount = 2 + Math.floor(random() * 3);
      for (let i = 0; i < childCount && created < TARGET; i++) {
        const sex = random() < 0.5 ? 'male' : 'female';
        const birthYear = couple.year + 28 + Math.floor(random() * 8);
        const childId = await addPerson(sex, couple.surname, birthYear);
        await addChild(familyId, childId, [couple.husband, couple.wife]);

        // Примерно три четверти детей заводят свою семью.
        if (random() < 0.75 && created < TARGET) {
          const spouseSex = sex === 'male' ? 'female' : 'male';
          const spouseId = await addPerson(spouseSex, pick(SURNAMES), birthYear + 2);
          nextCouples.push({
            husband: sex === 'male' ? childId : spouseId,
            wife: sex === 'male' ? spouseId : childId,
            surname: couple.surname,
            year: birthYear
          });
        }
      }
    }
    couples = nextCouples;
    generation++;
  }

  await db.query('alter table family_members enable trigger all');
  const buildTook = ms(buildStart);

  console.log('Построено:', created, 'персон,', generation, 'поколений за', buildTook, 'мс\n');

  await db.query('update trees set root_person_id = $1 where id = $2', [rootPerson, treeId]);

  console.log('Перестройка closure:');
  const closureRows = await measure('closure_rebuild_all', async () => {
    const r = await db.query('select closure_rebuild_all() as n');
    return Number(r.rows[0].n);
  });
  void closureRows;

  const sizes = await db.query(
    `select (select count(*) from persons where tree_id=$1) as persons,
            (select count(*) from relationships where tree_id=$1) as rels,
            (select count(*) from families where tree_id=$1) as families,
            (select count(*) from person_closure where tree_id=$1) as closure`,
    [treeId]);
  const s = sizes.rows[0];
  console.log('\nОбъём: персон', s.persons, '| связей', s.rels,
    '| семей', s.families, '| строк closure', s.closure, '\n');

  // Персона в середине древа: у неё есть и предки, и потомки.
  const middle = await db.query(
    `select pc.descendant_id as id
       from person_closure pc
      where pc.tree_id = $1 and pc.depth = 4
      limit 1`, [treeId]);
  const probe = middle.rows[0] ? middle.rows[0].id : rootPerson;

  console.log('Запросы, на которых держится интерфейс:');

  await measure('/people — весь список (виджет древа)', async () => {
    const r = await db.query(
      `select p.id, n.given_name, n.surname,
              b.date_original as birth_date, d.date_original as death_date
         from persons p
         left join person_names n on n.person_id=p.id and n.is_primary=true
         left join lateral (select date_original from events
                             where person_id=p.id and event_type='birth'
                             order by id limit 1) b on true
         left join lateral (select date_original from events
                             where person_id=p.id and event_type='death'
                             order by id limit 1) d on true
        where p.tree_id=$1 and (p.privacy_status <> 'private' or $2::boolean)
        order by n.surname, n.given_name`,
      [treeId, true]);
    return r.rows.length;
  });

  await measure('/relationships — все связи (виджет древа)', async () => {
    const r = await db.query(
      `select r.* from relationships r
         join persons a on a.id = r.from_person_id
         join persons b on b.id = r.to_person_id
        where r.tree_id=$1
          and (a.privacy_status <> 'private' or $2::boolean)
          and (b.privacy_status <> 'private' or $2::boolean)
        order by r.created_at`,
      [treeId, true]);
    return r.rows.length;
  });

  await measure('ancestry, 4 поколения', async () => {
    const r = await readAncestry(db, treeId, probe, 4, { isOwner: true });
    return r ? r.persons.length : 0;
  });

  await measure('ancestry, 9 поколений (максимум)', async () => {
    const r = await readAncestry(db, treeId, probe, 9, { isOwner: true });
    return r ? r.persons.length : 0;
  });

  await measure('descendancy, 4 поколения с супругами', async () => {
    const r = await readDescendancy(db, treeId, rootPerson, 4,
      { isOwner: true, spouses: true });
    return r ? r.persons.length : 0;
  });

  await measure('relatives — одно поколение вверх', async () => {
    const r = await readRelatives(db, treeId, true, probe, 'up', null);
    return r ? r.persons.length : 0;
  });

  await measure('people-list — первая страница, 25 записей', async () => {
    const r = await readPeopleList(db, treeId, true, { count: 25, offset: 0, sort: 'surname' });
    return r.people.length;
  });

  await measure('people-list — нечёткий поиск по фамилии', async () => {
    const r = await readPeopleList(db, treeId, true,
      { count: 25, offset: 0, surname: 'Мартенз' });
    return r.total;
  });

  await measure('people-list — страница в середине (offset 1000)', async () => {
    const r = await readPeopleList(db, treeId, true,
      { count: 25, offset: 1000, sort: 'birth' });
    return r.people.length;
  });

  console.log('\nВсё, что выше 200 мс, пользователь замечает как задержку.');

  if (KEEP) {
    console.log('\nДрево оставлено для проверки в браузере:', TREE_NAME);
    console.log('Удалить потом:');
    console.log("  delete from trees where name = '" + TREE_NAME + "';");
  } else {
    await db.query('delete from trees where id = $1', [treeId]);
    console.log('\nДрево удалено.');
  }

  await db.end();
}

main().catch(async error => {
  console.error('Ошибка:', error.message);
  try { await db.query('alter table family_members enable trigger all'); } catch (e) { void e; }
  try { await db.end(); } catch (e) { void e; }
  process.exit(1);
});
