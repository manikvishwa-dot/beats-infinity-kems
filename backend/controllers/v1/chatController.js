const { supabase } = require("../../config/supabase");
const { getActiveEventId } = require("../../utils/activeEvent");

// ==========================================================
// BEATS INFINITY - CHAT ROOMS (Part 1)
// ==========================================================
//
// Rooms:
//   lobby          every registered singer + admins
//   announcements  admins post, everyone reads
//   event-<uuid>   singers registered for that event + admins;
//                  read-only once the event date has passed
//
// The browser asks "anything newer than message #N?" only while
// the chat is open, so an idle chat costs nothing. Names are
// shown, phone numbers never are.
//
// Cleanup (run by the server at most once an hour, no cron):
//   - an event room's messages, 30 days after the event date
//   - Lobby messages older than 60 days (pinned ones are kept)
//   - "who's online" rows older than a day
//
// Singer endpoints use the singer_id pattern of /song-pool and
// /feedback; admin endpoints use the admin login.
// ==========================================================

const MAX_MESSAGE = 500;
const FIRST_LOAD = 50;               // messages shown when a room opens
const MAX_NEW = 100;                 // per check
const ONLINE_SECONDS = 70;           // seen this recently = online
const PRESENCE_WRITE_MS = 25 * 1000; // write "I'm here" at most this often
const SEND_GAP_MS = 2000;            // one message every 2 seconds
const EVENT_ROOM_DAYS = 30;          // event rooms kept this long after the event
const LOBBY_DAYS = 60;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;
const MAX_MUTE_MINUTES = 7 * 24 * 60;

const MIGRATION_MESSAGE =
    "Chat rooms need a one-time database update - run backend/migrations/2026-12-16_chat_rooms.sql in the Supabase SQL editor.";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const isMissingTable = error =>
    error?.code === "42P01" || error?.code === "PGRST205" ||
    /chat_(messages|presence|mutes|reads)/i.test(String(error?.message || ""));

const cleanMessage = value =>
    String(value ?? "")
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, MAX_MESSAGE);

const today = () => new Date().toISOString().slice(0, 10);

const daysAgo = days =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const sendError = (res, error, label, fallback) => {
    if (isMissingTable(error)) {
        return res.status(503).json({ success: false, ready: false, message: MIGRATION_MESSAGE });
    }
    if (!error.status) console.error(label, error);
    return res.status(error.status || 500).json({
        success: false,
        message: error.status ? error.message : fallback
    });
};


// ----------------------------------------------------------
// WHO IS ASKING
// ----------------------------------------------------------

const singerActor = async singerId => {

    if (!UUID_RE.test(String(singerId || ""))) throw httpError(401, "Please log in again.");

    const { data, error } = await supabase
        .from("singers")
        .select("id,singer_name,gender")
        .eq("id", singerId)
        .maybeSingle();

    if (error) throw error;
    if (!data) throw httpError(401, "Please log in again.");

    return {
        type: "singer",
        id: data.id,
        name: data.singer_name || "Singer",
        gender: String(data.gender || "").toLowerCase() || null,
        key: `singer:${data.id}`,
        isAdmin: false
    };

};

const adminActor = admin => ({
    type: "admin",
    id: admin.id,
    name: admin.full_name || admin.username || "Admin",
    gender: null,
    key: `admin:${admin.id}`,
    isAdmin: true
});

// Admin routes have req.admin (requireAdmin); singer routes send singer_id
const actorOf = async req =>
    req.admin
        ? adminActor(req.admin)
        : singerActor(req.query?.singer_id || req.body?.singer_id);


// ----------------------------------------------------------
// ROOMS this person can see
// ----------------------------------------------------------

