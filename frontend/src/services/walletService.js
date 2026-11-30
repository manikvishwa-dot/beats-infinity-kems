// ==========================================================
// BEATS INFINITY - ATTENDANCE + REFUND + WALLET API
// ==========================================================

import { API_V1_URL } from "../config/api";
import { getAuthHeader } from "./adminService";

const API_BASE_URL = `${API_V1_URL}/wallet`;

const handleResponse = async response => {
    let data = {};

    try {
        data = await response.json();
    }
    catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(data?.message || data?.error || "Request failed.");
    }

    return data;
};

const send = (path, method, body) =>
    fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...getAuthHeader()
        },
        body: body ? JSON.stringify(body) : undefined
    }).then(handleResponse);

// Admin - attendance: "Attended" | "Dropped out" | "No-show" | null
const setAttendance = (eventId, singerId, attendance) =>
    send("/attendance", "PUT", {
        event_id: eventId,
        singer_id: singerId,
        attendance
    });

// Super Admin - refund to wallet (0 = no refund)
const setRefund = (eventId, singerId, refundAmount, reason) =>
    send("/refund", "PUT", {
        event_id: eventId,
        singer_id: singerId,
        refund_amount: refundAmount,
        reason
    });

// Super Admin - every wallet with its history
const getWallets = () => send("", "GET");

// Singer - own balance
const getMyWallet = singerId =>
    fetch(`${API_BASE_URL}/my?singer_id=${encodeURIComponent(singerId)}`)
        .then(handleResponse);

export {
    setAttendance,
    setRefund,
    getWallets,
    getMyWallet
};
