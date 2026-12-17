// ==========================================================
// BEATS INFINITY - PAYMENT QR CODE
// ==========================================================
//
// The payment page shows one QR code to scan, and on phones a
// GPay button that pays the same UPI account. The Super Admin can
// change both together: upload the new QR image (straight to
// Cloudinary) and type the UPI ID and name it pays to. Every
// change is kept in payment_settings_log.
//
// Until a QR has been saved here, payment_settings is empty and
// the website keeps its built-in QR and UPI ID.
// ==========================================================

const cloudinary = require("cloudinary").v2;

const { supabase } = require("../../config/supabase");

const QR_FOLDER = "BeatsPayment";
const MIGRATION_MESSAGE = "Run backend/migrations/2026-12-17_payment_qr.sql in Supabase first.";

// name@bank - letters, numbers, dot, dash, underscore before the @
const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const isMissingTable = error =>
    Boolean(error) && (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        /payment_settings/i.test(error.message || "")
    );

const cloudinaryConfig = () => ({
    cloud: process.env.CLOUDINARY_CLOUD_NAME,
    key: process.env.CLOUDINARY_API_KEY,
    secret: process.env.CLOUDINARY_API_SECRET
});

const sendError = (res, error, label, fallback) => {
    if (!error.status) console.error(label, error);
    return res.status(error.status || 500).json({
        success: false,
        message: error.status ? error.message : fallback
    });
};

const publicView = row => row ? {
    qr_url: row.qr_url,
    upi_id: row.upi_id,
    upi_name: row.upi_name,
    updated_at: row.updated_at
} : null;

const readSettings = async () => {
    const { data, error } = await supabase
        .from("payment_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

    if (error) throw error;
    return data || null;
};


// ==========================================================
// GET /api/v1/payment-settings   (public - the payment page)
//
// settings is null when no QR has been saved here yet: the page
// then uses its built-in QR and UPI ID.
// ==========================================================

const getPaymentSettings = async (req, res) => {
    try {
        const row = await readSettings();
        return res.status(200).json({ success: true, ready: true, settings: publicView(row) });
    }
    catch (error) {
        if (isMissingTable(error)) {
            return res.status(200).json({ success: true, ready: false, settings: null });
        }
        return sendError(res, error, "PAYMENT SETTINGS - READ:", "Unable to load the payment QR.");
    }
};


// ==========================================================
// POST /api/v1/payment-settings/qr-signature   (Super Admin)
//
// Lets the browser upload the QR image straight to Cloudinary,
// into BeatsPayment/, as an image only.
// ==========================================================

const qrSignature = async (req, res) => {
    try {
        const { cloud, key, secret } = cloudinaryConfig();
        if (!cloud || !key || !secret) throw httpError(503, "Image uploads aren't set up on the server.");

        const timestamp = Math.floor(Date.now() / 1000);
        const params = { allowed_formats: "jpg,jpeg,png,webp", folder: QR_FOLDER, timestamp };
        const signature = cloudinary.utils.api_sign_request(params, secret);

        return res.status(200).json({
            success: true,
            upload_url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
            api_key: key,
            ...params,
            signature
        });
    }
    catch (error) {
        return sendError(res, error, "PAYMENT QR - SIGNATURE:", "Unable to prepare the QR upload.");
    }
};


// ==========================================================
// PUT /api/v1/payment-settings   (Super Admin)
//
// Body: { qr_url, qr_public_id, upi_id, upi_name }
// qr_url must be an image this site uploaded into BeatsPayment/.
// ==========================================================

const savePaymentSettings = async (req, res) => {
    try {
        const { cloud } = cloudinaryConfig();

        const qrUrl = String(req.body?.qr_url || "").trim();
        const qrPublicId = String(req.body?.qr_public_id || "").trim();
        const upiId = String(req.body?.upi_id || "").trim();
        const upiName = String(req.body?.upi_name || "").trim().replace(/\s+/g, " ");

        const prefix = `https://res.cloudinary.com/${cloud}/image/upload/`;

        if (
            !cloud ||
            !qrUrl.startsWith(prefix) ||
            !qrUrl.includes(`/${QR_FOLDER}/`) ||
            !qrPublicId.startsWith(`${QR_FOLDER}/`)
        ) {
            throw httpError(400, "Please upload the QR image again.");
        }

        if (!UPI_ID_PATTERN.test(upiId)) {
            throw httpError(400, "Enter a valid UPI ID, like name@okaxis.");
        }

        if (upiName.length < 2 || upiName.length > 60 || /[<>\u0000-\u001f]/.test(upiName)) {
            throw httpError(400, "Enter the account holder's name (2 to 60 letters).");
        }

        let previous;
        try {
            previous = await readSettings();
        }
        catch (error) {
            if (isMissingTable(error)) throw httpError(503, MIGRATION_MESSAGE);
            throw error;
        }

        const now = new Date().toISOString();

        const { error: saveError } = await supabase
            .from("payment_settings")
            .upsert({
                id: 1,
                qr_url: qrUrl,
                qr_public_id: qrPublicId,
                upi_id: upiId,
                upi_name: upiName,
                updated_at: now,
                updated_by: req.admin.id
            });

        if (saveError) throw saveError;

        const { error: logError } = await supabase
            .from("payment_settings_log")
            .insert({
                changed_at: now,
                changed_by: req.admin.id,
                changed_by_name: req.admin.full_name || req.admin.username || null,
                old_upi_id: previous?.upi_id || null,
                old_upi_name: previous?.upi_name || null,
                old_qr_url: previous?.qr_url || null,
                new_upi_id: upiId,
                new_upi_name: upiName,
                new_qr_url: qrUrl
            });

        if (logError) console.error("PAYMENT SETTINGS - LOG:", logError);

        return res.status(200).json({
            success: true,
            message: logError
                ? "QR saved, but the change history couldn't be written."
                : "Payment QR updated.",
            settings: publicView({ qr_url: qrUrl, upi_id: upiId, upi_name: upiName, updated_at: now })
        });
    }
    catch (error) {
        return sendError(res, error, "PAYMENT SETTINGS - SAVE:", "Unable to save the payment QR.");
    }
};


// ==========================================================
// GET /api/v1/payment-settings/history   (Super Admin)
// ==========================================================

const getPaymentSettingsHistory = async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("payment_settings_log")
            .select("*")
            .order("changed_at", { ascending: false })
            .limit(20);

        if (error) {
            if (isMissingTable(error)) {
                return res.status(200).json({ success: true, ready: false, history: [] });
            }
            throw error;
        }

        return res.status(200).json({ success: true, ready: true, history: data || [] });
    }
    catch (error) {
        return sendError(res, error, "PAYMENT SETTINGS - HISTORY:", "Unable to load the QR change history.");
    }
};


module.exports = {
    getPaymentSettings,
    qrSignature,
    savePaymentSettings,
    getPaymentSettingsHistory
};
