import { useCallback, useEffect, useMemo, useState } from "react";

import AdminTopbar from "../components/admin/AdminTopbar";
import DownloadExcelButton from "../components/admin/DownloadExcelButton";
import { registrationSheets } from "../utils/adminExports";
import EventSelector from "../components/admin/EventSelector";
import PastDuesAlert from "../components/admin/PastDuesAlert";
import FreeEntryMenu from "../components/admin/FreeEntryMenu";
import PreferredStar from "../components/admin/PreferredStar";
import {
    getSingersOverview,
    previewRegistrationRemoval,
    removeRegistration
} from "../services/adminDashboardService";
import { getEvents } from "../services/eventService";
import { markPaymentAsPaid, rejectPayment, waivePayment } from "../services/paymentService";
import { updateSong } from "../services/songService";

import "../styles/adminTheme.css";
import "./AdminRegistrations.css";

const MAX_SONGS = 6;

// ==========================================================
// PAYMENT STATUS DISPLAY
// ==========================================================

const STATUS_DISPLAY = {
    Pending: "Pending for Confirmation",
    Paid: "Paid",
    Rejected: "Not Paid"
};

const getStatusClass = status => {
    if (status === "Paid") return "paid";
    if (status === "Rejected") return "rejected";
    return "pending";
};

// Free entry (Rs 0) - guests and the management team; stored as
// Paid at Rs 0. See components/admin/FreeEntryMenu.

const isFreeEntry = row =>
    row.payment_status === "Paid" && Number(row.payment_amount) === 0;

const normalizeGender = value =>
    String(value || "").trim().toLowerCase();

