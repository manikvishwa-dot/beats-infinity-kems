-- ==========================================================
-- BEATS INFINITY - SINGER SUGGESTIONS & PROBLEMS
-- ==========================================================
--
-- A logged-in singer sends a short note from their dashboard -
-- something that doesn't work as expected, or an idea. It lands
-- in the Admin portal's "Singer Feedback" inbox. The admin
-- replies on the website and moves it from Open -> Working on it
-- -> Fixed; the singer sees the status and the reply on their
-- dashboard.
--
-- New table only - no existing data is changed. Safe to run
-- more than once.
--
-- Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.singer_feedback (
    id            uuid primary key default gen_random_uuid(),
    singer_id     uuid not null references public.singers(id) on delete cascade,
    category      text not null default 'Problem',   -- 'Problem' | 'Suggestion'
    message       text not null,
    page          text,                              -- where it was sent from
    status        text not null default 'Open',      -- 'Open' | 'Working on it' | 'Fixed'
    admin_reply   text,                              -- shown to the singer
    replied_by    text,
    replied_at    timestamptz,
    -- false = the admin replied / changed the status since the
    -- singer last looked (shows a "new reply" mark to the singer)
    seen_by_singer boolean not null default true,
    created_at    timestamptz not null default now()
);

create index if not exists singer_feedback_status_idx
    on public.singer_feedback (status, created_at desc);

create index if not exists singer_feedback_singer_idx
    on public.singer_feedback (singer_id, created_at desc);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps the table closed to the public API.
alter table public.singer_feedback enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say: singer_feedback | true
-- ==========================================================

select
    to_regclass('public.singer_feedback') as feedback_table,
    (select relrowsecurity from pg_class where oid = 'public.singer_feedback'::regclass) as rls_on;
