const { supabase } = require("../../config/supabase");
const { getActiveEventId } = require("../../utils/activeEvent");
const { songKey, findBestMatch, isBlocking } = require("../../utils/songMatch");
const { loadPreferredCheck, loadDraftStars } = require("../../utils/preferredSongs");

// ==========================================================
// AVAILABLE SONGS FOR PAIRING (song pool)
// ==========================================================
//
// While choosing their 6 duets, a singer may take up to
// poolLimitFor(singer) of them from the pool (women 5, men 3): duets that singers of the
// OPPOSITE gender picked for the active event. Taking one makes
// a Pending pairing at once (an admin approves or rejects it),
// and gives the taker their own copy of the song, which becomes
// one of their 6 duets. Solos are never in the pool.
//
// Privacy: pool responses carry song title/movie and an id only
// - never who picked the song. Partner names show only once an
// admin approves, on the singer's existing Song List.
//
// The original singer's selection (payments.selected_song_ids)
// is never changed.
// ==========================================================

// How many of their duets a singer may take from others (male
// duet joins don't count toward it, only toward the 6 in all)
const POOL_LIMIT_FEMALE = 5;
const POOL_LIMIT_MALE = 3;
const POOL_LIMIT = POOL_LIMIT_MALE; // kept for older callers

const poolLimitFor = singer =>
    String(singer?.gender || "").trim().toLowerCase() === "female" ? POOL_LIMIT_FEMALE : POOL_LIMIT_MALE;
const TOTAL_SONGS = 6;         // every song a singer has, all kinds
const ACTIVE = ["Pending", "Approved"];

const MESSAGES = {
    selected: "You have successfully selected this song for pairing.",
    taken: "This song has already been paired.",
    gone: "This song is no longer available.",
    similar: "A similar song already exists in the catalogue.",
    cancelled: "Pairing cancelled successfully.",
    limit: count => `You can pick up to ${count} songs from Available Songs for Pairing.`,
    sameSinger: "Please select a different song - you have already chosen 1 song from this singer.",
    maleOnly: "Male duets are only for male singers.",
    full: `You already have ${TOTAL_SONGS} songs.`,
    locked: "Your songs are already submitted for this event."
};

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const cleanText = value =>
    value === null || value === undefined ? "" : String(value).trim();

const genderOf = singer =>
    String(singer?.gender || "").trim().toLowerCase();

const opposite = gender =>
    gender === "male" ? "female" : gender === "female" ? "male" : null;

const missingColumn = (error, column) =>
    Boolean(error) && new RegExp(column, "i").test(error.message || "");


// ----------------------------------------------------------
// ACTIVE EVENT (+ whether the no-duplicates rule is on)
// ----------------------------------------------------------

const loadEvent = async eventId => {

    const id = eventId || await getActiveEventId();

    if (!id) return null;

    let { data, error } = await supabase
        .from("events")
        .select("id,name,unique_song_rule")
        .eq("id", id)
        .maybeSingle();

    // Migration not run yet - rule off
    if (missingColumn(error, "unique_song_rule")) {
        ({ data, error } = await supabase
            .from("events")
            .select("id,name")
            .eq("id", id)
            .maybeSingle());
    }

    if (error) throw error;

    return data
        ? { id: data.id, name: data.name, uniqueSongRule: data.unique_song_rule === true }
        : null;

};


// ----------------------------------------------------------
// EVERYTHING THE POOL IS BUILT FROM, FOR ONE EVENT
//
// picksBySinger: singerId -> { status, duetIds[], soloId }
//   (latest non-walk-in payment, Pending or Paid)
// ----------------------------------------------------------

