-- ==========================================================
-- BEATS INFINITY - PAYMENT QR CODE (changeable by Super Admin)
-- ==========================================================
--
-- payment_settings holds the one QR image singers scan on the
-- payment page, plus the UPI ID and name the GPay button pays to,
-- so the two always point at the same account.
--
-- payment_settings_log keeps every change: who, when, and the
-- account before and after.
--
-- Adds two new, empty tables only - no existing data is changed.
-- Until the Super Admin saves a new QR, the payment page keeps the
-- current built-in QR and UPI ID. Safe to run more than once.
-- Run once in the Supabase SQL editor.
-- ==========================================================

create table if not exists public.payment_settings (
    id            smallint primary key default 1 check (id = 1),
    qr_url        text not null,
    qr_public_id  text,
    upi_id        text not null,
    upi_name      text not null,
    updated_at    timestamptz not null default now(),
    updated_by    uuid references public.admin_users(id) on delete set null
);

create table if not exists public.payment_settings_log (
    id               bigserial primary key,
    changed_at       timestamptz not null default now(),
    changed_by       uuid references public.admin_users(id) on delete set null,
    changed_by_name  text,
    old_upi_id       text,
    old_upi_name     text,
    old_qr_url       text,
    new_upi_id       text not null,
    new_upi_name     text not null,
    new_qr_url       text not null
);

create index if not exists payment_settings_log_changed_idx on public.payment_settings_log (changed_at desc);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps both tables closed to the public API.
alter table public.payment_settings enable row level security;
alter table public.payment_settings_log enable row level security;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true
-- ==========================================================

select (
    select count(*) from information_schema.tables
    where table_schema = 'public' and table_name in ('payment_settings', 'payment_settings_log')
) = 2 as payment_qr_tables_added;
