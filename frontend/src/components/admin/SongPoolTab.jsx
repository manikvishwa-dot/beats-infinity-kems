import { useCallback, useEffect, useMemo, useState } from "react";

import { decideSongPoolRequest, getSongPoolOverview } from "../../services/songPoolService";
import DownloadExcelButton from "./DownloadExcelButton";
import PreferredStar from "./PreferredStar";
import { fileSlug, songPoolSheets } from "../../utils/adminExports";

import "./SongCountTab.css";
import "./SongPoolTab.css";

// ==========================================================
// SONG PAIRING MANAGEMENT - Available Songs for Pairing
//
// Singers take up to 5 (women) / 3 (men) of their 6 duets from songs the opposite
// gender picked. Each take is a Pending pairing: approve it (it
// joins the Final List) or reject it (the song goes back into
// the pool). Approved ones can be cancelled the same way.
// ==========================================================

const STATUS_CLASS = {
    Pending: "potential",
    Approved: "approved",
    Rejected: "rejected",
    Cancelled: "rejected"
};

const VIEWS = [
    { id: "songs", label: "Song-wise" },
    { id: "singers", label: "Singer-wise" },
    { id: "duplicates", label: "Duplicate attempts" },
    { id: "history", label: "History" }
];

const normalize = value => String(value || "").trim().toLowerCase();

const formatDate = value =>
    value
        ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
        : "—";

// Click a column heading: A-Z / lowest first, again to reverse, a
// third time for the usual order. Blanks always go last.
const sortRows = (rows, sort) => {
    if (!sort) return rows;

    const valueOf = row => {
        const value = row[sort.key];
        if (value === null || value === undefined || value === "") return null;
        return sort.key.endsWith("_at") ? new Date(value).getTime() : value;
    };

    return [...rows].sort((a, b) => {
        const left = valueOf(a);
        const right = valueOf(b);
        if (left === null || right === null) return (left === null) - (right === null);
        const order = typeof left === "number" && typeof right === "number"
            ? left - right
            : String(left).localeCompare(String(right), "en", { sensitivity: "base", numeric: true });
        return sort.desc ? -order : order;
    });
};

// columns: [[row key, heading]] - a heading without a key can't be sorted
function SortableHead({ columns, sort, onSort }) {
    return (
        <thead>
            <tr>
                {columns.map(([key, heading]) => {
                    if (!key) return <th key={heading}>{heading}</th>;
                    const active = sort?.key === key;
                    return (
                        <th key={key} aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}>
                            <button
                                type="button"
                                className={active ? "songpool-sort active" : "songpool-sort"}
                                onClick={() => onSort(key)}
                                title={`Sort by ${heading}`}
                            >
                                {heading}
                                <span aria-hidden="true">{active ? (sort.desc ? "▼" : "▲") : "↕"}</span>
                            </button>
                        </th>
                    );
                })}
            </tr>
        </thead>
    );
}