const loadEventState = async eventId => {

    const loadPayments = columns => supabase
        .from("payments")
        .select(columns)
        .eq("event_id", eventId)
        .in("status", ["Pending", "Paid"])
        .or("payment_type.is.null,payment_type.neq.Walk-in")
        .order("created_at", { ascending: false });

    let { data: payments, error: paymentsError } =
        await loadPayments("singer_id,status,selected_song_ids,solo_song_id,male_duet_song_ids,created_at");

    // Male duets come from a migration - work without them until then
    if (missingColumn(paymentsError, "male_duet_song_ids")) {
        ({ data: payments, error: paymentsError } =
            await loadPayments("singer_id,status,selected_song_ids,solo_song_id,created_at"));
    }

    if (paymentsError) throw paymentsError;

    const picksBySinger = new Map();

    (payments || []).forEach(payment => {
        if (picksBySinger.has(payment.singer_id)) return;
        picksBySinger.set(payment.singer_id, {
            status: payment.status,
            createdAt: payment.created_at,
            duetIds: Array.isArray(payment.selected_song_ids)
                ? payment.selected_song_ids.map(String)
                : [],
            soloId: payment.solo_song_id || null,
            maleDuetIds: Array.isArray(payment.male_duet_song_ids)
                ? payment.male_duet_song_ids.map(String)
                : []
        });
    });

    let { data: pairings, error: pairingsError } = await supabase
        .from("pairings")
        .select("id,song_id,male_singer_id,female_singer_id,status,source,created_at,source_song_id,requester_song_id,requested_by,requested_at,decided_by,decided_at")
        .eq("event_id", eventId);

    if (missingColumn(pairingsError, "source_song_id|requester_song_id|requested_by|requested_at|decided_by|decided_at")) {
        throw httpError(503, "Available Songs needs a one-time database update - run backend/migrations/2026-12-08_song_pool.sql in Supabase.");
    }

    if (pairingsError) throw pairingsError;

    pairings = pairings || [];

    const songIds = new Set();

    picksBySinger.forEach(picks => {
        picks.duetIds.forEach(id => songIds.add(id));
        picks.maleDuetIds.forEach(id => songIds.add(id));
        if (picks.soloId) songIds.add(picks.soloId);
    });

    pairings.forEach(row => {
        [row.song_id, row.source_song_id, row.requester_song_id]
            .filter(Boolean)
            .forEach(id => songIds.add(id));
    });

    const songMap = new Map();

    const ids = [...songIds];

    for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase
            .from("songs")
            .select("id,title,movie")
            .in("id", ids.slice(i, i + 200));
        if (error) throw error;
        (data || []).forEach(song => songMap.set(song.id, song));
    }

    const singerIds = new Set(picksBySinger.keys());

    pairings.forEach(row => {
        [row.male_singer_id, row.female_singer_id, row.requested_by]
            .filter(Boolean)
            .forEach(id => singerIds.add(id));
    });

    const singerMap = new Map();

    if (singerIds.size > 0) {
        const { data, error } = await supabase
            .from("singers")
            .select("id,singer_name,gender")
            .in("id", [...singerIds]);
        if (error) throw error;
        (data || []).forEach(singer => singerMap.set(singer.id, singer));
    }

    return { picksBySinger, pairings, songMap, singerMap };

};


// ----------------------------------------------------------
// POOL - every opposite-gender-eligible duet nobody has taken
//
// A song is out of the pool when it is in an active (Pending /
// Approved) pairing, or its owner is already paired on that
// title some other way (e.g. an admin approved a Potential
// Match on the partner's copy of the song).
// ----------------------------------------------------------

// Every opposite-gender-eligible duet, available or not:
// taken = already in a Pending/Approved pairing (shown to singers
// as "Selected", never with names)
const buildCatalogue = ({ picksBySinger, pairings, songMap, singerMap }) => {

    const active = pairings.filter(row => ACTIVE.includes(row.status));

    const takenIds = new Set();
    const covered = new Set();

    active.forEach(row => {

        [row.song_id, row.source_song_id, row.requester_song_id]
            .filter(Boolean)
            .forEach(id => takenIds.add(id));

        const key = songKey(songMap.get(row.song_id)?.title);

        if (key) {
            covered.add(`${row.male_singer_id}:${key}`);
            covered.add(`${row.female_singer_id}:${key}`);
        }

    });

    const pool = [];

    picksBySinger.forEach((picks, ownerId) => {

        const ownerGender = genderOf(singerMap.get(ownerId));

        if (ownerGender !== "male" && ownerGender !== "female") return;

        // kind "duet" = man + woman; "male_duet" = two men together
        const own = [
            ...picks.duetIds.map(songId => [songId, "duet"]),
            ...(ownerGender === "male" ? picks.maleDuetIds : []).map(songId => [songId, "male_duet"])
        ];

        own.forEach(([songId, kind]) => {

            const song = songMap.get(songId);

            if (!song?.title) return;

            pool.push({
                kind,
                taken:
                    takenIds.has(songId) ||
                    covered.has(`${ownerId}:${songKey(song.title)}`),
                song_id: songId,
                title: song.title,
                movie: song.movie || "",
                ownerId,
                ownerGender,
                ownerSince: picks.createdAt
            });

        });

    });

    return pool;

};

const buildPool = state =>
    buildCatalogue(state).filter(entry => !entry.taken);

