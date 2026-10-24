// Поиск людей во всех деревьях для панели администратора (GET /api/admin/search).
// По D48 наружу только имя, годы, дерево и владелец; полная дата остаётся на сервере.

// Год события: 4 цифры из исходной записи даты (она главнее разобранной date_from,
// которая может устареть после правки записи); без записи — год date_from; запись
// есть, а 4 цифр в ней нет — «?»; нет события или даты — null.
export function yearOnly(found, original, yearFrom) {
  if (!found) return null;
  const text = typeof original === 'string' ? original.trim() : '';
  if (text) return text.match(/\d{4}/)?.[0] ?? '?';
  if (yearFrom == null) return null;
  return /^\d{4}$/.test(String(yearFrom)) ? String(yearFrom) : '?';
}

// Событие — самое раннее по date_from (затем по id), как в миграции 018. Человек
// с несколькими основными именами — одной строкой, с именем, по которому найден.
const eventSql = (type, alias) => `left join lateral (
       select true as found, e.date_original, to_char(e.date_from, 'YYYY') as year_from
       from events e where e.person_id = f.id and e.event_type = '${type}'
       order by e.date_from nulls last, e.id limit 1
     ) ${alias} on true`;

export async function searchTreePersons(db, like) {
  const { rows } = await db.query(
    `with found as (
       select * from (
         select distinct on (p.id) p.id, n.given_name as "givenName", n.surname,
                t.name as "treeName", u.name as "ownerName"
         from persons p
         join person_names n on n.person_id = p.id and n.is_primary = true
         join trees t on t.id = p.tree_id
         left join users u on u.id = t.owner_id
         where p.deleted_at is null and (n.given_name ilike $1 or n.surname ilike $1 or (n.given_name || ' ' || n.surname) ilike $1)
         order by p.id, n.id
       ) d order by d.surname, d."givenName", d.id limit 10
     )
     select f.id, f."givenName", f.surname, f."treeName", f."ownerName",
            b.found as "birthFound", b.date_original as "birthOriginal", b.year_from as "birthYear",
            x.found as "deathFound", x.date_original as "deathOriginal", x.year_from as "deathYear"
     from found f
     ${eventSql('birth', 'b')}
     ${eventSql('death', 'x')}
     order by f.surname, f."givenName", f.id`, [like]);
  return rows.map((r) => ({
    id: r.id,
    givenName: r.givenName,
    surname: r.surname,
    birth: yearOnly(r.birthFound, r.birthOriginal, r.birthYear),
    death: yearOnly(r.deathFound, r.deathOriginal, r.deathYear),
    treeName: r.treeName,
    ownerName: r.ownerName
  }));
}
