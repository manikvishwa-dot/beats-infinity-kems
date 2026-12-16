-- ==========================================================
-- BEATS INFINITY - CHAT ROOMS (Part 1)
-- ==========================================================
--
-- Yahoo-style chat rooms on the website:
--   lobby          - every registered singer + admins
--   announcements  - admins post, everyone reads
--   event-<uuid>   - singers registered for that event + admins
--
-- Names are shown, phone numbers never are. Messages are checked
-- for by the browser only while the chat is open; an event's room
-- turns read-only after the event and its messages are deleted
-- 30 days after the event date (done by the server, no cron).
--
-- New tables only - no existing data is changed. Safe to run
-- more than once. Run once in the Supabase SQL editor.
-- ==========================================================

-- ---------- messages ----------
-- id is a growing number, so "anything newer than #123?" is one
-- quick index lookup.
create table if not exists public.chat_messages (
    id            bigint generated always as identity primary key,
    room          text not null,
    sender_type   text not null,                 -- 'singer' | 'admin'
    singer_id     uuid references public.singers(id) on delete cascade,
    admin_id      uuid references public.admin_users(id) on delete set null,
    sender_name   text not null,
    sender_gender text,
    body          text not null,
    pinned        boolean not null default false,
    deleted       boolean not null default false,
    deleted_by    text,
    -- bumped when a message is pinned / unpinned / deleted, so
    -- open chats pick the change up
    changed_at    timestamptz not null default now(),
    created_at    timestamptz not null default now()
);

create index if not exists chat_messages_room_id_idx
    on public.chat_messages (room, id);

create index if not exists chat_messages_room_changed_idx
    on public.chat_messages (room, changed_at);

-- ---------- who's in the room ----------
create table if not exists public.chat_presence (
    room        text not null,
    member_key  text not null,                   -- 'singer:<id>' | 'admin:<id>'
    name        text not null,
    gender      text,
    is_admin    boolean not null default false,
    last_seen   timestamptz not null default now(),
    primary key (room, member_key)
);

-- ---------- muted singers (per room, for a while) ----------
create table if not exists public.chat_mutes (
    room        text not null,
    singer_id   uuid not null references public.singers(id) on delete cascade,
    until       timestamptz not null,
    muted_by    text,
    created_at  timestamptz not null default now(),
    primary key (room, singer_id)
);

-- ---------- last message each singer has read, per room ----------
create table if not exists public.chat_reads (
    room          text not null,
    singer_id     uuid not null references public.singers(id) on delete cascade,
    last_read_id  bigint not null default 0,
    primary key (room, singer_id)
);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps these tables closed to the public API.
alter table public.chat_messages enable row level security;
alter table public.chat_presence enable row level security;
alter table public.chat_mutes enable row level security;
alter table public.chat_reads enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should list all four tables with rls_on = true
-- ==========================================================

select c.relname as chat_table, c.relrowsecurity as rls_on
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('chat_messages', 'chat_presence', 'chat_mutes', 'chat_reads')
order by c.relname;
