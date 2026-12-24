-- ==========================================================
-- BEATS INFINITY - SHORT-LIVED SERVER STATE
-- ==========================================================
--
-- Quick Login challenges (5 minutes), wrong date-of-birth tries
-- (1 hour), Mr.Brain's question limit (10 minutes) and "is typing"
-- (7 seconds). Needed before the backend runs on Supabase, where
-- requests can reach different copies of it.
--
-- Adds one new table only - no existing data is changed.
-- Safe to run more than once. Run in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.server_state (
    scope       text not null,
    key         text not null,
    item        text not null default '',
    value       jsonb,
    expires_at  timestamptz not null,
    primary key (scope, key, item)
);

create index if not exists server_state_expires_idx on public.server_state (expires_at);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps this table closed to the public API.
alter table public.server_state enable row level security;
revoke all on public.server_state from anon, authenticated;
grant select, insert, update, delete on public.server_state to service_role;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true
-- ==========================================================

select (select relrowsecurity from pg_class where oid = 'public.server_state'::regclass) as server_state_rls;
