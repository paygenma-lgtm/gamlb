-- 021_grandma_reference.sql
-- Закрытый справочник GRanDMA: выгрузка GEDCOM целиком, для поиска и сверки.
--
-- Решение владельца (12.10.2026): весь файл, виден только администратору,
-- живые люди тоже загружаются; запись справочника удаляется мягко (deleted_at).
-- Живой — моложе 100 лет по году рождения и без записи о смерти; без года
-- рождения и смерти — «неизвестно». Метка вычисляется по этому правилу и
-- лежит отдельно (living_status, living_basis), значения записи не меняет.
--
-- Справочник общий для платформы: tree_id нет, к деревьям пользователей он не
-- привязан. Миграция только добавляет таблицы с префиксом gm_: ни одна
-- существующая таблица и запись не меняется (регламент, раздел 0).
--
-- Значения хранятся как в файле (правила, раздел 51), текстом: даты GEDCOM
-- («ABT 1804», «BET 1920 AND 1930») в дату не превращаются. Колонки
-- birth_year и living_* — единственные вычисляемые; birth_year — первый год
-- из даты рождения, нужен для поиска.
--
-- Откат (данные справочника при этом теряются — только по команде владельца):
--   drop table if exists gm_citations, gm_notes, gm_events, gm_family_children,
--     gm_families, gm_persons, gm_sources, gm_repos, gm_imports;

create table if not exists gm_imports (
  id                bigserial primary key,
  file_name         text not null,
  file_sha256       text not null,
  file_header_date  text,
  living_as_of_year integer not null,
  people            integer not null,
  families          integer not null,
  sources           integer not null,
  loaded_at         timestamptz not null default now()
);

create table if not exists gm_repos (
  repo_id text primary key,
  name    text
);

create table if not exists gm_sources (
  source_id    text primary key,
  abbreviation text,
  title        text,
  author       text,
  publication  text,
  text_excerpt text,
  note         text,
  repo_id      text
);

-- gm — номер GRanDMA («0 @I660559@ INDI» → '660559'), тот же, что в persons.grandma_number.
create table if not exists gm_persons (
  gm            text primary key check (gm <> ''),
  import_id     bigint not null references gm_imports(id),
  given_name    text,
  surname       text,
  name_suffix   text,
  sex           text check (sex is null or sex in ('male', 'female')),
  changed       text,
  birth_date    text,
  birth_place   text,
  birth_year    integer,
  death_date    text,
  death_place   text,
  living_status text not null check (living_status in ('living', 'deceased', 'unknown')),
  living_basis  text not null check (living_basis in ('death_record', 'age', 'no_birth_year')),
  deleted_at    timestamptz
);

create index if not exists gm_persons_surname_idx on gm_persons (lower(surname) text_pattern_ops) where deleted_at is null;
create index if not exists gm_persons_given_idx on gm_persons (lower(given_name) text_pattern_ops) where deleted_at is null;
create index if not exists gm_persons_birth_year_idx on gm_persons (birth_year) where deleted_at is null;

-- Ссылки husband, wife и children — номера GRanDMA без внешнего ключа: семья
-- может ссылаться на человека, которого в файле нет.
create table if not exists gm_families (
  fam        text primary key,
  import_id  bigint not null references gm_imports(id),
  husband    text,
  wife       text,
  deleted_at timestamptz
);

create index if not exists gm_families_husband_idx on gm_families (husband) where deleted_at is null;
create index if not exists gm_families_wife_idx on gm_families (wife) where deleted_at is null;

create table if not exists gm_family_children (
  fam     text not null references gm_families(fam),
  child   text not null,
  adopted boolean not null default false,
  primary key (fam, child)
);

create index if not exists gm_family_children_child_idx on gm_family_children (child);

-- Событие принадлежит человеку (gm) или семье (fam), не обоим сразу.
create table if not exists gm_events (
  id            bigserial primary key,
  gm            text references gm_persons(gm),
  fam           text references gm_families(fam),
  seq           integer not null,
  event_type    text not null,
  tag           text not null,
  date_original text,
  place         text,
  value         text,
  check ((gm is not null) <> (fam is not null))
);

create index if not exists gm_events_gm_idx on gm_events (gm, event_type) where gm is not null;
create index if not exists gm_events_fam_idx on gm_events (fam) where fam is not null;

-- kind: note, event_note (event_id задан), refn, chan или тег GEDCOM строчными без «_».
create table if not exists gm_notes (
  id       bigserial primary key,
  gm       text references gm_persons(gm),
  fam      text references gm_families(fam),
  event_id bigint references gm_events(id),
  kind     text not null,
  body     text not null
);

create index if not exists gm_notes_gm_idx on gm_notes (gm) where gm is not null;

-- scope: person, name, note, event, family — к чему относится ссылка на источник.
create table if not exists gm_citations (
  id        bigserial primary key,
  source_id text not null,
  gm        text references gm_persons(gm),
  fam       text references gm_families(fam),
  event_id  bigint references gm_events(id),
  scope     text not null,
  page      text
);

create index if not exists gm_citations_gm_idx on gm_citations (gm) where gm is not null;
