const express = require("express");

const {
    sendFeedback,
    getMyFeedback,
    listFeedback,
    updateFeedback
} = require("../../controllers/v1/feedbackController");

const { requireAdmin } = require("../../middleware/requireAdminAuth");

// ==========================================================
// SINGER SUGGESTIONS & PROBLEMS
// ==========================================================
//
// publicRouter mounted at /api/v1/feedback  (singer_id pattern,
//              like /song-pool and /song-drafts)
// adminRouter  mounted at /api/v1/admin
// ==========================================================

const publicRouter = express.Router();

// POST /api/v1/feedback
publicRouter.post("/", sendFeedback);

// GET /api/v1/feedback?singer_id=UUID
publicRouter.get("/", getMyFeedback);

const adminRouter = express.Router();

// GET /api/v1/admin/feedback?status=Open|Working on it|Fixed
adminRouter.get("/feedback", requireAdmin, listFeedback);

// PUT /api/v1/admin/feedback/:id
adminRouter.put("/feedback/:id", requireAdmin, updateFeedback);

module.exports = {
    publicRouter,
    adminRouter
};
