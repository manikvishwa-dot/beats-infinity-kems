-- ==========================================================
-- BEATS INFINITY - ATTENDANCE + SINGER WALLET
-- ==========================================================
--
-- 1. Attendance per singer per event, on the event roster
--    (event_singers):
--      attendance   'Attended' | 'Dropped out' | 'No-show' | NULL
--    For a Dropped out / No-show singer the Super Admin decides
--    how much of what they paid goes back to their wallet:
--      refund_amount      0 = no refund; NULL = not decided yet
--      refund_reason      why (required with the decision)
--      refund_decided_at / refund_decided_by
--
-- 2. payments.wallet_amount - how much of this payment's fee is
--    covered by the singer's wallet (the rest is paid in cash /
--    UPI). payments.amount stays the full fee, so revenue totals
--    keep working.
--
-- 3. wallet_transactions - the singer wallet ledger. Every
--    change to a balance is one row; balance = sum(amount).
--      'Refund'    +/-  Super Admin refund decision for an event
--                       (a change of mind adds a correcting row)
--      'Applied'   -    used toward a payment
--      'Released'  +    returned when that payment is rejected,
--                       made free, or its fee is reduced
--    Rows are never edited or deleted. No expiry.
--
-- Safe to run more than once. Run in the Supabase SQL editor
-- BEFORE the code that uses it is deployed.
-- ==========================================================

alter table public.event_singers
    add column if not exists attendance text,
    add column if not exists attendance_updated_at timestamptz,
    add column if not exists refund_amount integer,
    add column if not exists refund_reason text,
    add column if not exists refund_decided_at timestamptz,
    add column if not exists refund_decided_by text;

alter table public.event_singers
    drop constraint if exists event_singers_attendance_check;

alter table public.event_singers
    add constraint event_singers_attendance_check
        check (attendance is null or attendance in ('Attended', 'Dropped out', 'No-show'));

alter table public.event_singers
    drop constraint if exists event_singers_refund_amount_check;

alter table public.event_singers
    add constraint event_singers_refund_amount_check
        check (refund_amount is null or refund_amount >= 0);


alter table public.payments
    add column if not exists wallet_amount integer not null default 0;

alter table public.payments
    drop constraint if exists payments_wallet_amount_check;

alter table public.payments
    add constraint payments_wallet_amount_check
        check (wallet_amount >= 0 and wallet_amount <= amount);


create table if not exists public.wallet_transactions (
    id          uuid primary key default gen_random_uuid(),
    singer_id   uuid not null references public.singers(id) on delete cascade,
    amount      integer not null check (amount <> 0),
    kind        text not null check (kind in ('Refund', 'Applied', 'Released')),
    event_id    uuid references public.events(id) on delete set null,
    payment_id  uuid references public.payments(id) on delete set null,
    reason      text,
    created_by  text,
    created_at  timestamptz not null default now()
);

create index if not exists wallet_transactions_singer_id_idx
    on public.wallet_transactions (singer_id);

create index if not exists wallet_transactions_event_id_idx
    on public.wallet_transactions (event_id);

-- Backend uses the service-role key, which bypasses RLS. Enabling
-- RLS with no policies keeps the table closed to the anon key.
alter table public.wallet_transactions enable row level security;
