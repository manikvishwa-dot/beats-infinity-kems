import { useCallback, useEffect, useState } from "react";

import AdminTopbar from "../components/admin/AdminTopbar";
import DownloadExcelButton from "../components/admin/DownloadExcelButton";
import { fileSlug, feedbackSheets } from "../utils/adminExports";
import { getFeedbackInbox, updateFeedback } from "../services/feedbackService";

import "../styles/adminTheme.css";
// Same card / filter look as the Ask Mr.Brain inbox
import "./BrainQuestions.css";
import "./AdminFeedback.css";

// ==========================================================
// SINGER FEEDBACK - admin inbox
// ==========================================================
//
// Problems and suggestions singers sent from their dashboard.
// Type a reply and set the status (Working on it / Fixed) - the
// singer sees both on their dashboard. WhatsApp is there too
// for anything urgent.
// ==========================================================

const FILTERS = [
    { id: "Open", label: "Open" },
    { id: "Working on it", label: "Working on it" },
    { id: "Fixed", label: "Fixed" },
    { id: "", label: "All" }
];

const STATUS_CLASS = { Open: "open", "Working on it": "working", Fixed: "fixed" };

const timeAgo = value => {
    const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
    if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)} d ago`;
    return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const formatMobile = mobile => `+91 ${String(mobile).slice(0, 5)} ${String(mobile).slice(5)}`;

const whatsappLink = (note, reply) => {
    const text = [
        `Hi ${note.singer_name}! This is the Beats Infinity team 🎤`,
        `About your note: "${note.message.slice(0, 300)}"`,
        reply.trim()
    ].filter(Boolean).join("\n\n");
    return `https://wa.me/91${note.mobile}?text=${encodeURIComponent(text)}`;
};

