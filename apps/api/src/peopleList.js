// Список персон древа: пагинация, поиск, фильтры.
//
// Схема параметров повторяет подход FamilySearch: пространство q. — поиск,
// по умолчанию нечёткий; пространство f. — фильтры строгого совпадения;
// count и offset пространства имён не требуют. В ответе кроме страницы
// отдаются ссылки на первую, предыдущую и следующую — клиенту не нужно
// считать номера страниц самому.
//
// Строка списка несёт имена родителей и супруга: без них человека не
// опознать среди однофамильцев, а таких в меннонитских родах много.

import {
  visibilityCondition, isLiving, maskPerson, maskCouple, notLivingSql, pickFields,
  PRIVACY_PRIVATE, PRIVATE_NAME_LABEL
} from './privacy.js';

// Имя родственника в строке списка. Чужому живой родственник показывается
// как «<Private> Фамилия», скрытый (private) не показывается вовсе —
// иначе список выдал бы то, что маскирует сама строка этого родственника
// (решение владельца 02.10). Параметр $2 — владелец ли текущий пользователь.
function relativeNameSql(nameAlias, personAlias) {
  return "case when $2::boolean or " + notLivingSql(personAlias) +
    " then trim(coalesce(" + nameAlias + ".given_name,'') || ' ' || coalesce(" + nameAlias + ".surname,''))" +
    " else trim('" + PRIVATE_NAME_LABEL + " ' || coalesce(" + nameAlias + ".surname,'')) end";
}
function relativeVisibleSql(personAlias) {
  return "($2::boolean or " + personAlias + ".privacy_status <> '" + PRIVACY_PRIVATE + "')";
}

export const MAX_COUNT = 100;
export const DEFAULT_COUNT = 25;

// Сортировка только по белому списку: имя колонки приходит от клиента,
// и подстановка произвольной строки в SQL была бы дырой для инъекции.
const SORT_COLUMNS = {
  surname: 'n.surname',
  givenName: 'n.given_name',
  birth: 'b.date_from',
  created: 'p.created_at'
};

export function clampCount(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_COUNT;
  return n > MAX_COUNT ? MAX_COUNT : n;
}

