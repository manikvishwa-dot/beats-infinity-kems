// ==========================================================
// BEATS INFINITY - PAYMENT API SERVICE
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const API_BASE_URL =
    `${API_V1_URL}/payments`;

const handleResponse = async (response) => {
    let data = {};

    try {
        data = await response.json();
    }
    catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(
            data?.message ||
            data?.error ||
            "Payment request failed."
        );
    }

    return data;
};

// ==========================================================
// CREATE / NOTIFY PAYMENT
// ==========================================================

// selectedSongIds - the duet songs (sent to pairing)
// soloSongId      - optional solo (male singers only), or null
// preferredSongIds - up to 2 of the duets, starred as top priority
const createPayment = async (
    singerId,
    selectedSongIds,
    soloSongId = null,
    preferredSongIds = [],
    maleDuetSongIds = []
) => {
    const response = await fetch(
        API_BASE_URL,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                singer_id: singerId,
                selected_song_ids: selectedSongIds,
                solo_song_id: soloSongId,
                preferred_song_ids: preferredSongIds,
                male_duet_song_ids: maleDuetSongIds
            })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// GET LATEST PAYMENT FOR SINGER
// ==========================================================

const getMyPayment = async (singerId) => {
    const response = await fetch(
        `${API_BASE_URL}/my?singer_id=${encodeURIComponent(
            singerId
        )}`
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - PENDING PAYMENTS FROM PAST EVENTS
// ==========================================================

const getPastEventDues = async () => {
    const response = await fetch(
        `${API_BASE_URL}/past-dues`,
        {
            headers: {
                ...getAuthHeader()
            }
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - GET PAYMENTS
// ==========================================================

const getPayments = async (status = "All", eventId = "") => {
    const params = new URLSearchParams();

    if (status && status !== "All") {
        params.set("status", status);
    }

    if (eventId) {
        params.set("event_id", eventId);
    }

    const query = params.toString() ? `?${params.toString()}` : "";

    const response = await fetch(
        `${API_BASE_URL}${query}`,
        {
            headers: {
                ...getAuthHeader()
            }
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - MARK PAID
// ==========================================================

const markPaymentAsPaid = async (paymentId) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/mark-paid`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            }
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - REJECT
// ==========================================================

const rejectPayment = async (paymentId) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/reject`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            }
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - FREE ENTRY (Rs 0): "Guest Singer" | "Management Team"
// ==========================================================

// ADMIN - change the amount (reduced fee)
const updatePaymentAmount = async (paymentId, amount) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/amount`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({ amount })
        }
    );

    return handleResponse(response);
};

const waivePayment = async (paymentId, waiver) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/waive`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({ waiver })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - BULK UPDATE STATUS (Excel import)
// ==========================================================

const bulkUpdatePaymentStatus = async (rows) => {
    const response = await fetch(
        `${API_BASE_URL}/bulk-status`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({ rows })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - ADD ONE SONG TO AN EXISTING PAYMENT
// ==========================================================

const addSongToPayment = async (paymentId, songId) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/add-song`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({
                song_id: songId
            })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - REMOVE ONE SONG FROM A PAYMENT (UNLINK, NOT DELETE)
// ==========================================================

const removeSongFromPayment = async (paymentId, songId) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/remove-song`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({
                song_id: songId
            })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - REPLACE ONE SONG IN A PAYMENT
// ==========================================================

const replaceSongInPayment = async (paymentId, oldSongId, newSongId) => {
    const response = await fetch(
        `${API_BASE_URL}/${paymentId}/replace-song`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({
                old_song_id: oldSongId,
                new_song_id: newSongId
            })
        }
    );

    return handleResponse(response);
};

// ==========================================================
// ADMIN - REASSIGN A SONG TO A DIFFERENT SINGER
// ==========================================================

const reassignSongToSinger = async (songId, fromSingerId, toSingerId, eventId) => {
    const response = await fetch(
        `${API_BASE_URL}/reassign-song`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },
            body: JSON.stringify({
                song_id: songId,
                from_singer_id: fromSingerId,
                to_singer_id: toSingerId,
                event_id: eventId
            })
        }
    );

    return handleResponse(response);
};

export {
    createPayment,
    addSongToPayment,
    removeSongFromPayment,
    replaceSongInPayment,
    reassignSongToSinger,
    getMyPayment,
    getPayments,
    getPastEventDues,
    markPaymentAsPaid,
    rejectPayment,
    waivePayment,
    updatePaymentAmount,
    bulkUpdatePaymentStatus
};
