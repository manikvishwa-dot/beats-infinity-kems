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

// variant "male_duet" = other men's male duets a man can join -
// no 3-song limit there, only the 6 songs in all
//
// replacing = the title of the song being changed after payment
// (ChangeMySongs) - the list then offers each song as its
// replacement instead of as an extra song
function AvailableSongs({
    variant = "duet",
    replacing = null,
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

    const isMaleDuets = variant === "male_duet";
    const limitReached = !isMaleDuets && used >= limit;
    const fromLabel = fromGender === "male" ? "male" : "female";

    const blockedReason = limitReached
        ? replacing
            ? `You've already picked ${limit} songs from this list - choose "Type a new song" instead.`
            : `You've picked ${limit} songs from this list - type the rest of your duets below.`
        : duetsFull
            ? "You already have all 6 songs."
            : "";

    return (

        <div className="available-songs">

            {replacing ? (
                <p className="song-search-hint">
                    {isMaleDuets
                        ? <>Swap <b>{replacing}</b> for a male duet another man picked - you'll sing it together.</>
                        : <>Swap <b>{replacing}</b> for a song a {fromLabel} singer picked - you'll sing it together{limit ? ` (up to ${limit} from this list, ${Math.max(limit - used, 0)} left)` : ""}.</>}
                    {" "}Songs from this list are much more likely to get paired. Names stay private; the team approves every pairing.
                </p>
            ) : isMaleDuets ? (
                <>
                    <div className="my-songs-panel-header">
                        <h2>Male Duets to Join</h2>
                    </div>

                    <p className="song-search-hint">
                        Songs other male singers want to sing together with another man. Join one and
                        it counts as one of your 6 songs (it doesn't use up your
                        Available Songs picks). Names stay private; the Beats Infinity team approves
                        every pairing.
                    </p>
                </>
            ) : (
                <>
                    <div className="my-songs-panel-header">
                        <h2>Available Songs for Pairing</h2>
                        <span className="my-songs-panel-count">
                            {used}/{limit} picked
                        </span>
                    </div>

                    <p className="song-search-hint">
                        Duet songs picked by {fromLabel} singers. Pick up to {limit} - each one makes up one of
                        your 6 songs, and you type the rest below. Names stay private; the Beats Infinity team
                        approves every pairing.
                    </p>
                </>
            )}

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
                    {replacing
                        ? "No songs from other singers to pick right now - check back later, or choose \"Type a new song\"."
                        : "No songs here yet. Other singers' songs appear once they tap Proceed to Payment - check back later, or type your songs below."}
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
                                            {busy
                                                ? "Selecting…"
                                                : replacing
                                                    ? "Change to this song"
                                                    : isMaleDuets ? "Join This Duet" : "Select This Song"}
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
