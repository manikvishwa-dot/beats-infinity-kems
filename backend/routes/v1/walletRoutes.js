const express = require("express");

const router = express.Router();

const walletController =
    require("../../controllers/v1/walletController");

const {
    requireAdmin,
    requireSuperAdmin
} = require("../../middleware/requireAdminAuth");

// Singer-facing - own balance only
router.get("/my", walletController.getMyWallet);

// Any admin can mark attendance
router.put("/attendance", requireAdmin, walletController.setAttendance);

// Money decisions - Super Admin only
router.put("/refund", requireSuperAdmin, walletController.setRefund);
router.get("/", requireSuperAdmin, walletController.getWallets);

module.exports = router;
