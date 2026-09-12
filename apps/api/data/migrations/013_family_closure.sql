-- 013_family_closure.sql
-- Семейная модель с closure-таблицей — то, чем код уже пользуется, но чего
-- не было в репозитории.
--
-- Сверка боевой базы со schema.sql + миграциями 002–012 (12.09.2026) показала:
-- pedigree.js, peopleList.js и familyProjection.js читают представление
-- parent_edges, таблицу person_closure и колонку family_members.child_relation,
-- а тесты db.test.mjs проверяют closure-триггеры. Эти объекты существовали
-- только в живой базе; база, развёрнутая из репозитория, отвечала
-- «relation "parent_edges" does not exist». Здесь они зафиксированы
-- дословно по pg_dump --schema-only боевой базы.
--
-- Состав:
--   расширение pg_trgm (триграммные индексы по именам);
--   family_members.child_relation + ограничения child_relation / role;
--   таблица person_closure (предок → потомок → глубина) с индексами;
--   индексы families_tree_idx, family_members_person_idx, person_names_*;
--   представление parent_edges (родитель → ребёнок из families/family_members);
--   функции: persons_add_self_closure, closure_guard_family_member,
--            closure_on_family_member_change, closure_rebuild_cone,
--            closure_rebuild_all, migrate_relationships_to_families
--            (последняя — служебная, вызывается вручную, кодом не используется);
--   триггеры на persons и family_members;
--   диагностические представления mismatch_* (кодом не используются);
--   on delete cascade у четырёх внешних ключей на users (trees.owner_id,
--   messages.sender_id, tree_access.granted_by, change_log.actor_id).
--
-- Идемпотентна: на базе, где всё это уже есть, ничего не меняет
-- (create … if not exists / create or replace; триггеры пересоздаются
-- в том же виде). Данные не трогает. В конце — наполнение person_closure
-- только если таблица пуста, а персоны есть.
-- Откат: drop trigger …; drop function …; drop view …; drop table person_closure;
--        alter table family_members drop column child_relation.

create extension if not exists pg_trgm with schema public;

-- ---------- family_members.child_relation --------------------------------

alter table family_members add column if not exists child_relation text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'family_members_child_relation_check') then
    alter table family_members add constraint family_members_child_relation_check
      check (child_relation is null or child_relation = any (array['biological'::text, 'adoptive'::text, 'foster'::text, 'step'::text]));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'family_members_role_check') then
    alter table family_members add constraint family_members_role_check
      check (role = any (array['partner'::text, 'child'::text]));
  end if;
end $$;

-- ---------- person_closure ------------------------------------------------

create table if not exists person_closure (
  ancestor_id   uuid not null references persons(id) on delete cascade,
  descendant_id uuid not null references persons(id) on delete cascade,
  tree_id       uuid not null references trees(id) on delete cascade,
  depth         smallint not null,
  constraint person_closure_pkey primary key (ancestor_id, descendant_id, depth),
  constraint person_closure_depth_check check (depth >= 0 and depth <= 64)
);

create index if not exists person_closure_down_idx on person_closure using btree (ancestor_id, depth) include (descendant_id);
create index if not exists person_closure_up_idx   on person_closure using btree (descendant_id, depth) include (ancestor_id);
create index if not exists person_closure_tree_idx on person_closure using btree (tree_id);

-- ---------- индексы семей и имён ------------------------------------------

create index if not exists families_tree_idx          on families using btree (tree_id);
create index if not exists family_members_person_idx  on family_members using btree (person_id, role);
create index if not exists person_names_primary_idx   on person_names using btree (person_id) where (is_primary = true);
create index if not exists person_names_given_trgm_idx   on person_names using gin (given_name public.gin_trgm_ops);
create index if not exists person_names_surname_trgm_idx on person_names using gin (surname public.gin_trgm_ops);
create index if not exists person_names_maiden_trgm_idx  on person_names using gin (maiden_name public.gin_trgm_ops);

-- ---------- parent_edges --------------------------------------------------

create or replace view public.parent_edges AS
 SELECT f.tree_id,
    p.person_id AS parent_id,
    c.person_id AS child_id
   FROM ((public.family_members p
     JOIN public.family_members c ON ((c.family_id = p.family_id)))
     JOIN public.families f ON ((f.id = p.family_id)))
  WHERE ((p.role = 'partner'::text) AND (c.role = 'child'::text));

-- ---------- функции ------------------------------------------------------

create or replace function public.persons_add_self_closure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
    insert into person_closure (ancestor_id, descendant_id, tree_id, depth)
    values (new.id, new.id, new.tree_id, 0)
    on conflict do nothing;
    return new;
end;
$$;

