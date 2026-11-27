// Восходящая (ancestry) и нисходящая (descendancy) родословная.
//
// Схема повторяет подход FamilySearch: два отдельных запроса вместо одного
// универсального среза, жёсткий потолок глубины, плоский ответ из списка
// персон и списка связей, и позиция каждого человека в графе, посчитанная
// на сервере — клиент не вычисляет, кто где стоит.
//
// Нумерация: Ahnentafel для предков (корень 1, отец 2n, мать 2n+1),
// д'Абовиль для потомков (корень «1», дети «1.1», «1.2», …), супруги
// получают суффикс -S к номеру своего партнёра.

import { visibilityCondition, isLiving, maskPerson, maskCouple, pickFields } from './privacy.js';

// Связи только между теми, кого этот пользователь видит, а у пар со
// скрытым (живым) человеком — без даты и места свадьбы (решение владельца
// 02.10). Иначе ответ выдал бы id скрытых людей и даты свадеб живых.
function visibleRelationships(relationships, list) {
  const visible = new Set(list.map(p => p.id));
  const masked = new Set(list.filter(p => p.privacyMasked).map(p => p.id));
  return relationships
    .filter(r => visible.has(r.person1) && visible.has(r.person2))
    .map(r => (r.type === 'Couple' ? maskCouple(r, masked) : r));
}

export const MAX_GENERATIONS = 9;
export const DEFAULT_GENERATIONS = 4;
export const MAX_GRAPH_DEPTH = 4;

export function clampGraphDepth(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_GRAPH_DEPTH);
}

export function clampGenerations(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_GENERATIONS;
  return n > MAX_GENERATIONS ? MAX_GENERATIONS : n;
}

