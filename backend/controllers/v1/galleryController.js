// ==========================================================
// GALLERY - event photo albums from Cloudinary
// ==========================================================
//
// Photos are managed in Cloudinary's Media Library, not here.
// One folder per event; a folder is an album when it is either
//
//   - a top-level folder whose name ends with "Photos"
//       "Cinematic Monarch Photos"  -> album "Cinematic Monarch"
//   - or any folder inside a top-level "Gallery" folder
//       Gallery/Cinematic Monarch - December 2026
//
// Every other folder in the Cloudinary account stays private.
// Albums are newest first. A photo with "cover" in its name is the
// album cover, otherwise the first photo.
//
// Needs CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY /
// CLOUDINARY_API_SECRET (Render -> Environment, and backend/.env).
// Read-only: this never changes anything in Cloudinary.
//
// Cloudinary's Admin API allows a limited number of calls an hour,
// so results are kept in memory for a few minutes.
// ==========================================================

const cloudinary = require("cloudinary").v2;

const ROOT_FOLDER = process.env.CLOUDINARY_GALLERY_FOLDER || "Gallery";
const CACHE_MS = 10 * 60 * 1000;

const MONTHS = [
    "january", "february", "march", "april", "may", "june", "july",
    "august", "september", "october", "november", "december"
];

const config = () => ({
    cloud: process.env.CLOUDINARY_CLOUD_NAME,
    key: process.env.CLOUDINARY_API_KEY,
    secret: process.env.CLOUDINARY_API_SECRET
});

// ---------- protected photo links ----------
// Visitors only ever get resized copies: thumbnails, and at most a
// 1000px watermarked copy - never the full-size original. Links are
// signed with the API secret; with "Strict transformations" on in
// Cloudinary (Settings -> Security), an edited link (bigger size, no
// watermark) is refused.

// The Beats Infinity logo (transparent PNG, uploaded to Cloudinary as
// "bi-watermark-logo", in the "Watermark" folder) at the bottom centre,
// semi-transparent, sized to 22% of the photo's width. It stays on
// every screenshot or snip. (No website can block screenshots - the
// watermark makes copies clearly ours.)
const WATERMARK = [
    { overlay: "bi-watermark-logo", flags: "relative", width: 0.22, crop: "scale", opacity: 55 },
    { flags: "layer_apply", gravity: "south", y: 20 }
];

const SIZES = {
    thumb: [{ width: 480, height: 480, crop: "fill", gravity: "auto" }, { fetch_format: "auto", quality: "auto" }],
    cover: [{ width: 800, height: 600, crop: "fill", gravity: "auto" }, { fetch_format: "auto", quality: "auto" }],
    // 1000px: sharp on phones, too small to print well
    full: [{ width: 1000, height: 1000, crop: "limit" }, ...WATERMARK, { fetch_format: "auto", quality: "auto" }]
};

const signedUrl = (photo, size) => cloudinary.url(photo.id, {
    cloud_name: config().cloud,
    api_key: config().key,
    api_secret: config().secret,
    secure: true,
    sign_url: true,
    version: photo.version,
    transformation: SIZES[size]
});

// what the website gets: links only, no file names / sizes of originals
const publicPhoto = photo => ({ thumb: signedUrl(photo, "thumb"), full: signedUrl(photo, "full") });

const isConfigured = () => {
    const { cloud, key, secret } = config();
    return Boolean(cloud && key && secret);
};

