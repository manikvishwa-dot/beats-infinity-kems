// ==========================================================
// BEATS INFINITY - GALLERY
// ==========================================================
//
//   /gallery          one album per event (newest first)
//   /gallery/:album   that event's photos + full-screen viewer
//
// Photos live in Cloudinary (Media Library -> Gallery -> one folder
// per event) - see backend/controllers/v1/galleryController.js.
// ==========================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import Navbar from "../common/Navbar/Navbar";
import { getAlbum, getAlbums } from "../services/galleryService";

import "./Gallery.css";

// Discourage saving photos: no right-click "Save image", no
// long-press "Save to Photos", no dragging the image out. (No website
// can stop screenshots - the full-screen copies carry a watermark.)
const blockSave = event => event.preventDefault();

function ProtectedImg({ src, alt, className, loading }) {
    return (
        <span className={`gal-protect${className ? ` ${className}` : ""}`} onContextMenu={blockSave}>
            <img src={src} alt={alt} loading={loading} draggable={false} onContextMenu={blockSave} onDragStart={blockSave} />
            <span className="gal-shield" aria-hidden="true" />
        </span>
    );
}

// Shown under every album list and photo grid.
function IpNotice() {
    return (
        <p className="gal-ip">
            © {new Date().getFullYear()} Beats ∞ Infinity™. All rights reserved. The Beats ∞ Infinity™ name, logo and all event photos are the intellectual property of Beats Infinity. Copying, downloading or reusing them without written permission is not allowed.
        </p>
    );
}

function ComingSoon() {
    return (
        <div className="gallery-coming-soon">
            <div className="gallery-glow" />
            <div className="gallery-icon-ring">
                <span className="gallery-icon">🎵</span>
            </div>
            <span className="gallery-eyebrow">BEATS ∞ INFINITY</span>
            <h1 className="gallery-title">Something Amazing Is Coming Soon</h1>
            <p className="gallery-subtitle">
                We're working behind the scenes to bring in some good
                memories of Beats Infinity.
            </p>
            <div className="gallery-equalizer" aria-hidden="true">
                <span></span><span></span><span></span><span></span><span></span><span></span><span></span>
            </div>
        </div>
    );
}

function Albums() {
    const [state, setState] = useState({ loading: true, error: "", albums: [] });

    useEffect(() => {
        getAlbums()
            .then(data => setState({ loading: false, error: "", albums: data.albums || [] }))
            .catch(error => setState({ loading: false, error: error.message, albums: [] }));
    }, []);

    if (state.loading) return <div className="gal-status">Loading photos…</div>;
    if (state.error) return <div className="gal-status">{state.error}</div>;
    if (state.albums.length === 0) return <ComingSoon />;

    return (
        <section className="gal-wrap">
            <header className="gal-head">
                <span className="gallery-eyebrow">BEATS ∞ INFINITY</span>
                <h1>Moments from our shows</h1>
                <p>Every voice, every duet, every cheer - pick a show to relive it.</p>
            </header>

            <div className="gal-albums">
                {state.albums.map(album => (
                    <Link key={album.slug} to={`/gallery/${album.slug}`} className="gal-album">
                        <div className="gal-album-cover">
                            <ProtectedImg src={album.cover} alt={album.title} loading="lazy" />
                        </div>
                        <div className="gal-album-info">
                            <strong>{album.title}</strong>
                            <span>{album.count} photos</span>
                        </div>
                    </Link>
                ))}
            </div>

            <IpNotice />
        </section>
    );
}

function Viewer({ photos, index, onClose, onMove }) {
    const touchX = useRef(null);
    const photo = photos[index];

    useEffect(() => {
        const onKey = event => {
            if (event.key === "Escape") onClose();
            if (event.key === "ArrowRight") onMove(1);
            if (event.key === "ArrowLeft") onMove(-1);
        };
        window.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = "";
        };
    }, [onClose, onMove]);

    // load the neighbours ahead, so swiping feels instant
    useEffect(() => {
        [index - 1, index + 1].forEach(i => {
            if (photos[i]) new Image().src = photos[i].full;
        });
    }, [photos, index]);

    return (
        <div
            className="gal-viewer"
            role="dialog"
            onContextMenu={blockSave}
            aria-label={`Photo ${index + 1} of ${photos.length}`}
            onTouchStart={event => { touchX.current = event.touches[0].clientX; }}
            onTouchEnd={event => {
                if (touchX.current === null) return;
                const moved = event.changedTouches[0].clientX - touchX.current;
                touchX.current = null;
                if (Math.abs(moved) > 50) onMove(moved < 0 ? 1 : -1);
            }}
        >
            <div className="gal-viewer-bar">
                <span>{index + 1} / {photos.length}</span>
                <div>
                    <button type="button" className="gal-viewer-btn" onClick={onClose} aria-label="Close">✕</button>
                </div>
            </div>

            <ProtectedImg key={photo.full} src={photo.full} alt={`Photo ${index + 1}`} className="gal-viewer-img" />

            {index > 0 && (
                <button type="button" className="gal-viewer-nav prev" onClick={() => onMove(-1)} aria-label="Previous photo">‹</button>
            )}
            {index < photos.length - 1 && (
                <button type="button" className="gal-viewer-nav next" onClick={() => onMove(1)} aria-label="Next photo">›</button>
            )}
        </div>
    );
}

function Album({ slug }) {
    const [state, setState] = useState({ loading: true, error: "", album: null });
    const [open, setOpen] = useState(-1);

    useEffect(() => {
        getAlbum(slug)
            .then(data => setState({ loading: false, error: "", album: data.album }))
            .catch(error => setState({ loading: false, error: error.message, album: null }));
    }, [slug]);

    const count = state.album?.photos.length || 0;
    const close = useCallback(() => setOpen(-1), []);
    const move = useCallback(step => setOpen(current => Math.min(count - 1, Math.max(0, current + step))), [count]);

    if (state.loading) return <div className="gal-status">Loading photos…</div>;
    if (state.error || !state.album) {
        return (
            <div className="gal-status">
                {state.error || "Album not found."} <Link to="/gallery">Back to Gallery</Link>
            </div>
        );
    }

    const { album } = state;

    return (
        <section className="gal-wrap">
            <header className="gal-head">
                <Link to="/gallery" className="gal-back">← All shows</Link>
                <h1>{album.title}</h1>
                <p>{album.count} photos · tap a photo to view it full screen</p>
            </header>

            <div className="gal-grid">
                {album.photos.map((photo, index) => (
                    <button key={photo.thumb} type="button" className="gal-thumb" onClick={() => setOpen(index)} onContextMenu={blockSave}>
                        <ProtectedImg src={photo.thumb} alt={`Photo ${index + 1}`} loading="lazy" />
                    </button>
                ))}
            </div>

            <IpNotice />

            {open >= 0 && (
                <Viewer photos={album.photos} index={open} onClose={close} onMove={move} />
            )}
        </section>
    );
}

function Gallery() {
    const { album } = useParams();
    return (
        <div className="gallery-page">
            <Navbar />
            {album ? <Album key={album} slug={album} /> : <Albums />}
        </div>
    );
}

export default Gallery;
