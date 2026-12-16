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
        // typing: "1" = typing now, "0" = stopped, "" = no change
        messages: (key, afterId = 0, changesSince = "", typing = "") =>
            get(`/rooms/${room(key)}/messages`, [
                `after_id=${afterId}`,
                changesSince ? `changes_since=${encodeURIComponent(changesSince)}` : "",
                typing ? `typing=${typing}` : ""
            ].filter(Boolean).join("&")),
        post: (key, body) => send("POST", `/rooms/${room(key)}/messages`, { body }),
        // { kind: "image" | "buzz" | "poll", ... }
        postKind: (key, message) => send("POST", `/rooms/${room(key)}/messages`, message),
        photoSignature: key => send("POST", `/rooms/${room(key)}/photo-signature`, {}),
        openDm: memberKey => send("POST", "/dms", { with: memberKey }),
        vote: (messageId, option) => send("POST", `/messages/${encodeURIComponent(messageId)}/vote`, { option }),
        react: (messageId, emoji) => send("POST", `/messages/${encodeURIComponent(messageId)}/react`, { emoji }),
        // singers only
        block: (memberKey, blocked) => send("POST", "/blocks", { member_key: memberKey, blocked }),
        // chat moderators (singers)
        remove: messageId => send("POST", `/messages/${encodeURIComponent(messageId)}/remove`, {}),
        // admin only
        moderate: (id, change) => send("PUT", `/messages/${encodeURIComponent(id)}`, change),
        mute: (key, singerIdToMute, minutes) =>
            send("POST", `/rooms/${room(key)}/mute`, { singer_id: singerIdToMute, minutes }),
        clear: key => send("POST", `/rooms/${room(key)}/clear`, { confirm: key }),
        // { closed?: boolean, name?: string }
        updateRoom: (key, change) => send("PUT", `/rooms/${room(key)}`, change),
        setModerator: (singerIdToSet, moderator) => send("POST", "/moderators", { singer_id: singerIdToSet, moderator })
    };

};

// Singer dashboard badge - never throws
export const getChatUnread = singerId =>
    fetch(`${API_V1_URL}/chat/unread?singer_id=${encodeURIComponent(singerId)}`)
        .then(handleResponse)
        .then(data => data.total || 0)
        .catch(() => 0);

// ----------------------------------------------------------
// PHOTOS - shrink on the phone (max 1280px, JPEG), then upload
// straight to Cloudinary with a one-time signature from our server.
// The photo never passes through the Beats Infinity server.
// ----------------------------------------------------------

const MAX_SIDE = 1280;

const shrinkPhoto = async file => {

    if (!/^image\//.test(file.type)) throw new Error("Please choose a photo.");
    if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too big - please choose a smaller one.");

    // GIFs keep their animation - sent as they are if small enough
    if (file.type === "image/gif") {
        if (file.size > 4 * 1024 * 1024) throw new Error("That GIF is too big (max 4 MB).");
        return file;
    }

    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();

    return new Promise((resolve, reject) => {
        canvas.toBlob(
            blob => (blob ? resolve(blob) : reject(new Error("Unable to read that photo."))),
            "image/jpeg",
            0.82
        );
    });

};

// Returns { image_url, image_public_id }
export const uploadChatPhoto = async (client, roomKey, file) => {

    const photo = await shrinkPhoto(file);
    const signed = await client.photoSignature(roomKey);

    const form = new FormData();
    form.append("file", photo);
    form.append("api_key", signed.api_key);
    form.append("timestamp", signed.timestamp);
    form.append("signature", signed.signature);
    form.append("folder", signed.folder);
    form.append("transformation", signed.transformation);

    const response = await fetch(signed.upload_url, { method: "POST", body: form });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.secure_url) {
        throw new Error(data?.error?.message || "Unable to upload the photo.");
    }

    return { image_url: data.secure_url, image_public_id: data.public_id };

};
