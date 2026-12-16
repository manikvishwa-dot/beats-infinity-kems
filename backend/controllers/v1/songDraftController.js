const { supabase } = require("../../config/supabase");
const { getActiveEventId } = require("../../utils/activeEvent");

// ==========================================================
// SONG DRAFTS - a singer's unfinished song list
// ==========================================================
//
// GET /api/v1/song-drafts?singer_id=UUID
// PUT /api/v1/song-drafts   { singer_id, songs, preferred_pool }
//
// Typed songs (+ ★ stars) saved before payment, for the active
// event, so they stay in the singer's login. Only the singer's
// own draft is ever returned - drafts are never shown to other
// singers or put in the song pool.
//
// Once the singer has tapped "I have made the payment" (payment
// Pending or Paid for this event) the draft is ignored: their
// songs are submitted and locked. If that payment is rejected,
// the draft comes back so they don't have to retype everything.
// ==========================================================

const MAX_DRAFT_SONGS = 7;      // 6 songs in all (7 kept for lists saved under the old 6 duets + 1 solo rule)
const MAX_PREFERRED_POOL = 3;
const MAX_TEXT = 200;

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const cleanText = value =>
    value === null || value === undefined ? "" : String(value).trim();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const tableMissing = error =>
    Boolean(error) && /song_drafts/i.test(error.message || "") &&
    /exist|find|schema cache/i.test(error.message || "");

const MIGRATION_MESSAGE =
    "Saving songs needs a one-time database update - run backend/migrations/2026-12-16_song_drafts.sql in Supabase.";


// ----------------------------------------------------------
// The singer + active event, and whether their songs are
// already submitted (payment Pending or Paid)
// ----------------------------------------------------------

const loadContext = async singerId => {

    if (!singerId || !UUID.test(singerId)) throw httpError(400, "singer_id is required.");

    const { data: singer, error: singerError } = await supabase
        .from("singers")
        .select("id")
        .eq("id", singerId)
        .maybeSingle();

    if (singerError) throw singerError;
    if (!singer) throw httpError(404, "Singer not found. Please log in again.");

    const eventId = await getActiveEventId();

    if (!eventId) return { eventId: null, locked: false };

    const { data: payment, error: paymentError } = await supabase
        .from("payments")
        .select("id")
        .eq("singer_id", singerId)
        .eq("event_id", eventId)
        .in("status", ["Pending", "Paid"])
        .limit(1)
        .maybeSingle();

    if (paymentError) throw paymentError;

    return { eventId, locked: Boolean(payment) };

};


// ----------------------------------------------------------
// Keep only well-formed entries
// ----------------------------------------------------------

const cleanSongs = songs => {

    if (!Array.isArray(songs)) throw httpError(400, "songs must be a list.");
    if (songs.length > MAX_DRAFT_SONGS) throw httpError(400, `A song list can have at most ${MAX_DRAFT_SONGS} songs.`);

    return songs.map(song => {

        const title = cleanText(song?.title).slice(0, MAX_TEXT);
        const movie = cleanText(song?.movie).slice(0, MAX_TEXT);
        const kind = ["solo", "male_duet"].includes(song?.kind) ? song.kind : "duet";

        if (!title) throw httpError(400, "Every song needs a title.");

        return { title, movie, kind, preferred: kind === "duet" && song?.preferred === true };

    });

};

const cleanPreferredPool = ids => {

    if (ids === undefined || ids === null) return [];
    if (!Array.isArray(ids)) throw httpError(400, "preferred_pool must be a list.");

    const clean = [...new Set(ids.map(cleanText).filter(id => UUID.test(id)))];

    if (clean.length > MAX_PREFERRED_POOL) throw httpError(400, "Too many starred songs.");

    return clean;

};


// ==========================================================
// GET /api/v1/song-drafts?singer_id=UUID
// ==========================================================

const getDraft = async (req, res) => {

    try {

        const { eventId, locked } = await loadContext(cleanText(req.query.singer_id));

        if (!eventId || locked) {
            return res.status(200).json({ success: true, locked, songs: [], preferred_pool: [] });
        }

        const { data, error } = await supabase
            .from("song_drafts")
            .select("songs,preferred_pool,updated_at")
            .eq("singer_id", cleanText(req.query.singer_id))
            .eq("event_id", eventId)
            .maybeSingle();

        // Table not created yet - behave as "no draft" so My Songs still works
        if (tableMissing(error)) {
            console.warn("SONG DRAFTS:", MIGRATION_MESSAGE);
            return res.status(200).json({ success: true, locked: false, songs: [], preferred_pool: [] });
        }

        if (error) throw error;

        return res.status(200).json({
            success: true,
            locked: false,
            songs: Array.isArray(data?.songs) ? data.songs : [],
            preferred_pool: Array.isArray(data?.preferred_pool) ? data.preferred_pool : [],
            updated_at: data?.updated_at || null
        });

    }
    catch (error) {

        if (!error.status) console.error("SONG DRAFTS - GET:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to load your saved songs."
        });

    }

};


// ==========================================================
// PUT /api/v1/song-drafts   { singer_id, songs, preferred_pool }
//
// Replaces the whole draft. An empty list clears it.
// ==========================================================

const saveDraft = async (req, res) => {

    try {

        const singerId = cleanText(req.body?.singer_id);
        const songs = cleanSongs(req.body?.songs);
        const preferredPool = cleanPreferredPool(req.body?.preferred_pool);

        const { eventId, locked } = await loadContext(singerId);

        if (!eventId) throw httpError(409, "There's no active event right now.");
        if (locked) throw httpError(409, "Your songs are already submitted for this event.");

        const { error } = await supabase
            .from("song_drafts")
            .upsert({
                singer_id: singerId,
                event_id: eventId,
                songs,
                preferred_pool: preferredPool,
                updated_at: new Date().toISOString()
            }, { onConflict: "singer_id,event_id" });

        if (tableMissing(error)) throw httpError(503, MIGRATION_MESSAGE);
        if (error) throw error;

        return res.status(200).json({ success: true, message: "Songs saved." });

    }
    catch (error) {

        if (!error.status) console.error("SONG DRAFTS - SAVE:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to save your songs."
        });

    }

};


module.exports = {
    getDraft,
    saveDraft
};