const loadRooms = async actor => {

    const activeId = await getActiveEventId();

    // The active event + events from the last 30 days (read-only)
    const { data: events, error } = await supabase
        .from("events")
        .select("id,name,event_date,is_active")
        .or(`is_active.eq.true,event_date.gte.${daysAgo(EVENT_ROOM_DAYS)}`)
        .order("event_date", { ascending: false, nullsFirst: false })
        .limit(10);

    if (error) throw error;

    let visible = events || [];

    // A singer only gets the rooms of events they're registered for
    if (!actor.isAdmin && visible.length > 0) {

        const ids = visible.map(event => event.id);

        const [payments, roster] = await Promise.all([
            supabase
                .from("payments")
                .select("event_id,status")
                .eq("singer_id", actor.id)
                .in("event_id", ids),
            supabase
                .from("event_singers")
                .select("event_id")
                .eq("singer_id", actor.id)
                .in("event_id", ids)
        ]);

        if (payments.error) throw payments.error;

        const mine = new Set([
            ...(payments.data || []).filter(row => row.status !== "Rejected").map(row => row.event_id),
            // event_singers is optional - ignore it if it isn't there
            ...(roster.error ? [] : (roster.data || []).map(row => row.event_id))
        ]);

        visible = visible.filter(event => mine.has(event.id));

    }

    const eventRooms = visible.map(event => {
        const over = event.id !== activeId && Boolean(event.event_date) && event.event_date < today();
        return {
            key: `event-${event.id}`,
            name: event.name || "Event",
            kind: "event",
            read_only: over,
            can_post: !over
        };
    });

    return [
        { key: "announcements", name: "Announcements", kind: "announcements", read_only: !actor.isAdmin, can_post: actor.isAdmin },
        ...eventRooms,
        { key: "lobby", name: "Lobby", kind: "lobby", read_only: false, can_post: true }
    ];

};

const roomFor = async (actor, key) => {
    const rooms = await loadRooms(actor);
    const room = rooms.find(item => item.key === String(key || ""));
    if (!room) throw httpError(403, "You don't have access to this room.");
    return room;
};


// ----------------------------------------------------------
// CLEANUP - at most once an hour, never blocks a request
// ----------------------------------------------------------

let lastCleanup = 0;

const cleanupSoon = () => {

    if (Date.now() - lastCleanup < CLEANUP_EVERY_MS) return;
    lastCleanup = Date.now();

    (async () => {

        const { data: oldEvents } = await supabase
            .from("events")
            .select("id")
            .eq("is_active", false)
            .lt("event_date", daysAgo(EVENT_ROOM_DAYS));

        const oldRooms = (oldEvents || []).map(event => `event-${event.id}`);

        if (oldRooms.length > 0) {
            await supabase.from("chat_messages").delete().in("room", oldRooms);
            await supabase.from("chat_mutes").delete().in("room", oldRooms);
            await supabase.from("chat_reads").delete().in("room", oldRooms);
        }

        await supabase
            .from("chat_messages")
            .delete()
            .eq("room", "lobby")
            .eq("pinned", false)
            .lt("created_at", new Date(Date.now() - LOBBY_DAYS * 86400000).toISOString());

        await supabase
            .from("chat_presence")
            .delete()
            .lt("last_seen", new Date(Date.now() - 86400000).toISOString());

        await supabase
            .from("chat_mutes")
            .delete()
            .lt("until", new Date().toISOString());

    })().catch(error => console.error("CHAT CLEANUP:", error.message || error));

};


// ----------------------------------------------------------
// "I'm here" - written at most every 25 s per person per room
// ----------------------------------------------------------

const presenceWrites = new Map();

const notePresence = async (actor, room) => {

    const key = `${room}|${actor.key}`;
    const last = presenceWrites.get(key) || 0;

    if (Date.now() - last < PRESENCE_WRITE_MS) return;

    presenceWrites.set(key, Date.now());

    if (presenceWrites.size > 5000) {
        for (const [entry, time] of presenceWrites) {
            if (Date.now() - time > 5 * 60 * 1000) presenceWrites.delete(entry);
        }
    }

    const { error } = await supabase
        .from("chat_presence")
        .upsert({
            room,
            member_key: actor.key,
            name: actor.name,
            gender: actor.gender,
            is_admin: actor.isAdmin,
            last_seen: new Date().toISOString()
        }, { onConflict: "room,member_key" });

    if (error) {
        presenceWrites.delete(key);
        throw error;
    }

};