create or replace function public.closure_guard_family_member() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
    if new.role <> 'child' then
        return new;
    end if;

    if exists (
        select 1
        from family_members p
        join person_closure pc
          on pc.ancestor_id = new.person_id
         and pc.descendant_id = p.person_id
        where p.family_id = new.family_id
          and p.role = 'partner'
    ) then
        raise exception
            'cycle: person % is already an ancestor of a partner in family %',
            new.person_id, new.family_id;
    end if;

    if exists (
        select 1 from family_members p
        where p.family_id = new.family_id
          and p.role = 'partner'
          and p.person_id = new.person_id
    ) then
        raise exception
            'person % cannot be both partner and child in family %',
            new.person_id, new.family_id;
    end if;

    return new;
end;
$$;

create or replace function public.closure_on_family_member_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
declare
    v_row family_members%rowtype;
    c     record;
begin
    v_row := coalesce(new, old);

    if v_row.role = 'child' then
        perform closure_rebuild_cone(v_row.person_id);
    else
        for c in
            select person_id from family_members
            where family_id = v_row.family_id and role = 'child'
        loop
            perform closure_rebuild_cone(c.person_id);
        end loop;
    end if;

    return v_row;
end;
$$;

create or replace function public.closure_rebuild_cone(p_root uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
begin
    create temp table _cone on commit drop as
    with recursive down as (
        select p.id, p.tree_id, 0 as d
        from persons p where p.id = p_root
        union
        select e.child_id, d0.tree_id, d0.d + 1
        from parent_edges e
        join down d0 on e.parent_id = d0.id
        where d0.d < 64
    )
    select distinct id, tree_id from down;

    create unique index on _cone (id);
    analyze _cone;

    delete from person_closure pc
    using _cone c
    where pc.descendant_id = c.id;

    insert into person_closure (ancestor_id, descendant_id, tree_id, depth)
    select id, id, tree_id, 0 from _cone;

    with recursive up as (
        select
            c.id as descendant_id,
            e.parent_id as ancestor_id,
            c.tree_id,
            1::smallint as depth
        from _cone c
        join parent_edges e on e.child_id = c.id
        union all
        select
            u.descendant_id,
            e.parent_id,
            u.tree_id,
            (u.depth + 1)::smallint
        from up u
        join parent_edges e on e.child_id = u.ancestor_id
        where u.depth < 64
    )
    insert into person_closure (ancestor_id, descendant_id, tree_id, depth)
    select ancestor_id, descendant_id, tree_id, depth from up
    on conflict do nothing;

    drop table _cone;
end;
$$;

create or replace function public.closure_rebuild_all() RETURNS bigint
    LANGUAGE plpgsql
    AS $$
declare
    n bigint;
begin
    truncate person_closure;

    insert into person_closure (ancestor_id, descendant_id, tree_id, depth)
    select id, id, tree_id, 0 from persons;

    with recursive up as (
        select
            e.child_id  as descendant_id,
            e.parent_id as ancestor_id,
            e.tree_id,
            1::smallint as depth
        from parent_edges e
        union all
        select
            u.descendant_id,
            e.parent_id,
            u.tree_id,
            (u.depth + 1)::smallint
        from up u
        join parent_edges e on e.child_id = u.ancestor_id
        where u.depth < 64
    )
    insert into person_closure (ancestor_id, descendant_id, tree_id, depth)
    select ancestor_id, descendant_id, tree_id, depth from up
    on conflict do nothing;

    analyze person_closure;
    select count(*) into n from person_closure;
    return n;
end;
$$;

create or replace function public.migrate_relationships_to_families() RETURNS text
    LANGUAGE plpgsql
    AS $$
declare
    r          record;
    v_family   uuid;
    n_spouse   int := 0;
    n_parent   int := 0;
    n_sibling  int := 0;
begin
    -- 8.1 Супружеские пары
    for r in
        select * from relationships
        where lower(relation_type) = 'spouse'
        order by created_at
    loop
        select fm1.family_id into v_family
        from family_members fm1
        join family_members fm2 on fm2.family_id = fm1.family_id
        where fm1.person_id = r.from_person_id and fm1.role = 'partner'
          and fm2.person_id = r.to_person_id   and fm2.role = 'partner'
        limit 1;

        if v_family is null then
            insert into families (tree_id, family_type)
            values (r.tree_id, 'partnership')
            returning id into v_family;

            insert into family_members (family_id, person_id, role)
            values (v_family, r.from_person_id, 'partner'),
                   (v_family, r.to_person_id,   'partner')
            on conflict do nothing;

            n_spouse := n_spouse + 1;
        end if;

        -- Дата и место брака переносятся событием семьи.
        -- marriage_place остаётся текстом в description: связь с places
        -- требует геокодирования и делается отдельно.
        if (r.marriage_date is not null or r.marriage_place is not null)
           and not exists (
               select 1 from events
               where family_id = v_family and event_type = 'marriage'
           ) then
            insert into events (tree_id, family_id, event_type,
                                date_original, description)
            values (r.tree_id, v_family, 'marriage',
                    r.marriage_date, r.marriage_place);
        end if;
    end loop;

    -- 8.2 Родительские связи
    for r in
        select * from relationships
        where lower(relation_type) = 'parent'
        order by created_at
    loop
        -- Уже перенесено?
        if exists (
            select 1
            from family_members p
            join family_members c on c.family_id = p.family_id
            where p.person_id = r.from_person_id and p.role = 'partner'
              and c.person_id = r.to_person_id   and c.role = 'child'
        ) then
            continue;
        end if;

        -- Семья, где этот человек — партнёр. Если их несколько,
        -- берётся самая ранняя: однозначного правила выбора нет,
        -- и такие случаи стоит проверять вручную.
        select fm.family_id into v_family
        from family_members fm
        join families f on f.id = fm.family_id
        where fm.person_id = r.from_person_id and fm.role = 'partner'
        order by f.id
        limit 1;

        if v_family is null then
            insert into families (tree_id, family_type)
            values (r.tree_id, 'single_parent')
            returning id into v_family;

            insert into family_members (family_id, person_id, role)
            values (v_family, r.from_person_id, 'partner')
            on conflict do nothing;
        end if;

        insert into family_members (family_id, person_id, role, child_relation)
        values (v_family, r.to_person_id, 'child', 'biological')
        on conflict do nothing;

        n_parent := n_parent + 1;
    end loop;

    -- 8.3 Братья и сёстры: в семейной модели выражаются общей
    -- родительской семьёй, отдельной связи не существует.
    for r in
        select * from relationships
        where lower(relation_type) = 'sibling'
        order by created_at
    loop
        select fm.family_id into v_family
        from family_members fm
        where fm.person_id = r.from_person_id and fm.role = 'child'
        order by fm.family_id
        limit 1;

        if v_family is not null then
            insert into family_members (family_id, person_id, role, child_relation)
            values (v_family, r.to_person_id, 'child', 'biological')
            on conflict do nothing;
            n_sibling := n_sibling + 1;
        else
            select fm.family_id into v_family
            from family_members fm
            where fm.person_id = r.to_person_id and fm.role = 'child'
            order by fm.family_id
            limit 1;

            if v_family is not null then
                insert into family_members (family_id, person_id, role, child_relation)
                values (v_family, r.from_person_id, 'child', 'biological')
                on conflict do nothing;
                n_sibling := n_sibling + 1;
            end if;
        end if;
    end loop;

    return format(
        'families from spouses: %s, parent links: %s, siblings placed: %s',
        n_spouse, n_parent, n_sibling
    );
end;
$$;

-- ---------- триггеры -------------------------------------------------------

drop trigger if exists persons_add_self_closure_trg on persons;
create trigger persons_add_self_closure_trg
  after insert on persons for each row execute function persons_add_self_closure();

drop trigger if exists closure_guard_family_member_trg on family_members;
create trigger closure_guard_family_member_trg
  before insert on family_members for each row execute function closure_guard_family_member();

drop trigger if exists closure_on_family_member_ins_trg on family_members;
create trigger closure_on_family_member_ins_trg
  after insert on family_members for each row execute function closure_on_family_member_change();

drop trigger if exists closure_on_family_member_upd_trg on family_members;
create trigger closure_on_family_member_upd_trg
  after update on family_members for each row execute function closure_on_family_member_change();

drop trigger if exists closure_on_family_member_del_trg on family_members;
create trigger closure_on_family_member_del_trg
  after delete on family_members for each row execute function closure_on_family_member_change();

-- ---------- диагностические представления --------------------------------

create or replace view public.mismatch_closure_edges AS
 SELECT tree_id,
    parent_id,
    child_id
   FROM public.parent_edges e
  WHERE (NOT (EXISTS ( SELECT 1
           FROM public.person_closure pc
          WHERE ((pc.ancestor_id = e.parent_id) AND (pc.descendant_id = e.child_id) AND (pc.depth = 1)))));

create or replace view public.mismatch_closure_missing AS
 SELECT id,
    tree_id
   FROM public.persons p
  WHERE (NOT (EXISTS ( SELECT 1
           FROM public.person_closure pc
          WHERE ((pc.ancestor_id = p.id) AND (pc.descendant_id = p.id) AND (pc.depth = 0)))));

create or replace view public.mismatch_couples AS
 SELECT 'only_in_relationships'::text AS side,
    r.tree_id,
    r.from_person_id AS person1,
    r.to_person_id AS person2
   FROM public.relationships r
  WHERE ((lower(r.relation_type) = 'spouse'::text) AND (NOT (EXISTS ( SELECT 1
           FROM (public.family_members a
             JOIN public.family_members b ON (((b.family_id = a.family_id) AND (b.role = 'partner'::text))))
          WHERE ((a.role = 'partner'::text) AND (a.person_id = r.from_person_id) AND (b.person_id = r.to_person_id))))))
UNION ALL
 SELECT 'only_in_families'::text AS side,
    f.tree_id,
    a.person_id AS person1,
    b.person_id AS person2
   FROM ((public.families f
     JOIN public.family_members a ON (((a.family_id = f.id) AND (a.role = 'partner'::text))))
     JOIN public.family_members b ON (((b.family_id = f.id) AND (b.role = 'partner'::text) AND (b.person_id > a.person_id))))
  WHERE (NOT (EXISTS ( SELECT 1
           FROM public.relationships r
          WHERE ((r.tree_id = f.tree_id) AND (lower(r.relation_type) = 'spouse'::text) AND (((r.from_person_id = a.person_id) AND (r.to_person_id = b.person_id)) OR ((r.from_person_id = b.person_id) AND (r.to_person_id = a.person_id)))))));

create or replace view public.mismatch_family_missing_in_relationships AS
 SELECT tree_id,
    parent_id,
    child_id
   FROM public.parent_edges e
  WHERE (NOT (EXISTS ( SELECT 1
           FROM public.relationships r
          WHERE ((r.tree_id = e.tree_id) AND (lower(r.relation_type) = 'parent'::text) AND (r.from_person_id = e.parent_id) AND (r.to_person_id = e.child_id)))));

create or replace view public.mismatch_parent_missing_in_families AS
 SELECT tree_id,
    from_person_id AS parent_id,
    to_person_id AS child_id,
    created_at
   FROM public.relationships r
  WHERE ((lower(relation_type) = 'parent'::text) AND (NOT (EXISTS ( SELECT 1
           FROM public.parent_edges e
          WHERE ((e.parent_id = r.from_person_id) AND (e.child_id = r.to_person_id))))));

create or replace view public.mismatch_summary AS
 SELECT 'parent_missing_in_families'::text AS kind,
    count(*) AS n
   FROM public.mismatch_parent_missing_in_families
UNION ALL
 SELECT 'family_missing_in_relationships'::text AS kind,
    count(*) AS n
   FROM public.mismatch_family_missing_in_relationships
UNION ALL
 SELECT 'couples'::text AS kind,
    count(*) AS n
   FROM public.mismatch_couples
UNION ALL
 SELECT 'closure_missing_self'::text AS kind,
    count(*) AS n
   FROM public.mismatch_closure_missing
UNION ALL
 SELECT 'closure_missing_edges'::text AS kind,
    count(*) AS n
   FROM public.mismatch_closure_edges;

create or replace view public.mismatch_user_refs_without_cascade AS
 SELECT (tc.table_name)::text AS "таблица",
    (kcu.column_name)::text AS "колонка",
    (rc.delete_rule)::text AS "правило"
   FROM (((information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu ON (((kcu.constraint_name)::name = (tc.constraint_name)::name)))
     JOIN information_schema.referential_constraints rc ON (((rc.constraint_name)::name = (tc.constraint_name)::name)))
     JOIN information_schema.constraint_column_usage ccu ON (((ccu.constraint_name)::name = (tc.constraint_name)::name)))
  WHERE (((tc.constraint_type)::text = 'FOREIGN KEY'::text) AND ((ccu.table_name)::name = 'users'::name) AND ((rc.delete_rule)::text = 'NO ACTION'::text));

-- ---------- каскады на users ----------------------------------------------
-- На боевой четыре внешних ключа на users удаляют зависимые строки каскадом;
-- account.js (удаление аккаунта) на это рассчитывает. В schema.sql они без
-- каскада. Пересоздаются только там, где правило отличается.

do $$
declare
  fk record;
begin
  for fk in
    select * from (values
      ('trees',       'trees_owner_id_fkey',        'owner_id'),
      ('messages',    'messages_sender_id_fkey',    'sender_id'),
      ('tree_access', 'tree_access_granted_by_fkey','granted_by'),
      ('change_log',  'change_log_actor_id_fkey',   'actor_id')
    ) as v(tbl, con, col)
  loop
    if exists (
      select 1 from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      where c.conname = fk.con and t.relname = fk.tbl and c.contype = 'f' and c.confdeltype <> 'c'
    ) then
      execute format('alter table %I drop constraint %I', fk.tbl, fk.con);
      execute format('alter table %I add constraint %I foreign key (%I) references users(id) on delete cascade',
                     fk.tbl, fk.con, fk.col);
    end if;
  end loop;
end $$;

-- ---------- наполнение closure на базе, где её не было --------------------
-- На боевой person_closure уже заполнена — блок ничего не делает.

do $$
begin
  if not exists (select 1 from person_closure limit 1) and exists (select 1 from persons limit 1) then
    perform closure_rebuild_all();
  end if;
end $$;
