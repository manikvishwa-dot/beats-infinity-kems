-- ==========================================================
-- BEATS INFINITY - FINAL LIST "UP NEXT" QUEUE
-- ==========================================================
--
-- On the event day the admin queues the next 5-6 songs from the
-- Final Pairing List; they show in order in an "Up Next" panel at
-- the top of the list and can be moved up / down or renumbered.
-- One row here per queued song, keyed by the list row's ref
-- ("pairing:<pairing id>" or "solo:<song id>"), with its place
-- in the queue (1 = next to sing). A song ticked Completed comes
-- off the queue automatically.
--
-- New table only - no existing data is changed. Safe to run
-- more than once.
--
-- Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.final_list_queue (
    id         uuid primary key default gen_random_uuid(),
    event_id   uuid not null references public.events(id) on delete cascade,
    row_ref    text not null,
    position   integer not null,
    queued_at  timestamptz not null default now(),
    queued_by  text,
    unique (event_id, row_ref)
);

create index if not exists final_list_queue_event_idx
    on public.final_list_queue (event_id, position);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps the table closed to the public API.
alter table public.final_list_queue enable row level security;


-- ==========================================================
-- CHECK (run after the above): should return one row,
-- table_exists = true, rls_on = true, row_count = 0
-- ==========================================================
--
-- select
--     to_regclass('public.final_list_queue') is not null as table_exists,
--     (select relrowsecurity from pg_class where oid = 'public.final_list_queue'::regclass) as rls_on,
--     (select count(*) from public.final_list_queue) as row_count;
