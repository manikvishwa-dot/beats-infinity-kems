// ==========================================================
// AVAILABLE SONGS FOR PAIRING (song pool)
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const POOL_URL = `${API_V1_URL}/song-pool`;
const ADMIN_URL = `${API_V1_URL}/admin/song-pool`;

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

const postJson = (url, body) =>
    fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    }).then(handleResponse);

// ---------- singer ----------

// { songs: [{ song_id, title, movie }], my_requests, limit, used, locked, from_gender }
export const getAvailableSongs = singerId =>
    fetch(`${POOL_URL}?singer_id=${encodeURIComponent(singerId)}`).then(handleResponse);

// { message, request: { pairing_id, requester_song_id, title, movie, status } }
// kind "male_duet" = join another man's male duet
export const selectPoolSong = (singerId, songId, kind = "duet") =>
    postJson(`${POOL_URL}/select`, { singer_id: singerId, song_id: songId, kind });

export const releasePoolSong = (singerId, pairingId) =>
    postJson(`${POOL_URL}/release`, { singer_id: singerId, pairing_id: pairingId });

// { level, blocked?, in_pool?, needs_confirmation?, match?, message? }
export const checkSongDuplicate = (singerId, title, movie, confirmedDifferent = false) =>
    postJson(`${POOL_URL}/check`, {
        singer_id: singerId,
        title,
        movie,
        confirmed_different: confirmedDifferent
    });

// ---------- admin ----------

export const getSongPoolOverview = eventId =>
    fetch(`${ADMIN_URL}${eventId ? `?event_id=${encodeURIComponent(eventId)}` : ""}`, {
        headers: { ...getAuthHeader() }
    }).then(handleResponse);

export const decideSongPoolRequest = (pairingId, action) =>
    fetch(`${ADMIN_URL}/${encodeURIComponent(pairingId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ action })
    }).then(handleResponse);
