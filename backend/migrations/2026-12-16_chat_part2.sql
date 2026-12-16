-- ==========================================================
-- BEATS INFINITY - CHAT ROOMS PART 2
-- ==========================================================
--
-- Photos, private messages, BUZZ!, polls and quizzes.
--
-- 1. chat_messages gets:
--      kind             'text' | 'image' | 'buzz' | 'poll'
--      image_url        the photo's Cloudinary link (the photo itself
--      image_public_id  lives in Cloudinary's BeatsChat folder,
--                       never in this database)
--      poll             { question, options[], quiz, correct, closed }
-- 2. chat_poll_votes - one vote per person per poll
-- 3. chat_dm_threads - who is in each private chat, and how far
--                      each of the two has read
-- 4. chat_blocks     - a singer can block someone's private messages
--
-- Adds columns and tables only - no existing data is changed. Safe
-- to run more than once. Run once in the Supabase SQL editor.
-- ==========================================================

alter table public.chat_messages
    add column if not exists kind text not null default 'text',
    add column if not exists image_url text,
    add column if not exists image_public_id text,
    add column if not exists poll jsonb;

create table if not exists public.chat_poll_votes (
    message_id    bigint not null references public.chat_messages(id) on delete cascade,
    voter_key     text not null,                 -- 'singer:<id>' | 'admin:<id>'
    voter_name    text,
    option_index  int not null,
    voted_at      timestamptz not null default now(),
    primary key (message_id, voter_key)
);

create table if not exists public.chat_dm_threads (
    room          text primary key,              -- 'dm-<a>--<b>'
    member_a      text not null,
    member_b      text not null,
    name_a        text,
    name_b        text,
    gender_a      text,
    gender_b      text,
    last_read_a   bigint not null default 0,
    last_read_b   bigint not null default 0,
    last_message_at timestamptz,
    created_at    timestamptz not null default now()
);

create index if not exists chat_dm_threads_a_idx on public.chat_dm_threads (member_a);
create index if not exists chat_dm_threads_b_idx on public.chat_dm_threads (member_b);

create table if not exists public.chat_blocks (
    singer_id     uuid not null references public.singers(id) on delete cascade,
    blocked_key   text not null,                 -- 'singer:<id>'
    created_at    timestamptz not null default now(),
    primary key (singer_id, blocked_key)
);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps these tables closed to the public API.
alter table public.chat_poll_votes enable row level security;
alter table public.chat_dm_threads enable row level security;
alter table public.chat_blocks enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true in all four columns
-- ==========================================================

select
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'chat_messages' and column_name = 'poll'
    ) as message_columns_added,
    (select relrowsecurity from pg_class where oid = 'public.chat_poll_votes'::regclass) as poll_votes_rls,
    (select relrowsecurity from pg_class where oid = 'public.chat_dm_threads'::regclass) as dm_threads_rls,
    (select relrowsecurity from pg_class where oid = 'public.chat_blocks'::regclass) as blocks_rls;
