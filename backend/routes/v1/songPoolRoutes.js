const express = require("express");

const router = express.Router();

const {
    getAvailableSongs,
    selectSong,
    releaseSong,
    checkDuplicate
} = require("../../controllers/v1/songPoolController");

// ==========================================================
// AVAILABLE SONGS FOR PAIRING - SINGER-FACING
//
// GET  /api/v1/song-pool?singer_id=UUID   opposite-gender pool (no names)
// POST /api/v1/song-pool/select           { singer_id, song_id }
// POST /api/v1/song-pool/release          { singer_id, pairing_id }
// POST /api/v1/song-pool/check            { singer_id, title, movie, confirmed_different }
//
// Same singer_id pattern as GET /payments/my and /pairings/my.
// ==========================================================

router.get("/", getAvailableSongs);
router.post("/select", selectSong);
router.post("/release", releaseSong);
router.post("/check", checkDuplicate);

module.exports = router;
