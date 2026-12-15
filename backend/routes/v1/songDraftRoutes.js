const express = require("express");

const router = express.Router();

const {
    getDraft,
    saveDraft
} = require("../../controllers/v1/songDraftController");

// ==========================================================
// SONG DRAFTS - SINGER-FACING
//
// GET /api/v1/song-drafts?singer_id=UUID   the singer's own unpaid song list
// PUT /api/v1/song-drafts                  { singer_id, songs, preferred_pool }
//
// Same singer_id pattern as /song-pool and /payments/my.
// ==========================================================

router.get("/", getDraft);
router.put("/", saveDraft);

module.exports = router;
