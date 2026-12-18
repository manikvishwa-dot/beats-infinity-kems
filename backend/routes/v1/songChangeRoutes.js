const express = require("express");

const router = express.Router();

const {
    getMySongs,
    changeMySong,
    setMyPreferred
} = require("../../controllers/v1/songChangeController");

// ==========================================================
// SONG CHANGES - SINGER-FACING, after payment
//
// GET /api/v1/song-changes?singer_id=UUID   my songs + which can change
// PUT /api/v1/song-changes                  { singer_id, old_song_id, title, movie }
// PUT /api/v1/song-changes/preferred        { singer_id, song_ids } (up to 2 duets)
//
// Same singer_id pattern as /song-pool and /song-drafts.
// ==========================================================

router.get("/", getMySongs);
router.put("/", changeMySong);
router.put("/preferred", setMyPreferred);

module.exports = router;
