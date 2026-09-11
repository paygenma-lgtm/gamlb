-- 003_place_catalog.sql
-- Исторический каталог мест «История меннонитов».
--
-- Отдельный справочник. НЕ заменяет и не изменяет:
--   places        — кэш геокодера Nominatim (места событий в деревьях),
--   persons/person_names/relationships/families — данные пользовательских деревьев,
--   events        — события персон,
--   sources/citations — источники, привязанные к tree_id.
--
-- Каталог общий для всей платформы и не привязан к tree_id.
-- Чтение — любой вошедший пользователь, изменение — только администратор.
--
-- Миграция идемпотентна: повторный прогон безопасен.

-- ---------------------------------------------------------------------------
-- Выравнивание уже развёрнутой схемы.
--
-- create table if not exists не изменяет таблицу, которая уже создана более
-- ранней версией этой миграции: новые столбцы и новые наборы допустимых
-- значений сами по себе не появятся. Поэтому перед созданием таблиц схема
-- приводится к текущему виду. На чистой базе блок ничего не делает.
--
-- Порядок важен: сначала снимаются старые ограничения, потом переписываются
-- значения, и только затем ставятся новые ограничения.
-- ---------------------------------------------------------------------------
do $align$
declare t text; c text;
begin
  if to_regclass('public.place_catalog') is null then
    return;
  end if;

  alter table place_catalog      add column if not exists historical_status text not null default 'unknown';
  alter table historical_periods add column if not exists historical_status text not null default 'unknown';
  alter table historical_events  add column if not exists historical_status text not null default 'unknown';

  foreach t in array array['place_catalog','historical_periods','place_catalog_routes','historical_events'] loop
    for c in select conname from pg_constraint
             where conrelid = t::regclass and contype = 'c'
               and (pg_get_constraintdef(oid) like '%date_precision%'
                 or pg_get_constraintdef(oid) like '%historical_status%') loop
      execute format('alter table %I drop constraint %I', t, c);
    end loop;
  end loop;

  update place_catalog set date_precision =
    case when date_precision in ('exact','circa','before','after','range','unknown') then date_precision
         when year_from is not null and year_to is not null then 'range'
         when date_precision = 'about' then 'circa'
         when year_from is not null then 'exact'
         else 'unknown' end;
  update historical_periods set date_precision =
    case when date_precision in ('exact','circa','before','after','range','unknown') then date_precision
         else 'range' end;
  update place_catalog_routes set date_precision =
    case when date_precision in ('exact','circa','before','after','range','unknown') then date_precision
         when year_from is not null and year_to is not null then 'range'
         else 'circa' end;
  update historical_events set date_precision =
    case when date_precision in ('exact','circa','before','after','range','unknown') then date_precision
         when year_from is not null and year_to is not null then 'range'
         else 'exact' end;

  update place_catalog      set historical_status = 'unknown' where historical_status not in ('continuing','ended','unknown');
  update historical_periods set historical_status = 'unknown' where historical_status not in ('continuing','ended','unknown');
  update historical_events  set historical_status = 'unknown' where historical_status not in ('continuing','ended','unknown');

  foreach t in array array['place_catalog','historical_periods','place_catalog_routes','historical_events'] loop
    execute format($f$alter table %I add constraint %I check (date_precision in ('exact','circa','before','after','range','unknown'))$f$,
                   t, t || '_date_precision_chk');
    if t <> 'place_catalog_routes' then
      execute format($f$alter table %I add constraint %I check (historical_status in ('continuing','ended','unknown'))$f$,
                     t, t || '_historical_status_chk');
    end if;
  end loop;
end
$align$;