const MESSAGE_COLUMNS = "id,room,sender_type,singer_id,admin_id,sender_name,sender_gender,body,pinned,deleted,changed_at,created_at";

// Deleted messages keep their place but lose their text
const shape = (row, actor) => ({
    id: row.id,
    sender_type: row.sender_type,
    singer_id: row.singer_id,
    sender_name: row.sender_name,
    sender_gender: row.sender_gender,
    body: row.deleted ? "" : row.body,
    pinned: Boolean(row.pinned) && !row.deleted,
    deleted: Boolean(row.deleted),
    created_at: row.created_at,
    mine: actor.type === "singer"
        ? row.sender_type === "singer" && row.singer_id === actor.id
        : row.sender_type === "admin" && row.admin_id === actor.id
});


// ==========================================================
// GET  .../chat/rooms
// ==========================================================

const listRooms = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const rooms = await loadRooms(actor);

        cleanupSoon();

        // Unread counts for singers
        if (!actor.isAdmin) {

            const { data: reads, error } = await supabase
                .from("chat_reads")
                .select("room,last_read_id")
                .eq("singer_id", actor.id);

            if (error) throw error;

            const lastRead = new Map((reads || []).map(row => [row.room, Number(row.last_read_id) || 0]));

            await Promise.all(rooms.map(async room => {
                const { count } = await supabase
                    .from("chat_messages")
                    .select("id", { count: "exact", head: true })
                    .eq("room", room.key)
                    .eq("deleted", false)
                    .gt("id", lastRead.get(room.key) || 0)
                    .or(`singer_id.is.null,singer_id.neq.${actor.id}`);
                room.unread = count || 0;
            }));

        }

        return res.status(200).json({
            success: true,
            ready: true,
            me: { name: actor.name, is_admin: actor.isAdmin, key: actor.key },
            rooms
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT ROOMS:", "Unable to load the chat rooms.");
    }

};


// ==========================================================
// GET  .../chat/unread   (singer dashboard badge)
// ==========================================================

const unreadTotal = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const rooms = await loadRooms(actor);

        const { data: reads, error } = await supabase
            .from("chat_reads")
            .select("room,last_read_id")
            .eq("singer_id", actor.id);

        if (error) throw error;

        const lastRead = new Map((reads || []).map(row => [row.room, Number(row.last_read_id) || 0]));

        const counts = await Promise.all(rooms.map(async room => {
            const { count } = await supabase
                .from("chat_messages")
                .select("id", { count: "exact", head: true })
                .eq("room", room.key)
                .eq("deleted", false)
                .gt("id", lastRead.get(room.key) || 0)
                .or(`singer_id.is.null,singer_id.neq.${actor.id}`);
            return count || 0;
        }));

        return res.status(200).json({ success: true, total: counts.reduce((sum, n) => sum + n, 0) });

    }

    catch (error) {
        // Never breaks the dashboard
        if (!isMissingTable(error) && !error.status) console.error("CHAT UNREAD:", error);
        return res.status(200).json({ success: true, total: 0 });
    }

};


// ==========================================================
// GET  .../chat/rooms/:room/messages?after_id=N&changes_since=ISO
//
// after_id 0 (or missing) = the room was just opened: the last
// 50 messages + the pinned ones. Otherwise only what's new, plus
// pins / deletions since changes_since.
// ==========================================================