// One row per song (two owners of the same song show once - the
// earliest pick is the one taken). A song counts as Selected only
// when no copy of it is still available. status: available | selected
const groupForDisplay = entries => {

    const byKey = new Map();

    [...entries]
        .sort((a, b) =>
            Number(Boolean(a.taken)) - Number(Boolean(b.taken)) ||
            String(a.ownerSince).localeCompare(String(b.ownerSince))
        )
        .forEach(entry => {
            const key = `${songKey(entry.title)}|${songKey(entry.movie)}`;
            if (!byKey.has(key)) byKey.set(key, entry);
        });

    return [...byKey.values()]
        .map(({ song_id, title, movie, taken }) => ({
            song_id,
            title,
            movie,
            status: taken ? "selected" : "available"
        }))
        .sort((a, b) => a.title.localeCompare(b.title));

};


// ----------------------------------------------------------
// THE SINGER ASKING
// ----------------------------------------------------------

const loadSinger = async singerId => {

    if (!singerId) throw httpError(400, "singer_id is required.");

    const { data, error } = await supabase
        .from("singers")
        .select("id,singer_name,gender")
        .eq("id", singerId)
        .maybeSingle();

    if (error) throw error;
    if (!data) throw httpError(404, "Singer not found. Please log in again.");

    const gender = genderOf(data);

    if (gender !== "male" && gender !== "female") {
        throw httpError(400, "Your profile needs a gender before you can pick songs. Please contact the organisers.");
    }

    return { ...data, gender };

};

const myRequests = (state, singerId) =>
    state.pairings
        .filter(row => row.source === "singer" && row.requested_by === singerId)
        .sort((a, b) => String(b.requested_at || b.created_at).localeCompare(String(a.requested_at || a.created_at)))
        .map(row => {
            const song = state.songMap.get(row.requester_song_id) || state.songMap.get(row.song_id) || {};
            const sameGender =
                genderOf(state.singerMap.get(row.male_singer_id)) ===
                genderOf(state.singerMap.get(row.female_singer_id));
            return {
                pairing_id: row.id,
                status: row.status,
                // "male_duet" = joined another man's male duet
                kind: sameGender ? "male_duet" : "duet",
                requester_song_id: row.requester_song_id,
                title: song.title || "Unknown Song",
                movie: song.movie || ""
            };
        });


// The other singers this singer has already taken a pool song
// from (their active Pending/Approved requests). A rejected or
// removed request frees that singer up again.
const ownersTakenFrom = (state, singerId) =>
    new Set(
        state.pairings
            .filter(row =>
                row.source === "singer" &&
                row.requested_by === singerId &&
                ACTIVE.includes(row.status)
            )
            .map(row => row.male_singer_id === singerId ? row.female_singer_id : row.male_singer_id)
            .filter(Boolean)
    );


// ==========================================================
// GET /api/v1/song-pool?singer_id=UUID
// ==========================================================

const getAvailableSongs = async (req, res) => {

    try {

        const singer = await loadSinger(cleanText(req.query.singer_id));
        const event = await loadEvent();

        if (!event) {
            return res.status(200).json({
                success: true, songs: [], my_requests: [], limit: poolLimitFor(singer), used: 0,
                locked: false, message: "There's no active event right now."
            });
        }

        const state = await loadEventState(event.id);
        const mine = myRequests(state, singer.id);
        const activeMine = mine.filter(row => ACTIVE.includes(row.status));
        const used = activeMine.filter(row => row.kind !== "male_duet").length;
        const myPicks = state.picksBySinger.get(singer.id);

        const catalogue = buildCatalogue(state);

        const songs = groupForDisplay(
            catalogue.filter(entry =>
                entry.kind === "duet" &&
                entry.ownerGender === opposite(singer.gender) &&
                entry.ownerId !== singer.id
            )
        );

        // Other men's male duets - only men see these
        const maleDuets = singer.gender === "male"
            ? groupForDisplay(
                catalogue.filter(entry =>
                    entry.kind === "male_duet" &&
                    entry.ownerId !== singer.id
                )
            )
            : [];

        return res.status(200).json({
            success: true,
            event_name: event.name,
            from_gender: opposite(singer.gender),
            songs,
            male_duets: maleDuets,
            my_requests: mine,
            limit: poolLimitFor(singer),
            used,
            male_duet_used: activeMine.length - used,
            locked: Boolean(myPicks),
            message: myPicks ? MESSAGES.locked : null
        });

    }
    catch (error) {

        console.error("SONG POOL - LIST:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to load available songs."
        });

    }

};


