-- 018_search_index_one_row.sql
-- Поисковый индекс: одна строка на человека и уникальный индекс (план работ, п. 1.23).
--
-- Зачем. Функция refresh_search_index() (миграция 002) обновляет
-- search_index через refresh ... concurrently, а для этого Postgres требует
-- уникальный индекс у представления. Его не было, функция падала, и индекс
-- оставался таким, каким его заполнила миграция 017: новые, изменённые и
-- удалённые люди в поиске не менялись.
--
-- Уникальный индекс по person_id нельзя просто добавить: представление
-- соединяло человека со всеми его событиями рождения, смерти и иммиграции и
-- со всеми основными именами. Второе событие рождения (его можно добавить
-- через хронологию или импорт GEDCOM) давало вторую строку, и обновление
-- снова падало бы. Теперь каждое из них берётся одно — самое раннее по дате
-- (без даты — последним), при равенстве — по id.
--
-- Что делает:
--   1. Пересоздаёт search_index: те же столбцы в том же порядке, тот же
--      фильтр p.deleted_at is null; события и имя — через lateral ... limit 1.
--   2. Уникальный индекс по person_id — с ним работает refresh concurrently.
--   3. Те же семь индексов, что в миграциях 002 и 017.
-- Функция refresh_search_index() не меняется.
--
-- Данные не меняются: search_index — вычисляемая копия таблиц persons,
-- trees, person_names, events, places; эти таблицы миграция не трогает.
-- Представление наполняется заново при создании; на время миграции поиск
-- недоступен (доли секунды на нынешнем объёме).
--
-- Откат: пересоздать search_index по тексту миграции 017 (без уникального
-- индекса — тогда refresh_search_index() снова падает).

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

-- основное имя (одно)
left join lateral (
  select pn.given_name, pn.surname, pn.maiden_name, pn.patronymic
    from person_names pn
   where pn.person_id = p.id and pn.is_primary = true
   order by pn.id
   limit 1
) n on true

-- birth event (самое раннее)
left join lateral (
  select e.date_original, e.date_from, e.description, e.place_id
    from events e
   where e.person_id = p.id and e.event_type = 'birth'
   order by e.date_from nulls last, e.id
   limit 1
) eb on true
left join places pb on pb.id = eb.place_id

-- death event (самое раннее)
left join lateral (
  select e.date_original, e.date_from, e.description, e.place_id
    from events e
   where e.person_id = p.id and e.event_type = 'death'
   order by e.date_from nulls last, e.id
   limit 1
) ed on true
left join places pd on pd.id = ed.place_id

-- immigration event (самое раннее)
left join lateral (
  select e.date_original, e.date_from, e.description, e.place_id
    from events e
   where e.person_id = p.id and e.event_type = 'immigration'
   order by e.date_from nulls last, e.id
   limit 1
) ei on true
left join places pi on pi.id = ei.place_id

-- Мягко удалённые персоны в поиск не попадают (миграция 017).
where p.deleted_at is null;

-- Уникальный индекс: без него refresh ... concurrently не работает.
create unique index if not exists idx_search_index_person_id
  on search_index (person_id);

-- GIN index for fast tsvector lookups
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