const getMessages = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const room = await roomFor(actor, req.params.room);

        const afterId = Math.max(0, parseInt(req.query.after_id, 10) || 0);
        const since = Date.parse(req.query.changes_since || "");

        // Taken before reading, so nothing slips between two checks
        const serverTime = new Date().toISOString();

        let messages;

        if (afterId === 0) {
            const { data, error } = await supabase
                .from("chat_messages")
                .select(MESSAGE_COLUMNS)
                .eq("room", room.key)
                .order("id", { ascending: false })
                .limit(FIRST_LOAD);
            if (error) throw error;
            messages = (data || []).reverse();
        }
        else {
            const { data, error } = await supabase
                .from("chat_messages")
                .select(MESSAGE_COLUMNS)
                .eq("room", room.key)
                .gt("id", afterId)
                .order("id", { ascending: true })
                .limit(MAX_NEW);
            if (error) throw error;
            messages = data || [];
        }

        // Pinned messages (first load) / pins and deletions since last check
        let pinned = null;
        let changed = [];

        if (afterId === 0) {
            const { data, error } = await supabase
                .from("chat_messages")
                .select(MESSAGE_COLUMNS)
                .eq("room", room.key)
                .eq("pinned", true)
                .eq("deleted", false)
                .order("id", { ascending: false })
                .limit(5);
            if (error) throw error;
            pinned = (data || []).map(row => shape(row, actor));
        }
        else if (!Number.isNaN(since)) {
            const { data, error } = await supabase
                .from("chat_messages")
                .select(MESSAGE_COLUMNS)
                .eq("room", room.key)
                .lte("id", afterId)
                .gt("changed_at", new Date(since).toISOString())
                .limit(MAX_NEW);
            if (error) throw error;
            changed = (data || []).map(row => shape(row, actor));
        }

        await notePresence(actor, room.key);

        const [online, mute] = await Promise.all([
            supabase
                .from("chat_presence")
                .select("member_key,name,gender,is_admin,last_seen")
                .eq("room", room.key)
                .gt("last_seen", new Date(Date.now() - ONLINE_SECONDS * 1000).toISOString())
                .order("name", { ascending: true })
                .limit(200),
            actor.isAdmin
                ? Promise.resolve({ data: null })
                : supabase
                    .from("chat_mutes")
                    .select("until")
                    .eq("room", room.key)
                    .eq("singer_id", actor.id)
                    .gt("until", new Date().toISOString())
                    .maybeSingle()
        ]);

        if (online.error) throw online.error;

        // Read up to the newest message I've been shown
        const newest = messages.length ? messages[messages.length - 1].id : 0;

        if (!actor.isAdmin && newest > afterId) {
            const { error } = await supabase
                .from("chat_reads")
                .upsert({ room: room.key, singer_id: actor.id, last_read_id: newest }, { onConflict: "room,singer_id" });
            if (error) console.error("CHAT READ MARK:", error.message);
        }

        return res.status(200).json({
            success: true,
            room,
            messages: messages.map(row => shape(row, actor)),
            pinned,
            changed,
            online: (online.data || []).map(row => ({
                key: row.member_key,
                name: row.name,
                gender: row.gender,
                is_admin: row.is_admin,
                // singer id, so an admin can mute from the list
                singer_id: row.member_key.startsWith("singer:") && actor.isAdmin
                    ? row.member_key.slice(7)
                    : undefined
            })),
            muted_until: mute?.data?.until || null,
            server_time: serverTime
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT MESSAGES:", "Unable to load messages.");
    }

};


// ==========================================================
// POST .../chat/rooms/:room/messages   { body }
// ==========================================================

const lastSent = new Map();

