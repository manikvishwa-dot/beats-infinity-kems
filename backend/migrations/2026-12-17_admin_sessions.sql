-- ==========================================================
-- BEATS INFINITY - ADMIN SESSIONS (several logins at once)
-- ==========================================================
--
-- One row per admin login, so the same admin account can be
-- logged in on several phones/laptops at the same time. Logging
-- in on a new device no longer logs the others out.
--
-- A session ends after 30 minutes without use (the server pushes
-- expires_at ahead while the admin is active). Only a SHA-256
-- hash of each login token is stored.
--
-- Adds one new table only - no existing data is changed. Admins
-- logged in right now stay logged in. Safe to run more than once.
-- Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.admin_sessions (
    token_hash    text primary key,
    admin_id      uuid not null references public.admin_users(id) on delete cascade,
    created_at    timestamptz not null default now(),
    last_seen_at  timestamptz not null default now(),
    expires_at    timestamptz not null,
    user_agent    text
);

create index if not exists admin_sessions_admin_idx on public.admin_sessions (admin_id);
create index if not exists admin_sessions_expires_idx on public.admin_sessions (expires_at);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps this table closed to the public API.
alter table public.admin_sessions enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true
-- ==========================================================

select (select relrowsecurity from pg_class where oid = 'public.admin_sessions'::regclass) as admin_sessions_rls;