export function clampOffset(value) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function yearOf(value) {
  const m = String(value || '').match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

/**
 * @param db          пул или клиент транзакции
 * @param treeId      идентификатор древа
 * @param isOwner     владелец ли текущий пользователь
 * @param query       разобранные параметры запроса
 */
export async function readPeopleList(db, treeId, isOwner, query) {
  const params = [treeId, isOwner];
  const where = ['p.tree_id = $1', 'p.deleted_at is null', visibilityCondition('p', 2)];
  // Поиск по имени, фильтры по году рождения и полу не должны работать по
  // скрытым полям живых: иначе чужой подбором выяснил бы имя, год или пол
  // (решение владельца 02.10). Фамилия у живого видна — по ней искать можно.
  const onlyNotLivingForStranger = isOwner ? null : notLivingSql('p');

  const addParam = value => {
    params.push(value);
    return '$' + params.length;
  };

  // --- q. : поиск, по умолчанию нечёткий -----------------------------
  if (query.surname) {
    const ph = addParam(query.surname);
    if (query.surnameExact) {
      where.push('lower(n.surname) = lower(' + ph + ')');
    } else {
      // Прямое совпадение по началу строки плюс триграммная близость:
      // так Martens находится по запросу Maertens и наоборот.
      where.push('(n.surname ilike ' + ph + " || '%' or n.surname % " + ph +
                 ' or n.maiden_name ilike ' + ph + " || '%')");
    }
  }

  if (query.givenName) {
    if (onlyNotLivingForStranger) where.push(onlyNotLivingForStranger);
    const ph = addParam(query.givenName);
    if (query.givenNameExact) {
      where.push('lower(n.given_name) = lower(' + ph + ')');
    } else {
      where.push('(n.given_name ilike ' + ph + " || '%' or n.given_name % " + ph + ')');
    }
  }

  if (onlyNotLivingForStranger && (query.birthFrom != null || query.birthTo != null || query.sex)) {
    where.push(onlyNotLivingForStranger);
  }
  if (query.birthFrom !== null && query.birthFrom !== undefined) {
    // Год «0000» (его сохраняет parseDate как date_original при пустом date_from) — это «года нет».
    where.push('coalesce(b.date_from, ' +
      "to_date(nullif(substring(b.date_original from '\\d{4}'), '0000'), 'YYYY')) >= " +
      'make_date(' + addParam(query.birthFrom) + '::int, 1, 1)');
  }
  if (query.birthTo !== null && query.birthTo !== undefined) {
    where.push('coalesce(b.date_from, ' +
      "to_date(nullif(substring(b.date_original from '\\d{4}'), '0000'), 'YYYY')) <= " +
      'make_date(' + addParam(query.birthTo) + '::int, 12, 31)');
  }

  // --- f. : фильтры строгого совпадения ------------------------------
  if (query.sex) where.push('p.sex = ' + addParam(query.sex));
  if (query.livingStatus) where.push('p.living_status = ' + addParam(query.livingStatus));

  const whereSql = where.join(' and ');

  const fromSql =
    `from persons p
     left join person_names n on n.person_id = p.id and n.is_primary = true
     left join lateral (
        select date_original, date_from, description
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
     where ` + whereSql;

  const totalRes = await db.query('select count(*)::int as total ' + fromSql, params);
  const total = totalRes.rows[0] ? totalRes.rows[0].total : 0;

  let sortCol = SORT_COLUMNS[query.sort] || SORT_COLUMNS.surname;
  // Порядок по имени или дате рождения выдал бы скрытое у живых — для
  // чужого они уходят в конец списка, как люди без этих данных.
  if (!isOwner && (sortCol === SORT_COLUMNS.givenName || sortCol === SORT_COLUMNS.birth)) {
    sortCol = '(case when ' + notLivingSql('p') + ' then ' + sortCol + ' end)';
  }
  const direction = query.order === 'desc' ? 'desc' : 'asc';

  const countPh = addParam(query.count);
  const offsetPh = addParam(query.offset);

  const { rows } = await db.query(
    `select p.id, p.sex, p.living_status, p.avatar_document_id,
            n.given_name, n.surname, n.patronymic, n.maiden_name,
            b.date_original as birth_date, b.description as birth_place,
            d.date_original as death_date, d.description as death_place,
            (select count(*) from parent_edges e where e.child_id = p.id) as parents_count,
            (select count(*) from parent_edges e where e.parent_id = p.id) as children_count,
            (select string_agg(` + relativeNameSql('pn', 'pp') + `, ', ')
               from parent_edges e
               join persons pp on pp.id = e.parent_id and pp.deleted_at is null
               join person_names pn on pn.person_id = e.parent_id and pn.is_primary = true
              where e.child_id = p.id and ` + relativeVisibleSql('pp') + `) as parent_names,
            (select string_agg(` + relativeNameSql('sn', 'sp') + `, ', ')
               from relationships r
               join persons sp on sp.id =
                    case when r.from_person_id = p.id then r.to_person_id else r.from_person_id end
                and sp.deleted_at is null
               join person_names sn on sn.person_id = sp.id
                and sn.is_primary = true
              where r.tree_id = p.tree_id
                and r.deleted_at is null
                and lower(r.relation_type) = 'spouse'
                and (r.from_person_id = p.id or r.to_person_id = p.id)
                and ` + relativeVisibleSql('sp') + `) as spouse_names
     ` + fromSql + `
      order by ` + sortCol + ' ' + direction + ` nulls last, p.id
      limit ` + countPh + ' offset ' + offsetPh,
    params
  );

  const people = rows.map(r => {
    const person = {
      id: r.id,
      sex: r.sex,
      givenName: r.given_name,
      surname: r.surname,
      patronymic: r.patronymic,
      maidenName: r.maiden_name,
      birthYear: yearOf(r.birth_date),
      deathYear: yearOf(r.death_date),
      birthPlace: r.birth_place,
      deathPlace: r.death_place,
      living: isLiving(r),
      avatarDocumentId: r.avatar_document_id,
      parentsCount: Number(r.parents_count),
      childrenCount: Number(r.children_count),
      parentNames: r.parent_names,
      spouseNames: r.spouse_names
    };
    return pickFields(maskPerson(person, isOwner), query.fields);
  });

  return { people: people, total: total };
}

// Ссылки на первую, предыдущую и следующую страницы. Клиент идёт по ним,
// а не вычисляет смещения сам.
export function buildPageLinks(basePath, rawQuery, count, offset, total) {
  const make = newOffset => {
    const parts = [];
    Object.keys(rawQuery).forEach(key => {
      if (key === 'count' || key === 'offset') return;
      const value = rawQuery[key];
      if (value === undefined || value === null || value === '') return;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    });
    parts.push('count=' + count);
    parts.push('offset=' + newOffset);
    return basePath + '?' + parts.join('&');
  };

  const links = { first: make(0) };
  if (offset > 0) links.prev = make(Math.max(0, offset - count));
  if (offset + count < total) links.next = make(offset + count);
  return links;
}

// ---------------------------------------------------------------------
// Догрузка одного поколения: родители либо дети вместе с супругами.
// ---------------------------------------------------------------------
export async function readRelatives(db, treeId, isOwner, personId, direction, fields) {
  const anchor = await db.query(
    'select id from persons where id = $1 and tree_id = $2 and deleted_at is null',
    [personId, treeId]
  );
  if (!anchor.rows[0]) return null;

  const edgeSql = direction === 'up'
    ? 'select e.parent_id as id from parent_edges e where e.tree_id = $1 and e.child_id = $2'
    : 'select e.child_id as id from parent_edges e where e.tree_id = $1 and e.parent_id = $2';

  const bloodRes = await db.query(edgeSql, [treeId, personId]);
  const bloodIds = bloodRes.rows.map(r => r.id);
  if (!bloodIds.length) return { persons: [], relationships: [] };

  const spouseRes = await db.query(
    `select from_person_id, to_person_id, marriage_date, marriage_place, status
       from relationships
      where tree_id = $1
        and deleted_at is null
        and lower(relation_type) = 'spouse'
        and (from_person_id = any($2::uuid[]) or to_person_id = any($2::uuid[]))`,
    [treeId, bloodIds]
  );

  const allIds = bloodIds.slice();
  spouseRes.rows.forEach(r => {
    [r.from_person_id, r.to_person_id].forEach(id => {
      if (allIds.indexOf(id) === -1) allIds.push(id);
    });
  });

  const { rows } = await db.query(
    `select p.id, p.sex, p.living_status, p.avatar_document_id,
            n.given_name, n.surname, n.patronymic, n.maiden_name,
            b.date_original as birth_date, d.date_original as death_date,
            (select count(*) from parent_edges e where e.child_id = p.id) as parents_count,
            (select count(*) from parent_edges e where e.parent_id = p.id) as children_count
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join lateral (
            select date_original from events
             where person_id = p.id and event_type = 'birth' order by id limit 1
       ) b on true
       left join lateral (
            select date_original from events
             where person_id = p.id and event_type = 'death' order by id limit 1
       ) d on true
      where p.id = any($1::uuid[]) and p.tree_id = $2 and p.deleted_at is null and ` +
      visibilityCondition('p', 3),
    [allIds, treeId, isOwner]
  );

  const persons = rows.map(r => {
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
      parentsCount: Number(r.parents_count),
      childrenCount: Number(r.children_count)
    };
    return pickFields(maskPerson(person, isOwner), fields);
  });

  const visible = new Set(persons.map(p => p.id));
  const masked = new Set(persons.filter(p => p.privacyMasked).map(p => p.id));

  const relationships = [];
  bloodIds.forEach(id => {
    if (!visible.has(id)) return;
    relationships.push(direction === 'up'
      ? { type: 'ParentChild', person1: id, person2: personId }
      : { type: 'ParentChild', person1: personId, person2: id });
  });
  spouseRes.rows.forEach(r => {
    if (!visible.has(r.from_person_id) || !visible.has(r.to_person_id)) return;
    relationships.push(maskCouple({
      type: 'Couple',
      person1: r.from_person_id,
      person2: r.to_person_id,
      marriageDate: r.marriage_date,
      marriagePlace: r.marriage_place,
      status: r.status
    }, masked));
  });

  return { persons: persons, relationships: relationships };
}
