import { useCallback, useEffect, useState } from "react";

import AdminTopbar from "../components/admin/AdminTopbar";
import DownloadExcelButton from "../components/admin/DownloadExcelButton";
import { fileSlug, brainSheets } from "../utils/adminExports";
import { getBrainQuestions, updateBrainQuestion } from "../services/brainService";

import "../styles/adminTheme.css";
import "./BrainQuestions.css";

// ==========================================================
// ASK MR.BRAIN QUESTIONS - admin inbox
// ==========================================================
//
// Questions singers sent through Mr.Brain (the help chatbot) when
// he couldn't answer. Reply on WhatsApp (opens a pre-filled
// chat to the singer), then Mark answered.
// ==========================================================

const FILTERS = [
    { id: "Open", label: "Open" },
    { id: "Answered", label: "Answered" },
    { id: "", label: "All" }
];

const timeAgo = value => {
    const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
    if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)} d ago`;
    return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const formatMobile = mobile => `+91 ${String(mobile).slice(0, 5)} ${String(mobile).slice(5)}`;

const whatsappLink = (question, reply) => {
    const intro = question.language === "ta"
        ? `வணக்கம் ${question.name}! Beats Infinity டீம் 🎤\nமிஸ்டர் பிரெயினிடம் நீங்க கேட்டது: "${question.question}"`
        : `Hi ${question.name}! This is the Beats Infinity team 🎤\nYou asked Mr.Brain: "${question.question}"`;
    const text = reply.trim() ? `${intro}\n\n${reply.trim()}` : `${intro}\n\n`;
    return `https://wa.me/91${question.mobile}?text=${encodeURIComponent(text)}`;
};

function BrainQuestions() {

    const [filter, setFilter] = useState("Open");
    const [questions, setQuestions] = useState([]);
    const [openCount, setOpenCount] = useState(0);
    const [ready, setReady] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [replies, setReplies] = useState({});
    const [busyId, setBusyId] = useState("");

    const apply = useCallback(result => {
        setQuestions(result.questions || []);
        setOpenCount(result.open_count || 0);
        setReady(result.ready !== false);
        setError("");
        setLoading(false);
    }, []);

    const fail = useCallback(requestError => {
        setError(requestError.message || "Unable to load Mr.Brain's questions.");
        setLoading(false);
    }, []);

    useEffect(() => {
        let alive = true;
        getBrainQuestions(filter)
            .then(result => alive && apply(result))
            .catch(requestError => alive && fail(requestError));
        return () => { alive = false; };
    }, [filter, apply, fail]);

    const refresh = () => {
        setLoading(true);
        getBrainQuestions(filter).then(apply).catch(fail);
    };

    const replyFor = question => replies[question.id] ?? question.admin_note ?? "";

    const setStatus = async (question, status) => {
        setBusyId(question.id);
        setError("");
        try {
            await updateBrainQuestion(question.id, { status, admin_note: replyFor(question) });
            const result = await getBrainQuestions(filter);
            apply(result);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the question.");
        }
        finally {
            setBusyId("");
        }
    };

    return (
        <div className="admin-shell">
            <AdminTopbar />

            <div className="admin-shell-content brainq">
                <h1 className="admin-page-title">🧠 Ask Mr.Brain - Questions</h1>
                <p className="admin-page-subtitle">
                    Questions singers asked Mr.Brain that he couldn't answer. Reply on WhatsApp, then mark it answered.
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
                            getSheets={() => brainSheets(questions)}
                            filename={`mr-brain-questions-${fileSlug(filter, "all")}`}
                            disabled={loading || questions.length === 0}
                        />
                        <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={refresh} disabled={loading}>
                            {loading ? "Loading…" : "↻ Refresh"}
                        </button>
                    </div>
                </div>

                {!ready && (
                    <div className="pairing-error">
                        ⚠️ Mr.Brain's inbox needs a one-time database update - run
                        {" "}<b>backend/migrations/2026-12-08_brain_questions.sql</b> in the Supabase SQL editor.
                    </div>
                )}

                {error && <div className="pairing-error">⚠️ {error}</div>}

                {!loading && ready && questions.length === 0 && (
                    <div className="brainq-empty">
                        {filter === "Open" ? "🎉 No open questions - Mr.Brain's handling everything!" : "No questions here yet."}
                    </div>
                )}

                <div className="brainq-list">
                    {questions.map(question => {
                        const answered = question.status === "Answered";
                        const reply = replyFor(question);
                        return (
                            <article key={question.id} className={`brainq-card${answered ? " is-answered" : ""}`}>
                                <header>
                                    <div className="brainq-who">
                                        <strong>{question.name}</strong>
                                        <a href={`tel:+91${question.mobile}`}>{formatMobile(question.mobile)}</a>
                                        {question.singer_id && <span className="brainq-tag">Registered singer</span>}
                                        {question.language === "ta" && <span className="brainq-tag ta">தமிழ்</span>}
                                    </div>
                                    <div className="brainq-when">
                                        <span>{timeAgo(question.created_at)}</span>
                                        {question.page && <small>from {question.page}</small>}
                                    </div>
                                </header>

                                <p className="brainq-question">“{question.question}”</p>

                                {answered ? (
                                    <div className="brainq-answered">
                                        <span>
                                            ✅ Answered{question.answered_by ? ` by ${question.answered_by}` : ""}
                                            {question.answered_at ? ` · ${timeAgo(question.answered_at)}` : ""}
                                        </span>
                                        {question.admin_note && <p>{question.admin_note}</p>}
                                        <button
                                            type="button"
                                            className="admin-btn admin-btn-ghost admin-btn-sm"
                                            onClick={() => setStatus(question, "Open")}
                                            disabled={busyId === question.id}
                                        >
                                            Reopen
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        <textarea
                                            className="brainq-reply"
                                            rows={2}
                                            placeholder="Type your reply (optional) - it's added to the WhatsApp message and kept here for the team."
                                            value={reply}
                                            onChange={event => setReplies(current => ({ ...current, [question.id]: event.target.value }))}
                                        />
                                        <div className="brainq-actions">
                                            <a
                                                className="admin-btn admin-btn-sm brainq-wa"
                                                href={whatsappLink(question, reply)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                💬 Reply on WhatsApp
                                            </a>
                                            <button
                                                type="button"
                                                className="admin-btn admin-btn-primary admin-btn-sm"
                                                onClick={() => setStatus(question, "Answered")}
                                                disabled={busyId === question.id}
                                            >
                                                {busyId === question.id ? "Saving…" : "✓ Mark answered"}
                                            </button>
                                        </div>
                                    </>
                                )}
                            </article>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export default BrainQuestions;