function SongPoolTab({ eventId, onChanged, onAwaitingChange }) {

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [busyId, setBusyId] = useState("");
    const [view, setView] = useState("songs");
    const [search, setSearch] = useState("");
    // Each table keeps its own sort: { songs: { key, desc }, ... }
    const [sorts, setSorts] = useState({});

    const toggleSort = table => key => setSorts(current => {
        const sort = current[table];
        const next = sort?.key !== key ? { key, desc: false } : sort.desc ? null : { key, desc: true };
        return { ...current, [table]: next };
    });

    const load = useCallback(() => {
        setLoading(true);
        return getSongPoolOverview(eventId)
            .then(result => {
                setData(result);
                setError("");
            })
            .catch(requestError => setError(requestError.message || "Unable to load song pairing data."))
            .finally(() => setLoading(false));
    }, [eventId]);

    useEffect(() => {
        let alive = true;
        getSongPoolOverview(eventId)
            .then(result => alive && setData(result))
            .catch(requestError => alive && setError(requestError.message || "Unable to load song pairing data."))
            .finally(() => alive && setLoading(false));
        return () => {
            alive = false;
        };
    }, [eventId]);

    // Keep the tab's badge in step with what's shown here
    const awaitingCount = data?.totals?.awaiting;

    useEffect(() => {
        if (awaitingCount !== undefined) onAwaitingChange?.(awaitingCount);
    }, [awaitingCount, onAwaitingChange]);

    const decide = async (request, action) => {

        const verbs = { approve: "Approve", reject: "Reject", cancel: "Cancel" };

        if (action !== "approve" && !window.confirm(
            `${verbs[action]} "${request.title}" for ${request.requested_by} + ${request.song_owner}?\n\n` +
            "The song becomes available for pairing again."
        )) return;

        setBusyId(request.id);
        setNotice("");
        setError("");

        try {
            const result = await decideSongPoolRequest(request.id, action);
            setNotice(`${request.title}: ${result.message}`);
            await load();
            onChanged?.();
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update this pairing.");
            await load();
        }
        finally {
            setBusyId("");
        }

    };

    const term = normalize(search);
    const matches = (...values) => !term || values.some(value => normalize(value).includes(term));

    const requests = useMemo(() => data?.requests || [], [data]);
    const pending = requests.filter(row => row.status === "Pending");
    const approved = requests.filter(row => row.status === "Approved");

    if (loading && !data) {
        return <div className="pairing-empty">Loading song pairing data...</div>;
    }

    if (!data?.event) {
        return (
            <div className="pairing-empty">
                {error || "Select an event to see Available Songs for Pairing."}
            </div>
        );
    }

    const totals = data.totals || {};

    // The Excel file follows the order chosen on screen
    const sorted = {
        ...data,
        songs: sortRows(data.songs, sorts.songs),
        singers: sortRows(data.singers, sorts.singers),
        requests: sortRows(requests, sorts.history),
        awaiting: sortRows(pending, sorts.pending),
        duplicate_attempts: sortRows(data.duplicate_attempts, sorts.duplicates)
    };

    const actionCell = (row, actions) => (
        <td className="songpool-actions">
            {actions.map(action => (
                <button
                    key={action}
                    type="button"
                    className={`pairing-action-btn ${action === "approve" ? "approve" : "reject"}`}
                    disabled={busyId === row.id}
                    onClick={() => decide(row, action)}
                >
                    {busyId === row.id ? "..." : action === "approve" ? "Approve" : action === "reject" ? "Reject" : "Cancel"}
                </button>
            ))}
        </td>
    );

    const requestRows = (table, rows, actions) => (
        <div className="pairing-table-wrapper">
            <table className="pairing-table">
                <SortableHead
                    columns={[
                        ["title", "Song"],
                        ["requested_by", "Picked by"],
                        ["song_owner", "Original singer"],
                        ["requester_payment", "Picker's payment"],
                        ["requested_at", "When"],
                        [null, "Action"]
                    ]}
                    sort={sorts[table]}
                    onSort={toggleSort(table)}
                />
                <tbody>
                    {sortRows(rows, sorts[table]).map(row => (
                        <tr key={row.id}>
                            <td>
                                <strong>{row.title}</strong>
                                {row.movie && <small className="songpool-movie">{row.movie}</small>}
                            </td>
                            <td>{row.requested_by}<PreferredStar show={row.requester_preferred} name={row.requested_by} /></td>
                            <td>{row.song_owner}<PreferredStar show={row.owner_preferred} name={row.song_owner} /></td>
                            <td>
                                <span className={`songpool-pay ${row.requester_payment === "Paid" ? "paid" : ""}`}>
                                    {row.requester_payment}
                                </span>
                            </td>
                            <td>{formatDate(row.requested_at)}</td>
                            {actionCell(row, actions)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );

    return (

        <div className="songpool">

            <div className="songcount-head">
                <div>
                    <h2>Song Pairing - {data.event.name}</h2>
                    <p className="pairing-section-hint">
                        Singers can take some of their 6 duets from songs the opposite gender picked - up to {data.limit_female ?? data.limit} for women and {data.limit_male ?? data.limit} for men
                        (they never see who). Approve to pair them - it joins the Final List. Reject or cancel to
                        put the song back on the list.
                        {" "}No-duplicates rule for this event: <b>{data.event.unique_song_rule ? "On" : "Off (starts next event)"}</b>.
                    </p>
                </div>
                <div className="songcount-actions">
                    <DownloadExcelButton
                        getSheets={() => songPoolSheets(sorted)}
                        filename={`song-pairing-${fileSlug(data.event.name)}`}
                    />
                    <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={load} disabled={loading}>
                        {loading ? "Loading…" : "↻ Refresh"}
                    </button>
                </div>
            </div>

            {error && <div className="pairing-error">⚠️ {error}</div>}
            {notice && <div className="pairing-success">✅ {notice}</div>}

            <div className="songcount-stats">
                <div><span>Songs by male singers</span><strong>{totals.male_songs ?? 0}</strong></div>
                <div><span>Songs by female singers</span><strong>{totals.female_songs ?? 0}</strong></div>
                <div><span>Available for pairing</span><strong>{totals.available ?? 0}</strong></div>
                <div className={totals.awaiting ? "warn" : ""}><span>Awaiting approval</span><strong>{totals.awaiting ?? 0}</strong></div>
                <div className="good"><span>Paired (all)</span><strong>{totals.paired ?? 0}</strong></div>
                <div><span>Duplicate attempts</span><strong>{totals.duplicate_attempts ?? 0}</strong></div>
            </div>

            <div className="pairing-section">
                <h2>Awaiting approval ({pending.length})</h2>
                {pending.length === 0
                    ? <div className="pairing-empty">Nothing waiting - new picks from Available Songs show up here.</div>
                    : requestRows("pending", pending, ["approve", "reject"])}
            </div>

            {approved.length > 0 && (
                <div className="pairing-section">
                    <h2>Approved from Available Songs ({approved.length})</h2>
                    {requestRows("approved", approved, ["cancel"])}
                </div>
            )}

            <div className="pairing-section">

                <div className="songcount-tools">
                    <div className="songcount-sort" role="group" aria-label="View">
                        {VIEWS.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                className={view === item.id ? "active" : ""}
                                onClick={() => setView(item.id)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <input
                        type="search"
                        className="songcount-search"
                        placeholder="Search song or singer…"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        aria-label="Search"
                    />
                </div>

                <div className="pairing-table-wrapper">
                    <table className="pairing-table">

                        {view === "songs" && (<>
                            <SortableHead
                                columns={[
                                    ["title", "Song"],
                                    ["singer_name", "Picked by"],
                                    ["payment_status", "Payment"],
                                    ["status", "Status"],
                                    ["partner_name", "Partner"]
                                ]}
                                sort={sorts.songs}
                                onSort={toggleSort("songs")}
                            />
                            <tbody>
                                {sorted.songs.filter(row => matches(row.title, row.movie, row.singer_name, row.partner_name)).map(row => (
                                    <tr key={row.song_id}>
                                        <td><strong>{row.title}</strong>{row.movie && <small className="songpool-movie">{row.movie}</small>}</td>
                                        <td>{row.singer_name}<PreferredStar show={row.preferred} name={row.singer_name} /> <small className="songpool-movie">{row.gender}</small></td>
                                        <td>{row.payment_status}</td>
                                        <td>
                                            <span className={`pairing-status-pill ${row.status === "Available" ? "potential" : row.status === "Awaiting approval" ? "potential" : "approved"}`}>
                                                {row.status}
                                            </span>
                                        </td>
                                        <td>{row.partner_name || "—"}<PreferredStar show={row.partner_preferred} name={row.partner_name} /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </>)}

                        {view === "singers" && (<>
                            <SortableHead
                                columns={[
                                    ["singer_name", "Singer"],
                                    ["gender", "Gender"],
                                    ["payment_status", "Payment"],
                                    ["songs_picked", "Duets picked"],
                                    ["pool_picks", "From Available Songs"],
                                    ["awaiting", "Awaiting"],
                                    ["paired", "Paired"]
                                ]}
                                sort={sorts.singers}
                                onSort={toggleSort("singers")}
                            />
                            <tbody>
                                {sorted.singers.filter(row => matches(row.singer_name)).map(row => (
                                    <tr key={row.singer_id}>
                                        <td><strong>{row.singer_name}</strong></td>
                                        <td>{row.gender}</td>
                                        <td>{row.payment_status}</td>
                                        <td>{row.songs_picked}</td>
                                        <td>{row.pool_picks}/{row.pool_limit ?? data.limit}</td>
                                        <td>{row.awaiting}</td>
                                        <td>{row.paired}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </>)}

                        {view === "duplicates" && (<>
                            <SortableHead
                                columns={[
                                    ["created_at", "When"],
                                    ["singer_name", "Singer"],
                                    ["title", "Typed"],
                                    ["matched_title", "Matched existing song"],
                                    ["match_level", "Match"],
                                    ["outcome", "Outcome"]
                                ]}
                                sort={sorts.duplicates}
                                onSort={toggleSort("duplicates")}
                            />
                            <tbody>
                                {data.duplicate_attempts.length === 0 && (
                                    <tr><td colSpan={6} className="final-empty">No duplicate attempts{data.event.unique_song_rule ? "" : " - the rule starts with the next event"}.</td></tr>
                                )}
                                {sorted.duplicate_attempts.filter(row => matches(row.title, row.matched_title, row.singer_name)).map(row => (
                                    <tr key={row.id}>
                                        <td>{formatDate(row.created_at)}</td>
                                        <td>{row.singer_name}</td>
                                        <td>{row.title}{row.movie && <small className="songpool-movie">{row.movie}</small>}</td>
                                        <td>{row.matched_title}{row.matched_movie && <small className="songpool-movie">{row.matched_movie}</small>}</td>
                                        <td>{row.match_level}</td>
                                        <td>
                                            {row.outcome === "blocked"
                                                ? <span className="pairing-status-pill rejected">Blocked</span>
                                                : <span className="pairing-status-pill potential" title="Singer said it's a different song - check it">Check: singer says different</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </>)}

                        {view === "history" && (<>
                            <SortableHead
                                columns={[
                                    ["requested_at", "Requested"],
                                    ["title", "Song"],
                                    ["requested_by", "Picked by"],
                                    ["song_owner", "Original singer"],
                                    ["status", "Status"],
                                    ["decided_by", "Decided by"]
                                ]}
                                sort={sorts.history}
                                onSort={toggleSort("history")}
                            />
                            <tbody>
                                {requests.length === 0 && (
                                    <tr><td colSpan={6} className="final-empty">No picks from Available Songs yet.</td></tr>
                                )}
                                {sorted.requests.filter(row => matches(row.title, row.requested_by, row.song_owner)).map(row => (
                                    <tr key={row.id}>
                                        <td>{formatDate(row.requested_at)}</td>
                                        <td>{row.title}</td>
                                        <td>{row.requested_by}<PreferredStar show={row.requester_preferred} name={row.requested_by} /></td>
                                        <td>{row.song_owner}<PreferredStar show={row.owner_preferred} name={row.song_owner} /></td>
                                        <td><span className={`pairing-status-pill ${STATUS_CLASS[row.status] || ""}`}>{row.status}</span></td>
                                        <td>{row.decided_by ? `${row.decided_by} · ${formatDate(row.decided_at)}` : "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </>)}

                    </table>
                </div>

            </div>

        </div>

    );

}

export default SongPoolTab;
