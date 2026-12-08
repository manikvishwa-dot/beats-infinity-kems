// ==========================================================
// BEATS INFINITY - GALLERY SERVICE (photo albums from Cloudinary)
// ==========================================================

import { API_V1_URL } from "../config/api";

const API_BASE_URL = `${API_V1_URL}/gallery`;

const getJson = async url => {
    const response = await fetch(url);
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
        throw new Error(data?.message || "Couldn't load the photos.");
    }
    return data;
};

export const getAlbums = () => getJson(API_BASE_URL);

export const getAlbum = slug => getJson(`${API_BASE_URL}/${slug}`);

// Photo links come ready-made from the backend: signed, resized,
// and (full screen) watermarked - the originals are never exposed.
