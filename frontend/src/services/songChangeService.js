// ==========================================================
// SONG CHANGES - a singer changes an unpaired song after payment
// ==========================================================

import { API_V1_URL } from "../config/api";

const URL = `${API_V1_URL}/song-changes`;

const handleResponse = async response => {
    let data;
    try {
        data = await response.json();
    }
    catch {
        data = {};
    }
    if (!response.ok || data.success === false) {
        throw new Error(data?.message || "Request failed.");
    }
    return data;
};

// { can_change, payment_status, songs: [{ song_id, kind, title, movie, locked, reason }] }
export const getChangeableSongs = singerId =>
    fetch(`${URL}?singer_id=${encodeURIComponent(singerId)}`).then(handleResponse);

// { message, song }
export const changeMySong = (singerId, oldSongId, title, movie) =>
    fetch(URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ singer_id: singerId, old_song_id: oldSongId, title, movie })
    }).then(handleResponse);

// { message, preferred_song_ids } - up to 2 duet song ids; [] removes all
export const setMyPreferredSongs = (singerId, songIds) =>
    fetch(`${URL}/preferred`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ singer_id: singerId, song_ids: songIds })
    }).then(handleResponse);

// Change an unpaired song to one another singer picked (Available
// Songs) - it becomes a Pending pairing for the team to approve.
// { message, song }
export const changeMySongToPoolSong = (singerId, oldSongId, poolSongId) =>
    fetch(URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ singer_id: singerId, old_song_id: oldSongId, pool_song_id: poolSongId })
    }).then(handleResponse);
