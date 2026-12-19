// ==========================================================
// BEATS INFINITY - SINGERS CHANGE THEIR OWN SONGS AFTER PAYMENT
// ==========================================================
//
// GET /api/v1/song-changes?singer_id=UUID
//     The singer's songs for the active event (duets, male
//     duets, solo) and whether each one can still be changed.
//
// PUT /api/v1/song-changes
//     { singer_id, old_song_id, title, movie }
//     Swaps one song for a new one, in the same section. Takes
//     effect straight away and is written to the change log.
//
//     { singer_id, old_song_id, pool_song_id } instead takes a
//     song another singer picked (Available Songs), with every
//     pool rule - it becomes a Pending pairing for the team to
//     approve, just like at the first song selection.
//
// RULE: once a song is paired - or a pairing on it is waiting
// for the team's approval - only an admin can change it. An
// approved solo is locked the same way.
//
// Works for a Pending or a Paid payment. On a Paid payment the
// duet's song request is moved to the new song as well.
// ==========================================================

const { supabase } = require("../../config/supabase");
const { getActiveEventId } = require("../../utils/activeEvent");
const { songKey } = require("../../utils/songMatch");
const {
    findCatalogueConflicts,
    loadEvent,
    loadSinger: loadPoolSinger,
    loadEventState,
    reservePoolSong
} = require("./songPoolController");

const ACTIVE = ["Pending", "Approved"];
const MAX_TEXT = 200;

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const cleanText = value =>
    value === null || value === undefined ? "" : String(value).trim();

const idsOf = value =>
    Array.isArray(value) ? value.map(String).filter(Boolean) : [];

const keyOf = song => `${songKey(song?.title)}|${songKey(song?.movie)}`;

const SECTION_LABEL = { duet: "duet", male_duet: "male duet", solo: "solo" };

// Same limit as the payment step: up to 2 duets can be ★ preferred
const MAX_PREFERRED = 2;


// ----------------------------------------------------------
// Everything about the singer's songs this event
// ----------------------------------------------------------

