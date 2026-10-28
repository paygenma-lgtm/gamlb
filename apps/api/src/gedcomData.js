// Данные дерева для exportGedcom: люди и семьи с участниками.
// Общий запрос для выгрузки GEDCOM и для tree.ged внутри ZIP-бэкапа (F09):
// прежде бэкап передавал в exportGedcom связи вместо семей, и в файле не было FAM.
export async function loadGedcomData(db, treeId) {
  const people = (
    await db.query(
      // Пол и смерть тоже выгружаются (пакет 5, 09.10): прежде в файле были
      // только имя и рождение.
      `select p.id, p.sex, n.given_name, n.surname,
              (select date_original from events where person_id=p.id and event_type='birth' order by id limit 1) as birth_date,
              (select description from events where person_id=p.id and event_type='birth' order by id limit 1) as birth_place,
              (select date_original from events where person_id=p.id and event_type='death' order by id limit 1) as death_date,
              (select description from events where person_id=p.id and event_type='death' order by id limit 1) as death_place
         from persons p
         left join person_names n on n.person_id=p.id and n.is_primary=true
        where p.tree_id=$1 and p.deleted_at is null`,
      [treeId]
    )
  ).rows;
  const families = (
    await db.query(
      `select f.id,
      array_remove(array_agg(distinct case when fm.role='partner' then fm.person_id end),null) as partners,
      array_remove(array_agg(distinct case when fm.role='child' then fm.person_id end),null) as children,
      m.date_original as marriage_date, m.description as marriage_place
    from families f
    join family_members fm on fm.family_id=f.id
    left join lateral (select date_original,description from events where family_id=f.id and event_type='marriage' order by id limit 1) m on true
    where f.tree_id=$1
    group by f.id, m.date_original, m.description`,
      [treeId]
    )
  ).rows;
  return { people, families };
}