// ----------------------------------------------------------
// TAKE ONE POOL SONG - shared by the first song selection
// (selectSong below) and by changing a song after payment
// (songChangeController).
//
// Checks every pool rule (opposite gender / male duets, one song
// per other singer, no title twice, up to 3 picks, 6 in all),
// gives the taker their own copy of the song and makes the
// Pending pairing for the team to approve.
//
// myTitles: the titles already on the singer's list (without the
// one being replaced) - a pool song with one of those is refused.
//
// Returns { copy, row } - row is the new pairing. Throws an
// httpError the caller can show; leaves nothing behind on failure.
// ----------------------------------------------------------

const reservePoolSong = async ({ singer, event, state, songId, kind, myTitles = [] }) => {

    const candidates = buildPool(state).filter(item =>
        item.kind === kind &&
        item.ownerId !== singer.id &&
        (kind === "male_duet" || item.ownerGender === opposite(singer.gender))
    );

    const clicked = candidates.find(item => item.song_id === songId);

    // ONE SONG PER SINGER - a singer may take only one song from
    // any one other singer. If the same song is also available
    // from someone they haven't taken from yet, use that copy
    // instead; otherwise ask for a different song (never naming
    // whose song it is).
    const usedOwners = ownersTakenFrom(state, singer.id);

    let entry = clicked;

    if (clicked && usedOwners.has(clicked.ownerId)) {

        const sameSong = `${songKey(clicked.title)}|${songKey(clicked.movie)}`;

        entry = candidates.find(item =>
            !usedOwners.has(item.ownerId) &&
            `${songKey(item.title)}|${songKey(item.movie)}` === sameSong
        );

        if (!entry) throw httpError(409, MESSAGES.sameSinger);

    }

    if (!entry) {
        const wasPaired = state.pairings.some(row =>
            ACTIVE.includes(row.status) &&
            (row.source_song_id === songId || row.song_id === songId)
        );
        throw httpError(409, wasPaired ? MESSAGES.taken : MESSAGES.gone);
    }

    // Same title already among my own requests, or my own songs?
    const mine = myRequests(state, singer.id).filter(row => ACTIVE.includes(row.status));

    if (mine.some(row => songKey(row.title) === songKey(entry.title))) {
        throw httpError(409, "You've already picked this song.");
    }

    if (myTitles.some(title => songKey(title) === songKey(entry.title))) {
        throw httpError(409, "This song is already in your list.");
    }

    // Up to 3 man + woman picks; male duet joins don't count
    // toward the 3, only toward the 6 songs in all
    const myJoins = mine.filter(row => row.kind === "male_duet").length;

    if (mine.length >= TOTAL_SONGS) throw httpError(409, MESSAGES.full);

    const myLimit = poolLimitFor(singer);

    if (kind === "duet" && mine.length - myJoins >= myLimit) {
        throw httpError(409, MESSAGES.limit(myLimit));
    }

    // The taker's own copy - becomes one of their 6 duets
    const { data: copy, error: copyError } = await supabase
        .from("songs")
        .insert({
            title: entry.title,
            movie: entry.movie || null,
            album: entry.movie || null,
            music_director: null,
            language: "Tamil",
            thumbnail: "",
            provider: "Available Songs",
            karaoke_available: true,
            difficulty: "Medium",
            male_singers: [],
            female_singers: [],
            theme_tags: [],
            is_duet: true,
            song_type: "Duet",
            event_id: event.id
        })
        .select("id,title,movie")
        .single();

    if (copyError) throw copyError;

    try {

        const singerIsMale = singer.gender === "male";

        // Male duet: the owner's song is the pairing's song, owner in
        // the first column, the man joining in the second
        const isJoin = kind === "male_duet";

        const { data: pairing, error: pairingError } = await supabase.rpc(
            "request_song_pairing",
            {
                p_source_song: entry.song_id,
                p_pair_song: !isJoin && singerIsMale ? copy.id : entry.song_id,
                p_requester_song: copy.id,
                p_requester: singer.id,
                p_male: !isJoin && singerIsMale ? singer.id : entry.ownerId,
                p_female: !isJoin && singerIsMale ? entry.ownerId : singer.id,
                p_event: event.id,
                // The database counts every pick: joins may go up to the
                // 6 in all, other picks up to the singer's limit (women 5,
                // men 3) plus the joins already made
                p_limit: isJoin ? TOTAL_SONGS : myLimit + myJoins
            }
        );

        if (pairingError) {
            const text = pairingError.message || "";
            if (/SONG_TAKEN|duplicate key|pairings_one_active_pool_request/i.test(text)) throw httpError(409, MESSAGES.taken);
            if (/LIMIT_REACHED/.test(text)) throw httpError(409, isJoin ? MESSAGES.full : MESSAGES.limit(myLimit));
            if (/SELF_PAIR/.test(text)) throw httpError(409, MESSAGES.gone);
            if (/request_song_pairing/i.test(text) && /function|exist|find/i.test(text)) {
                throw httpError(503, "Available Songs needs a one-time database update - run backend/migrations/2026-12-08_song_pool.sql in Supabase.");
            }
            throw pairingError;
        }

        return { copy, row: Array.isArray(pairing) ? pairing[0] : pairing };

    }
    catch (error) {
        // Didn't get the song - don't leave the unused copy behind
        await supabase.from("songs").delete().eq("id", copy.id);
        throw error;
    }

};


