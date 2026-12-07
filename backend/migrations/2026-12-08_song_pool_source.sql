-- ==========================================================
-- BEATS INFINITY - AVAILABLE SONGS: allow pairings.source = 'singer'
-- ==========================================================
--
-- Fix for 2026-12-08_song_pool.sql. pairings has a CHECK
-- constraint (pairings_source_check) listing the allowed
-- sources; picks from Available Songs for Pairing are saved
-- with source 'singer', which it rejected ("Unable to select
-- this song").
--
-- Keeps every value the constraint allows today and adds
-- 'singer'. Changes no rows. Safe to run more than once.
-- Run in the Supabase SQL editor.
-- ==========================================================

do $fix$
declare
    def text;
begin

    select pg_get_constraintdef(oid) into def
    from pg_constraint
    where conrelid = 'public.pairings'::regclass
      and conname = 'pairings_source_check';

    if def is null then
        raise notice 'No pairings_source_check constraint - nothing to do.';
        return;
    end if;

    if def ilike '%''singer''%' then
        raise notice 'pairings_source_check already allows singer.';
        return;
    end if;

    alter table public.pairings drop constraint pairings_source_check;

    if def ilike '%ARRAY[%' then

        -- e.g. CHECK ((source = ANY (ARRAY['auto'::text, 'manual'::text])))
        execute 'alter table public.pairings add constraint pairings_source_check '
            || replace(def, 'ARRAY[', 'ARRAY[''singer''::text, ');

    else

        alter table public.pairings
            add constraint pairings_source_check
            check (source in ('auto', 'manual', 'final_list', 'singer'));

    end if;

    raise notice 'pairings_source_check now: %',
        (select pg_get_constraintdef(oid) from pg_constraint
         where conrelid = 'public.pairings'::regclass and conname = 'pairings_source_check');

end
$fix$;
