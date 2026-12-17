const crypto = require("crypto");

const { supabase } = require("../config/supabase");

// ==========================================================
// BEATS INFINITY - ADMIN SESSIONS
// ==========================================================
//
// One row per login (admin_sessions), so the same admin account
// can be logged in on several phones/laptops at once. Logging in
// somewhere new no longer logs anyone else out.
//
// A session ends after 30 minutes without use: every admin
// request pushes the end time 30 minutes ahead (written at most
// once a minute per session, to keep the database quiet).
//
// Only a SHA-256 hash of the token is stored, never the token.
//
// Until migration 2026-12-17_admin_sessions.sql is run, the old
// one-session-per-account column (admin_users.session_token) is
// used instead.
// ==========================================================

const IDLE_MS = 30 * 60 * 1000;      // log out after 30 minutes idle
const RENEW_EVERY_MS = 60 * 1000;    // write the new end time at most once a minute

const hashToken = token =>
    crypto.createHash("sha256").update(String(token)).digest("hex");

const isMissingTable = error =>
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    /admin_sessions/i.test(String(error?.message || ""));

const freshExpiry = () => new Date(Date.now() + IDLE_MS).toISOString();


// New login -> { token, expiresAt }, or null if the table isn't there yet
const createSession = async (adminId, userAgent) => {

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = freshExpiry();

    const { error } = await supabase
        .from("admin_sessions")
        .insert({
            token_hash: hashToken(token),
            admin_id: adminId,
            expires_at: expiresAt,
            user_agent: String(userAgent || "").slice(0, 200) || null
        });

    if (error) {
        if (isMissingTable(error)) return null;
        throw error;
    }

    // Tidy this admin's old, finished sessions (never blocks the login)
    supabase
        .from("admin_sessions")
        .delete()
        .eq("admin_id", adminId)
        .lt("expires_at", new Date().toISOString())
        .then(() => {}, () => {});

    return { token, expiresAt };

};


// Token -> { adminId, expiresAt } | null (not found or ended)
// | undefined (table not there yet)
const findSession = async token => {

    const tokenHash = hashToken(token);

    const { data, error } = await supabase
        .from("admin_sessions")
        .select("admin_id,expires_at")
        .eq("token_hash", tokenHash)
        .maybeSingle();

    if (error) {
        if (isMissingTable(error)) return undefined;
        throw error;
    }

    if (!data) return null;

    if (new Date(data.expires_at).getTime() < Date.now()) {
        supabase.from("admin_sessions").delete().eq("token_hash", tokenHash).then(() => {}, () => {});
        return null;
    }

    // Still being used: push the end 30 minutes ahead again
    const left = new Date(data.expires_at).getTime() - Date.now();
    let expiresAt = data.expires_at;

    if (IDLE_MS - left > RENEW_EVERY_MS) {
        expiresAt = freshExpiry();
        supabase
            .from("admin_sessions")
            .update({ expires_at: expiresAt, last_seen_at: new Date().toISOString() })
            .eq("token_hash", tokenHash)
            .then(() => {}, error => console.error("ADMIN SESSION RENEW:", error?.message || error));
    }

    return { adminId: data.admin_id, expiresAt };

};


// Logout on this device only
const endSession = async token => {
    const { error } = await supabase
        .from("admin_sessions")
        .delete()
        .eq("token_hash", hashToken(token));
    if (error && !isMissingTable(error)) throw error;
};


// Password changed -> logged out everywhere
const endAllSessions = async adminId => {
    const { error } = await supabase
        .from("admin_sessions")
        .delete()
        .eq("admin_id", adminId);
    if (error && !isMissingTable(error)) throw error;
};


module.exports = {
    IDLE_MS,
    createSession,
    findSession,
    endSession,
    endAllSessions
};
