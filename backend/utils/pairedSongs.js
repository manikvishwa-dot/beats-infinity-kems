const { supabase } = require("../config/supabase");
const { findOwnPick } = require("./songMatch");

// ==========================================================
// WHICH OF A SINGER'S SONGS ARE PAIRED, AND WITH WHOM
// ==========================================================
//
// An approved pairing points at ONE song record, but each singer
// has their own record of the song they picked - the pairing may
// use the partner's. So each pairing is matched to the singer's
// own pick by id, else by title and movie (allowing for spelling).
// ==========================================================

// rows: [{ singer_id, event_id, songs: [{ song_id, title, movie }] }]
// Sets song.paired_with = ["Renu", ...] on every song (empty = not paired)
const markPairedSongs = (rows, pairings, songById, nameById) => {

    const rowByKey = new Map();

    rows.forEach(row => {
        row.songs.forEach(song => { song.paired_with = []; });
        rowByKey.set(`${row.singer_id}:${row.event_id}`, row);
    });

    pairings.forEach(pairing => {

        [
            [pairing.male_singer_id, pairing.female_singer_id],
            [pairing.female_singer_id, pairing.male_singer_id]
        ].forEach(([singerId, partnerId]) => {

            const row = rowByKey.get(`${singerId}:${pairing.event_id}`);
            if (!row) return;

            const pick = findOwnPick({ ...songById.get(pairing.song_id), song_id: pairing.song_id }, row.songs);
            const partner = nameById.get(partnerId) || "another singer";

            if (pick && !pick.paired_with.includes(partner)) pick.paired_with.push(partner);

        });

    });

};

// Loads the approved pairings (= the Final List's duets) for these
// events and marks the rows. Throws if the database can't be read.
const addPairedPartners = async (rows, eventIds) => {

    markPairedSongs(rows, [], new Map(), new Map());

    if (eventIds.length === 0) return;

    const { data: pairings, error } = await supabase
        .from("pairings")
        .select("song_id,male_singer_id,female_singer_id,event_id")
        .in("event_id", eventIds)
        .eq("status", "Approved");

    if (error) throw error;
    if (!pairings?.length) return;

    const unique = values => [...new Set(values.filter(Boolean))];

    const [songs, singers] = await Promise.all([
        supabase
            .from("songs")
            .select("id,title,movie")
            .in("id", unique(pairings.map(row => row.song_id))),
        supabase
            .from("singers")
            .select("id,singer_name")
            .in("id", unique(pairings.flatMap(row => [row.male_singer_id, row.female_singer_id])))
    ]);

    if (songs.error) throw songs.error;
    if (singers.error) throw singers.error;

    markPairedSongs(
        rows,
        pairings,
        new Map((songs.data || []).map(song => [song.id, song])),
        new Map((singers.data || []).map(singer => [singer.id, singer.singer_name]))
    );

};

module.exports = {
    markPairedSongs,
    addPairedPartners
};
