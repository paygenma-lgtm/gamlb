-- 017_soft_delete.sql
-- Мягкое удаление персон и связей.
--
-- Зачем. До сих пор DELETE /trees/:id/people/:id стирал строку persons,
-- а каскад внешних ключей уносил имена, события, связи, членство в семьях
-- и closure. Ошибочное нажатие «удалить» было безвозвратным. Теперь у
-- persons и relationships есть колонка deleted_at: удаление ставит метку
-- времени, все выборки берут только строки с deleted_at is null, строка
-- и её связи физически остаются. Восстановление из интерфейса — задача 1.2.
--
-- Что делает:
--   1. Колонка deleted_at timestamptz (null = живая строка) у persons
--      и relationships.
--   2. Ограничение unique(tree_id, from_person_id, to_person_id, relation_type)
--      на relationships заменяется частичным уникальным индексом с условием
--      deleted_at is null. Иначе удалённая связь не давала бы создать такую
--      же заново. Имя ограничения в базе усечено Postgres'ом до 63 символов,
--      поэтому оно ищется по каталогу, а не пишется явно.
--   3. Материализованное представление search_index пересоздаётся с фильтром
--      p.deleted_at is null — иначе удалённые оставались бы в поиске.
--      Текст представления и семь индексов повторяют миграцию 002 дословно,
--      добавлена только строка where.
--
-- Данные не меняются: у всех существующих строк deleted_at = null.
-- Представление наполняется заново при создании; на время миграции поиск
-- недоступен (доли секунды на нынешнем объёме).
--
-- Откат:
--   drop index relationships_active_uniq;
--   alter table relationships add constraint relationships_tree_from_to_type_key
--     unique (tree_id, from_person_id, to_person_id, relation_type);
--   alter table relationships drop column deleted_at;
--   alter table persons drop column deleted_at;
--   пересоздать search_index по тексту миграции 002.

alter table persons add column if not exists deleted_at timestamptz;
alter table relationships add column if not exists deleted_at timestamptz;

do $$
declare con text;
begin
  for con in
    select conname from pg_constraint
     where conrelid = 'relationships'::regclass and contype = 'u'
  loop
    execute format('alter table relationships drop constraint %I', con);
  end loop;
end $$;

create unique index if not exists relationships_active_uniq
  on relationships (tree_id, from_person_id, to_person_id, relation_type)
  where deleted_at is null;

drop materialized view if exists search_index;

create materialized view search_index as
select
  p.id                                          as person_id,
  p.tree_id,
  t.owner_id,
  t.visibility,
  coalesce(n.given_name, '')                    as given_name,
  coalesce(n.surname, '')                       as surname,
  coalesce(n.maiden_name, '')                   as maiden_name,
  coalesce(n.patronymic, '')                    as patronymic,

  -- birth
  eb.date_original                              as birth_date,
  eb.date_from                                  as birth_year,
  coalesce(pb.name, eb.description, '')         as birth_place,

  -- death
  ed.date_original                              as death_date,
  ed.date_from                                  as death_year,
  coalesce(pd.name, ed.description, '')         as death_place,

  -- immigration
  ei.date_original                              as imm_date,
  coalesce(pi.name, ei.description, '')         as imm_place,

  -- tsvector for full-text search (weighted)
  (
    setweight(to_tsvector('simple', coalesce(n.given_name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(n.surname, '')),    'A') ||
    setweight(to_tsvector('simple', coalesce(n.maiden_name, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(n.patronymic, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(pb.name, eb.description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(pd.name, ed.description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(pi.name, ei.description, '')), 'C')
  )                                             as search_vector,

  p.created_at

from persons p
join trees t on t.id = p.tree_id
left join person_names n
  on n.person_id = p.id and n.is_primary = true

-- birth event
left join events eb
  on eb.person_id = p.id and eb.event_type = 'birth'
left join places pb on pb.id = eb.place_id

-- death event
left join events ed
  on ed.person_id = p.id and ed.event_type = 'death'
left join places pd on pd.id = ed.place_id

-- immigration event
left join events ei
  on ei.person_id = p.id and ei.event_type = 'immigration'
left join places pi on pi.id = ei.place_id

-- Мягко удалённые персоны в поиск не попадают (миграция 017).
where p.deleted_at is null;

-- 2. GIN index for fast tsvector lookups
create index if not exists idx_search_index_vector
  on search_index using gin(search_vector);

-- Btree indexes for filter columns
create index if not exists idx_search_index_surname
  on search_index (surname);

create index if not exists idx_search_index_birth_year
  on search_index (birth_year);

create index if not exists idx_search_index_death_year
  on search_index (death_year);

create index if not exists idx_search_index_tree_id
  on search_index (tree_id);

create index if not exists idx_search_index_owner_id
  on search_index (owner_id);

create index if not exists idx_search_index_visibility
  on search_index (visibility);