// ==========================================================
// POST /api/v1/song-pool/select   { singer_id, song_id }
// ==========================================================

const selectSong = async (req, res) => {

    try {

        const singer = await loadSinger(cleanText(req.body?.singer_id));
        const songId = cleanText(req.body?.song_id);

        if (!songId) throw httpError(400, "song_id is required.");

        // "male_duet" = join another man's male duet
        const kind = cleanText(req.body?.kind) === "male_duet" ? "male_duet" : "duet";

        if (kind === "male_duet" && singer.gender !== "male") {
            throw httpError(400, MESSAGES.maleOnly);
        }

        const event = await loadEvent();

        if (!event) throw httpError(409, "There's no active event right now.");

        const state = await loadEventState(event.id);

        if (state.picksBySinger.has(singer.id)) {
            throw httpError(409, MESSAGES.locked);
        }

        const { copy, row } = await reservePoolSong({ singer, event, state, songId, kind });

        return res.status(201).json({
            success: true,
            message: MESSAGES.selected,
            request: {
                pairing_id: row?.id,
                status: "Pending",
                kind,
                requester_song_id: copy.id,
                title: copy.title,
                movie: copy.movie || ""
            }
        });

    }
    catch (error) {

        if (!error.status) console.error("SONG POOL - SELECT:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to select this song. Please try again."
        });

    }

};


// ==========================================================
// POST /api/v1/song-pool/release   { singer_id, pairing_id }
//
// The singer removes a pool song before paying - it goes back
// into the pool. Only their own Pending requests.
// ==========================================================

