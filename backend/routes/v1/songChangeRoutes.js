const express = require("express");

const router = express.Router();

const {
    getMySongs,
    changeMySong
} = require("../../controllers/v1/songChangeController");

// ==========================================================
// SONG CHANGES - SINGER-FACING, after payment
//
// GET /api/v1/song-changes?singer_id=UUID   my songs + which can change
// PUT /api/v1/song-changes                  { singer_id, old_song_id, title, movie }
//
// Same singer_id pattern as /song-pool and /song-drafts.
// ==========================================================

router.get("/", getMySongs);
router.put("/", changeMySong);

module.exports = router;
