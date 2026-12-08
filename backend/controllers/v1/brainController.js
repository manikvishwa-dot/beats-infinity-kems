const { supabase } = require("../../config/supabase");

// ==========================================================
// BEATS INFINITY - ASK MR.BRAIN (SINGER HELP CHATBOT)
// ==========================================================
//
// Mr.Brain answers from a knowledge list in the frontend - there is
// no AI service and nothing here costs money to run. This file
// only handles the questions he couldn't answer:
//
//   POST /api/v1/brain/questions            (public)
//   GET  /api/v1/admin/brain/questions      (admin)
//   PUT  /api/v1/admin/brain/questions/:id  (admin)
//
// Admins reply to the singer on WhatsApp, then mark it Answered.
// ==========================================================

const MIGRATION_MESSAGE =
    "Mr.Brain's question inbox needs a one-time database update - run backend/migrations/2026-12-08_brain_questions.sql in the Supabase SQL editor.";

const isMissingTable = error =>
    error?.code === "42P01" || error?.code === "PGRST205" ||
    /brain_questions/i.test(String(error?.message || ""));

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const cleanText = (value, max) =>
    String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Simple per-IP limit so the public form can't be flooded:
// at most 5 questions per 10 minutes from one address.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recentByIp = new Map();

const tooMany = ip => {
    const now = Date.now();
    const recent = (recentByIp.get(ip) || []).filter(time => now - time < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) {
        recentByIp.set(ip, recent);
        return true;
    }
    recent.push(now);
    recentByIp.set(ip, recent);
    // Keep the map small
    if (recentByIp.size > 5000) {
        for (const [key, times] of recentByIp) {
            if (!times.some(time => now - time < WINDOW_MS)) recentByIp.delete(key);
        }
    }
    return false;
};

const sendError = (res, error, label, fallback) => {
    console.error(label, error);
    return res.status(error.status || 500).json({
        success: false,
        message: error.status ? error.message : fallback,
        error: error.message
    });
};


// ==========================================================
// POST /api/v1/brain/questions
// { question, name, mobile, language, page, singer_id }
// ==========================================================

const askTeam = async (req, res) => {

    try {

        const question = cleanText(req.body?.question, 1000);
        const name = cleanText(req.body?.name, 80);
        const mobile = String(req.body?.mobile ?? "").replace(/\D/g, "").slice(-10);
        const language = req.body?.language === "ta" ? "ta" : "en";
        const page = cleanText(req.body?.page, 120) || null;
        const singerId = UUID_RE.test(String(req.body?.singer_id || "")) ? req.body.singer_id : null;

        if (question.length < 3) throw httpError(400, "Please type your question.");
        if (!name) throw httpError(400, "Please tell us your name.");
        if (!/^[6-9]\d{9}$/.test(mobile)) throw httpError(400, "Please enter a valid 10-digit mobile number.");

        // Render sits behind a proxy: the caller is the first forwarded address
        const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || "unknown";

        if (tooMany(ip)) {
            throw httpError(429, "You've sent a few questions already - the team will reply on WhatsApp soon.");
        }

        const { error } = await supabase
            .from("brain_questions")
            .insert({ question, name, mobile, language, page, singer_id: singerId });

        if (error) {
            if (isMissingTable(error)) throw httpError(503, "Mr.Brain can't send questions right now - please WhatsApp us on +91 88078 07498.");
            // An unknown singer id shouldn't lose the question
            if (singerId && /foreign key|singer_id/i.test(error.message || "")) {
                const retry = await supabase
                    .from("brain_questions")
                    .insert({ question, name, mobile, language, page, singer_id: null });
                if (retry.error) throw retry.error;
            }
            else {
                throw error;
            }
        }

        return res.status(201).json({ success: true });

    }

    catch (error) {
        return sendError(res, error, "MR.BRAIN ASK TEAM:", "Unable to send your question.");
    }

};


// ==========================================================
// GET /api/v1/admin/brain/questions?status=Open|Answered|all
// ==========================================================

const listQuestions = async (req, res) => {

    try {

        const status = ["Open", "Answered"].includes(req.query.status) ? req.query.status : null;

        let query = supabase
            .from("brain_questions")
            .select("id,question,language,page,singer_id,name,mobile,status,admin_note,answered_by,answered_at,created_at")
            .order("created_at", { ascending: false })
            .limit(300);

        if (status) query = query.eq("status", status);

        const [{ data, error }, openCount] = await Promise.all([
            query,
            supabase
                .from("brain_questions")
                .select("id", { count: "exact", head: true })
                .eq("status", "Open")
        ]);

        if (error) {
            if (isMissingTable(error)) {
                return res.status(200).json({ success: true, ready: false, message: MIGRATION_MESSAGE, questions: [], open_count: 0 });
            }
            throw error;
        }

        return res.status(200).json({
            success: true,
            ready: true,
            questions: data || [],
            open_count: openCount.count || 0
        });

    }

    catch (error) {
        return sendError(res, error, "MR.BRAIN LIST:", "Unable to load Mr.Brain's questions.");
    }

};


// ==========================================================
// PUT /api/v1/admin/brain/questions/:id
// { status: "Open" | "Answered", admin_note }
// ==========================================================

const updateQuestion = async (req, res) => {

    try {

        const { id } = req.params;
        if (!UUID_RE.test(String(id))) throw httpError(400, "Invalid question id.");

        const status = req.body?.status === "Open" ? "Open" : "Answered";
        const note = cleanText(req.body?.admin_note, 2000) || null;
        const answered = status === "Answered";

        const { data, error } = await supabase
            .from("brain_questions")
            .update({
                status,
                admin_note: note,
                answered_by: answered ? (req.admin?.full_name || req.admin?.username || null) : null,
                answered_at: answered ? new Date().toISOString() : null
            })
            .eq("id", id)
            .select("id,status,admin_note,answered_by,answered_at")
            .maybeSingle();

        if (error) {
            if (isMissingTable(error)) throw httpError(503, MIGRATION_MESSAGE);
            throw error;
        }
        if (!data) throw httpError(404, "That question wasn't found.");

        return res.status(200).json({ success: true, question: data });

    }

    catch (error) {
        return sendError(res, error, "MR.BRAIN UPDATE:", "Unable to update the question.");
    }

};


module.exports = {
    askTeam,
    listQuestions,
    updateQuestion
};
