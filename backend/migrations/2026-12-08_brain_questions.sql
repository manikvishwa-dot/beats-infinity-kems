-- ==========================================================
-- BEATS INFINITY - ASK MR.BRAIN (SINGER HELP CHATBOT) QUESTIONS
-- ==========================================================
--
-- Mr.Brain answers singers' questions from a built-in knowledge
-- list (no AI service). When he can't answer, the singer can
-- send the question to the team: it lands here, shows in the
-- Admin portal's "Ask Mr.Brain" inbox, and an admin replies
-- to the singer on WhatsApp, then marks it Answered.
--
-- New table only - no existing data is changed. Safe to run
-- more than once.
--
-- Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.brain_questions (
    id           uuid primary key default gen_random_uuid(),
    question     text not null,
    language     text not null default 'en',      -- 'en' | 'ta'
    page         text,                            -- where the singer asked from
    singer_id    uuid references public.singers(id) on delete set null,
    name         text not null,
    mobile       text not null,                   -- 10 digits, for WhatsApp
    status       text not null default 'Open',    -- 'Open' | 'Answered'
    admin_note   text,                            -- what the admin replied
    answered_by  text,
    answered_at  timestamptz,
    created_at   timestamptz not null default now()
);

create index if not exists brain_questions_status_idx
    on public.brain_questions (status, created_at desc);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps the table closed to the public API.
alter table public.brain_questions enable row level security;

select pg_notify('pgrst', 'reload schema');

select to_regclass('public.brain_questions') as brain_table;
