// ==========================================================
// BEATS INFINITY - PAYMENT QR ROUTES
//
// GET    /api/v1/payment-settings               public
// POST   /api/v1/payment-settings/qr-signature  Super Admin
// PUT    /api/v1/payment-settings               Super Admin
// GET    /api/v1/payment-settings/history       Super Admin
// ==========================================================

const express = require("express");

const router = express.Router();

const {
    getPaymentSettings,
    qrSignature,
    savePaymentSettings,
    getPaymentSettingsHistory
} = require("../../controllers/v1/paymentSettingsController");

const { requireSuperAdmin } = require("../../middleware/requireAdminAuth");

router.get("/", getPaymentSettings);
router.get("/history", requireSuperAdmin, getPaymentSettingsHistory);
router.post("/qr-signature", requireSuperAdmin, qrSignature);
router.put("/", requireSuperAdmin, savePaymentSettings);

module.exports = router;
