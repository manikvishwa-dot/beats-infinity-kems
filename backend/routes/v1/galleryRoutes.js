const express = require("express");

const { listAlbums, getAlbum } = require("../../controllers/v1/galleryController");

// ==========================================================
// GALLERY - event photo albums (read from Cloudinary)
// Mounted at /api/v1/gallery - public, read-only
// ==========================================================

const router = express.Router();

// GET /api/v1/gallery
router.get("/", listAlbums);

// GET /api/v1/gallery/:slug
router.get("/:slug", getAlbum);

module.exports = router;
