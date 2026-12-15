// ==========================================================
// SONG DRAFTS - the singer's unpaid song list, saved on the
// server so it stays in their login (never shown to others).
// ==========================================================

import { API_V1_URL } from "../config/api";

const DRAFT_URL = `${API_V1_URL}/song-drafts`;

const handleResponse = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "Request failed.");
    }
    return data;
};

// { locked, songs: [{ title, movie, kind, preferred }], preferred_pool: [pairingId] }
export const getSongDraft = singerId =>
    fetch(`${DRAFT_URL}?singer_id=${encodeURIComponent(singerId)}`).then(handleResponse);

export const saveSongDraft = (singerId, songs, preferredPool) =>
    fetch(DRAFT_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ singer_id: singerId, songs, preferred_pool: preferredPool })
    }).then(handleResponse);