function AdminFeedback() {

    const [filter, setFilter] = useState("Open");
    const [notes, setNotes] = useState([]);
    const [openCount, setOpenCount] = useState(0);
    const [ready, setReady] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [replies, setReplies] = useState({});
    const [busyId, setBusyId] = useState("");

    const apply = useCallback(result => {
        setNotes(result.notes || []);
        setOpenCount(result.open_count || 0);
        setReady(result.ready !== false);
        setError("");
        setLoading(false);
    }, []);

    const fail = useCallback(requestError => {
        setError(requestError.message || "Unable to load singer feedback.");
        setLoading(false);
    }, []);

    useEffect(() => {
        let alive = true;
        getFeedbackInbox(filter)
            .then(result => alive && apply(result))
            .catch(requestError => alive && fail(requestError));
        return () => { alive = false; };
    }, [filter, apply, fail]);

    const refresh = () => {
        setLoading(true);
        getFeedbackInbox(filter).then(apply).catch(fail);
    };

    const replyFor = note => replies[note.id] ?? note.admin_reply ?? "";

    const setStatus = async (note, status) => {
        setBusyId(note.id);
        setError("");
        try {
            await updateFeedback(note.id, { status, admin_reply: replyFor(note) });
            setReplies(current => {
                const next = { ...current };
                delete next[note.id];
                return next;
            });
            apply(await getFeedbackInbox(filter));
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the note.");
        }
        finally {
            setBusyId("");
        }
    };

    return (
        <div className="admin-shell">
            <AdminTopbar />

            <div className="admin-shell-content brainq">
                <h1 className="admin-page-title">💡 Singer Feedback</h1>
                <p className="admin-page-subtitle">
                    Problems and suggestions singers sent from their dashboard. Type a reply and set the status -
                    the singer sees both on their dashboard.
                </p>

                <div className="brainq-tools">
                    <div className="brainq-filters" role="tablist" aria-label="Filter">
                        {FILTERS.map(item => (
                            <button
                                type="button"
                                role="tab"
                                key={item.id || "all"}
                                aria-selected={filter === item.id}
                                className={filter === item.id ? "active" : ""}
                                onClick={() => { setLoading(true); setFilter(item.id); }}
                            >
                                {item.label}
                                {item.id === "Open" && openCount > 0 && <span className="brainq-count">{openCount}</span>}
                            </button>
                        ))}
                    </div>
                    <div className="brainq-tools-actions">
                        <DownloadExcelButton
                            getSheets={() => feedbackSheets(notes)}
                            filename={`singer-feedback-${fileSlug(filter, "all")}`}
                            disabled={loading || notes.length === 0}
                        />
                        <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={refresh} disabled={loading}>
                            {loading ? "Loading…" : "↻ Refresh"}
                        </button>
                    </div>
                </div>

                {!ready && (
                    <div className="pairing-error">
                        ⚠️ Singer feedback needs a one-time database update - run
                        {" "}<b>backend/migrations/2026-12-16_singer_feedback.sql</b> in the Supabase SQL editor.
                    </div>
                )}

                {error && <div className="pairing-error">⚠️ {error}</div>}

                {!loading && ready && notes.length === 0 && (
                    <div className="brainq-empty">
                        {filter === "Open" ? "🎉 No open notes from singers." : "No notes here yet."}
                    </div>
                )}

                <div className="brainq-list">
                    {notes.map(note => {
                        const reply = replyFor(note);
                        const busy = busyId === note.id;
                        return (
                            <article key={note.id} className={`brainq-card${note.status === "Fixed" ? " is-answered" : ""}`}>
                                <header>
                                    <div className="brainq-who">
                                        <strong>{note.singer_name}</strong>
                                        {note.mobile && <a href={`tel:+91${note.mobile}`}>{formatMobile(note.mobile)}</a>}
                                        <span className={`brainq-tag feedback-kind ${note.category === "Suggestion" ? "suggestion" : "problem"}`}>
                                            {note.category === "Suggestion" ? "💡 Suggestion" : "⚠️ Problem"}
                                        </span>
                                        <span className={`feedback-status ${STATUS_CLASS[note.status] || "open"}`}>{note.status}</span>
                                    </div>
                                    <div className="brainq-when">
                                        <span>{timeAgo(note.created_at)}</span>
                                        {note.page && <small>about {note.page}</small>}
                                    </div>
                                </header>

                                <p className="brainq-question feedback-message">“{note.message}”</p>

                                {note.replied_at && (
                                    <div className="feedback-last">
                                        Last update{note.replied_by ? ` by ${note.replied_by}` : ""} · {timeAgo(note.replied_at)}
                                        {note.seen_by_singer ? " · seen by the singer" : " · not seen yet"}
                                    </div>
                                )}

                                <textarea
                                    className="brainq-reply"
                                    rows={2}
                                    maxLength={1000}
                                    placeholder="Reply to the singer - shown on their dashboard (e.g. Fixed now, please try again)."
                                    value={reply}
                                    onChange={event => setReplies(current => ({ ...current, [note.id]: event.target.value }))}
                                />

                                <div className="brainq-actions">
                                    {note.mobile && (
                                        <a
                                            className="admin-btn admin-btn-sm brainq-wa"
                                            href={whatsappLink(note, reply)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            💬 WhatsApp
                                        </a>
                                    )}
                                    {note.status !== "Working on it" && (
                                        <button
                                            type="button"
                                            className="admin-btn admin-btn-ghost admin-btn-sm"
                                            onClick={() => setStatus(note, "Working on it")}
                                            disabled={busy}
                                        >
                                            🛠️ Working on it
                                        </button>
                                    )}
                                    {note.status !== "Fixed" ? (
                                        <button
                                            type="button"
                                            className="admin-btn admin-btn-primary admin-btn-sm"
                                            onClick={() => setStatus(note, "Fixed")}
                                            disabled={busy}
                                        >
                                            {busy ? "Saving…" : "✓ Mark fixed"}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            className="admin-btn admin-btn-ghost admin-btn-sm"
                                            onClick={() => setStatus(note, "Fixed")}
                                            disabled={busy || reply === (note.admin_reply || "")}
                                        >
                                            {busy ? "Saving…" : "Save reply"}
                                        </button>
                                    )}
                                    {note.status !== "Open" && (
                                        <button
                                            type="button"
                                            className="admin-btn admin-btn-ghost admin-btn-sm"
                                            onClick={() => setStatus(note, "Open")}
                                            disabled={busy}
                                        >
                                            Reopen
                                        </button>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export default AdminFeedback;
