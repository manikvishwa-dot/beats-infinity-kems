-- ==========================================================
-- BEATS INFINITY - MALE DUETS + 6 SONGS IN ALL
-- ==========================================================
--
-- 1. payments.male_duet_song_ids - songs a male singer wants to
--    sing together with another man. Kept OUT of
--    selected_song_ids (like solo_song_id), so man + woman
--    pairing never sees them.
--
-- 2. confirm_payment_and_submit_songs ("Mark as Paid") required
--    5 or 6 duets. A singer now has 6 songs IN ALL (duets + male
--    duets + the optional solo), so the duets alone can be fewer:
--    the check becomes "at most 6".
--
--    Only that check (and its message) is edited, in place. If
--    the live function doesn't contain it exactly, the whole
--    block stops with an error and NOTHING is changed.
--
-- Run once in the Supabase SQL editor. Safe to run again.
-- ==========================================================

alter table public.payments
    add column if not exists male_duet_song_ids jsonb not null default '[]'::jsonb;


do $migration$
declare
    def text;
    -- [find, replace, required?]
    edits text[][] := array[
        [
            $a$IF jsonb_array_length(v_payment.selected_song_ids) NOT IN (5, 6) THEN$a$,
            $b$IF jsonb_array_length(v_payment.selected_song_ids) > 6 THEN$b$,
            'required'
        ],
        [
            $a$RAISE EXCEPTION '6 duet songs are required.';$a$,
            $b$RAISE EXCEPTION 'At most 6 duet songs are allowed.';$b$,
            'optional'
        ]
    ];
    i int;
begin

    def := pg_get_functiondef(
        'public.confirm_payment_and_submit_songs'::regproc
    );

    -- Already updated (migration run before) - nothing to do
    if position($b$selected_song_ids) > 6 THEN$b$ in def) > 0 then
        raise notice 'confirm_payment_and_submit_songs already accepts up to 6 duets - unchanged.';
        return;
    end if;

    for i in 1 .. array_length(edits, 1) loop

        if position(edits[i][1] in def) = 0 then

            if edits[i][3] = 'required' then
                raise exception
                    'Function text not as expected - could not find: %. Nothing was changed.',
                    edits[i][1];
            end if;

            raise notice 'Skipped (not present): %', edits[i][1];
            continue;

        end if;

        def := replace(def, edits[i][1], edits[i][2]);

    end loop;

    execute def;

    raise notice 'confirm_payment_and_submit_songs updated: accepts up to 6 duets.';

end
$migration$;


-- ==========================================================
-- CHECK - both should say true
-- ==========================================================

select
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = 'payments'
          and column_name = 'male_duet_song_ids'
    ) as male_duet_column,
    position(
        'selected_song_ids) > 6 THEN' in
        pg_get_functiondef('public.confirm_payment_and_submit_songs'::regproc)
    ) > 0 as mark_paid_accepts_up_to_6;