const postMessage = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const room = await roomFor(actor, req.params.room);

        if (!room.can_post) {
            throw httpError(403, room.kind === "announcements"
                ? "Only the Beats Infinity team posts in Announcements."
                : "This event is over - its room is read-only now.");
        }

        const body = cleanMessage(req.body?.body);

        if (!body) throw httpError(400, "Type a message first.");

        const previous = lastSent.get(actor.key) || 0;

        if (Date.now() - previous < SEND_GAP_MS) {
            throw httpError(429, "Slow down a little - one message every 2 seconds.");
        }

        if (!actor.isAdmin) {
            const { data: mute, error } = await supabase
                .from("chat_mutes")
                .select("until")
                .eq("room", room.key)
                .eq("singer_id", actor.id)
                .gt("until", new Date().toISOString())
                .maybeSingle();
            if (error) throw error;
            if (mute) {
                const until = new Date(mute.until).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
                throw httpError(403, `A host has paused your messages in this room until ${until}.`);
            }
        }

        lastSent.set(actor.key, Date.now());

        if (lastSent.size > 5000) {
            for (const [key, time] of lastSent) {
                if (Date.now() - time > 60 * 1000) lastSent.delete(key);
            }
        }

        const { data, error } = await supabase
            .from("chat_messages")
            .insert({
                room: room.key,
                sender_type: actor.type,
                singer_id: actor.type === "singer" ? actor.id : null,
                admin_id: actor.type === "admin" ? actor.id : null,
                sender_name: actor.name,
                sender_gender: actor.gender,
                body
            })
            .select(MESSAGE_COLUMNS)
            .single();

        if (error) throw error;

        return res.status(201).json({ success: true, message: shape(data, actor) });

    }

    catch (error) {
        return sendError(res, error, "CHAT POST:", "Unable to send your message.");
    }

};


// ==========================================================
// ADMIN - PUT /admin/chat/messages/:id   { pinned?, deleted? }
// ==========================================================

const moderateMessage = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const id = parseInt(req.params.id, 10);

        if (!id) throw httpError(400, "Invalid message id.");

        const update = { changed_at: new Date().toISOString() };

        if (typeof req.body?.pinned === "boolean") update.pinned = req.body.pinned;

        if (req.body?.deleted === true) {
            update.deleted = true;
            update.pinned = false;
            update.deleted_by = actor.name;
        }

        if (Object.keys(update).length === 1) throw httpError(400, "Nothing to change.");

        const { data, error } = await supabase
            .from("chat_messages")
            .update(update)
            .eq("id", id)
            .select(MESSAGE_COLUMNS)
            .maybeSingle();

        if (error) throw error;
        if (!data) throw httpError(404, "That message wasn't found.");

        return res.status(200).json({ success: true, message: shape(data, actor) });

    }

    catch (error) {
        return sendError(res, error, "CHAT MODERATE:", "Unable to update the message.");
    }

};


// ==========================================================
// ADMIN - POST /admin/chat/rooms/:room/mute   { singer_id, minutes }
// minutes 0 = unmute
// ==========================================================

const muteSinger = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const room = await roomFor(actor, req.params.room);
        const singerId = String(req.body?.singer_id || "");
        const minutes = Math.min(MAX_MUTE_MINUTES, Math.max(0, parseInt(req.body?.minutes, 10) || 0));

        if (!UUID_RE.test(singerId)) throw httpError(400, "Choose a singer to mute.");

        if (minutes === 0) {
            const { error } = await supabase
                .from("chat_mutes")
                .delete()
                .eq("room", room.key)
                .eq("singer_id", singerId);
            if (error) throw error;
            return res.status(200).json({ success: true, message: "Unmuted." });
        }

        const until = new Date(Date.now() + minutes * 60 * 1000).toISOString();

        const { error } = await supabase
            .from("chat_mutes")
            .upsert({ room: room.key, singer_id: singerId, until, muted_by: actor.name }, { onConflict: "room,singer_id" });

        if (error) throw error;

        return res.status(200).json({ success: true, message: `Muted in ${room.name} for ${minutes >= 60 ? `${Math.round(minutes / 60)} h` : `${minutes} min`}.`, until });

    }

    catch (error) {
        return sendError(res, error, "CHAT MUTE:", "Unable to mute this singer.");
    }

};


module.exports = {
    listRooms,
    unreadTotal,
    getMessages,
    postMessage,
    moderateMessage,
    muteSinger
};

// For tests only
module.exports._test = { loadRooms, cleanMessage };