const releaseSong = async (req, res) => {

    try {

        const singer = await loadSinger(cleanText(req.body?.singer_id));
        const pairingId = cleanText(req.body?.pairing_id);

        if (!pairingId) throw httpError(400, "pairing_id is required.");

        const { data: row, error } = await supabase
            .from("pairings")
            .select("id,status,source,requested_by,event_id")
            .eq("id", pairingId)
            .maybeSingle();

        if (error) throw error;

        if (!row || row.source !== "singer" || row.requested_by !== singer.id) {
            throw httpError(404, "That song request wasn't found.");
        }

        if (row.status !== "Pending") {
            throw httpError(409, "This song has already been reviewed by the team - please contact the organisers to change it.");
        }

        if (row.event_id) {
            const state = await loadEventState(row.event_id);
            if (state.picksBySinger.has(singer.id)) throw httpError(409, MESSAGES.locked);
        }

        const { error: updateError } = await supabase
            .from("pairings")
            .update({
                status: "Cancelled",
                decided_by: "Singer (removed before payment)",
                decided_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .eq("id", row.id)
            .eq("status", "Pending");

        if (updateError) throw updateError;

        return res.status(200).json({ success: true, message: "Song removed - it's available to others again." });

    }
    catch (error) {

        if (!error.status) console.error("SONG POOL - RELEASE:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to remove this song."
        });

    }

};


// ==========================================================
// DUPLICATE CHECK (no-duplicates rule, events where it's on)
//
// Other singers' picks for the event (duets + solos, Pending or
// Paid payments) are the catalogue a new pick is compared with.
// ==========================================================

const otherSingersPicks = (state, singerId) => {

    const picks = [];

    state.picksBySinger.forEach((entry, ownerId) => {
        if (ownerId === singerId) return;
        [...entry.duetIds, ...entry.maleDuetIds, entry.soloId].filter(Boolean).forEach(id => {
            const song = state.songMap.get(id);
            if (song?.title) picks.push({ ...song, ownerId });
        });
    });

    // Pool songs taken by singers who haven't paid yet
    state.pairings
        .filter(row => row.source === "singer" && ACTIVE.includes(row.status) && row.requested_by !== singerId)
        .forEach(row => {
            const song = state.songMap.get(row.requester_song_id);
            if (song?.title) picks.push({ ...song, ownerId: row.requested_by });
        });

    return picks;

};

const logAttempt = async values => {
    const { error } = await supabase.from("song_duplicate_attempts").insert(values);
    if (error) console.error("SONG POOL - LOG DUPLICATE:", error.message);
};

// POST /api/v1/song-pool/check { singer_id, title, movie, confirmed_different }
const checkDuplicate = async (req, res) => {

    try {

        const singer = await loadSinger(cleanText(req.body?.singer_id));
        const title = cleanText(req.body?.title);
        const movie = cleanText(req.body?.movie);
        const confirmedDifferent = req.body?.confirmed_different === true;

        if (!title) throw httpError(400, "title is required.");

        const event = await loadEvent();

        if (!event || !event.uniqueSongRule) {
            return res.status(200).json({ success: true, level: "none", rule: false });
        }

        const state = await loadEventState(event.id);
        const match = findBestMatch({ title, movie }, otherSingersPicks(state, singer.id));

        if (!match) {
            return res.status(200).json({ success: true, level: "none", rule: true });
        }

        const matched = match.candidate;
        const base = {
            event_id: event.id,
            singer_id: singer.id,
            title,
            movie: movie || null,
            matched_song_id: matched.id,
            matched_title: matched.title,
            matched_movie: matched.movie || null,
            match_level: match.level
        };

        if (isBlocking(match.level)) {

            await logAttempt({ ...base, outcome: "blocked" });

            const inPool = buildPool(state).some(entry =>
                entry.ownerGender === opposite(singer.gender) &&
                songKey(entry.title) === songKey(matched.title)
            );

            return res.status(200).json({
                success: true,
                level: match.level,
                blocked: true,
                in_pool: inPool,
                match: { title: matched.title, movie: matched.movie || "" },
                message: inPool
                    ? `"${matched.title}" is already in Available Songs for Pairing - select it there instead of typing it.`
                    : `${MESSAGES.similar} "${matched.title}"${matched.movie ? ` (${matched.movie})` : ""} has already been picked by another singer.`
            });

        }

        // uncertain
        if (!confirmedDifferent) {
            return res.status(200).json({
                success: true,
                level: "uncertain",
                needs_confirmation: true,
                match: { title: matched.title, movie: matched.movie || "" }
            });
        }

        await logAttempt({ ...base, outcome: "confirmed_different" });

        return res.status(200).json({ success: true, level: "uncertain", confirmed: true });

    }
    catch (error) {

        if (!error.status) console.error("SONG POOL - CHECK:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to check this song."
        });

    }

};


// ----------------------------------------------------------
// For createPayment: songs in this selection that clash with
// another singer's pick (exact / similar), when the event has
// the rule on. Pool songs the singer took are skipped - those
// are shared on purpose. Returns [] when there's no clash.
// ----------------------------------------------------------

const findCatalogueConflicts = async (eventId, singerId, songs) => {

    const event = await loadEvent(eventId);

    if (!event || !event.uniqueSongRule) return [];

    let state;

    try {
        state = await loadEventState(event.id);
    }
    catch (error) {
        if (error.status === 503) return [];
        throw error;
    }

    const myPoolCopies = new Set(
        state.pairings
            .filter(row => row.source === "singer" && row.requested_by === singerId && ACTIVE.includes(row.status))
            .map(row => row.requester_song_id)
            .filter(Boolean)
    );

    const catalogue = otherSingersPicks(state, singerId);

    return songs
        .filter(song => !myPoolCopies.has(song.id))
        .map(song => ({ song, match: findBestMatch(song, catalogue) }))
        .filter(({ match }) => match && isBlocking(match.level))
        .map(({ song, match }) => ({
            title: song.title,
            matched_title: match.candidate.title,
            matched_movie: match.candidate.movie || ""
        }));

};


// ==========================================================
// ADMIN - GET /api/v1/admin/song-pool?event_id=UUID
// ==========================================================

