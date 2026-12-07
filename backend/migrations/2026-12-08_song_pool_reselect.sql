-- ==========================================================
-- BEATS INFINITY - AVAILABLE SONGS: allow re-selecting a song
-- ==========================================================
--
-- Fix for 2026-12-08_song_pool.sql. pairings allows one row per
-- (song_id, male_singer_id, female_singer_id). When a singer
-- removed a song (row -> Cancelled) or an admin rejected it,
-- picking the same song again tried to add a second row for the
-- same two singers, hit that rule, and showed "This song has
-- already been paired".
--
-- request_song_pairing now reopens that earlier Cancelled /
-- Rejected row (back to Pending, with the new copy) instead.
-- Replaces the function only - changes no rows by itself.
-- Safe to run more than once. Run in the Supabase SQL editor.
-- ==========================================================

create or replace function public.request_song_pairing(
    p_source_song    uuid,
    p_pair_song      uuid,
    p_requester_song uuid,
    p_requester      uuid,
    p_male           uuid,
    p_female         uuid,
    p_event          uuid,
    p_limit          int
)
returns public.pairings
language plpgsql
as $fn$
declare
    v_row      public.pairings;
    v_existing public.pairings;
    v_count    int;
begin

    if p_male = p_female then
        raise exception 'SELF_PAIR';
    end if;

    -- One click at a time per song and per singer
    perform pg_advisory_xact_lock(hashtext('song-pool:' || p_source_song::text));
    perform pg_advisory_xact_lock(hashtext('song-pool-singer:' || p_requester::text));

    if exists (
        select 1 from public.pairings
        where status in ('Pending', 'Approved')
          and (source_song_id = p_source_song or song_id = p_source_song)
    ) then
        raise exception 'SONG_TAKEN';
    end if;

    select count(*) into v_count
    from public.pairings
    where requested_by = p_requester
      and source = 'singer'
      and status in ('Pending', 'Approved')
      and event_id is not distinct from p_event;

    if v_count >= p_limit then
        raise exception 'LIMIT_REACHED';
    end if;

    -- Same song + same two singers decided before (removed by the
    -- singer, rejected or cancelled) -> reopen that row
    select * into v_existing
    from public.pairings
    where song_id = p_pair_song
      and male_singer_id = p_male
      and female_singer_id = p_female
    limit 1
    for update;

    if v_existing.id is not null then

        if v_existing.status in ('Pending', 'Approved') then
            raise exception 'SONG_TAKEN';
        end if;

        update public.pairings
        set status            = 'Pending',
            source            = 'singer',
            event_id          = p_event,
            source_song_id    = p_source_song,
            requester_song_id = p_requester_song,
            requested_by      = p_requester,
            requested_at      = now(),
            decided_by        = null,
            decided_at        = null,
            approved_by       = null,
            updated_at        = now()
        where id = v_existing.id
        returning * into v_row;

    else

        insert into public.pairings (
            song_id, male_singer_id, female_singer_id,
            status, source, event_id,
            source_song_id, requester_song_id,
            requested_by, requested_at
        )
        values (
            p_pair_song, p_male, p_female,
            'Pending', 'singer', p_event,
            p_source_song, p_requester_song,
            p_requester, now()
        )
        returning * into v_row;

    end if;

    return v_row;

end
$fn$;
