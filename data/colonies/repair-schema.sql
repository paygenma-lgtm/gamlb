-- Выравнивание уже развёрнутой схемы каталога под текущий набор значений.
-- Порядок важен: сначала снимаются старые ограничения, потом переписываются
-- значения, и только затем ставятся новые ограничения.
-- Скрипт идемпотентен: повторный запуск безопасен.

alter table place_catalog      add column if not exists historical_status text not null default 'unknown';
alter table historical_periods add column if not exists historical_status text not null default 'unknown';
alter table historical_events  add column if not exists historical_status text not null default 'unknown';

do $$
declare t text; c text;
begin
  foreach t in array array['place_catalog','historical_periods','place_catalog_routes','historical_events'] loop
    for c in select conname from pg_constraint
             where conrelid = t::regclass and contype = 'c'
               and (pg_get_constraintdef(oid) like '%date_precision%'
                 or pg_get_constraintdef(oid) like '%historical_status%') loop
      execute format('alter table %I drop constraint %I', t, c);
    end loop;
  end loop;
end $$;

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

do $$
declare t text;
begin
  foreach t in array array['place_catalog','historical_periods','place_catalog_routes','historical_events'] loop
    execute format($f$alter table %I add constraint %I check (date_precision in ('exact','circa','before','after','range','unknown'))$f$,
                   t, t || '_date_precision_chk');
    if t <> 'place_catalog_routes' then
      execute format($f$alter table %I add constraint %I check (historical_status in ('continuing','ended','unknown'))$f$,
                     t, t || '_historical_status_chk');
    end if;
  end loop;
end $$;

create index if not exists idx_place_catalog_hstatus on place_catalog(historical_status);