const loadSongs = async singerId => {

    if (!singerId) throw httpError(400, "singer_id is required.");

    const { data: singer, error: singerError } = await supabase
        .from("singers")
        .select("id,singer_name,gender")
        .eq("id", singerId)
        .maybeSingle();

    if (singerError) throw singerError;
    if (!singer) throw httpError(404, "Singer not found. Please log in again.");

    const eventId = await getActiveEventId();

    if (!eventId) return { singer, eventId: null, payment: null, songs: [] };

    const { data: payment, error: paymentError } = await supabase
        .from("payments")
        .select("*")
        .eq("singer_id", singerId)
        .eq("event_id", eventId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (paymentError) throw paymentError;

    // Only after the singer has paid (or said they have)
    if (!payment || !["Pending", "Paid"].includes(payment.status)) {
        return { singer, eventId, payment: null, songs: [] };
    }

    const slots = [
        ...idsOf(payment.selected_song_ids).map(id => ({ id, kind: "duet" })),
        ...idsOf(payment.male_duet_song_ids).map(id => ({ id, kind: "male_duet" })),
        ...(payment.solo_song_id ? [{ id: String(payment.solo_song_id), kind: "solo" }] : [])
    ];

    const songIds = slots.map(slot => slot.id);

    // My active pairings (Pending or Approved), on any song
    const { data: pairings, error: pairingsError } = await supabase
        .from("pairings")
        .select("id,song_id,source_song_id,requester_song_id,status,male_singer_id,female_singer_id")
        .eq("event_id", eventId)
        .or(`male_singer_id.eq.${singerId},female_singer_id.eq.${singerId}`)
        .in("status", ACTIVE);

    if (pairingsError) throw pairingsError;

    const pairingSongIds = [
        ...new Set((pairings || []).flatMap(row =>
            [row.song_id, row.source_song_id, row.requester_song_id].filter(Boolean)
        ))
    ];

    const lookup = [...new Set([...songIds, ...pairingSongIds])];

    let songRows = [];

    if (lookup.length > 0) {
        let { data, error } = await supabase
            .from("songs")
            .select("id,title,movie,solo_status")
            .in("id", lookup);
        if (error && /solo_status/i.test(error.message || "")) {
            ({ data, error } = await supabase.from("songs").select("id,title,movie").in("id", lookup));
        }
        if (error) throw error;
        songRows = data || [];
    }

    const songMap = new Map(songRows.map(song => [String(song.id), song]));

    // Locked by id (the song itself is in a pairing) or by title
    // (I'm paired on this song through someone else's copy)
    const lockById = new Map();
    const lockByTitle = new Map();

    (pairings || []).forEach(row => {
        const status = row.status;
        const better = current => current === "Approved" ? current : status;
        [row.song_id, row.source_song_id, row.requester_song_id]
            .filter(Boolean)
            .map(String)
            .forEach(id => lockById.set(id, better(lockById.get(id))));
        const title = songKey(songMap.get(String(row.song_id))?.title);
        if (title) lockByTitle.set(title, better(lockByTitle.get(title)));
    });

    const starred = new Set(idsOf(payment.preferred_song_ids));

    const songs = slots
        .map(({ id, kind }) => {

            const song = songMap.get(id);

            if (!song) return null;

            const pairingStatus = lockById.get(id) || lockByTitle.get(songKey(song.title)) || null;

            let reason = null;

            if (pairingStatus === "Approved") reason = "Paired";
            else if (pairingStatus === "Pending") reason = "Waiting for team approval";
            else if (kind === "solo" && song.solo_status === "Approved") reason = "Solo approved";

            return {
                song_id: id,
                kind,
                title: song.title || "",
                movie: song.movie || "",
                locked: Boolean(reason),
                reason,
                // ★ only duets can be preferred
                preferred: kind === "duet" && starred.has(id)
            };

        })
        .filter(Boolean);

    return { singer, eventId, payment, songs };

};


// ==========================================================
// GET /api/v1/song-changes?singer_id=UUID
// ==========================================================

const getMySongs = async (req, res) => {

    try {

        const { payment, songs } = await loadSongs(cleanText(req.query.singer_id));

        return res.status(200).json({
            success: true,
            can_change: Boolean(payment),
            payment_status: payment?.status || null,
            max_preferred: MAX_PREFERRED,
            songs
        });

    }
    catch (error) {

        if (!error.status) console.error("SONG CHANGES - LIST:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to load your songs."
        });

    }

};


// ==========================================================
// PUT /api/v1/song-changes
// ==========================================================

