// Поиск людей из деревьев для панели администратора: имя, годы, дерево, владелец.
// Полная дата рождения и смерти наружу не уходит — только год из четырёх цифр или null (D48).

const YEAR = /(?<!\d)\d{4}(?!\d)/;

// Первая группа ровно из четырёх цифр; нет такой — null (интерфейс покажет «?»).
export function yearOnly(value) {
  const match = String(value ?? '').match(YEAR);
  return match ? match[0] : null;
}

// Одно основное имя на человека (в схеме нет уникальности is_primary) и одно событие
// каждого типа: по date_from, затем по id — как в миграции 018.
const SQL = `
  select p.id, n.given_name as "givenName", n.surname,
         (select e.date_original from events e where e.person_id = p.id and e.event_type = 'birth'
           order by e.date_from nulls last, e.id limit 1) as "birthRaw",
         (select e.date_original from events e where e.person_id = p.id and e.event_type = 'death'
           order by e.date_from nulls last, e.id limit 1) as "deathRaw",
         t.name as "treeName", u.name as "ownerName"
  from persons p
  join lateral (select pn.given_name, pn.surname from person_names pn
                where pn.person_id = p.id and pn.is_primary = true
                order by pn.id limit 1) n on true
  join trees t on t.id = p.tree_id
  left join users u on u.id = t.owner_id
  where p.deleted_at is null
    and (n.given_name ilike $1 or n.surname ilike $1 or (n.given_name || ' ' || n.surname) ilike $1)
  order by n.surname, n.given_name, p.id limit 10`;

export async function searchTreePersons(db, like) {
  const { rows } = await db.query(SQL, [like]);
  return rows.map(({ birthRaw, deathRaw, ...person }) => ({
    ...person,
    birth: yearOnly(birthRaw),
    death: yearOnly(deathRaw),
  }));
}