const getPoolOverview = async (req, res) => {

    try {

        const event = await loadEvent(cleanText(req.query.event_id) || null);

        if (!event) {
            return res.status(200).json({ success: true, event: null });
        }

        const [state, isPreferred, draftStars] = await Promise.all([
            loadEventState(event.id),
            loadPreferredCheck([event.id]),
            loadDraftStars(event.id)
        ]);
        const { picksBySinger, pairings, songMap, singerMap } = state;
        const nameOf = id => singerMap.get(id)?.singer_name || "Unknown Singer";
        const starredBy = (singerId, song, songId) => isPreferred(event.id, singerId, { ...song, song_id: songId });
        const pool = buildPool(state);
        const poolIds = new Set(pool.map(entry => entry.song_id));

        // ---- song-wise ----
        const activeBySong = new Map();

        pairings
            .filter(row => ACTIVE.includes(row.status))
            .forEach(row => {
                [row.source_song_id, row.song_id].filter(Boolean).forEach(id => {
                    if (!activeBySong.has(id)) activeBySong.set(id, row);
                });
            });

        const songs = [];
        let maleSongs = 0;
        let femaleSongs = 0;

        picksBySinger.forEach((picks, ownerId) => {

            const gender = genderOf(singerMap.get(ownerId));

            picks.duetIds.forEach(songId => {

                const song = songMap.get(songId);
                if (!song?.title) return;

                if (gender === "male") maleSongs += 1;
                if (gender === "female") femaleSongs += 1;

                const pairing = activeBySong.get(songId);
                const partnerId = pairing
                    ? (pairing.male_singer_id === ownerId ? pairing.female_singer_id : pairing.male_singer_id)
                    : null;

                songs.push({
                    song_id: songId,
                    title: song.title,
                    movie: song.movie || "",
                    singer_name: nameOf(ownerId),
                    preferred: starredBy(ownerId, song, songId),
                    partner_preferred: Boolean(partnerId) && starredBy(partnerId, song, pairing.song_id),
                    gender,
                    payment_status: picks.status,
                    status: pairing
                        ? (pairing.status === "Approved" ? "Paired" : "Awaiting approval")
                        : poolIds.has(songId) ? "Available" : "Paired (other copy)",
                    partner_name: partnerId ? nameOf(partnerId) : null
                });

            });

        });

        songs.sort((a, b) => a.title.localeCompare(b.title));

        // ---- requests / history (singer-made pairings) ----
        const requests = pairings
            .filter(row => row.source === "singer")
            .sort((a, b) => String(b.requested_at || b.created_at).localeCompare(String(a.requested_at || a.created_at)))
            .map(row => {
                const requesterId = row.requested_by;
                const ownerId = row.male_singer_id === requesterId ? row.female_singer_id : row.male_singer_id;
                const song = songMap.get(row.source_song_id) || songMap.get(row.song_id) || {};
                return {
                    id: row.id,
                    status: row.status,
                    title: song.title || "Unknown Song",
                    movie: song.movie || "",
                    requested_by: nameOf(requesterId),
                    // Not paid yet = the ★ is still only in their draft
                    requester_preferred: picksBySinger.has(requesterId)
                        ? starredBy(requesterId, song, row.requester_song_id || row.song_id)
                        : draftStars.has(String(row.id)),
                    owner_preferred: starredBy(ownerId, song, row.source_song_id || row.song_id),
                    requester_gender: genderOf(singerMap.get(requesterId)),
                    requester_payment: picksBySinger.get(requesterId)?.status || "Not paid yet",
                    song_owner: nameOf(ownerId),
                    requested_at: row.requested_at || row.created_at,
                    decided_by: row.decided_by || null,
                    decided_at: row.decided_at || null
                };
            });

        // ---- singer-wise ----
        const singerRows = new Map();

        const singerRow = id => {
            if (!singerRows.has(id)) {
                singerRows.set(id, {
                    singer_id: id,
                    singer_name: nameOf(id),
                    gender: genderOf(singerMap.get(id)),
                    payment_status: picksBySinger.get(id)?.status || "Not paid yet",
                    songs_picked: picksBySinger.get(id)?.duetIds.length || 0,
                    pool_picks: 0,
                    pool_limit: poolLimitFor(singerMap.get(id)),
                    awaiting: 0,
                    paired: 0
                });
            }
            return singerRows.get(id);
        };

        picksBySinger.forEach((_, id) => singerRow(id));

        pairings.forEach(row => {
            if (row.source === "singer" && row.requested_by && ACTIVE.includes(row.status)) {
                singerRow(row.requested_by).pool_picks += 1;
            }
            if (row.status === "Approved") {
                singerRow(row.male_singer_id).paired += 1;
                singerRow(row.female_singer_id).paired += 1;
            }
            if (row.status === "Pending") {
                singerRow(row.male_singer_id).awaiting += 1;
                singerRow(row.female_singer_id).awaiting += 1;
            }
        });

        // ---- duplicate attempts ----
        const { data: attempts, error: attemptsError } = await supabase
            .from("song_duplicate_attempts")
            .select("id,singer_id,title,movie,matched_title,matched_movie,match_level,outcome,created_at")
            .eq("event_id", event.id)
            .order("created_at", { ascending: false })
            .limit(200);

        if (attemptsError) console.error("SONG POOL - ATTEMPTS:", attemptsError.message);

        const attemptSingerIds = [...new Set((attempts || []).map(row => row.singer_id).filter(id => id && !singerMap.has(id)))];

        if (attemptSingerIds.length > 0) {
            const { data } = await supabase.from("singers").select("id,singer_name,gender").in("id", attemptSingerIds);
            (data || []).forEach(singer => singerMap.set(singer.id, singer));
        }

        return res.status(200).json({
            success: true,
            event: { id: event.id, name: event.name, unique_song_rule: event.uniqueSongRule },
            limit: POOL_LIMIT,
            limit_female: POOL_LIMIT_FEMALE,
            limit_male: POOL_LIMIT_MALE,
            totals: {
                male_songs: maleSongs,
                female_songs: femaleSongs,
                available: groupForDisplay(pool).length,
                paired: pairings.filter(row => row.status === "Approved").length,
                awaiting: pairings.filter(row => row.source === "singer" && row.status === "Pending").length,
                duplicate_attempts: (attempts || []).length
            },
            requests,
            songs,
            singers: [...singerRows.values()].sort((a, b) => a.singer_name.localeCompare(b.singer_name)),
            duplicate_attempts: (attempts || []).map(row => ({
                ...row,
                singer_name: nameOf(row.singer_id)
            }))
        });

    }
    catch (error) {

        if (!error.status) console.error("SONG POOL - OVERVIEW:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to load song pairing data."
        });

    }

};