const changeMySong = async (req, res) => {

    let newSongId = null;
    let poolPairingId = null;

    try {

        const singerId = cleanText(req.body?.singer_id);
        const oldSongId = cleanText(req.body?.old_song_id);
        const title = cleanText(req.body?.title).slice(0, MAX_TEXT);
        const movie = cleanText(req.body?.movie).slice(0, MAX_TEXT);

        // Another singer's song from Available Songs, instead of a typed one
        const poolSongId = cleanText(req.body?.pool_song_id);

        if (!oldSongId) throw httpError(400, "old_song_id is required.");
        if (!poolSongId && !title) throw httpError(400, "Enter the new song's name.");
        if (!poolSongId && !movie) throw httpError(400, "Enter the movie name.");

        const { singer, eventId, payment, songs } = await loadSongs(singerId);

        if (!payment) {
            throw httpError(409, "You can change songs here after you've made the payment. Until then, change them in My Songs.");
        }

        const current = songs.find(song => song.song_id === oldSongId);

        if (!current) throw httpError(404, "That song isn't in your list any more - please reload.");

        if (current.locked) {
            const why = current.reason === "Waiting for team approval"
                ? "This song is waiting for the team's approval"
                : current.reason === "Solo approved"
                    ? "Your solo has already been approved"
                    : "This song is already paired";
            throw httpError(409, `${why} - only the Beats Infinity team can change it now. Please contact the organisers.`);
        }

        let newSong;

        if (poolSongId) {

            if (current.kind === "solo") {
                throw httpError(400, "Solos aren't in Available Songs - type the new solo instead.");
            }

            const event = await loadEvent(eventId);
            if (!event) throw httpError(409, "There's no active event right now.");

            const poolSinger = await loadPoolSinger(singer.id);

            if (current.kind === "male_duet" && poolSinger.gender !== "male") {
                throw httpError(400, "Male duets are only for male singers.");
            }

            const state = await loadEventState(eventId);

            const { copy, row } = await reservePoolSong({
                singer: poolSinger,
                event,
                state,
                songId: poolSongId,
                kind: current.kind,
                myTitles: songs.filter(song => song.song_id !== oldSongId).map(song => song.title)
            });

            newSong = copy;
            newSongId = copy.id;
            poolPairingId = row?.id || null;

        }
        else {

            const newKey = keyOf({ title, movie });

            if (songs.some(song => song.song_id !== oldSongId && keyOf(song) === newKey)) {
                throw httpError(409, "This song is already in your list.");
            }

            if (keyOf(current) === newKey) {
                throw httpError(409, "That's the same song - enter a different one.");
            }

            // No-duplicates rule (events where it's on)
            const conflicts = await findCatalogueConflicts(eventId, singer.id, [{ title, movie }]);

            if (conflicts.length > 0) {
                const first = conflicts[0];
                throw httpError(409,
                    `A similar song already exists in the catalogue: "${first.matched_title}"` +
                    `${first.matched_movie ? ` (${first.matched_movie})` : ""}. Please choose a different song.`
                );
            }

            // ---- the new song ----
            const { data: typedSong, error: songError } = await supabase
                .from("songs")
                .insert({
                    title,
                    movie,
                    album: movie,
                    music_director: null,
                    language: "Tamil",
                    thumbnail: "",
                    provider: "Singer change",
                    karaoke_available: true,
                    difficulty: "Medium",
                    male_singers: [],
                    female_singers: [],
                    theme_tags: [],
                    is_duet: current.kind !== "solo",
                    song_type: current.kind === "solo" ? "Solo" : "Duet",
                    event_id: eventId
                })
                .select("id,title,movie")
                .single();

            if (songError) throw songError;

            newSong = typedSong;
            newSongId = newSong.id;

        }

        // ---- the payment: same place, same section ----
        const swap = list => idsOf(list).map(id => (id === oldSongId ? String(newSong.id) : id));

        const update = {};

        if (current.kind === "duet") update.selected_song_ids = swap(payment.selected_song_ids);
        if (current.kind === "male_duet") update.male_duet_song_ids = swap(payment.male_duet_song_ids);
        if (current.kind === "solo") update.solo_song_id = newSong.id;

        if (Array.isArray(payment.preferred_song_ids)) {
            update.preferred_song_ids = swap(payment.preferred_song_ids);
        }

        // Only if nobody else changed the payment meanwhile
        const { data: saved, error: updateError } = await supabase
            .from("payments")
            .update(update)
            .eq("id", payment.id)
            .eq("status", payment.status)
            .select("id")
            .maybeSingle();

        if (updateError) throw updateError;
        if (!saved) throw httpError(409, "Your payment was just updated by the team - please reload and try again.");

        newSongId = null; // in use now - keep it
        poolPairingId = null;

        // Paid duets also have a song request - move it along
        if (current.kind === "duet" && payment.status === "Paid") {
            const { error: requestError } = await supabase
                .from("song_requests")
                .update({ song_id: newSong.id })
                .eq("singer_id", singer.id)
                .eq("song_id", oldSongId);
            if (requestError) console.error("SONG CHANGES - SONG REQUEST:", requestError.message);
        }

        // ---- change log (admins see it under Final Pairing List) ----
        const { error: logError } = await supabase
            .from("pairing_change_log")
            .insert({
                event_id: eventId,
                action: "song_changed",
                kind: current.kind === "solo" ? "solo" : "duet",
                before_value: {
                    singer: singer.singer_name,
                    gender: singer.gender,
                    section: SECTION_LABEL[current.kind],
                    song: current.title,
                    movie: current.movie
                },
                after_value: {
                    singer: singer.singer_name,
                    gender: singer.gender,
                    section: SECTION_LABEL[current.kind],
                    song: newSong.title,
                    movie: newSong.movie || "",
                    song_changed: true,
                    ...(poolSongId ? { from_available_songs: true } : {})
                },
                song_id: newSong.id,
                changed_by: null,
                changed_by_name: `${singer.singer_name} (singer)`
            });

        if (logError) console.error("SONG CHANGES - LOG:", logError.message);

        return res.status(200).json({
            success: true,
            message: poolSongId
                ? `Changed "${current.title}" to "${newSong.title}" - the team will confirm your pairing.`
                : `Changed "${current.title}" to "${newSong.title}".`,
            song: poolSongId
                ? { song_id: newSong.id, kind: current.kind, title: newSong.title, movie: newSong.movie || "", locked: true, reason: "Waiting for team approval" }
                : { song_id: newSong.id, kind: current.kind, title: newSong.title, movie: newSong.movie || "", locked: false, reason: null }
        });

    }
    catch (error) {

        // The new song never made it onto the payment - remove it
        // (and its pool pairing first, which points at it)
        if (poolPairingId) await supabase.from("pairings").delete().eq("id", poolPairingId);
        if (newSongId) await supabase.from("songs").delete().eq("id", newSongId);

        if (!error.status) console.error("SONG CHANGES - CHANGE:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to change this song. Please try again."
        });

    }

};