-- ---------------------------------------------------------------------------
-- Исторические периоды (рабочая навигационная периодизация сайта).
-- Границы периодов не являются абсолютными границами существования общин
-- или миграций; это навигация по разделу.
-- ---------------------------------------------------------------------------
create table if not exists historical_periods (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  sort_order       integer not null default 0,
  scope            text not null
                   check (scope in ('netherlands','prussia','imperial_russia_ukraine','soviet_russia','turkestan')),
  year_from        smallint,
  year_to          smallint,
  date_precision   text not null default 'unknown'
                   check (date_precision in ('exact','circa','before','after','range','unknown')),
  title_ru         text not null,
  title_de         text not null,
  title_en         text not null,
  subtitle_ru      text,
  subtitle_de      text,
  subtitle_en      text,
  summary_ru       text,
  summary_de       text,
  summary_en       text,
  historical_status text not null default 'unknown'
                   check (historical_status in ('continuing','ended','unknown')),
  confidence_level text not null default 'secondary'
                   check (confidence_level in ('primary','secondary','hypothesis')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_historical_periods_scope on historical_periods(scope);
create index if not exists idx_historical_periods_order on historical_periods(sort_order);

-- ---------------------------------------------------------------------------
-- Основной каталог мест. Иерархия через parent_id.
-- ---------------------------------------------------------------------------
create table if not exists place_catalog (
  id                 uuid primary key default gen_random_uuid(),
  parent_id          uuid references place_catalog(id) on delete restrict,
  slug               text not null unique,
  place_type         text not null
                     check (place_type in ('region','province','city','settlement','estate','farmstead','unknown')),
  historical_section text not null,
  catalog_status     text not null default 'active'
                     check (catalog_status in ('active','transition_target','context_only','candidate')),
  name_ru            text not null,
  name_de            text not null,
  name_en            text not null,
  modern_name        text,
  modern_country     text,
  description_ru     text,
  description_de     text,
  description_en     text,
  year_from          smallint,
  year_to            smallint,
  date_precision     text not null default 'unknown'
                     check (date_precision in ('exact','circa','before','after','range','unknown')),
  latitude           numeric,
  longitude          numeric,
  historical_status  text not null default 'unknown'
                     check (historical_status in ('continuing','ended','unknown')),
  confidence_level   text not null default 'secondary'
                     check (confidence_level in ('primary','secondary','hypothesis')),
  sort_order         integer not null default 0,
  created_by         uuid references users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_place_catalog_parent  on place_catalog(parent_id);
create index if not exists idx_place_catalog_section on place_catalog(historical_section);
create index if not exists idx_place_catalog_type    on place_catalog(place_type);
create index if not exists idx_place_catalog_status  on place_catalog(catalog_status);
create index if not exists idx_place_catalog_hstatus on place_catalog(historical_status);

-- ---------------------------------------------------------------------------
-- Варианты названий: исторические, современные, транслитерации, советские.
-- Нужны для поиска Amsterdam/Амстердам одной записью и для будущего импорта.
-- ---------------------------------------------------------------------------
create table if not exists place_catalog_names (
  id         uuid primary key default gen_random_uuid(),
  place_id   uuid not null references place_catalog(id) on delete cascade,
  lang       text not null,
  name       text not null,
  name_kind  text not null default 'variant'
             check (name_kind in ('historical','modern','variant','transliteration','soviet','kolkhoz')),
  year_from  smallint,
  year_to    smallint,
  created_at timestamptz not null default now(),
  unique (place_id, lang, name, name_kind)
);
create index if not exists idx_place_catalog_names_place on place_catalog_names(place_id);
create index if not exists idx_place_catalog_names_lower on place_catalog_names(lower(name));

-- ---------------------------------------------------------------------------
-- Конфессии. Роль разделена: основатели / община / население / присутствие.
-- Без этого «меннонитское место» ошибочно читается как весь состав жителей.
-- ---------------------------------------------------------------------------
create table if not exists place_catalog_confessions (
  id               uuid primary key default gen_random_uuid(),
  place_id         uuid not null references place_catalog(id) on delete cascade,
  confession       text not null,
  role             text not null default 'community'
                   check (role in ('founders','community','population','presence')),
  year_from        smallint,
  year_to          smallint,
  share_percent    numeric check (share_percent >= 0 and share_percent <= 100),
  head_count       integer,
  note             text,
  confidence_level text not null default 'secondary'
                   check (confidence_level in ('primary','secondary','hypothesis')),
  created_at       timestamptz not null default now()
);
create index if not exists idx_place_catalog_confessions_place on place_catalog_confessions(place_id);

-- ---------------------------------------------------------------------------
-- Маршруты и связи между местами.
-- directed   — перемещение, роли origin/waypoint/destination.
-- undirected — сеть связей, роль node. Искусственные from/to не используются.
-- ---------------------------------------------------------------------------
create table if not exists place_catalog_routes (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  directionality   text not null default 'directed'
                   check (directionality in ('directed','undirected')),
  title_ru         text not null,
  title_de         text not null,
  title_en         text not null,
  description_ru   text,
  description_de   text,
  description_en   text,
  year_from        smallint,
  year_to          smallint,
  date_precision   text not null default 'circa'
                   check (date_precision in ('exact','circa','before','after','range','unknown')),
  confidence_level text not null default 'secondary'
                   check (confidence_level in ('primary','secondary','hypothesis')),
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Один маршрут может иметь несколько типов одновременно.
create table if not exists place_catalog_route_types (
  route_id   uuid not null references place_catalog_routes(id) on delete cascade,
  route_type text not null
             check (route_type in ('religious_migration','family_network','church_network',
                                   'language_culture','publication_network','economic_network','other')),
  primary key (route_id, route_type)
);

-- Концы маршрута. Маршрут может исходить сразу из нескольких зон.
create table if not exists place_catalog_route_places (
  route_id   uuid not null references place_catalog_routes(id) on delete cascade,
  place_id   uuid not null references place_catalog(id) on delete cascade,
  role       text not null check (role in ('origin','waypoint','destination','node')),
  sort_order integer not null default 0,
  primary key (route_id, place_id, role)
);

-- ---------------------------------------------------------------------------
-- События временной шкалы раздела.
-- ---------------------------------------------------------------------------
create table if not exists historical_events (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  place_id         uuid references place_catalog(id) on delete set null,
  year_from        smallint,
  year_to          smallint,
  date_precision   text not null default 'unknown'
                   check (date_precision in ('exact','circa','before','after','range','unknown')),
  title_ru         text not null,
  title_de         text not null,
  title_en         text not null,
  description_ru   text,
  description_de   text,
  description_en   text,
  historical_status text not null default 'unknown'
                   check (historical_status in ('continuing','ended','unknown')),
  source_type      text not null default 'secondary_literature'
                   check (source_type in ('primary_document','secondary_literature','web_reference','map','unknown')),
  confidence_level text not null default 'secondary'
                   check (confidence_level in ('primary','secondary','hypothesis')),
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_historical_events_place on historical_events(place_id);

-- ---------------------------------------------------------------------------
-- Связи период ↔ место / событие / маршрут (many-to-many).
-- Одно место может относиться к нескольким периодам.
-- ---------------------------------------------------------------------------
create table if not exists historical_period_places (
  period_id uuid not null references historical_periods(id) on delete cascade,
  place_id  uuid not null references place_catalog(id) on delete cascade,
  primary key (period_id, place_id)
);

create table if not exists historical_period_events (
  period_id uuid not null references historical_periods(id) on delete cascade,
  event_id  uuid not null references historical_events(id) on delete cascade,
  primary key (period_id, event_id)
);

create table if not exists historical_period_routes (
  period_id uuid not null references historical_periods(id) on delete cascade,
  route_id  uuid not null references place_catalog_routes(id) on delete cascade,
  primary key (period_id, route_id)
);

-- ---------------------------------------------------------------------------
-- Библиография каталога. Отдельно от sources/citations, которые привязаны
-- к tree_id и обслуживают пользовательские деревья.
-- ---------------------------------------------------------------------------
create table if not exists place_catalog_sources (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null,
  author           text,
  publication      text,
  url              text,
  source_type      text not null default 'web_reference'
                   check (source_type in ('primary_document','secondary_literature','web_reference','map','archival')),
  accessed_on      date,
  confidence_level text not null default 'secondary'
                   check (confidence_level in ('primary','secondary','hypothesis')),
  note             text,
  created_at       timestamptz not null default now()
);

-- Привязка источника к месту, событию, маршруту или периоду.
-- Ровно один из четырёх столбцов заполнен: внешние ключи сохраняются,
-- полиморфных ссылок нет.
create table if not exists place_catalog_citations (
  id         uuid primary key default gen_random_uuid(),
  source_id  uuid not null references place_catalog_sources(id) on delete cascade,
  place_id   uuid references place_catalog(id) on delete cascade,
  event_id   uuid references historical_events(id) on delete cascade,
  route_id   uuid references place_catalog_routes(id) on delete cascade,
  period_id  uuid references historical_periods(id) on delete cascade,
  detail     text,
  created_at timestamptz not null default now(),
  constraint place_catalog_citations_one_subject check (
    (case when place_id  is not null then 1 else 0 end) +
    (case when event_id  is not null then 1 else 0 end) +
    (case when route_id  is not null then 1 else 0 end) +
    (case when period_id is not null then 1 else 0 end) = 1
  )
);
create index if not exists idx_place_catalog_citations_place  on place_catalog_citations(place_id);
create index if not exists idx_place_catalog_citations_event  on place_catalog_citations(event_id);
create index if not exists idx_place_catalog_citations_route  on place_catalog_citations(route_id);
create index if not exists idx_place_catalog_citations_period on place_catalog_citations(period_id);
create index if not exists idx_place_catalog_citations_source on place_catalog_citations(source_id);
