// ==========================================================
// CHAT ROOMS
//
// One client for both sides: a singer (singer_id, like the song
// pool) or an admin (admin login). Create it with chatClient().
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const handleResponse = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
        throw Object.assign(new Error(data?.message || "Request failed."), {
            status: response.status,
            notReady: data?.ready === false
        });
    }
    return data;
};

const room = key => encodeURIComponent(key);

// mode "singer" needs singerId; mode "admin" uses the admin login
export const chatClient = (mode, singerId) => {

    const isAdmin = mode === "admin";
    const base = isAdmin ? `${API_V1_URL}/admin/chat` : `${API_V1_URL}/chat`;
    const who = isAdmin ? "" : `singer_id=${encodeURIComponent(singerId || "")}`;
    const headers = isAdmin ? { ...getAuthHeader() } : {};

    const get = (path, query = "") =>
        fetch(`${base}${path}?${[who, query].filter(Boolean).join("&")}`, { headers }).then(handleResponse);

    const send = (method, path, body) =>
        fetch(`${base}${path}`, {
            method,
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify(isAdmin ? body : { singer_id: singerId, ...body })
        }).then(handleResponse);

    return {
        isAdmin,
        rooms: () => get("/rooms"),
        messages: (key, afterId = 0, changesSince = "") =>
            get(`/rooms/${room(key)}/messages`, [
                `after_id=${afterId}`,
                changesSince ? `changes_since=${encodeURIComponent(changesSince)}` : ""
            ].filter(Boolean).join("&")),
        post: (key, body) => send("POST", `/rooms/${room(key)}/messages`, { body }),
        // admin only
        moderate: (id, change) => send("PUT", `/messages/${encodeURIComponent(id)}`, change),
        mute: (key, singerIdToMute, minutes) =>
            send("POST", `/rooms/${room(key)}/mute`, { singer_id: singerIdToMute, minutes })
    };

};

// Singer dashboard badge - never throws
export const getChatUnread = singerId =>
    fetch(`${API_V1_URL}/chat/unread?singer_id=${encodeURIComponent(singerId)}`)
        .then(handleResponse)
        .then(data => data.total || 0)
        .catch(() => 0);