function yearOf(value) {
  const m = String(value || '').match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

// Базовый набор полей. Всё тяжёлое — места, точность дат, полные даты —
// подключается флагом personDetail, чтобы обычный ответ оставался лёгким.
// Только люди этого дерева: связь с человеком из чужого дерева не должна
// выдавать его данные (аудит 01.10.2026, п. 4).
async function loadPersons(db, treeId, ids, withDetail, isOwner, fields) {
  if (!ids.length) return new Map();

  const { rows } = await db.query(
    `select p.id, p.sex, p.living_status, p.avatar_document_id,
            n.given_name, n.surname, n.patronymic, n.maiden_name,
            b.date_original as birth_date, b.date_precision as birth_date_precision,
            b.description as birth_place,
            d.date_original as death_date, d.description as death_place
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join lateral (
            select date_original, date_precision, description
              from events
             where person_id = p.id and event_type = 'birth'
             order by id limit 1
       ) b on true
       left join lateral (
            select date_original, description
              from events
             where person_id = p.id and event_type = 'death'
             order by id limit 1
       ) d on true
      where p.id = any($1::uuid[]) and p.tree_id = $3 and p.deleted_at is null and ` + visibilityCondition('p', 2),
    [ids, !!isOwner, treeId]
  );

  const counts = await db.query(
    `select c.id,
            (select count(*) from parent_edges e where e.child_id = c.id) as parents_count,
            (select count(*) from parent_edges e where e.parent_id = c.id) as children_count
       from unnest($1::uuid[]) as c(id)`,
    [ids]
  );
  const countMap = new Map();
  counts.rows.forEach(r => countMap.set(r.id, {
    parentsCount: Number(r.parents_count),
    childrenCount: Number(r.children_count)
  }));

  const out = new Map();
  rows.forEach(r => {
    const c = countMap.get(r.id) || { parentsCount: 0, childrenCount: 0 };
    const person = {
      id: r.id,
      sex: r.sex,
      givenName: r.given_name,
      surname: r.surname,
      patronymic: r.patronymic,
      maidenName: r.maiden_name,
      birthYear: yearOf(r.birth_date),
      deathYear: yearOf(r.death_date),
      living: isLiving(r),
      avatarDocumentId: r.avatar_document_id,
      parentsCount: c.parentsCount,
      childrenCount: c.childrenCount
    };
    if (withDetail) {
      person.detail = {
        birthDate: r.birth_date,
        birthDatePrecision: r.birth_date_precision,
        birthPlace: r.birth_place,
        deathDate: r.death_date,
        deathPlace: r.death_place
      };
    }
    out.set(r.id, pickFields(maskPerson(person, isOwner), fields));
  });
  return out;
}

// Супружеские связи внутри набора. В closure их нет — она хранит только
// кровное происхождение, поэтому берутся отдельно из relationships.
async function loadCouples(db, treeId, ids) {
  if (!ids.length) return [];
  const { rows } = await db.query(
    `select from_person_id, to_person_id, marriage_date, marriage_place, status
       from relationships
      where tree_id = $1
        and deleted_at is null
        and lower(relation_type) = 'spouse'
        and from_person_id = any($2::uuid[])
        and to_person_id = any($2::uuid[])`,
    [treeId, ids]
  );
  return rows.map(r => ({
    type: 'Couple',
    person1: r.from_person_id,
    person2: r.to_person_id,
    marriageDate: r.marriage_date,
    marriagePlace: r.marriage_place,
    status: r.status
  }));
}

// ---------------------------------------------------------------------
// Восходящая родословная. Только прямые предки: боковые линии не входят,
// как и в ancestry-запросе FamilySearch.
// ---------------------------------------------------------------------
export async function readAncestry(db, treeId, personId, generations, options) {
  const opts = options || {};
  const depth = clampGenerations(generations);

  // Слот родителя вычисляется отдельным запросом: оконные функции внутри
  // рекурсивной части CTE недопустимы. Отец получает слот 0, мать 1;
  // при неизвестном поле порядок задаётся идентификатором, чтобы результат
  // не менялся от запроса к запросу.
  const { rows } = await db.query(
    `with recursive parent_slot as (
        select e.child_id, e.parent_id,
               (row_number() over (
                  partition by e.child_id
                  order by (pp.sex = 'male') desc, (pp.sex = 'female'), pp.id
               ) - 1) as slot
          from parent_edges e
          join persons pp on pp.id = e.parent_id and pp.deleted_at is null
         where e.tree_id = $1
     ),
     up as (
        select p.id, 1::bigint as ahnen, 0 as gen
          from persons p
         where p.id = $2 and p.tree_id = $1 and p.deleted_at is null
        union all
        select ps.parent_id,
               up.ahnen * 2 + least(ps.slot, 1),
               up.gen + 1
          from up
          join parent_slot ps on ps.child_id = up.id
         where up.gen < $3
     )
     select id, min(ahnen) as ahnen, min(gen) as gen
       from up
      group by id`,
    [treeId, personId, depth]
  );

  if (!rows.length) return null;

  const ids = rows.map(r => r.id);
  const persons = await loadPersons(db, treeId, ids, !!opts.personDetail, !!opts.isOwner, opts.fields);

  const list = [];
  rows.forEach(r => {
    const p = persons.get(r.id);
    if (!p) return;
    p.display = { ascendancyNumber: String(r.ahnen), generation: Number(r.gen) };
    list.push(p);
  });
  list.sort((a, b) =>
    Number(a.display.ascendancyNumber) - Number(b.display.ascendancyNumber));

  const edges = await db.query(
    `select e.parent_id, e.child_id
       from parent_edges e
      where e.tree_id = $1
        and e.parent_id = any($2::uuid[])
        and e.child_id = any($2::uuid[])`,
    [treeId, ids]
  );

  const relationships = edges.rows.map(r => ({
    type: 'ParentChild',
    person1: r.parent_id,
    person2: r.child_id
  }));

  if (opts.spouses) {
    const couples = await loadCouples(db, treeId, ids);
    couples.forEach(c => relationships.push(c));
  }

  return {
    root: personId,
    generations: depth,
    persons: list,
    relationships: visibleRelationships(relationships, list)
  };
}

// ---------------------------------------------------------------------
// Нисходящая родословная. Супруги подключаются параметром и получают
// суффикс -S к номеру партнёра.
// ---------------------------------------------------------------------
export async function readDescendancy(db, treeId, personId, generations, options) {
  const opts = options || {};
  const depth = clampGenerations(generations);

  const { rows } = await db.query(
    `with recursive child_slot as (
        select e.parent_id, e.child_id,
               row_number() over (
                 partition by e.parent_id
                 order by bb.date_from nulls last, bb.date_original nulls last, cc.id
               ) as slot
          from parent_edges e
          join persons cc on cc.id = e.child_id and cc.deleted_at is null
          left join lateral (
               select date_from, date_original
                 from events
                where person_id = e.child_id and event_type = 'birth'
                order by id limit 1
          ) bb on true
         where e.tree_id = $1
     ),
     down as (
        select p.id, '1'::text as dabo, 0 as gen
          from persons p
         where p.id = $2 and p.tree_id = $1 and p.deleted_at is null
        union all
        select cs.child_id,
               down.dabo || '.' || cs.slot::text,
               down.gen + 1
          from down
          join child_slot cs on cs.parent_id = down.id
         where down.gen < $3
     )
     select id, min(dabo) as dabo, min(gen) as gen
       from down
      group by id`,
    [treeId, personId, depth]
  );

  if (!rows.length) return null;

  const bloodIds = rows.map(r => r.id);
  const numberOf = new Map();
  const genOf = new Map();
  rows.forEach(r => { numberOf.set(r.id, r.dabo); genOf.set(r.id, Number(r.gen)); });

  let allIds = bloodIds.slice();
  let couples = [];

  if (opts.spouses) {
    const sp = await db.query(
      `select from_person_id, to_person_id
         from relationships
        where tree_id = $1
          and deleted_at is null
          and lower(relation_type) = 'spouse'
          and (from_person_id = any($2::uuid[]) or to_person_id = any($2::uuid[]))`,
      [treeId, bloodIds]
    );
    const bloodSet = new Set(bloodIds);
    sp.rows.forEach(r => {
      const inside = bloodSet.has(r.from_person_id) ? r.from_person_id : r.to_person_id;
      const outside = bloodSet.has(r.from_person_id) ? r.to_person_id : r.from_person_id;
      if (bloodSet.has(outside)) return;
      if (allIds.indexOf(outside) === -1) allIds.push(outside);
      if (!numberOf.has(outside)) {
        numberOf.set(outside, numberOf.get(inside) + '-S');
        genOf.set(outside, genOf.get(inside));
      }
    });
    couples = await loadCouples(db, treeId, allIds);
  }

  const persons = await loadPersons(db, treeId, allIds, !!opts.personDetail, !!opts.isOwner, opts.fields);

  const list = [];
  allIds.forEach(id => {
    const p = persons.get(id);
    if (!p) return;
    p.display = {
      descendancyNumber: numberOf.get(id),
      generation: genOf.get(id)
    };
    list.push(p);
  });
  list.sort((a, b) =>
    String(a.display.descendancyNumber).localeCompare(String(b.display.descendancyNumber),
      undefined, { numeric: true }));

  const edges = await db.query(
    `select e.parent_id, e.child_id
       from parent_edges e
      where e.tree_id = $1
        and e.parent_id = any($2::uuid[])
        and e.child_id = any($2::uuid[])`,
    [treeId, allIds]
  );

  const relationships = edges.rows.map(r => ({
    type: 'ParentChild',
    person1: r.parent_id,
    person2: r.child_id
  }));
  couples.forEach(c => relationships.push(c));

  return {
    root: personId,
    generations: depth,
    persons: list,
    relationships: visibleRelationships(relationships, list)
  };
}

export async function readGraph(db, treeId, personId, generations, options = {}) {
  const depth = clampGraphDepth(generations);
  const ancestry = await readAncestry(db, treeId, personId, depth, {
    ...options,
    spouses: true
  });
  const descendancy = await readDescendancy(db, treeId, personId, depth, {
    ...options,
    spouses: true
  });

  const persons = new Map();
  const relationships = new Map();

  for (const item of [...(ancestry?.persons || []), ...(descendancy?.persons || [])]) {
    persons.set(item.id, item);
  }
  for (const item of [...(ancestry?.relationships || []), ...(descendancy?.relationships || [])]) {
    const key = item.type === 'Couple'
      ? `couple:${[item.person1, item.person2].sort().join(':')}`
      : `parent:${item.person1}:${item.person2}`;
    relationships.set(key, item);
  }

  if (!persons.has(personId)) return null;
  return {
    focus: personId,
    depth,
    persons: [...persons.values()],
    relationships: [...relationships.values()]
  };
}
