-- ==========================================================
-- BEATS INFINITY - CHAT: admin can close or rename an event's room
-- ==========================================================
--
-- An event's chat room now stays open after the show until an admin
-- taps "Close room" (it can be reopened). chat_closed_at / _by record
-- when and by whom. Closed rooms are read-only; they're still
-- deleted 30 days after the event.
--
-- chat_room_name: the room's own name (e.g. "Vibe Revolution");
-- empty = use the event's name. The event's name elsewhere on the
-- site is not changed.
--
-- chat_moderators: singers who may remove singers' messages in the
-- rooms (not hosts' messages, not private chats). Starts with Manik
-- and Geetha; admins can add or remove moderators from the chat.
--
-- Adds three empty columns and one new table - no existing data is
-- changed. Safe to run more than once. Run once in the Supabase SQL
-- editor.
-- ==========================================================

alter table public.events
    add column if not exists chat_closed_at timestamptz,
    add column if not exists chat_closed_by text,
    add column if not exists chat_room_name text;

create table if not exists public.chat_moderators (
    singer_id   uuid primary key references public.singers(id) on delete cascade,
    added_by    text,
    added_at    timestamptz not null default now()
);

alter table public.chat_moderators enable row level security;

-- Manik and Geetha (matched by their login mobile numbers)
insert into public.chat_moderators (singer_id, added_by)
values
    ('3e7de65e-53e7-4cc4-9a48-996db5f2700a', 'setup'),
    ('7b3efd0e-67e5-4631-bf42-cb6b0409f596', 'setup')
on conflict (singer_id) do nothing;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - true in the four yes/no columns; moderators = Geetha, Manik
-- ==========================================================

select
    (select relrowsecurity from pg_class where oid = 'public.chat_moderators'::regclass) as moderators_rls,
    (select string_agg(s.singer_name, ', ' order by s.singer_name)
       from public.chat_moderators m join public.singers s on s.id = m.singer_id) as moderators,
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'events' and column_name = 'chat_closed_at'
    ) as closed_at_added,
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'events' and column_name = 'chat_closed_by'
    ) as closed_by_added,
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'events' and column_name = 'chat_room_name'
    ) as room_name_added;
