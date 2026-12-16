const { supabase } = require("../../config/supabase");

// ==========================================================
// BEATS INFINITY - SINGER SUGGESTIONS & PROBLEMS
// ==========================================================
//
//   POST /api/v1/feedback                 (singer) send a note
//   GET  /api/v1/feedback?singer_id=UUID  (singer) my notes + replies
//   GET  /api/v1/admin/feedback?status=   (admin)  inbox
//   PUT  /api/v1/admin/feedback/:id       (admin)  status + reply
//
// The admin replies on the website; the singer sees the status
// (Open -> Working on it -> Fixed) and the reply on their
// dashboard.
// ==========================================================

const STATUSES = ["Open", "Working on it", "Fixed"];
const CATEGORIES = ["Problem", "Suggestion"];
const MAX_MESSAGE = 1000;
const MAX_PER_DAY = 5;

const MIGRATION_MESSAGE =
    "Singer feedback needs a one-time database update - run backend/migrations/2026-12-16_singer_feedback.sql in the Supabase SQL editor.";

const isMissingTable = error =>
    error?.code === "42P01" || error?.code === "PGRST205" ||
    /singer_feedback/i.test(String(error?.message || ""));

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

// Keeps line breaks (people describe steps), trims the rest
const cleanMessage = value =>
    String(value ?? "")
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, MAX_MESSAGE);

const cleanText = (value, max) =>
    String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SINGER_COLUMNS = "id,category,message,page,status,admin_reply,replied_at,seen_by_singer,created_at";

const sendError = (res, error, label, fallback) => {
    if (!error.status) console.error(label, error);
    return res.status(error.status || 500).json({
        success: false,
        message: error.status ? error.message : fallback
    });
};

const loadSinger = async singerId => {
    if (!UUID_RE.test(String(singerId || ""))) throw httpError(400, "Please log in again.");
    const { data, error } = await supabase
        .from("singers")
        .select("id,singer_name,mobile_number")
        .eq("id", singerId)
        .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Singer not found. Please log in again.");
    return data;
};


// ==========================================================
// POST /api/v1/feedback  { singer_id, category, message, page }
// ==========================================================

const sendFeedback = async (req, res) => {

    try {

        const singer = await loadSinger(req.body?.singer_id);

        const message = cleanMessage(req.body?.message);
        const category = CATEGORIES.includes(req.body?.category) ? req.body.category : "Problem";
        const page = cleanText(req.body?.page, 120) || null;

        if (message.length < 5) throw httpError(400, "Please describe it in a few words.");

        // At most 5 notes a day from one singer
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        const { count, error: countError } = await supabase
            .from("singer_feedback")
            .select("id", { count: "exact", head: true })
            .eq("singer_id", singer.id)
            .gte("created_at", since);

        if (countError) {
            if (isMissingTable(countError)) throw httpError(503, "Sending notes isn't switched on yet - please WhatsApp us on +91 88078 07498.");
            throw countError;
        }

        if ((count || 0) >= MAX_PER_DAY) {
            throw httpError(429, "You've sent a few notes today already - the team will look into them and reply here.");
        }

        const { data, error } = await supabase
            .from("singer_feedback")
            .insert({ singer_id: singer.id, category, message, page })
            .select(SINGER_COLUMNS)
            .single();

        if (error) {
            if (isMissingTable(error)) throw httpError(503, "Sending notes isn't switched on yet - please WhatsApp us on +91 88078 07498.");
            throw error;
        }

        return res.status(201).json({
            success: true,
            message: "Thank you! Your note has been sent to the Beats Infinity team. You'll see their reply here.",
            note: data
        });

    }

    catch (error) {
        return sendError(res, error, "FEEDBACK SEND:", "Unable to send your note. Please try again.");
    }

};


// ==========================================================
// GET /api/v1/feedback?singer_id=UUID   my notes, newest first
//
// Returns replies the singer hasn't seen yet as unseen, then
// marks them seen.
// ==========================================================

