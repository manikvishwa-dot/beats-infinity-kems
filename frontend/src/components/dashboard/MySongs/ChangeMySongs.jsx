import { useCallback, useEffect, useState } from "react";

import SongPicker from "./SongPicker";
import {
    getChangeableSongs,
    changeMySong,
    setMyPreferredSongs
} from "../../../services/songChangeService";

// ==========================================================
// MY SONGS AFTER PAYMENT
//
// Once the singer has paid (or tapped I HAVE MADE THE PAYMENT),
// My Songs shows their 6 songs here. A song that isn't paired
// yet can be changed straight away - the new song goes into
// the same section (duet / male duet / solo) and the team sees
// the change in the change log. A paired song - or one waiting
// for the team's approval - can only be changed by the team.
//
// onActiveChange(true) tells My Songs to hide its normal song
// picker while this list is shown.
// ==========================================================

const SECTIONS = [
    { kind: "duet", title: "Duet songs" },
    { kind: "male_duet", title: "Male duets (with another male singer)" },
    { kind: "solo", title: "Solo song" }
];

function ChangeMySongs({ singerId, onActiveChange }) {

    const [data, setData] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const [notice, setNotice] = useState(null);
    const [starSaving, setStarSaving] = useState(false);

    const apply = useCallback(result => {
        setData(result);
        onActiveChange?.(Boolean(result.can_change && result.songs?.length));
    }, [onActiveChange]);

    const failed = useCallback(error => {
        // Not fatal - My Songs still shows its own list
        console.error("Changeable songs load failed:", error);
        onActiveChange?.(false);
    }, [onActiveChange]);

    useEffect(() => {

        if (!singerId) return undefined;

        let live = true;

        getChangeableSongs(singerId)
            .then(result => { if (live) apply(result); })
            .catch(error => { if (live) failed(error); });

        return () => { live = false; };

    }, [singerId, apply, failed]);

    const load = () =>
        getChangeableSongs(singerId).then(apply).catch(failed);

    if (!data?.can_change || !data.songs?.length) return null;

    const handleChange = async (song, { title, movie }) => {

        try {
            const result = await changeMySong(singerId, song.song_id, title, movie);
            setEditingId(null);
            setNotice({ type: "success", text: result.message });
            await load();
            return null;
        }
        catch (error) {
            // Shown inside the picker
            return error.message || "Unable to change this song.";
        }

    };

    const unpairedCount = data.songs.filter(song => !song.locked).length;

    // ★ PREFERRED - up to 2 duets, saved as soon as they're tapped
    const maxPreferred = data.max_preferred || 2;
    const starredIds = data.songs.filter(song => song.preferred).map(song => song.song_id);

    const toggleStar = async song => {

        if (starSaving) return;

        const next = song.preferred
            ? starredIds.filter(id => id !== song.song_id)
            : [...starredIds, song.song_id];

        if (next.length > maxPreferred) {
            setNotice({ type: "error", text: `You can star up to ${maxPreferred} songs. Tap a ★ to remove it first.` });
            return;
        }

        setStarSaving(true);
        setNotice(null);

        // Show it at once; put it back if saving fails
        const before = data;
        setData(current => ({
            ...current,
            songs: current.songs.map(item => ({ ...item, preferred: next.includes(item.song_id) }))
        }));

        try {
            const result = await setMyPreferredSongs(singerId, next);
            setNotice({ type: "success", text: result.message });
        }
        catch (error) {
            setData(before);
            setNotice({ type: "error", text: error.message || "Unable to save your stars." });
        }
        finally {
            setStarSaving(false);
        }

    };

    return (

        <div className="selected-songs-section">

            <div className="my-songs-panel-header">
                <h2>My Songs</h2>
                <span className="my-songs-panel-count">
                    {data.songs.length} songs
                </span>
            </div>

            <p className="song-search-hint">
                {data.payment_status === "Paid"
                    ? "✅ Payment confirmed."
                    : "⏳ Payment awaiting confirmation."}
                {" "}
                {unpairedCount > 0
                    ? "You can still change a song that isn't paired yet - tap Change next to it. Paired songs can only be changed by the Beats Infinity team."
                    : "All your songs are paired or waiting for the team's approval - please contact the organisers to change any of them."}
            </p>

            {data.songs.some(song => song.kind === "duet") && (
                <p className="song-preferred-hint">
                    {starredIds.length === 0
                        ? <>Forgot your favourites? Tap <b>☆</b> next to up to {maxPreferred} duets you'd love most - the team uses them when pairing.</>
                        : <>⭐ {starredIds.length} of {maxPreferred} preferred. Tap a <b>★</b> to remove it{starredIds.length < maxPreferred ? " or ☆ to add one" : ""}.</>}
                </p>
            )}

            {notice && (
                <div className={`songs-status-banner ${notice.type}`}>{notice.text}</div>
            )}

            {SECTIONS.map(({ kind, title }) => {

                const songs = data.songs.filter(song => song.kind === kind);

                if (songs.length === 0) return null;

                return (

                    <div key={kind}>

                        <h3 className="my-songs-group-title">{title}</h3>

                        <div className="song-row-list">

                            {songs.map(song => (

                                <div key={song.song_id}>

                                    <div className="song-row">

                                        <div className="song-row-thumb song-row-thumb-fallback">🎵</div>

                                        <div className="song-row-info">
                                            <div className="song-row-title">
                                                {song.kind === "duet" && (
                                                    <button
                                                        type="button"
                                                        className={`song-row-star${song.preferred ? " is-on" : ""}${!song.preferred && starredIds.length >= maxPreferred ? " is-full" : ""}`}
                                                        onClick={() => toggleStar(song)}
                                                        disabled={starSaving}
                                                        aria-pressed={Boolean(song.preferred)}
                                                        aria-label={song.preferred ? "Remove from preferred songs" : "Mark as preferred song"}
                                                        title={
                                                            song.preferred
                                                                ? "Preferred - tap to remove"
                                                                : starredIds.length >= maxPreferred
                                                                    ? `You've starred ${maxPreferred} songs already`
                                                                    : "Tap to mark as a preferred song"
                                                        }
                                                    >
                                                        {song.preferred ? "★" : "☆"}
                                                    </button>
                                                )}
                                                <span>{song.title}</span>
                                            </div>
                                            <div className="song-row-subtitle">
                                                {song.movie ? `Movie: ${song.movie}` : ""}
                                            </div>
                                            <div className="song-row-status">
                                                {song.locked ? `🔒 ${song.reason}` : "Not paired yet - you can change it"}
                                            </div>
                                        </div>

                                        {!song.locked && (
                                            <button
                                                type="button"
                                                className="song-row-action"
                                                onClick={() => {
                                                    setNotice(null);
                                                    setEditingId(current => current === song.song_id ? null : song.song_id);
                                                }}
                                            >
                                                {editingId === song.song_id ? "Cancel" : "Change"}
                                            </button>
                                        )}

                                    </div>

                                    {editingId === song.song_id && (
                                        <div className="song-search-section">
                                            <p className="song-search-hint">
                                                Type the new song to replace <b>{song.title}</b>. It takes its place
                                                straight away.
                                            </p>
                                            <SongPicker
                                                isMale={false}
                                                songCount={0}
                                                songLimit={1}
                                                hasSolo
                                                disabled={false}
                                                addLabel="Change to this song"
                                                onAdd={values => handleChange(song, values)}
                                            />
                                        </div>
                                    )}

                                </div>

                            ))}

                        </div>

                    </div>

                );

            })}

        </div>

    );

}

export default ChangeMySongs;
