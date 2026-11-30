const express = require("express");

const router = express.Router();

const walletController =
    require("../../controllers/v1/walletController");

const {
    requireAdmin
} = require("../../middleware/requireAdminAuth");

// Singer-facing - own balance only
router.get("/my", walletController.getMyWallet);

// Attendance, refund decisions and wallets - any admin
// (admin or super admin)
router.put("/attendance", requireAdmin, walletController.setAttendance);
router.put("/refund", requireAdmin, walletController.setRefund);
router.get("/", requireAdmin, walletController.getWallets);

module.exports = router;
