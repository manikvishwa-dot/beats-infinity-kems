import { useCallback, useEffect, useState } from "react";

import SongPicker from "./SongPicker";
import AvailableSongs from "./AvailableSongs";
import {
    getChangeableSongs,
    changeMySong,
    changeMySongToPoolSong,
    setMyPreferredSongs
} from "../../../services/songChangeService";
import { getAvailableSongs } from "../../../services/songPoolService";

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
// A duet (or male duet) can be changed to a song another singer
// picked - the same Available Songs list as the first selection,
// shown first - or to a newly typed song. Picking from the list
// is encouraged: those songs already have a partner waiting, so
// they're far more likely to end up paired.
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

    // "pool" = pick from other singers' songs, "type" = type a new one
    const [changeMode, setChangeMode] = useState("pool");
    const [pool, setPool] = useState(null);
    const [poolError, setPoolError] = useState("");
    const [poolBusyId, setPoolBusyId] = useState(null);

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

    const loadPool = () =>
        getAvailableSongs(singerId)
            .then(result => { setPool(result); setPoolError(""); })
            .catch(error => setPoolError(error.message || "Unable to load other singers' songs."));

    const startEditing = song => {
        setNotice(null);
        if (editingId === song.song_id) {
            setEditingId(null);
            return;
        }
        setEditingId(song.song_id);
        // Solos aren't in Available Songs - straight to typing
        setChangeMode(song.kind === "solo" ? "type" : "pool");
        if (song.kind !== "solo") loadPool();
    };

    const handlePoolChange = async (song, poolSong) => {
        if (poolBusyId) return;
        setPoolBusyId(poolSong.song_id);
        setPoolError("");
        try {
            const result = await changeMySongToPoolSong(singerId, song.song_id, poolSong.song_id);
            setEditingId(null);
            setNotice({ type: "success", text: result.message });
            await load();
        }
        catch (error) {
            setPoolError(error.message || "Unable to change to this song.");
            loadPool();
        }
        finally {
            setPoolBusyId(null);
        }
    };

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
                    ? "You can still change a song that isn't paired yet - tap Change next to it and pick one of the songs other singers chose (best chance of getting paired) or type a new one. Paired songs can only be changed by the Beats Infinity team."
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
                                                onClick={() => startEditing(song)}
                                            >
                                                {editingId === song.song_id ? "Cancel" : "Change"}
                                            </button>
                                        )}

                                    </div>

                                    {editingId === song.song_id && song.kind !== "solo" && (
                                        <div className="change-song-modes" role="tablist" aria-label="How to change this song">
                                            <button
                                                type="button"
                                                role="tab"
                                                aria-selected={changeMode === "pool"}
                                                className={`change-song-mode${changeMode === "pool" ? " is-on" : ""}`}
                                                onClick={() => setChangeMode("pool")}
                                            >
                                                🎤 Pick from other singers' songs
                                                <span className="change-song-mode-tag">Best chance to pair</span>
                                            </button>
                                            <button
                                                type="button"
                                                role="tab"
                                                aria-selected={changeMode === "type"}
                                                className={`change-song-mode${changeMode === "type" ? " is-on" : ""}`}
                                                onClick={() => setChangeMode("type")}
                                            >
                                                ✍️ Type a new song
                                            </button>
                                        </div>
                                    )}

                                    {editingId === song.song_id && song.kind !== "solo" && changeMode === "pool" && (
                                        <div className="song-search-section">
                                            {poolError && (
                                                <div className="songs-status-banner error">{poolError}</div>
                                            )}
                                            {!pool ? (
                                                !poolError && <p className="song-search-hint">Loading other singers' songs…</p>
                                            ) : (
                                                <AvailableSongs
                                                    variant={song.kind === "male_duet" ? "male_duet" : "duet"}
                                                    replacing={song.title}
                                                    songs={(song.kind === "male_duet" ? pool.male_duets : pool.songs) || []}
                                                    fromGender={pool.from_gender}
                                                    limit={pool.limit}
                                                    used={pool.used}
                                                    duetsFull={false}
                                                    myTitles={new Set(
                                                        data.songs
                                                            .filter(item => item.song_id !== song.song_id)
                                                            .map(item => String(item.title || "").trim().toLowerCase())
                                                    )}
                                                    busySongId={poolBusyId}
                                                    rejected={[]}
                                                    onSelect={poolSong => handlePoolChange(song, poolSong)}
                                                />
                                            )}
                                        </div>
                                    )}

                                    {editingId === song.song_id && (song.kind === "solo" || changeMode === "type") && (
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