// ==========================================================
// PUT /api/v1/song-changes/preferred
//
// Body: { singer_id, song_ids: [up to 2 of my duet song ids] }
//
// After submitting, a singer who forgot to ★ their favourite
// duets (or changed their mind) sets them here. Replaces the
// whole list, so [] removes all stars.
// ==========================================================

const setMyPreferred = async (req, res) => {

    try {

        const singerId = cleanText(req.body?.singer_id);
        const raw = req.body?.song_ids;

        if (!Array.isArray(raw)) throw httpError(400, "song_ids must be a list.");

        const wanted = [...new Set(raw.map(id => cleanText(id)).filter(Boolean))];

        if (wanted.length > MAX_PREFERRED) {
            throw httpError(400, `You can star up to ${MAX_PREFERRED} songs.`);
        }

        const { payment, songs } = await loadSongs(singerId);

        if (!payment) {
            throw httpError(409, "You can star songs here after you've made the payment. Until then, star them in My Songs.");
        }

        const duetIds = new Set(songs.filter(song => song.kind === "duet").map(song => song.song_id));

        if (wanted.some(id => !duetIds.has(id))) {
            throw httpError(400, "Only your duet songs can be starred - please reload and try again.");
        }

        // Only if nobody else changed the payment meanwhile
        const { data: saved, error: updateError } = await supabase
            .from("payments")
            .update({ preferred_song_ids: wanted })
            .eq("id", payment.id)
            .eq("status", payment.status)
            .select("id")
            .maybeSingle();

        if (updateError) {
            if (/preferred_song_ids/i.test(updateError.message || "")) {
                throw httpError(503, "Starring songs isn't switched on yet - please try again later.");
            }
            throw updateError;
        }

        if (!saved) throw httpError(409, "Your payment was just updated by the team - please reload and try again.");

        return res.status(200).json({
            success: true,
            message: wanted.length
                ? `Saved - ${wanted.length === 1 ? "1 preferred song" : `${wanted.length} preferred songs`} ★`
                : "Stars removed.",
            preferred_song_ids: wanted
        });

    }
    catch (error) {

        if (!error.status) console.error("SONG CHANGES - PREFERRED:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to save your stars. Please try again."
        });

    }

};


module.exports = { getMySongs, changeMySong, setMyPreferred };