// ==========================================================
// ADMIN - PUT /api/v1/admin/song-pool/:id   { action }
//
// approve: Pending  -> Approved (flows to the Final List)
// reject:  Pending  -> Rejected (song back in the pool)
// cancel:  Approved -> Cancelled (song back in the pool)
// ==========================================================

const decideRequest = async (req, res) => {

    try {

        const id = cleanText(req.params.id);
        const action = cleanText(req.body?.action).toLowerCase();

        const rules = {
            approve: { from: ["Pending"], to: "Approved", message: "Pairing approved." },
            reject: { from: ["Pending"], to: "Rejected", message: "Request rejected - the song is available again." },
            cancel: { from: ["Approved", "Pending"], to: "Cancelled", message: MESSAGES.cancelled }
        };

        const rule = rules[action];

        if (!rule) throw httpError(400, "action must be approve, reject or cancel.");

        const { data: row, error } = await supabase
            .from("pairings")
            .select("id,status")
            .eq("id", id)
            .maybeSingle();

        if (error) throw error;
        if (!row) throw httpError(404, "Pairing not found.");

        if (!rule.from.includes(row.status)) {
            throw httpError(409, `This pairing is ${row.status} - it can't be changed that way. Reload to see the latest.`);
        }

        const adminName = req.admin?.full_name || req.admin?.username || "Admin";
        const now = new Date().toISOString();

        const { data: updated, error: updateError } = await supabase
            .from("pairings")
            .update({
                status: rule.to,
                approved_by: rule.to === "Approved" ? req.admin?.id || null : null,
                decided_by: adminName,
                decided_at: now,
                updated_at: now
            })
            .eq("id", row.id)
            .eq("status", row.status)
            .select("id,status")
            .maybeSingle();

        if (updateError) throw updateError;
        if (!updated) throw httpError(409, "Someone else just changed this pairing - reload to see the latest.");

        return res.status(200).json({ success: true, message: rule.message, pairing: updated });

    }
    catch (error) {

        if (!error.status) console.error("SONG POOL - DECIDE:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to update this pairing."
        });

    }

};


module.exports = {
    POOL_LIMIT,
    POOL_LIMIT_FEMALE,
    POOL_LIMIT_MALE,
    poolLimitFor,
    TOTAL_SONGS,
    loadEvent,
    loadSinger,
    loadEventState,
    reservePoolSong,
    getAvailableSongs,
    selectSong,
    releaseSong,
    checkDuplicate,
    findCatalogueConflicts,
    getPoolOverview,
    decideRequest
};

// For tests only
module.exports._test = { buildPool, groupForDisplay, otherSingersPicks, myRequests };
