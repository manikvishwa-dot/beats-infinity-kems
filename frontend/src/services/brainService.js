// ==========================================================
// BEATS INFINITY - ASK MR.BRAIN (singer help chatbot) - ADMIN INBOX
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const handleResponse = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.message || data?.error || "Request failed.");
    }
    return data;
};

// status: "Open" | "Answered" | "" (all)
const getBrainQuestions = async (status = "") => {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    const response = await fetch(`${API_V1_URL}/admin/brain/questions${query}`, {
        headers: { ...getAuthHeader() }
    });
    return handleResponse(response);
};

const updateBrainQuestion = async (id, { status, admin_note }) => {
    const response = await fetch(`${API_V1_URL}/admin/brain/questions/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ status, admin_note })
    });
    return handleResponse(response);
};

export { getBrainQuestions, updateBrainQuestion };
