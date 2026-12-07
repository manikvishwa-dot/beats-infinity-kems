-- ==========================================================
-- BEATS INFINITY - AVAILABLE SONGS FOR PAIRING (song pool)
-- ==========================================================
--
-- While choosing their 6 duets, a singer can take up to 3 from
-- "Available Songs for Pairing" - duets that singers of the
-- opposite gender already picked (names never shown). The rest
-- they type in as before. Solos are never in the pool.
--
-- Taking a pool song creates a PENDING pairing straight away
-- (so nobody else can take it), which an admin approves or
-- rejects. The original singer's selection is never changed.
--
-- 1. pairings: source_song_id (the original singer's song),
--    requester_song_id (the taker's own copy, part of their 6),
--    requested_by / requested_at / decided_by / decided_at, and
--    the statuses 'Pending' and 'Cancelled'.
-- 2. One active request per original song (unique index) +
--    request_song_pairing(), which takes locks so two singers
--    clicking the same song at the same moment can't both win.
-- 3. events.unique_song_rule - "no two singers may type in the
--    same song". OFF for every event that exists today, ON for
--    new events (the rule starts with the next event).
-- 4. song_duplicate_attempts - log of blocked / flagged picks for
--    the admin.
--
-- Adds columns, a table, an index and a function. No existing
-- rows are changed or deleted. Safe to run more than once.
-- Run in the Supabase SQL editor.
-- ==========================================================


-- ---------- 1. pairings ----------

alter table public.pairings
    add column if not exists source_song_id uuid references public.songs(id) on delete set null,
    add column if not exists requester_song_id uuid references public.songs(id) on delete set null,
    add column if not exists requested_by uuid references public.singers(id) on delete set null,
    add column if not exists requested_at timestamptz,
    add column if not exists decided_by text,
    add column if not exists decided_at timestamptz;

-- If pairings has a CHECK constraint on status, widen it to
-- allow 'Pending' and 'Cancelled'.
do $status$
declare
    c record;
    dropped int := 0;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.pairings'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%status%'
    loop
        execute format('alter table public.pairings drop constraint %I', c.conname);
        dropped := dropped + 1;
    end loop;

    if dropped > 0 then
        alter table public.pairings
            add constraint pairings_status_check
            check (status in ('Approved', 'Rejected', 'Pending', 'Cancelled', 'Potential Match'));
    end if;
end
$status$;


-- ---------- 2. one active request per original song ----------

create unique index if not exists pairings_one_active_pool_request
    on public.pairings (source_song_id)
    where source = 'singer' and status in ('Pending', 'Approved');

-- p_source_song    the original singer's song (what was clicked)
-- p_pair_song      the male singer's song row - pairings.song_id,
--                  same convention as every other pairing
-- p_requester_song the taker's own copy of the song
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


-- ---------- 3. no-duplicate rule, from the next event ----------

-- Existing events get false (rule off); the default then
-- becomes true so every event created from now on has it on.
alter table public.events
    add column if not exists unique_song_rule boolean not null default false;

alter table public.events
    alter column unique_song_rule set default true;


-- ---------- 4. duplicate attempts ----------

create table if not exists public.song_duplicate_attempts (
    id              uuid primary key default gen_random_uuid(),
    event_id        uuid references public.events(id) on delete set null,
    singer_id       uuid references public.singers(id) on delete set null,
    title           text not null,
    movie           text,
    matched_song_id uuid references public.songs(id) on delete set null,
    matched_title   text,
    matched_movie   text,
    match_level     text not null,   -- exact | similar | uncertain
    outcome         text not null,   -- blocked | confirmed_different
    created_at      timestamptz not null default now()
);

create index if not exists song_duplicate_attempts_event_idx
    on public.song_duplicate_attempts (event_id, created_at desc);
