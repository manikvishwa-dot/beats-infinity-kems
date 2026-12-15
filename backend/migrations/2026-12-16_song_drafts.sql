-- ==========================================================
-- SONG DRAFTS - a singer's unfinished song list
-- ==========================================================
--
-- Typed songs (and the ★ stars) a singer has added in My Songs
-- but not yet paid for. Saved on every change so they stay in
-- the singer's login after leaving the page, logging out or
-- switching phones.
--
-- One row per singer per event. Never read by the song pool or
-- the duplicate check, so other singers can't see a draft - songs
-- reach Available Songs for Pairing only once the singer taps
-- "I have made the payment" (payments row Pending/Paid).
--
-- Songs taken from Available Songs for Pairing are not stored
-- here - they are already saved as Pending pairings.
--
-- Run once in the Supabase SQL editor BEFORE deploying the code.
-- ==========================================================

create table if not exists public.song_drafts (
    singer_id      uuid not null references public.singers(id) on delete cascade,
    event_id       uuid not null references public.events(id) on delete cascade,
    songs          jsonb not null default '[]'::jsonb,   -- [{ title, movie, kind, preferred }]
    preferred_pool jsonb not null default '[]'::jsonb,   -- pairing ids of ★ pool songs
    updated_at     timestamptz not null default now(),
    primary key (singer_id, event_id)
);

-- Backend only (service role) - no public access
alter table public.song_drafts enable row level security;


-- ==========================================================
-- CHECK (run after the above) - expect 1 row:
--   song_drafts | t
-- ==========================================================
-- select c.relname as table_name, c.relrowsecurity as rls_on
-- from pg_class c
-- join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname = 'public' and c.relname = 'song_drafts';
