-- ==========================================================
-- BEATS INFINITY - CHAT: emoji reactions on messages
-- ==========================================================
--
-- One reaction per person per message (👍 ❤️ 😂 😮 😢 🙏 🔥 👏).
-- Picking another emoji replaces it; picking the same one removes it.
-- Deleted with the message.
--
-- Adds one new table only - no existing data is changed. Safe to
-- run more than once. Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.chat_reactions (
    message_id   bigint not null references public.chat_messages(id) on delete cascade,
    member_key   text not null,                 -- 'singer:<id>' | 'admin:<id>'
    member_name  text,
    emoji        text not null,
    reacted_at   timestamptz not null default now(),
    primary key (message_id, member_key)
);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps this table closed to the public API.
alter table public.chat_reactions enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true
-- ==========================================================

select (select relrowsecurity from pg_class where oid = 'public.chat_reactions'::regclass) as reactions_rls;
