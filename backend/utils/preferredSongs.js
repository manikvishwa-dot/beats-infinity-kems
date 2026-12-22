const { supabase } = require("../config/supabase");
const { findOwnPick } = require("./songMatch");

// ==========================================================
// ★ PREFERRED SONGS - did this singer star this song?
// ==========================================================
//
// Stars are kept on the singer's payment as ids of their OWN song
// records, while a pairing may point at the partner's record - so
// the song is matched to the singer's own pick first.
// ==========================================================

const idsOf = value => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);

// payments: newest first. Returns isPreferred(eventId, singerId, song)
// with song = { song_id, title, movie }
const buildPreferredCheck = (payments, songById) => {

    const picksByKey = new Map();

    payments.forEach(payment => {

        const key = `${payment.event_id}:${payment.singer_id}`;
        if (picksByKey.has(key)) return;

        const starred = new Set(idsOf(payment.preferred_song_ids));

        picksByKey.set(key, starred.size === 0 ? [] : idsOf(payment.selected_song_ids).map(id => ({
            song_id: id,
            title: songById.get(id)?.title || "",
            movie: songById.get(id)?.movie || "",
            starred: starred.has(id)
        })));

    });

    return (eventId, singerId, song) =>
        Boolean(findOwnPick(song, picksByKey.get(`${eventId}:${singerId}`) || [])?.starred);

};

// The ★ is only extra detail: if it can't be loaded the page still
// works, just without stars.
const loadPreferredCheck = async eventIds => {

    const ids = [...new Set((eventIds || []).filter(Boolean))];

    if (ids.length === 0) return () => false;

    try {

        const { data: payments, error } = await supabase
            .from("payments")
            .select("event_id,singer_id,selected_song_ids,preferred_song_ids,created_at")
            .in("event_id", ids)
            .order("created_at", { ascending: false });

        if (error) throw error;

        const songIds = [...new Set(
            (payments || [])
                .filter(payment => idsOf(payment.preferred_song_ids).length > 0)
                .flatMap(payment => idsOf(payment.selected_song_ids))
        )];

        const songById = new Map();

        for (let i = 0; i < songIds.length; i += 200) {
            const { data: songs, error: songsError } = await supabase
                .from("songs")
                .select("id,title,movie")
                .in("id", songIds.slice(i, i + 200));
            if (songsError) throw songsError;
            (songs || []).forEach(song => songById.set(String(song.id), song));
        }

        return buildPreferredCheck(payments || [], songById);

    }
    catch (error) {

        console.error("PREFERRED SONGS:", error.message);

        return () => false;

    }

};

// Available Songs a singer starred but hasn't paid for yet are only
// in their draft: Set of pairing ids
const loadDraftStars = async eventId => {

    const { data, error } = await supabase
        .from("song_drafts")
        .select("preferred_pool")
        .eq("event_id", eventId);

    if (error) console.error("PREFERRED SONGS - DRAFTS:", error.message);

    return new Set((data || []).flatMap(row => idsOf(row.preferred_pool)));

};

module.exports = {
    buildPreferredCheck,
    loadPreferredCheck,
    loadDraftStars
};