const cloudinaryGet = async (path, params = {}) => {
    const { cloud, key, secret } = config();
    const query = new URLSearchParams(params).toString();
    const url = `https://api.cloudinary.com/v1_1/${cloud}/${path}${query ? `?${query}` : ""}`;
    const response = await fetch(url, {
        headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` },
        signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(data?.error?.message || `Cloudinary error ${response.status}`);
        error.status = response.status;
        throw error;
    }
    return data;
};

// "Cinematic Monarch - December 2026" -> 2026-12 (for ordering)
const dateFromName = name => {
    const lower = String(name).toLowerCase();
    const year = lower.match(/\b(20\d{2})\b/)?.[1];
    const month = MONTHS.findIndex(m => lower.includes(m));
    if (!year) return null;
    return new Date(Number(year), month >= 0 ? month : 0, 1).getTime();
};

const photoName = resource => String(resource.display_name || resource.public_id.split("/").pop() || "");

// All photos in one folder (handles both Cloudinary folder modes)
const listPhotos = async folderPath => {
    const photos = [];
    let cursor = null;
    let useAssetFolder = true;
    do {
        let data;
        try {
            data = useAssetFolder
                ? await cloudinaryGet("resources/by_asset_folder", {
                    asset_folder: folderPath,
                    max_results: 500,
                    ...(cursor ? { next_cursor: cursor } : {})
                })
                : await cloudinaryGet("resources/image/upload", {
                    prefix: `${folderPath}/`,
                    type: "upload",
                    max_results: 500,
                    ...(cursor ? { next_cursor: cursor } : {})
                });
        }
        catch (error) {
            // older accounts ("fixed folders") don't have by_asset_folder
            if (useAssetFolder && photos.length === 0 && !cursor) {
                useAssetFolder = false;
                continue;
            }
            throw error;
        }
        (data.resources || [])
            .filter(resource => (resource.resource_type || "image") === "image")
            .forEach(resource => photos.push({
                id: resource.public_id,
                name: photoName(resource),
                width: resource.width,
                height: resource.height,
                version: resource.version,
                created_at: resource.created_at
            }));
        cursor = data.next_cursor || null;
    } while (cursor);

    // in the order they were taken / uploaded (by file name)
    photos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return photos;
};

let cache = { at: 0, albums: null };

const loadAlbums = async () => {
    if (cache.albums && Date.now() - cache.at < CACHE_MS) return cache.albums;

    const folders = [];
    const { folders: top = [] } = await cloudinaryGet("folders");
    top.filter(folder => /\sphotos$/i.test(folder.name))
        .forEach(folder => folders.push({ ...folder, title: folder.name.replace(/\s+photos$/i, "").trim() }));
    if (top.some(folder => folder.name === ROOT_FOLDER)) {
        const { folders: inside = [] } = await cloudinaryGet(`folders/${encodeURIComponent(ROOT_FOLDER)}`);
        inside.forEach(folder => folders.push({ ...folder, title: folder.name }));
    }

    const albums = [];
    for (const folder of folders) {
        const photos = await listPhotos(folder.path);
        if (photos.length === 0) continue;
        const cover = photos.find(photo => /cover/i.test(photo.name)) || photos[0];
        const newest = Math.max(...photos.map(photo => new Date(photo.created_at).getTime() || 0));
        albums.push({
            slug: encodeURIComponent(folder.title),
            title: folder.title,
            count: photos.length,
            cover,
            photos,
            sortAt: dateFromName(folder.title) ?? newest
        });
    }
    albums.sort((a, b) => b.sortAt - a.sortAt);

    cache = { at: Date.now(), albums };
    return albums;
};

const handleError = (res, error) => {
    console.error("Gallery error:", error.message);
    // Root folder not created yet -> simply no albums
    if (error.status === 404) {
        return res.json({ success: true, cloud: config().cloud, albums: [] });
    }
    return res.status(502).json({ success: false, message: "Couldn't load the photos right now. Please try again in a minute." });
};

// GET /api/v1/gallery -> album list (no photos)
const listAlbums = async (req, res) => {
    if (!isConfigured()) {
        return res.json({ success: true, ready: false, albums: [] });
    }
    try {
        const albums = await loadAlbums();
        return res.json({
            success: true,
            ready: true,
            cloud: config().cloud,
            albums: albums.map(({ photos, sortAt, cover, ...album }) => ({ ...album, cover: signedUrl(cover, "cover") }))
        });
    }
    catch (error) {
        return handleError(res, error);
    }
};

// GET /api/v1/gallery/:slug -> one album with its photos
const getAlbum = async (req, res) => {
    if (!isConfigured()) {
        return res.status(404).json({ success: false, message: "Gallery isn't set up yet." });
    }
    try {
        const albums = await loadAlbums();
        const wanted = encodeURIComponent(decodeURIComponent(req.params.slug));
        const album = albums.find(item => item.slug === wanted);
        if (!album) {
            return res.status(404).json({ success: false, message: "Album not found." });
        }
        const { sortAt, cover, photos, ...rest } = album;
        return res.json({ success: true, album: { ...rest, photos: photos.map(publicPhoto) } });
    }
    catch (error) {
        return handleError(res, error);
    }
};

module.exports = { listAlbums, getAlbum };
