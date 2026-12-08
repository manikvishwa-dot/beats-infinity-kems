import { useMemo, useState } from "react";

// ==========================================================
// AVAILABLE SONGS FOR PAIRING
//
// Duets picked by singers of the opposite gender. A singer can
// take up to `limit` of them as part of their 6 duets - each
// one is reserved at once and sent to the team for approval.
// Names of the singers who picked them are never shown. Songs
// someone has already taken stay on the list with a red
// "Already Selected by Different Singer" label, so everyone can see
// what's gone.
//
// MySongs owns the data (loaded with the singer's songs); this
// is the list, search and "Select This Song" button.
// ==========================================================

const normalize = value => String(value || "").trim().toLowerCase();

function AvailableSongs({
    songs,
    fromGender,
    limit,
    used,
    duetsFull,
    myTitles,
    busySongId,
    rejected,
    onSelect
}) {

    const [search, setSearch] = useState("");

    const shown = useMemo(() => {
        const term = normalize(search);
        return songs
            // Don't offer a song already on my own list
            .filter(song => !myTitles.has(normalize(song.title)))
            .filter(song =>
                !term ||
                normalize(song.title).includes(term) ||
                normalize(song.movie).includes(term)
            )
            // Still available first, then the ones already selected
            .sort((a, b) =>
                Number(a.status === "selected") - Number(b.status === "selected") ||
                a.title.localeCompare(b.title)
            );
    }, [songs, search, myTitles]);

    const availableCount = songs.filter(song => song.status !== "selected").length;

    const limitReached = used >= limit;
    const fromLabel = fromGender === "male" ? "male" : "female";

    const blockedReason = limitReached
        ? `You've picked ${limit} songs from this list - type the rest of your duets below.`
        : duetsFull
            ? "You already have 6 duet songs."
            : "";

    return (

        <div className="available-songs">

            <div className="my-songs-panel-header">
                <h2>Available Songs for Pairing</h2>
                <span className="my-songs-panel-count">
                    {used}/{limit} picked
                </span>
            </div>

            <p className="song-search-hint">
                Duet songs picked by {fromLabel} singers. Pick up to {limit} - each one makes up one of
                your 6 duets, and you type the rest below. Names stay private; the Beats Infinity team
                approves every pairing.
            </p>

            {rejected.length > 0 && (
                <div className="songs-status-banner error">
                    Not approved by the team: {rejected.map(item => `"${item.title}"`).join(", ")}.
                    You can pick another song.
                </div>
            )}

            {songs.length > 0 && (
                <p className="available-songs-summary">
                    {availableCount} available · {songs.length - availableCount} already selected
                </p>
            )}

            {songs.length === 0 ? (

                <div className="no-songs-compact">
                    No songs here yet. Other singers' songs appear once they tap Proceed to Payment -
                    check back later, or type your songs below.
                </div>

            ) : (

                <>

                    <input
                        type="search"
                        className="available-songs-search"
                        placeholder="Search song or movie…"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        aria-label="Search available songs"
                    />

                    {blockedReason && (
                        <p className="available-songs-note">{blockedReason}</p>
                    )}

                    {shown.length === 0 ? (
                        <div className="no-songs-compact">No match.</div>
                    ) : (
                        <ul className="available-songs-list">
                            {shown.map(song => {
                                const busy = busySongId === song.song_id;

                                if (song.status === "selected") {
                                    return (
                                        <li key={song.song_id} className="is-selected">
                                            <div className="available-song-info">
                                                <strong>{song.title}</strong>
                                                {song.movie && <span>{song.movie}</span>}
                                            </div>
                                            <span className="available-song-taken" title="Another singer has already selected this song">
                                                Already Selected by Different Singer
                                            </span>
                                        </li>
                                    );
                                }

                                return (
                                    <li key={song.song_id}>
                                        <div className="available-song-info">
                                            <strong>{song.title}</strong>
                                            {song.movie && <span>{song.movie}</span>}
                                        </div>
                                        <button
                                            type="button"
                                            className="song-row-action"
                                            onClick={() => onSelect(song)}
                                            disabled={Boolean(blockedReason) || Boolean(busySongId)}
                                        >
                                            {busy ? "Selecting…" : "Select This Song"}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}

                </>

            )}

        </div>

    );

}

export default AvailableSongs;
