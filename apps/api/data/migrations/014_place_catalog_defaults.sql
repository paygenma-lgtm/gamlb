-- 014_place_catalog_defaults.sql
-- Выравнивание place_catalog и связанных таблиц по репозиторию.
--
-- Сверка боевой базы со схемой репозитория (12.09.2026) показала два
-- расхождения в таблицах каталога мест, оставшиеся после миграции 013:
--
-- 1. DEFAULT колонки date_precision на боевой — 'year' (place_catalog,
--    historical_periods, historical_events) и 'about' (place_catalog_routes).
--    Ни одного из этих значений нет в собственном CHECK-ограничении колонки
--    (exact / circa / before / after / range / unknown). Вставка строки без
--    явного date_precision на боевой падала бы. В репозитории DEFAULT —
--    'unknown' и 'circa', допустимые. Приводим к репозиторию.
--
-- 2. CHECK-ограничения на боевой названы *_chk, в репозитории — *_check.
--    Содержимое одинаковое. Переименовываем, чтобы будущие миграции могли
--    ссылаться на одно имя.
--
-- На боевой меняются только DEFAULT (существующие строки не затрагиваются)
-- и имена ограничений. На базе из репозитория — ничего.
-- Идемпотентна. Откат: обратные set default / rename constraint.

alter table place_catalog        alter column date_precision set default 'unknown';
alter table historical_periods   alter column date_precision set default 'unknown';
alter table historical_events    alter column date_precision set default 'unknown';
alter table place_catalog_routes alter column date_precision set default 'circa';

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('place_catalog',        'place_catalog_date_precision_chk',          'place_catalog_date_precision_check'),
      ('place_catalog',        'place_catalog_historical_status_chk',       'place_catalog_historical_status_check'),
      ('historical_periods',   'historical_periods_date_precision_chk',     'historical_periods_date_precision_check'),
      ('historical_periods',   'historical_periods_historical_status_chk',  'historical_periods_historical_status_check'),
      ('historical_events',    'historical_events_date_precision_chk',      'historical_events_date_precision_check'),
      ('historical_events',    'historical_events_historical_status_chk',   'historical_events_historical_status_check'),
      ('place_catalog_routes', 'place_catalog_routes_date_precision_chk',   'place_catalog_routes_date_precision_check')
    ) as v(tbl, old_name, new_name)
  loop
    if exists (select 1 from pg_constraint where conname = c.old_name)
       and not exists (select 1 from pg_constraint where conname = c.new_name) then
      execute format('alter table %I rename constraint %I to %I', c.tbl, c.old_name, c.new_name);
    end if;
  end loop;
end $$;