const getMyFeedback = async (req, res) => {

    try {

        const singer = await loadSinger(req.query.singer_id);

        const { data, error } = await supabase
            .from("singer_feedback")
            .select(SINGER_COLUMNS)
            .eq("singer_id", singer.id)
            .order("created_at", { ascending: false })
            .limit(20);

        if (error) {
            if (isMissingTable(error)) return res.status(200).json({ success: true, ready: false, notes: [] });
            throw error;
        }

        const notes = data || [];
        const unseenIds = notes.filter(note => note.seen_by_singer === false).map(note => note.id);

        if (unseenIds.length > 0 && req.query.mark_seen === "1") {
            const { error: seenError } = await supabase
                .from("singer_feedback")
                .update({ seen_by_singer: true })
                .in("id", unseenIds);
            if (seenError) console.error("FEEDBACK MARK SEEN:", seenError.message);
        }

        return res.status(200).json({ success: true, ready: true, notes, unseen: unseenIds.length });

    }

    catch (error) {
        return sendError(res, error, "FEEDBACK MINE:", "Unable to load your notes.");
    }

};


// ==========================================================
// GET /api/v1/admin/feedback?status=Open|Working on it|Fixed
// ==========================================================

const listFeedback = async (req, res) => {

    try {

        const status = STATUSES.includes(req.query.status) ? req.query.status : null;

        let query = supabase
            .from("singer_feedback")
            .select(`${SINGER_COLUMNS},singer_id,replied_by`)
            .order("created_at", { ascending: false })
            .limit(300);

        if (status) query = query.eq("status", status);

        const [{ data, error }, openCount] = await Promise.all([
            query,
            supabase
                .from("singer_feedback")
                .select("id", { count: "exact", head: true })
                .eq("status", "Open")
        ]);

        if (error) {
            if (isMissingTable(error)) {
                return res.status(200).json({ success: true, ready: false, message: MIGRATION_MESSAGE, notes: [], open_count: 0 });
            }
            throw error;
        }

        const notes = data || [];

        // Singer names + mobiles for the inbox
        const singerIds = [...new Set(notes.map(note => note.singer_id).filter(Boolean))];
        const singers = new Map();

        if (singerIds.length > 0) {
            const { data: rows, error: singerError } = await supabase
                .from("singers")
                .select("id,singer_name,mobile_number,gender")
                .in("id", singerIds);
            if (singerError) throw singerError;
            (rows || []).forEach(row => singers.set(row.id, row));
        }

        return res.status(200).json({
            success: true,
            ready: true,
            notes: notes.map(note => ({
                ...note,
                singer_name: singers.get(note.singer_id)?.singer_name || "Unknown singer",
                mobile: String(singers.get(note.singer_id)?.mobile_number || "").replace(/\D/g, "").slice(-10)
            })),
            open_count: openCount.count || 0
        });

    }

    catch (error) {
        return sendError(res, error, "FEEDBACK LIST:", "Unable to load singer feedback.");
    }

};


// ==========================================================
// PUT /api/v1/admin/feedback/:id  { status, admin_reply }
// ==========================================================

const updateFeedback = async (req, res) => {

    try {

        const { id } = req.params;
        if (!UUID_RE.test(String(id))) throw httpError(400, "Invalid note id.");

        if (!STATUSES.includes(req.body?.status)) {
            throw httpError(400, `status must be one of: ${STATUSES.join(", ")}.`);
        }

        const reply = cleanMessage(req.body?.admin_reply) || null;

        const { data, error } = await supabase
            .from("singer_feedback")
            .update({
                status: req.body.status,
                admin_reply: reply,
                replied_by: req.admin?.full_name || req.admin?.username || null,
                replied_at: new Date().toISOString(),
                // The singer gets a "new reply" mark
                seen_by_singer: false
            })
            .eq("id", id)
            .select(`${SINGER_COLUMNS},singer_id,replied_by`)
            .maybeSingle();

        if (error) {
            if (isMissingTable(error)) throw httpError(503, MIGRATION_MESSAGE);
            throw error;
        }
        if (!data) throw httpError(404, "That note wasn't found.");

        return res.status(200).json({ success: true, note: data });

    }

    catch (error) {
        return sendError(res, error, "FEEDBACK UPDATE:", "Unable to update the note.");
    }

};


module.exports = {
    STATUSES,
    sendFeedback,
    getMyFeedback,
    listFeedback,
    updateFeedback
};