function AdminRegistrations() {

    const [singers, setSingers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionId, setActionId] = useState(null);

    const [events, setEvents] = useState([]);
    const [selectedEventIds, setSelectedEventIds] = useState([]);
    const [eventsReady, setEventsReady] = useState(false);

    // Inline song-title editing: { songId, value } while active
    const [editingCell, setEditingCell] = useState(null);
    const [savingCell, setSavingCell] = useState(false);

    useEffect(() => {

        getEvents()
            .then(result => {

                const allEvents = result.events || [];
                setEvents(allEvents);

                const active = allEvents.find(item => item.is_active);
                setSelectedEventIds(current =>
                    current.length > 0 ? current : (active ? [active.id] : [])
                );

            })
            .catch(requestError => {

                console.error("Load events error:", requestError);

            })
            .finally(() => {

                // Gates the first data fetch below - without this, an
                // unscoped "all events" request fires immediately on
                // mount (selectedEventIds still []), racing the later,
                // correctly-scoped one. If the heavier unscoped request
                // resolves last, it silently overwrites the scoped
                // result with mixed-event data.
                setEventsReady(true);

            });

    }, []);

    const loadOverview = useCallback(async () => {
        if (!eventsReady) {
            return;
        }

        try {
            setLoading(true);
            setError("");

            const result = await getSingersOverview(selectedEventIds.join(","));

            setSingers(result.singers || []);
        }
        catch (requestError) {
            console.error("Admin overview error:", requestError);
            setError(
                requestError.message ||
                "Unable to load the singer overview."
            );
        }
        finally {
            setLoading(false);
        }
    }, [selectedEventIds, eventsReady]);

    useEffect(() => {
        loadOverview();
    }, [loadOverview]);

    const handleWaive = async (row, waiver) => {
        const songsNote = row.payment_type === "Walk-in"
            ? ""
            : " Their duet songs will be submitted for pairing.";

        const confirmed = window.confirm(
            `Mark ${row.singer_name} as ${waiver}? They pay nothing (Rs 0) and won't count toward money collected.${songsNote}`
        );

        if (!confirmed) {
            return;
        }

        setActionId(row.payment_id);
        setError("");

        try {
            await waivePayment(row.payment_id, waiver);
            await loadOverview();
        }
        catch (requestError) {
            console.error("Free entry error:", requestError);
            setError(
                requestError.message ||
                "Unable to mark this entry as free."
            );
        }
        finally {
            setActionId(null);
        }
    };

    const handleMarkPaid = async paymentId => {
        const confirmed = window.confirm(
            "Approve this payment as received? This will submit the singer's duet songs for pairing."
        );

        if (!confirmed) {
            return;
        }

        setActionId(paymentId);
        setError("");

        try {
            await markPaymentAsPaid(paymentId);
            await loadOverview();
        }
        catch (requestError) {
            console.error("Mark paid error:", requestError);
            setError(
                requestError.message ||
                "Unable to confirm payment."
            );
        }
        finally {
            setActionId(null);
        }
    };

    const handleMarkNotPaid = async paymentId => {
        const confirmed = window.confirm(
            "Reject this payment (not received)?"
        );

        if (!confirmed) {
            return;
        }

        setActionId(paymentId);
        setError("");

        try {
            await rejectPayment(paymentId);
            await loadOverview();
        }
        catch (requestError) {
            console.error("Mark not paid error:", requestError);
            setError(
                requestError.message ||
                "Unable to update payment status."
            );
        }
        finally {
            setActionId(null);
        }
    };

    // ==========================================================
    // REMOVE A REGISTRATION - shows exactly what will be deleted
    // first (preview from the server), then removes it.
    // ==========================================================

    const [notice, setNotice] = useState("");

    const handleRemove = async row => {
        const rowKey = `remove:${row.singer_id}:${row.event_id}`;

        setActionId(rowKey);
        setError("");
        setNotice("");

        try {
            const { preview } = await previewRegistrationRemoval(row.singer_id, row.event_id);

            const lines = [];

            preview.payments.forEach(payment => {
                const amount = payment.amount > 0 ? ` ₹${payment.amount}` : " ₹0";
                const wallet = payment.wallet_amount > 0
                    ? ` (₹${payment.wallet_amount} from their wallet goes back to their wallet)`
                    : "";
                lines.push(`• Payment: ${payment.payment_type === "Walk-in" ? "Walk-in, " : ""}${payment.status}${amount}${wallet}`);
            });

            if (preview.songs > 0) lines.push(`• ${preview.songs} song${preview.songs === 1 ? "" : "s"} and their song requests`);

            if (preview.pairings.length > 0) {
                lines.push(`• ${preview.pairings.length} pairing${preview.pairings.length === 1 ? "" : "s"} (partners go back to "not paired"):`);
                preview.pairings.slice(0, 8).forEach(pairing => {
                    lines.push(`     - ${pairing.song}${pairing.partner ? ` with ${pairing.partner}` : ""} (${pairing.status})`);
                });
                if (preview.pairings.length > 8) lines.push(`     - …and ${preview.pairings.length - 8} more`);
            }

            if (preview.has_draft) lines.push("• Their saved (unpaid) song list");
            if (preview.on_roster) lines.push("• Their Final List entry");

            const confirmed = window.confirm(
                `Remove ${preview.singer} from ${preview.event}?\n\n` +
                `This permanently deletes:\n${lines.length ? lines.join("\n") : "• Nothing else is linked"}\n\n` +
                "Their singer account and other events are kept.\nThis cannot be undone."
            );

            if (!confirmed) return;

            const paid = preview.payments.find(payment => payment.status === "Paid" && payment.amount > 0);

            if (paid && !window.confirm(
                `⚠️ ${preview.singer} has PAID ₹${paid.amount} for ${preview.event}.\n\n` +
                "Removing does not refund them - settle any money separately.\n\nRemove anyway?"
            )) {
                return;
            }

            const result = await removeRegistration(row.singer_id, row.event_id);

            setNotice(result.message || `${preview.singer} has been removed.`);
            await loadOverview();
        }
        catch (requestError) {
            console.error("Remove registration error:", requestError);
            setError(requestError.message || "Unable to remove this registration.");
            await loadOverview();
        }
        finally {
            setActionId(null);
        }
    };

    const handleCellClick = (songId, currentTitle) => {
        if (!songId) {
            return;
        }

        setEditingCell({ songId, value: currentTitle || "" });
    };

    const handleCellSave = async () => {
        if (!editingCell) {
            return;
        }

        const { songId, value } = editingCell;
        const trimmed = value.trim();

        if (!trimmed) {
            setEditingCell(null);
            return;
        }

        setSavingCell(true);
        setError("");

        try {
            await updateSong(songId, { title: trimmed });
            setEditingCell(null);
            await loadOverview();
        }
        catch (requestError) {
            console.error("Update song title error:", requestError);
            setError(
                requestError.message ||
                "Unable to update song title."
            );
        }
        finally {
            setSavingCell(false);
        }
    };

    const { maleSingers, femaleSingers, otherSingers } = useMemo(() => {
        const male = [];
        const female = [];
        const other = [];

        singers.forEach(singer => {
            const gender = normalizeGender(singer.gender);

            if (gender === "male") {
                male.push(singer);
            }
            else if (gender === "female") {
                female.push(singer);
            }
            else {
                other.push(singer);
            }
        });

        return { maleSingers: male, femaleSingers: female, otherSingers: other };
    }, [singers]);

    const renderTable = (title, rows) => {
        if (rows.length === 0) {
            return null;
        }

        return (
            <div className="singer-group" key={title}>
                <h2>{title}</h2>

                <div className="singer-table-wrapper">
                    <table className="singer-table">
                        <thead>
                            <tr>
                                <th>Event</th>
                                <th>Singer Name</th>
                                {Array.from({ length: MAX_SONGS }).map((_, index) => (
                                    <th key={index}>Song {index + 1}</th>
                                ))}
                                <th>Payment Status</th>
                            </tr>
                        </thead>

                        <tbody>
                            {rows.map(row => {
                                const isActioning = actionId === row.payment_id;

                                return (
                                    <tr key={`${row.singer_id}:${row.event_id}`}>
                                        <td className="singer-event-cell">
                                            {row.event_name}
                                        </td>

                                        <td className="singer-name-cell">
                                            {row.singer_name}
                                            {row.payment_type === "Walk-in" && (
                                                <em className="dash-walkin-tag">Walk-in</em>
                                            )}
                                        </td>

                                        {Array.from({ length: MAX_SONGS }).map((_, index) => {
                                            const song = row.songs[index];
                                            const isEditingThis =
                                                editingCell &&
                                                song &&
                                                editingCell.songId === song.song_id;

                                            if (isEditingThis) {
                                                return (
                                                    <td key={index}>
                                                        <input
                                                            type="text"
                                                            autoFocus
                                                            className="song-cell-input"
                                                            value={editingCell.value}
                                                            disabled={savingCell}
                                                            onChange={event =>
                                                                setEditingCell({
                                                                    ...editingCell,
                                                                    value: event.target.value
                                                                })
                                                            }
                                                            onBlur={handleCellSave}
                                                            onKeyDown={event => {
                                                                if (event.key === "Enter") {
                                                                    event.target.blur();
                                                                }
                                                                if (event.key === "Escape") {
                                                                    setEditingCell(null);
                                                                }
                                                            }}
                                                        />
                                                    </td>
                                                );
                                            }

                                            return (
                                                <td
                                                    key={index}
                                                    className={[
                                                        song && "song-cell-editable",
                                                        song?.paired_with?.length > 0 && "song-cell-paired"
                                                    ].filter(Boolean).join(" ")}
                                                    title={song?.paired_with?.length > 0
                                                        ? `Paired with ${song.paired_with.join(" and ")}`
                                                        : song ? "Click to edit" : ""}
                                                    onClick={() =>
                                                        song && handleCellClick(song.song_id, song.title)
                                                    }
                                                >
                                                    {song?.title || "—"}
                                                    <PreferredStar show={song?.preferred} name={row.singer_name} />
                                                </td>
                                            );
                                        })}

                                        <td>
                                            <span
                                                className={`payment-status-pill ${isFreeEntry(row) ? "free" : getStatusClass(row.payment_status)}`}
                                            >
                                                {isFreeEntry(row)
                                                    ? "Free entry · ₹0"
                                                    : STATUS_DISPLAY[row.payment_status] || row.payment_status}
                                            </span>

                                            {row.payment_status === "Pending" && (
                                                <div className="payment-action-row">
                                                    <button
                                                        type="button"
                                                        className="payment-action-btn mark-paid"
                                                        disabled={isActioning}
                                                        onClick={() => handleMarkPaid(row.payment_id)}
                                                    >
                                                        {isActioning ? "..." : "✓ Approve"}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="payment-action-btn mark-not-paid"
                                                        disabled={isActioning}
                                                        onClick={() => handleMarkNotPaid(row.payment_id)}
                                                    >
                                                        {isActioning ? "..." : "✕ Reject"}
                                                    </button>

                                                    <FreeEntryMenu
                                                        className="payment-action-btn mark-free"
                                                        disabled={isActioning}
                                                        onSelect={waiver => handleWaive(row, waiver)}
                                                    />
                                                </div>
                                            )}

                                            <div className="payment-action-row">
                                                <button
                                                    type="button"
                                                    className="payment-action-btn remove-registration"
                                                    disabled={Boolean(actionId)}
                                                    title={`Remove ${row.singer_name} from ${row.event_name}`}
                                                    onClick={() => handleRemove(row)}
                                                >
                                                    {actionId === `remove:${row.singer_id}:${row.event_id}` ? "..." : "🗑 Remove"}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    };

    return (
        <div className="admin-shell">
            <AdminTopbar />

            <div className="admin-shell-content">
                <h1 className="admin-page-title">Registrations</h1>
                <p className="admin-page-subtitle">
                    Singer registrations, song selections and payment status at a glance.
                </p>

                <PastDuesAlert
                    refreshKey={singers}
                    onViewEvent={eventId => setSelectedEventIds([eventId])}
                />

                <div className="admin-dashboard-event-row">
                    <EventSelector
                        events={events}
                        selectedIds={selectedEventIds}
                        onChange={setSelectedEventIds}
                    />
                    <DownloadExcelButton
                        getSheets={() => registrationSheets([...maleSingers, ...femaleSingers, ...otherSingers])}
                        filename="registrations"
                        disabled={loading || singers.length === 0}
                    />
                </div>

                {error && <div className="admin-dashboard-error">⚠️ {error}</div>}
                {notice && <div className="registration-removed-notice">✅ {notice}</div>}

                {loading ? (
                    <div className="admin-dashboard-empty">Loading singer overview...</div>
                ) : singers.length === 0 ? (
                    <div className="admin-dashboard-empty">
                        No singers have submitted payment yet.
                    </div>
                ) : (
                    <>
                        <p className="paired-legend">
                            <span className="paired-legend-song">Song</span>
                            Paired - hover to see the partner
                            <span className="paired-legend-star"><PreferredStar show /> Singer's preferred song</span>
                        </p>

                        {renderTable("Male Singer", maleSingers)}
                        {renderTable("Female Singer", femaleSingers)}
                        {renderTable("Other", otherSingers)}
                    </>
                )}
            </div>
        </div>
    );
}

export default AdminRegistrations;
