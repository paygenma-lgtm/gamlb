-- 045_closure_tree_lock.sql
-- Serializes closure maintenance per tree. Without it two concurrent writers
-- can create an ancestor cycle or lose ancestor paths in person_closure.
-- Additive: replaces two trigger functions and adds one helper. No data is changed.
-- Rollback: a new migration restoring both functions from 013_family_closure.sql.

create or replace function public.closure_lock_tree(p_family uuid, p_person uuid) returns void
    language plpgsql
    as $$
begin
    -- hashtext(null) makes the strict lock function a no-op: nothing to protect
    -- when both the family and the person are already gone (cascade delete).
    -- The key must match lockTreeGraph() in src/treeLock.js.
    perform pg_advisory_xact_lock(1195461965, hashtext(coalesce(
        (select f.tree_id from families f where f.id = p_family),
        (select p.tree_id from persons p where p.id = p_person)
    )::text));
end;
$$;

create or replace function public.closure_guard_family_member() returns trigger
    language plpgsql
    as $$
begin
    perform closure_lock_tree(new.family_id, new.person_id);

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

create or replace function public.closure_on_family_member_change() returns trigger
    language plpgsql
    as $$
declare
    v_row family_members%rowtype;
    c     record;
begin
    v_row := coalesce(new, old);
    perform closure_lock_tree(v_row.family_id, v_row.person_id);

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
