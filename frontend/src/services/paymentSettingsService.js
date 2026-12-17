// ==========================================================
// BEATS INFINITY - PAYMENT QR SERVICE
// ==========================================================

import { API_V1_URL } from "../config/api";
import { DEFAULT_PAYMENT_QR } from "../config/payment";
import { getAuthHeader } from "./adminService";

const BASE = `${API_V1_URL}/payment-settings`;

const handleResponse = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.message || "Request failed.");
    return data;
};

// The QR and UPI account singers should pay to right now.
// Falls back to the built-in QR only when none has been saved.
export const getPaymentQr = async () => {
    const data = await handleResponse(await fetch(BASE));
    return {
        ...(data.settings || DEFAULT_PAYMENT_QR),
        custom: Boolean(data.settings),
        ready: data.ready !== false
    };
};

export const getPaymentQrHistory = async () =>
    handleResponse(await fetch(`${BASE}/history`, { headers: { ...getAuthHeader() } }));

// Reads the UPI ID and name out of a QR image, where the browser
// can (Chrome on Android/Mac). Returns null where it can't.
export const readUpiFromQr = async file => {
    try {
        if (typeof window === "undefined" || !("BarcodeDetector" in window)) return null;
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const codes = await detector.detect(await createImageBitmap(file));
        const raw = String(codes?.[0]?.rawValue || "");
        if (!/^upi:/i.test(raw)) return codes?.length ? { notUpi: true } : null;
        const params = new URLSearchParams(raw.split("?")[1] || "");
        return {
            upi_id: (params.get("pa") || "").trim(),
            upi_name: (params.get("pn") || "").trim()
        };
    }
    catch {
        return null;
    }
};

// Uploads the image straight to Cloudinary, then saves it with
// the UPI ID and name as the payment QR.
export const savePaymentQr = async ({ file, upi_id, upi_name }) => {
    const signed = await handleResponse(await fetch(`${BASE}/qr-signature`, {
        method: "POST",
        headers: { ...getAuthHeader() }
    }));

    const form = new FormData();
    form.append("file", file);
    form.append("api_key", signed.api_key);
    form.append("timestamp", signed.timestamp);
    form.append("signature", signed.signature);
    form.append("folder", signed.folder);
    form.append("allowed_formats", signed.allowed_formats);

    const upload = await fetch(signed.upload_url, { method: "POST", body: form });
    const uploaded = await upload.json().catch(() => ({}));

    if (!upload.ok || !uploaded.secure_url) {
        throw new Error(uploaded?.error?.message || "Unable to upload the QR image.");
    }

    return handleResponse(await fetch(BASE, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
            qr_url: uploaded.secure_url,
            qr_public_id: uploaded.public_id,
            upi_id,
            upi_name
        })
    }));
};
