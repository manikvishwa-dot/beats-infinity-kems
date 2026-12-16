// ==========================================================
// SINGER SUGGESTIONS & PROBLEMS
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const handleResponse = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
        throw new Error(data?.message || "Request failed.");
    }
    return data;
};

// ---------- singer ----------

export const sendFeedback = (singerId, { category, message, page }) =>
    fetch(`${API_V1_URL}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ singer_id: singerId, category, message, page })
    }).then(handleResponse);

// { notes, unseen } - markSeen clears the "new reply" marks
export const getMyFeedback = (singerId, markSeen = false) =>
    fetch(`${API_V1_URL}/feedback?singer_id=${encodeURIComponent(singerId)}${markSeen ? "&mark_seen=1" : ""}`)
        .then(handleResponse);

// ---------- admin ----------

// status: "Open" | "Working on it" | "Fixed" | "" (all)
export const getFeedbackInbox = (status = "") =>
    fetch(`${API_V1_URL}/admin/feedback${status ? `?status=${encodeURIComponent(status)}` : ""}`, {
        headers: { ...getAuthHeader() }
    }).then(handleResponse);

export const updateFeedback = (id, { status, admin_reply }) =>
    fetch(`${API_V1_URL}/admin/feedback/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ status, admin_reply })
    }).then(handleResponse);
