-- ==========================================================
-- BEATS INFINITY - PREFERRED SONGS (★)
-- ==========================================================
--
-- payments.preferred_song_ids - up to 2 of the singer's 6 duet
-- songs that they starred as their top priority. A JSON array of
-- song ids, always a subset of selected_song_ids. Empty = no
-- preference given.
--
-- Safe to run more than once. Run in the Supabase SQL editor.
-- ==========================================================

alter table public.payments
    add column if not exists preferred_song_ids jsonb not null default '[]'::jsonb;

select pg_notify('pgrst', 'reload schema');


-- ==========================================================
-- CHECK - should say true
-- ==========================================================

select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'payments' and column_name = 'preferred_song_ids'
) as preferred_song_ids_added;
