import { useCallback, useEffect, useState } from "react";

import { getMyFeedback, sendFeedback } from "../../../services/feedbackService";

import "./SingerFeedback.css";

// ==========================================================
// SUGGESTIONS & PROBLEMS - singer dashboard
//
// A singer sends the team a short note: something that doesn't
// work as expected, or an idea. The team replies here and moves
// it from Open -> Working on it -> Fixed.
// ==========================================================

const MAX_MESSAGE = 1000;

const AREAS = [
    "Login / PIN",
    "My Songs",
    "Available Songs for Pairing",
    "Payment",
    "Pairing list",
    "Something else"
];

const STATUS_META = {
    Open: { icon: "📨", label: "Sent - the team will look into it", className: "open" },
    "Working on it": { icon: "🛠️", label: "The team is working on it", className: "working" },
    Fixed: { icon: "✅", label: "Fixed", className: "fixed" }
};

const formatDate = value =>
    new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function SingerFeedback({ singerId }) {

    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState("Problem");
    const [area, setArea] = useState("");
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [notice, setNotice] = useState(null);
    const [notes, setNotes] = useState([]);
    const [unseen, setUnseen] = useState(0);
    const [ready, setReady] = useState(true);

    const apply = useCallback(result => {
        setNotes(result.notes || []);
        setUnseen(result.unseen || 0);
        setReady(result.ready !== false);
    }, []);

    // Load my notes (without marking replies seen - that happens
    // when the singer opens the box)
    useEffect(() => {
        if (!singerId) return undefined;
        let alive = true;
        getMyFeedback(singerId)
            .then(result => { if (alive) apply(result); })
            .catch(() => {});
        return () => { alive = false; };
    }, [singerId, apply]);

    if (!singerId || !ready) return null;

    const toggle = () => {
        const next = !open;
        setOpen(next);
        setNotice(null);
        // Opening the box = the singer has seen the replies
        if (next && unseen > 0) {
            getMyFeedback(singerId, true).then(() => setUnseen(0)).catch(() => {});
        }
    };

    const handleSend = async event => {

        event.preventDefault();

        if (message.trim().length < 5) {
            setNotice({ type: "error", text: "Please describe it in a few words." });
            return;
        }

        setSending(true);
        setNotice(null);

        try {
            const result = await sendFeedback(singerId, {
                category,
                message,
                page: area || null
            });
            setMessage("");
            setArea("");
            setNotice({ type: "success", text: result.message });
            apply(await getMyFeedback(singerId));
        }
        catch (error) {
            setNotice({ type: "error", text: error.message || "Unable to send your note." });
        }
        finally {
            setSending(false);
        }

    };

    return (

        <section className="singer-feedback">

            <button
                type="button"
                className="singer-feedback-toggle"
                onClick={toggle}
                aria-expanded={open}
            >
                <span>💡 Suggestions &amp; Problems</span>
                {unseen > 0 && (
                    <span className="singer-feedback-new">{unseen} new {unseen === 1 ? "reply" : "replies"}</span>
                )}
                <span className="singer-feedback-chevron" aria-hidden="true">{open ? "▲" : "▼"}</span>
            </button>

            {open && (

                <div className="singer-feedback-body">

                    <p className="singer-feedback-hint">
                        Something not working as expected, or an idea to make Beats Infinity better? Tell the team
                        here - they'll work on it and reply below.
                    </p>

                    <form onSubmit={handleSend} className="singer-feedback-form">

                        <div className="singer-feedback-kinds" role="radiogroup" aria-label="Type of note">
                            {[
                                { id: "Problem", label: "⚠️ Something isn't working" },
                                { id: "Suggestion", label: "💡 Suggestion" }
                            ].map(item => (
                                <button
                                    type="button"
                                    role="radio"
                                    key={item.id}
                                    aria-checked={category === item.id}
                                    className={category === item.id ? "selected" : ""}
                                    onClick={() => setCategory(item.id)}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>

                        <label className="singer-feedback-label">
                            Which part of the website? (optional)
                            <select value={area} onChange={event => setArea(event.target.value)}>
                                <option value="">Choose…</option>
                                {AREAS.map(item => <option key={item} value={item}>{item}</option>)}
                            </select>
                        </label>

                        <label className="singer-feedback-label">
                            {category === "Problem" ? "What happened?" : "Your suggestion"}
                            <textarea
                                rows={4}
                                maxLength={MAX_MESSAGE}
                                value={message}
                                onChange={event => setMessage(event.target.value)}
                                placeholder={category === "Problem"
                                    ? "e.g. I tapped Proceed to Payment and nothing happened."
                                    : "e.g. It would help to see the event time on the pairing list."}
                            />
                            <span className="singer-feedback-count">{message.length}/{MAX_MESSAGE}</span>
                        </label>

                        {notice && (
                            <div className={`singer-feedback-notice ${notice.type}`}>{notice.text}</div>
                        )}

                        <button
                            type="submit"
                            className="singer-feedback-send"
                            disabled={sending || message.trim().length < 5}
                        >
                            {sending ? "Sending…" : "Send to the team"}
                        </button>

                    </form>

                    {notes.length > 0 && (

                        <div className="singer-feedback-mine">

                            <h3>My notes</h3>

                            <ul>
                                {notes.map(note => {
                                    const meta = STATUS_META[note.status] || STATUS_META.Open;
                                    return (
                                        <li key={note.id} className={note.seen_by_singer === false ? "is-new" : ""}>
                                            <div className="singer-feedback-meta">
                                                <span>{note.category === "Suggestion" ? "💡 Suggestion" : "⚠️ Problem"}</span>
                                                {note.page && <span>· {note.page}</span>}
                                                <span>· {formatDate(note.created_at)}</span>
                                            </div>
                                            <p className="singer-feedback-message">{note.message}</p>
                                            <span className={`singer-feedback-status ${meta.className}`}>
                                                {meta.icon} {meta.label}
                                            </span>
                                            {note.admin_reply && (
                                                <div className="singer-feedback-reply">
                                                    <b>Beats Infinity team:</b> {note.admin_reply}
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>

                        </div>

                    )}

                </div>

            )}

        </section>

    );

}

export default SingerFeedback;
