-- A refresh request is committed together with each change to indexed data.
-- Separate rows avoid a shared counter that would serialize concurrent writers.
create table search_refresh_jobs (
  id bigserial primary key,
  requested_at timestamptz not null default clock_timestamp()
);

create index search_refresh_jobs_requested_at_idx
  on search_refresh_jobs (requested_at);

create function request_search_refresh_on_change()
returns trigger language plpgsql as $$
begin
  insert into search_refresh_jobs default values;
  return null;
end;
$$;

create trigger search_refresh_trees after insert or update or delete on trees
  for each statement execute function request_search_refresh_on_change();
create trigger search_refresh_persons after insert or update or delete on persons
  for each statement execute function request_search_refresh_on_change();
create trigger search_refresh_person_names after insert or update or delete on person_names
  for each statement execute function request_search_refresh_on_change();
create trigger search_refresh_events after insert or update or delete on events
  for each statement execute function request_search_refresh_on_change();
create trigger search_refresh_places after insert or update or delete on places
  for each statement execute function request_search_refresh_on_change();

insert into search_refresh_jobs default values;
