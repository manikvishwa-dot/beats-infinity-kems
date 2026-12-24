const cloudinary = require("cloudinary").v2;
const { putState, listState, removeState } = require("../../utils/sharedState");

const { supabase } = require("../../config/supabase");
const { getActiveEventId } = require("../../utils/activeEvent");

// ==========================================================
// BEATS INFINITY - CHAT ROOMS
// ==========================================================
//
// Rooms:
//   lobby          every registered singer + admins
//   announcements  admins post, everyone reads
//   event-<uuid>   singers registered for that event + admins;
//                  read-only once the event date has passed
//   dm-<a>--<b>    a private chat between two people (Part 2)
//
// Messages: text, photos (Part 2 - the photo is uploaded straight
// from the phone to Cloudinary's BeatsChat folder; only its link is
// stored here), BUZZ! (private chats only) and admin polls/quizzes.
//
// The browser asks "anything newer than message #N?" only while
// the chat is open, so an idle chat costs nothing. Names are
// shown, phone numbers never are. Admins can't read private chats.
//
// Cleanup (run by the server at most once an hour, no cron):
//   - an event room's messages, 30 days after the event date
//   - Lobby and private messages older than 60 days (pinned kept)
//   - their photos in Cloudinary go with them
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
const BUZZ_GAP_MS = 60 * 1000;       // one BUZZ! a minute per private chat
const PHOTOS_PER_HOUR = 10;
const EVENT_ROOM_DAYS = 30;          // event rooms kept this long after the event
const KEEP_DAYS = 60;                // Lobby + private chats
const CLEANUP_EVERY_MS = 60 * 60 * 1000;
const MAX_MUTE_MINUTES = 7 * 24 * 60;
const MAX_POLL_OPTIONS = 6;
const MAX_OPTION = 80;
const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "👏"];
const REACT_GAP_MS = 400;

const PHOTO_FOLDER = "BeatsChat";
// Applied by Cloudinary on upload: the stored photo is at most
// 1280px and compressed, whatever the phone sends
const PHOTO_TRANSFORMATION = "c_limit,h_1280,w_1280/q_auto:good";

const MIGRATION_MESSAGE =
    "Chat rooms need a one-time database update - run backend/migrations/2026-12-16_chat_rooms.sql and 2026-12-16_chat_part2.sql in the Supabase SQL editor.";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DM_RE = /^dm-([sa])\.([0-9a-f-]{36})--([sa])\.([0-9a-f-]{36})$/i;

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const isMissingTable = error =>
    error?.code === "42P01" || error?.code === "PGRST205" || error?.code === "42703" ||
    /chat_(messages|presence|mutes|reads|poll_votes|dm_threads|blocks)|image_url|image_public_id|column .*kind|column .*poll/i
        .test(String(error?.message || ""));

const cleanMessage = value =>
    String(value ?? "")
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, MAX_MESSAGE);

const cleanLine = (value, max) =>
    String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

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

const cloudinaryConfig = () => ({
    cloud: process.env.CLOUDINARY_CLOUD_NAME,
    key: process.env.CLOUDINARY_API_KEY,
    secret: process.env.CLOUDINARY_API_SECRET
});

const photosReady = () => {
    const { cloud, key, secret } = cloudinaryConfig();
    return Boolean(cloud && key && secret);
};

// Remove photos from Cloudinary (best effort, 100 at a time)
const deletePhotos = async publicIds => {
    const ids = [...new Set((publicIds || []).filter(Boolean))];
    if (ids.length === 0 || !photosReady()) return;
    const { cloud, key, secret } = cloudinaryConfig();
    for (let i = 0; i < ids.length; i += 100) {
        try {
            await cloudinary.api.delete_resources(ids.slice(i, i + 100), {
                cloud_name: cloud, api_key: key, api_secret: secret
            });
        }
        catch (error) {
            console.error("CHAT PHOTO DELETE:", error?.error?.message || error.message || error);
        }
    }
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

    const moderators = await loadModerators();

    return {
        type: "singer",
        id: data.id,
        name: data.singer_name || "Singer",
        gender: String(data.gender || "").toLowerCase() || null,
        key: `singer:${data.id}`,
        isAdmin: false,
        isModerator: moderators.has(data.id)
    };

};


// ----------------------------------------------------------
// MODERATORS - singers who can remove singers' messages.
// Kept in memory for a minute, so the chat's regular checks
// don't each ask the database.
// ----------------------------------------------------------

const MODERATOR_CACHE_MS = 60 * 1000;
let moderatorCache = { at: 0, ids: new Set() };

const loadModerators = async () => {

    if (Date.now() - moderatorCache.at < MODERATOR_CACHE_MS) return moderatorCache.ids;

    const { data, error } = await supabase
        .from("chat_moderators")
        .select("singer_id");

    // Table not there yet -> no moderators
    if (error && !/chat_moderators/.test(String(error.message || "")) && error.code !== "42P01" && error.code !== "PGRST205") {
        console.error("CHAT MODERATORS:", error.message);
    }

    moderatorCache = { at: Date.now(), ids: new Set((data || []).map(row => row.singer_id)) };
    return moderatorCache.ids;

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
// PRIVATE CHATS - room key from the two people
// ----------------------------------------------------------

const shortKey = memberKey =>
    memberKey.startsWith("admin:") ? `a.${memberKey.slice(6)}` : `s.${memberKey.slice(7)}`;

const longKey = (type, id) =>
    `${type.toLowerCase() === "a" ? "admin" : "singer"}:${id.toLowerCase()}`;

const dmRoomKey = (keyA, keyB) =>
    `dm-${[shortKey(keyA), shortKey(keyB)].sort().join("--")}`;

const parseDm = room => {
    const match = DM_RE.exec(String(room || ""));
    if (!match) return null;
    return [longKey(match[1], match[2]), longKey(match[3], match[4])];
};

// Name + gender of a member key (singer or admin)
const loadMember = async memberKey => {

    const [type, id] = memberKey.split(":");

    if (!UUID_RE.test(String(id || ""))) return null;

    if (type === "singer") {
        const { data, error } = await supabase
            .from("singers")
            .select("id,singer_name,gender")
            .eq("id", id)
            .maybeSingle();
        if (error) throw error;
        return data ? { key: memberKey, name: data.singer_name || "Singer", gender: String(data.gender || "").toLowerCase() || null, isAdmin: false } : null;
    }

    if (type === "admin") {
        const { data, error } = await supabase
            .from("admin_users")
            .select("id,full_name,username")
            .eq("id", id)
            .maybeSingle();
        if (error) throw error;
        return data ? { key: memberKey, name: data.full_name || data.username || "Admin", gender: null, isAdmin: true } : null;
    }

    return null;

};

// Has the singer behind `ownerKey` blocked `otherKey`?
const isBlocked = async (ownerKey, otherKey) => {
    if (!ownerKey.startsWith("singer:")) return false;
    const { data, error } = await supabase
        .from("chat_blocks")
        .select("singer_id")
        .eq("singer_id", ownerKey.slice(7))
        .eq("blocked_key", otherKey)
        .maybeSingle();
    if (error) throw error;
    return Boolean(data);
};

const dmRoomObject = (thread, actor) => {
    const mineIsA = thread.member_a === actor.key;
    const other = {
        key: mineIsA ? thread.member_b : thread.member_a,
        name: (mineIsA ? thread.name_b : thread.name_a) || "Singer",
        gender: mineIsA ? thread.gender_b : thread.gender_a
    };
    return {
        key: thread.room,
        name: other.name,
        kind: "dm",
        read_only: false,
        can_post: true,
        other: { key: other.key, name: other.name, gender: other.gender, is_admin: other.key.startsWith("admin:") }
    };
};


// ----------------------------------------------------------
// ROOMS this person can see
// ----------------------------------------------------------

const ROOM_COLUMNS = "chat_closed_at,chat_closed_by,chat_room_name";

const loadRooms = async (actor, { withDms = true } = {}) => {

    const activeId = await getActiveEventId();

    // The active event + events from the last 30 days
    const readEvents = columns => supabase
        .from("events")
        .select(columns)
        .or(`is_active.eq.true,event_date.gte.${daysAgo(EVENT_ROOM_DAYS)}`)
        .order("event_date", { ascending: false, nullsFirst: false })
        .limit(10);

    // Without the close/rename columns (migration not run yet) a room
    // closes by itself once the event date has passed, as before
    let { data: events, error } = await readEvents(`id,name,event_date,is_active,${ROOM_COLUMNS}`);
    let hostControl = true;

    if (error && /chat_closed|chat_room_name/.test(String(error.message || ""))) {
        hostControl = false;
        ({ data: events, error } = await readEvents("id,name,event_date,is_active"));
    }

    if (error) throw error;

    let visible = events || [];

    // A singer only gets the rooms of events they're registered for;
    // moderators see every event room, so they can moderate them
    if (!actor.isAdmin && !actor.isModerator && visible.length > 0) {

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
        const closed = hostControl
            ? Boolean(event.chat_closed_at)
            : event.id !== activeId && Boolean(event.event_date) && event.event_date < today();
        return {
            key: `event-${event.id}`,
            name: (hostControl && event.chat_room_name) || event.name || "Event",
            event_name: event.name || "Event",
            kind: "event",
            read_only: closed,
            can_post: !closed,
            closed,
            closed_by: hostControl ? event.chat_closed_by || null : null,
            host_control: hostControl
        };
    });

    let dmRooms = [];

    if (withDms) {
        const { data: threads, error: threadError } = await supabase
            .from("chat_dm_threads")
            .select("*")
            .or(`member_a.eq.${actor.key},member_b.eq.${actor.key}`)
            .order("last_message_at", { ascending: false, nullsFirst: false })
            .limit(50);
        // Part 2 tables missing -> just no private chats yet
        if (threadError && !isMissingTable(threadError)) throw threadError;
        dmRooms = (threads || []).map(thread => ({ ...dmRoomObject(thread, actor), thread }));
    }

    return [
        { key: "announcements", name: "Announcements", kind: "announcements", read_only: !actor.isAdmin, can_post: actor.isAdmin },
        ...eventRooms,
        { key: "lobby", name: "General Chat", kind: "lobby", read_only: false, can_post: true },
        ...dmRooms
    ];

};

const roomFor = async (actor, key) => {

    const members = parseDm(key);

    // Private chat: only its two people, even admins can't look in
    if (members) {

        if (!members.includes(actor.key)) throw httpError(403, "You don't have access to this chat.");

        const { data: thread, error } = await supabase
            .from("chat_dm_threads")
            .select("*")
            .eq("room", key)
            .maybeSingle();

        if (error) throw error;
        if (!thread) throw httpError(404, "This chat hasn't been started - tap a name to start one.");

        return { ...dmRoomObject(thread, actor), thread };

    }

    const rooms = await loadRooms(actor, { withDms: false });
    const room = rooms.find(item => item.key === String(key || ""));
    if (!room) throw httpError(403, "You don't have access to this room.");
    return room;

};


// ----------------------------------------------------------
// CLEANUP - at most once an hour, never blocks a request
// ----------------------------------------------------------

let lastCleanup = 0;

// Delete messages (and their photos) matching a query builder
const purge = async build => {
    const { data: photos } = await build(supabase.from("chat_messages").select("image_public_id"))
        .not("image_public_id", "is", null)
        .limit(1000);
    await deletePhotos((photos || []).map(row => row.image_public_id));
    await build(supabase.from("chat_messages").delete());
};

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
            await purge(query => query.in("room", oldRooms));
            await supabase.from("chat_mutes").delete().in("room", oldRooms);
            await supabase.from("chat_reads").delete().in("room", oldRooms);
        }

        const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();

        await purge(query => query.eq("room", "lobby").eq("pinned", false).lt("created_at", cutoff));
        await purge(query => query.like("room", "dm-%").lt("created_at", cutoff));

        await supabase
            .from("chat_dm_threads")
            .delete()
            .lt("last_message_at", cutoff);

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

// "is typing" - only cosmetic, so a problem here never stops the chat
const TYPING_MS = 7000;
const TYPING_SCOPE = "chat-typing"; // key: room, item: member key

const setTyping = async (room, actor, on) => {
    try {
        if (on) await putState(TYPING_SCOPE, room, actor.key, actor.name, TYPING_MS);
        else await removeState(TYPING_SCOPE, room, actor.key);
    }
    catch (error) {
        console.error("CHAT TYPING:", error.message);
    }
};

const typingIn = async (room, actor) => {
    try {
        return (await listState(TYPING_SCOPE, room))
            .filter(row => row.item !== actor.key)
            .map(row => row.value)
            .slice(0, 3);
    }
    catch (error) {
        console.error("CHAT TYPING:", error.message);
        return [];
    }
};

const trimMap = (map, maxAgeMs) => {
    if (map.size <= 5000) return;
    for (const [entry, time] of map) {
        if (Date.now() - time > maxAgeMs) map.delete(entry);
    }
};

const notePresence = async (actor, room) => {

    const key = `${room}|${actor.key}`;
    const last = presenceWrites.get(key) || 0;

    if (Date.now() - last < PRESENCE_WRITE_MS) return;

    presenceWrites.set(key, Date.now());
    trimMap(presenceWrites, 5 * 60 * 1000);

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


// ----------------------------------------------------------
// MESSAGE SHAPE (+ poll results)
// ----------------------------------------------------------

const BASE_COLUMNS = "id,room,sender_type,singer_id,admin_id,sender_name,sender_gender,body,pinned,deleted,changed_at,created_at";
const PART2_COLUMNS = `${BASE_COLUMNS},kind,image_url,image_public_id,poll`;

// Reads messages with the Part 2 columns, or without them until
// that migration has been run
let part2Ready = null;

const selectMessages = async build => {
    if (part2Ready !== false) {
        const result = await build(PART2_COLUMNS);
        if (!result.error) { part2Ready = true; return result; }
        if (!isMissingTable(result.error)) return result;
        part2Ready = false;
    }
    return build(BASE_COLUMNS);
};

const pollFor = (row, votes, actor) => {

    const poll = row.poll || {};
    const options = Array.isArray(poll.options) ? poll.options : [];
    const counts = options.map(() => 0);
    let myVote = null;

    votes.forEach(vote => {
        if (vote.option_index >= 0 && vote.option_index < counts.length) counts[vote.option_index] += 1;
        if (vote.voter_key === actor.key) myVote = vote.option_index;
    });

    const quiz = Boolean(poll.quiz);
    const reveal = !quiz || myVote !== null || poll.closed || actor.isAdmin;

    return {
        question: poll.question || row.body,
        options,
        quiz,
        closed: Boolean(poll.closed),
        my_vote: myVote,
        // Results after you've voted (or once it's closed); hosts always
        counts: myVote !== null || poll.closed || actor.isAdmin ? counts : null,
        total: votes.length,
        correct: quiz && reveal ? (Number.isInteger(poll.correct) ? poll.correct : null) : null,
        right: quiz && myVote !== null && Number.isInteger(poll.correct) ? myVote === poll.correct : null
    };

};

// Reactions: [{ emoji, count, mine, names }] in REACTIONS order
const reactionsOf = (row, actor, reactionsByMessage) => {
    const list = reactionsByMessage?.get(row.id) || [];
    return REACTIONS
        .map(emoji => {
            const people = list.filter(item => item.emoji === emoji);
            return {
                emoji,
                count: people.length,
                mine: people.some(item => item.member_key === actor.key),
                names: people.slice(0, 12).map(item => item.member_name || "Someone")
            };
        })
        .filter(item => item.count > 0);
};

const shape = (row, actor, votesByMessage, reactionsByMessage) => ({
    id: row.id,
    kind: row.kind || "text",
    sender_type: row.sender_type,
    singer_id: row.singer_id,
    sender_key: row.sender_type === "admin" ? `admin:${row.admin_id}` : `singer:${row.singer_id}`,
    sender_name: row.sender_name,
    sender_gender: row.sender_gender,
    body: row.deleted ? "" : row.body,
    image_url: row.deleted ? null : row.image_url || null,
    poll: !row.deleted && row.kind === "poll" ? pollFor(row, votesByMessage?.get(row.id) || [], actor) : null,
    reactions: row.deleted ? [] : reactionsOf(row, actor, reactionsByMessage),
    pinned: Boolean(row.pinned) && !row.deleted,
    deleted: Boolean(row.deleted),
    created_at: row.created_at,
    mine: actor.type === "singer"
        ? row.sender_type === "singer" && row.singer_id === actor.id
        : row.sender_type === "admin" && row.admin_id === actor.id
});

// Reactions for `rows`, in one query (none until the reactions
// migration has been run)
const reactionsFor = async rows => {
    const ids = [...new Set(rows.filter(row => !row.deleted).map(row => row.id))];
    const byMessage = new Map();
    if (ids.length === 0) return byMessage;
    const { data, error } = await supabase
        .from("chat_reactions")
        .select("message_id,member_key,member_name,emoji")
        .in("message_id", ids);
    if (error) {
        if (!/chat_reactions/.test(String(error.message || ""))) console.error("CHAT REACTIONS:", error.message);
        return byMessage;
    }
    (data || []).forEach(item => {
        if (!byMessage.has(item.message_id)) byMessage.set(item.message_id, []);
        byMessage.get(item.message_id).push(item);
    });
    return byMessage;
};

// Poll votes for the poll messages among `rows`, in one query
const votesFor = async rows => {
    const ids = [...new Set(rows.filter(row => row.kind === "poll" && !row.deleted).map(row => row.id))];
    const byMessage = new Map();
    if (ids.length === 0) return byMessage;
    const { data, error } = await supabase
        .from("chat_poll_votes")
        .select("message_id,voter_key,option_index")
        .in("message_id", ids);
    if (error) throw error;
    (data || []).forEach(vote => {
        if (!byMessage.has(vote.message_id)) byMessage.set(vote.message_id, []);
        byMessage.get(vote.message_id).push(vote);
    });
    return byMessage;
};

const unreadFor = async (actor, rooms) => {

    const { data: reads, error } = await supabase
        .from("chat_reads")
        .select("room,last_read_id")
        .eq("singer_id", actor.id);

    if (error) throw error;

    const lastRead = new Map((reads || []).map(row => [row.room, Number(row.last_read_id) || 0]));

    await Promise.all(rooms.map(async room => {

        const from = room.kind === "dm"
            ? Number(room.thread.member_a === actor.key ? room.thread.last_read_a : room.thread.last_read_b) || 0
            : lastRead.get(room.key) || 0;

        const { count } = await supabase
            .from("chat_messages")
            .select("id", { count: "exact", head: true })
            .eq("room", room.key)
            .eq("deleted", false)
            .neq("kind", "clear")
            .neq("kind", "notice")
            .gt("id", from)
            .or(`singer_id.is.null,singer_id.neq.${actor.id}`);

        room.unread = count || 0;

    }));

};

// Admins only track unread in private chats
const adminDmUnread = async (actor, rooms) => {
    await Promise.all(rooms.filter(room => room.kind === "dm").map(async room => {
        const from = Number(room.thread.member_a === actor.key ? room.thread.last_read_a : room.thread.last_read_b) || 0;
        const { count } = await supabase
            .from("chat_messages")
            .select("id", { count: "exact", head: true })
            .eq("room", room.key)
            .eq("deleted", false)
            .gt("id", from)
            .or(`admin_id.is.null,admin_id.neq.${actor.id}`);
        room.unread = count || 0;
    }));
};

const publicRoom = room => {
    const { thread, ...rest } = room;
    return rest;
};


// ==========================================================
// GET  .../chat/rooms
// ==========================================================

// Each room's newest message, for the preview line in the room list
const lastMessagesFor = async (rooms, actor) => {
    await Promise.all(rooms.map(async room => {
        const { data } = await selectMessages(columns => supabase
            .from("chat_messages")
            .select(columns)
            .eq("room", room.key)
            .order("id", { ascending: false })
            .limit(1));
        const row = data?.[0];
        if (!row) return;
        const preview = row.deleted
            ? "Message removed"
            : row.kind === "image" ? "📷 Photo"
                : row.kind === "buzz" ? "🔔 BUZZ!"
                    : String(row.body || "").replace(/\s+/g, " ").slice(0, 60);
        const mine = actor.type === "singer"
            ? row.sender_type === "singer" && row.singer_id === actor.id
            : row.sender_type === "admin" && row.admin_id === actor.id;
        room.last = {
            sender_name: ["clear", "notice"].includes(row.kind) ? null : mine ? "You" : row.sender_name,
            preview,
            created_at: row.created_at
        };
    }));
};

const currentEventInvite = async rooms => {

    const activeId = await getActiveEventId();

    if (!activeId || rooms.some(room => room.key === `event-${activeId}`)) return null;

    let { data, error } = await supabase
        .from("events")
        .select("name,chat_room_name,chat_closed_at")
        .eq("id", activeId)
        .maybeSingle();

    if (error) {
        ({ data, error } = await supabase.from("events").select("name").eq("id", activeId).maybeSingle());
    }

    if (error || !data || data.chat_closed_at) return null;

    return { room_name: data.chat_room_name || data.name || "this event", event_name: data.name || "" };

};

const listRooms = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const rooms = await loadRooms(actor);

        cleanupSoon();

        if (actor.isAdmin) await adminDmUnread(actor, rooms);
        else await unreadFor(actor, rooms);

        const [invite] = await Promise.all([
            actor.isAdmin ? null : currentEventInvite(rooms),
            lastMessagesFor(rooms, actor)
        ]);

        return res.status(200).json({
            success: true,
            ready: true,
            // The current event's room, when this singer can't see it yet
            current_event_invite: invite,
            photos: photosReady() && part2Ready !== false,
            me: { name: actor.name, is_admin: actor.isAdmin, is_moderator: Boolean(actor.isModerator), key: actor.key },
            rooms: rooms.map(publicRoom)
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

        await unreadFor(actor, rooms);

        return res.status(200).json({ success: true, total: rooms.reduce((sum, room) => sum + (room.unread || 0), 0) });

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
// pins / deletions / new poll votes since changes_since.
// ==========================================================

const getMessages = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const room = await roomFor(actor, req.params.room);

        const afterId = Math.max(0, parseInt(req.query.after_id, 10) || 0);
        const since = Date.parse(req.query.changes_since || "");

        // Taken before reading, so nothing slips between two checks
        const serverTime = new Date().toISOString();

        let rows;

        if (afterId === 0) {
            const { data, error } = await selectMessages(columns => supabase
                .from("chat_messages")
                .select(columns)
                .eq("room", room.key)
                .order("id", { ascending: false })
                .limit(FIRST_LOAD));
            if (error) throw error;
            rows = (data || []).reverse();
        }
        else {
            const { data, error } = await selectMessages(columns => supabase
                .from("chat_messages")
                .select(columns)
                .eq("room", room.key)
                .gt("id", afterId)
                .order("id", { ascending: true })
                .limit(MAX_NEW));
            if (error) throw error;
            rows = data || [];
        }

        let pinnedRows = [];
        let changedRows = [];

        if (afterId === 0) {
            const { data, error } = await selectMessages(columns => supabase
                .from("chat_messages")
                .select(columns)
                .eq("room", room.key)
                .eq("pinned", true)
                .eq("deleted", false)
                .order("id", { ascending: false })
                .limit(5));
            if (error) throw error;
            pinnedRows = data || [];
        }
        else if (!Number.isNaN(since)) {
            const { data, error } = await selectMessages(columns => supabase
                .from("chat_messages")
                .select(columns)
                .eq("room", room.key)
                .lte("id", afterId)
                .gt("changed_at", new Date(since).toISOString())
                .limit(MAX_NEW));
            if (error) throw error;
            changedRows = data || [];
        }

        const [votes, reacts] = await Promise.all([
            votesFor([...rows, ...pinnedRows, ...changedRows]),
            reactionsFor([...rows, ...changedRows])
        ]);

        await notePresence(actor, room.key);

        // "is typing…" - forgotten after a few seconds
        if (req.query.typing === "1") await setTyping(room.key, actor, true);
        else if (req.query.typing === "0") await setTyping(room.key, actor, false);

        const [online, mute, typing] = await Promise.all([
            supabase
                .from("chat_presence")
                .select("member_key,name,gender,is_admin,last_seen")
                .eq("room", room.key)
                .gt("last_seen", new Date(Date.now() - ONLINE_SECONDS * 1000).toISOString())
                .order("name", { ascending: true })
                .limit(200),
            actor.isAdmin || room.kind === "dm"
                ? Promise.resolve({ data: null })
                : supabase
                    .from("chat_mutes")
                    .select("until")
                    .eq("room", room.key)
                    .eq("singer_id", actor.id)
                    .gt("until", new Date().toISOString())
                    .maybeSingle(),
            typingIn(room.key, actor)
        ]);

        if (online.error) throw online.error;

        const moderators = await loadModerators();

        // Read up to the newest message I've been shown
        const newest = rows.length ? rows[rows.length - 1].id : 0;

        if (newest > afterId) {
            if (room.kind === "dm") {
                const column = room.thread.member_a === actor.key ? "last_read_a" : "last_read_b";
                const { error } = await supabase
                    .from("chat_dm_threads")
                    .update({ [column]: newest })
                    .eq("room", room.key);
                if (error) console.error("CHAT DM READ MARK:", error.message);
            }
            else if (!actor.isAdmin) {
                const { error } = await supabase
                    .from("chat_reads")
                    .upsert({ room: room.key, singer_id: actor.id, last_read_id: newest }, { onConflict: "room,singer_id" });
                if (error) console.error("CHAT READ MARK:", error.message);
            }
        }

        // In a private chat: have I blocked the other person?
        let blocked = false;
        if (room.kind === "dm" && !actor.isAdmin) {
            blocked = await isBlocked(actor.key, room.other.key);
        }

        return res.status(200).json({
            success: true,
            room: { ...publicRoom(room), blocked },
            messages: rows.map(row => shape(row, actor, votes, reacts)),
            pinned: afterId === 0 ? pinnedRows.map(row => shape(row, actor, votes)) : null,
            changed: changedRows.map(row => shape(row, actor, votes, reacts)),
            online: (online.data || []).map(row => ({
                key: row.member_key,
                name: row.name,
                gender: row.gender,
                is_admin: row.is_admin,
                is_moderator: row.member_key.startsWith("singer:") && moderators.has(row.member_key.slice(7)),
                // singer id, so an admin can mute from the list
                singer_id: row.member_key.startsWith("singer:") && actor.isAdmin
                    ? row.member_key.slice(7)
                    : undefined
            })),
            muted_until: mute?.data?.until || null,
            typing,
            // Private chats: the other person has read up to this message
            other_read_id: room.kind === "dm"
                ? Number(room.thread.member_a === actor.key ? room.thread.last_read_b : room.thread.last_read_a) || 0
                : null,
            server_time: serverTime
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT MESSAGES:", "Unable to load messages.");
    }

};


// ==========================================================
// POST .../chat/rooms/:room/messages
//   { body }                              text
//   { kind: "image", image_url, image_public_id, body? }
//   { kind: "buzz" }                      private chats only
//   { kind: "poll", poll: { question, options[], quiz, correct } }
//                                         admins, not private chats
// ==========================================================

const lastSent = new Map();
const lastBuzz = new Map();
const photoTimes = new Map();

const cleanPoll = input => {

    const question = cleanLine(input?.question, 200);
    const options = (Array.isArray(input?.options) ? input.options : [])
        .map(option => cleanLine(option, MAX_OPTION))
        .filter(Boolean)
        .slice(0, MAX_POLL_OPTIONS);

    if (!question) throw httpError(400, "Type the question.");
    if (options.length < 2) throw httpError(400, "Add at least 2 options.");
    if (new Set(options.map(option => option.toLowerCase())).size !== options.length) {
        throw httpError(400, "Each option must be different.");
    }

    const quiz = input?.quiz === true;
    const correct = Number.parseInt(input?.correct, 10);

    if (quiz && !(correct >= 0 && correct < options.length)) {
        throw httpError(400, "Choose the right answer for the quiz.");
    }

    return { question, options, quiz, correct: quiz ? correct : null, closed: false };

};

const checkPhoto = (url, publicId, room) => {

    const { cloud } = cloudinaryConfig();
    const folder = `${PHOTO_FOLDER}/${room}/`;

    if (!String(publicId || "").startsWith(folder)) {
        throw httpError(400, "That photo wasn't uploaded for this chat.");
    }

    const prefix = `https://res.cloudinary.com/${cloud}/image/upload/`;

    if (!String(url || "").startsWith(prefix) || !String(url).includes(publicId)) {
        throw httpError(400, "That photo link isn't from Beats Infinity's photo storage.");
    }

};

const postMessage = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const room = await roomFor(actor, req.params.room);
        const kind = ["image", "buzz", "poll"].includes(req.body?.kind) ? req.body.kind : "text";

        if (!room.can_post) {
            throw httpError(403, room.kind === "announcements"
                ? "Only the Beats Infinity team posts in Announcements."
                : "A host has closed this room - it's read-only now.");
        }

        if (kind !== "text" && part2Ready === false) throw httpError(503, MIGRATION_MESSAGE);

        const row = {
            room: room.key,
            sender_type: actor.type,
            singer_id: actor.type === "singer" ? actor.id : null,
            admin_id: actor.type === "admin" ? actor.id : null,
            sender_name: actor.name,
            sender_gender: actor.gender
        };

        if (kind === "text") {
            row.body = cleanMessage(req.body?.body);
            if (!row.body) throw httpError(400, "Type a message first.");
        }

        if (kind === "image") {
            checkPhoto(req.body?.image_url, req.body?.image_public_id, room.key);
            const recent = (photoTimes.get(actor.key) || []).filter(time => Date.now() - time < 3600000);
            if (recent.length >= PHOTOS_PER_HOUR) throw httpError(429, `You can share up to ${PHOTOS_PER_HOUR} photos an hour.`);
            row.kind = "image";
            row.image_url = req.body.image_url;
            row.image_public_id = req.body.image_public_id;
            row.body = cleanMessage(req.body?.body) || "📷 Photo";
        }

        if (kind === "buzz") {
            if (room.kind !== "dm") throw httpError(400, "BUZZ! is for private chats.");
            const key = `${room.key}|${actor.key}`;
            if (Date.now() - (lastBuzz.get(key) || 0) < BUZZ_GAP_MS) {
                throw httpError(429, "You can BUZZ! once a minute.");
            }
            lastBuzz.set(key, Date.now());
            trimMap(lastBuzz, BUZZ_GAP_MS);
            row.kind = "buzz";
            row.body = "BUZZ!!!";
        }

        if (kind === "poll") {
            if (!actor.isAdmin) throw httpError(403, "Only hosts can start a poll or quiz.");
            if (room.kind === "dm") throw httpError(400, "Polls are for the rooms, not private chats.");
            row.kind = "poll";
            row.poll = cleanPoll(req.body?.poll);
            row.body = `${row.poll.quiz ? "🎯 Quiz" : "📊 Poll"}: ${row.poll.question}`;
        }

        if (Date.now() - (lastSent.get(actor.key) || 0) < SEND_GAP_MS) {
            throw httpError(429, "Slow down a little - one message every 2 seconds.");
        }

        // Muted in this room?
        if (!actor.isAdmin && room.kind !== "dm") {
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

        // Private chat: blocked by the other person?
        if (room.kind === "dm" && await isBlocked(room.other.key, actor.key)) {
            throw httpError(403, `${room.other.name} isn't taking private messages from you.`);
        }

        lastSent.set(actor.key, Date.now());
        await setTyping(room.key, actor, false);
        trimMap(lastSent, 60 * 1000);

        if (kind === "image") {
            photoTimes.set(actor.key, [...(photoTimes.get(actor.key) || []).filter(time => Date.now() - time < 3600000), Date.now()]);
            trimMap(photoTimes, 3600000);
        }

        const { data, error } = await supabase
            .from("chat_messages")
            .insert(row)
            .select(kind === "text" && part2Ready !== true ? BASE_COLUMNS : PART2_COLUMNS)
            .single();

        if (error) throw error;

        if (room.kind === "dm") {
            const column = room.thread.member_a === actor.key ? "last_read_a" : "last_read_b";
            await supabase
                .from("chat_dm_threads")
                .update({ last_message_at: data.created_at, [column]: data.id })
                .eq("room", room.key);
        }

        return res.status(201).json({ success: true, message: shape(data, actor, new Map()) });

    }

    catch (error) {
        return sendError(res, error, "CHAT POST:", "Unable to send your message.");
    }

};


// ==========================================================
// POST .../chat/rooms/:room/photo-signature
//
// Lets the phone upload one photo straight to Cloudinary (so the
// photo never passes through this server), into this room's
// folder, resized to at most 1280px by Cloudinary.
// ==========================================================

const photoSignature = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const room = await roomFor(actor, req.params.room);

        if (!room.can_post) throw httpError(403, "You can't post in this room.");
        if (!photosReady()) throw httpError(503, "Photo sharing isn't set up yet.");
        if (part2Ready === false) throw httpError(503, MIGRATION_MESSAGE);

        const recent = (photoTimes.get(actor.key) || []).filter(time => Date.now() - time < 3600000);
        if (recent.length >= PHOTOS_PER_HOUR) throw httpError(429, `You can share up to ${PHOTOS_PER_HOUR} photos an hour.`);

        const { cloud, key, secret } = cloudinaryConfig();
        const timestamp = Math.floor(Date.now() / 1000);
        const folder = `${PHOTO_FOLDER}/${room.key}`;

        const params = { folder, timestamp, transformation: PHOTO_TRANSFORMATION };
        const signature = cloudinary.utils.api_sign_request(params, secret);

        return res.status(200).json({
            success: true,
            upload_url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
            api_key: key,
            ...params,
            signature
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT PHOTO SIGNATURE:", "Unable to prepare the photo upload.");
    }

};


// ==========================================================
// POST .../chat/dms   { with: "singer:<id>" | "admin:<id>" }
// Opens (or creates) the private chat with that person.
// ==========================================================

const openDm = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const otherKey = String(req.body?.with || "");

        if (otherKey === actor.key) throw httpError(400, "That's you!");

        const other = await loadMember(otherKey);

        if (!other) throw httpError(404, "That person wasn't found.");

        const room = dmRoomKey(actor.key, other.key);

        const { data: existing, error } = await supabase
            .from("chat_dm_threads")
            .select("*")
            .eq("room", room)
            .maybeSingle();

        if (error) throw error;

        let thread = existing;

        if (!thread) {

            const [memberA, memberB] = [actor.key, other.key].sort((x, y) => shortKey(x).localeCompare(shortKey(y)));
            const info = { [actor.key]: actor, [other.key]: other };

            const { data, error: insertError } = await supabase
                .from("chat_dm_threads")
                .upsert({
                    room,
                    member_a: memberA,
                    member_b: memberB,
                    name_a: info[memberA].name,
                    name_b: info[memberB].name,
                    gender_a: info[memberA].gender,
                    gender_b: info[memberB].gender
                }, { onConflict: "room" })
                .select("*")
                .single();

            if (insertError) throw insertError;
            thread = data;

        }

        return res.status(200).json({ success: true, room: { ...dmRoomObject(thread, actor), unread: 0 } });

    }

    catch (error) {
        return sendError(res, error, "CHAT OPEN DM:", "Unable to start this chat.");
    }

};


// ==========================================================
// POST .../chat/blocks   { member_key, blocked }   (singers)
// ==========================================================

const setBlock = async (req, res) => {

    try {

        const actor = await actorOf(req);

        if (actor.isAdmin) throw httpError(400, "Hosts can mute singers instead.");

        const memberKey = String(req.body?.member_key || "");

        if (!/^singer:[0-9a-f-]{36}$/i.test(memberKey) || memberKey === actor.key) {
            throw httpError(400, "Only other singers can be blocked.");
        }

        if (req.body?.blocked === false) {
            const { error } = await supabase
                .from("chat_blocks")
                .delete()
                .eq("singer_id", actor.id)
                .eq("blocked_key", memberKey);
            if (error) throw error;
            return res.status(200).json({ success: true, blocked: false, message: "Unblocked." });
        }

        const { error } = await supabase
            .from("chat_blocks")
            .upsert({ singer_id: actor.id, blocked_key: memberKey }, { onConflict: "singer_id,blocked_key" });

        if (error) throw error;

        return res.status(200).json({ success: true, blocked: true, message: "Blocked - they can't send you private messages now." });

    }

    catch (error) {
        return sendError(res, error, "CHAT BLOCK:", "Unable to update the block.");
    }

};


// ==========================================================
// POST .../chat/messages/:id/vote   { option }
// ==========================================================

const vote = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const id = parseInt(req.params.id, 10);
        const option = parseInt(req.body?.option, 10);

        if (!id) throw httpError(400, "Invalid poll.");

        const { data: message, error } = await supabase
            .from("chat_messages")
            .select("id,room,kind,poll,deleted")
            .eq("id", id)
            .maybeSingle();

        if (error) throw error;
        if (!message || message.kind !== "poll" || message.deleted) throw httpError(404, "That poll wasn't found.");

        // Must be able to see the room
        await roomFor(actor, message.room);

        const poll = message.poll || {};

        if (poll.closed) throw httpError(409, "This poll is closed.");
        if (!(option >= 0 && option < (poll.options || []).length)) throw httpError(400, "Choose one of the options.");

        if (poll.quiz) {
            const { data: already } = await supabase
                .from("chat_poll_votes")
                .select("option_index")
                .eq("message_id", id)
                .eq("voter_key", actor.key)
                .maybeSingle();
            if (already) throw httpError(409, "You've already answered this quiz.");
        }

        const { error: voteError } = await supabase
            .from("chat_poll_votes")
            .upsert({ message_id: id, voter_key: actor.key, voter_name: actor.name, option_index: option, voted_at: new Date().toISOString() }, { onConflict: "message_id,voter_key" });

        if (voteError) throw voteError;

        // Others' open chats pick up the new results
        await supabase
            .from("chat_messages")
            .update({ changed_at: new Date().toISOString() })
            .eq("id", id);

        const { data: fresh, error: freshError } = await supabase
            .from("chat_messages")
            .select(PART2_COLUMNS)
            .eq("id", id)
            .single();

        if (freshError) throw freshError;

        return res.status(200).json({ success: true, message: shape(fresh, actor, await votesFor([fresh]), await reactionsFor([fresh])) });

    }

    catch (error) {
        return sendError(res, error, "CHAT VOTE:", "Unable to record your vote.");
    }

};


// ==========================================================
// ADMIN - PUT /admin/chat/messages/:id   { pinned?, deleted?, closed? }
// ==========================================================

const moderateMessage = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const id = parseInt(req.params.id, 10);

        if (!id) throw httpError(400, "Invalid message id.");

        const { data: current, error: currentError } = await selectMessages(columns => supabase
            .from("chat_messages")
            .select(columns)
            .eq("id", id)
            .maybeSingle());

        if (currentError) throw currentError;
        if (!current) throw httpError(404, "That message wasn't found.");

        // Hosts don't moderate private chats
        if (String(current.room).startsWith("dm-")) throw httpError(403, "Private chats are private.");

        const update = { changed_at: new Date().toISOString() };

        if (typeof req.body?.pinned === "boolean") update.pinned = req.body.pinned;

        if (req.body?.closed === true && current.kind === "poll") {
            update.poll = { ...(current.poll || {}), closed: true };
        }

        if (req.body?.deleted === true) {
            update.deleted = true;
            update.pinned = false;
            update.deleted_by = actor.name;
        }

        if (Object.keys(update).length === 1) throw httpError(400, "Nothing to change.");

        const { data, error } = await selectMessages(columns => supabase
            .from("chat_messages")
            .update(update)
            .eq("id", id)
            .select(columns)
            .maybeSingle());

        if (error) throw error;

        if (update.deleted && current.image_public_id) {
            deletePhotos([current.image_public_id]);
        }

        return res.status(200).json({ success: true, message: shape(data, actor, await votesFor([data]), await reactionsFor([data])) });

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

        if (room.kind === "dm") throw httpError(400, "Mute works in the rooms, not private chats.");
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


// ==========================================================
// ADMIN - POST /admin/chat/rooms/:room/clear   { confirm: <room key> }
//
// Deletes every message in a room (and their photos, poll votes and
// read markers), then leaves one "room cleared" notice. Open chats
// see that notice and drop the old messages. Not for private chats.
// ==========================================================

const clearRoom = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const room = await roomFor(actor, req.params.room);

        if (room.kind === "dm") throw httpError(400, "Private chats can't be cleared by hosts.");
        if (req.body?.confirm !== room.key) throw httpError(400, "Please confirm which room to clear.");

        const { data: photos, error: photoError } = await supabase
            .from("chat_messages")
            .select("image_public_id")
            .eq("room", room.key)
            .not("image_public_id", "is", null)
            .limit(5000);

        if (photoError && !isMissingTable(photoError)) throw photoError;

        const { count, error } = await supabase
            .from("chat_messages")
            .delete({ count: "exact" })
            .eq("room", room.key);

        if (error) throw error;

        await supabase.from("chat_reads").delete().eq("room", room.key);

        // Photos go in the background - the room is already clear
        deletePhotos((photos || []).map(row => row.image_public_id));

        const { data: notice, error: noticeError } = await supabase
            .from("chat_messages")
            .insert({
                room: room.key,
                kind: "clear",
                sender_type: "admin",
                admin_id: actor.id,
                sender_name: actor.name,
                body: `🧹 ${actor.name} cleared this room`
            })
            .select(PART2_COLUMNS)
            .single();

        if (noticeError) throw noticeError;

        return res.status(200).json({
            success: true,
            cleared: count || 0,
            message: `Cleared ${count || 0} ${count === 1 ? "message" : "messages"} from ${room.name}.`,
            notice: shape(notice, actor, new Map())
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT CLEAR:", "Unable to clear the room.");
    }

};


// ==========================================================
// ADMIN - PUT /admin/chat/rooms/:room   { closed?: bool, name?: string }
//
// Event rooms only: close (read-only) / reopen, or rename the room
// ("" = back to the event's name). Leaves a notice line in the room.
// ==========================================================

const MAX_ROOM_NAME = 40;

const updateRoom = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const room = await roomFor(actor, req.params.room);

        if (room.kind !== "event") throw httpError(400, "Only event rooms can be closed or renamed.");
        if (!room.host_control) throw httpError(503, "Closing and renaming rooms need a one-time database update - run backend/migrations/2026-12-16_chat_room_close.sql in the Supabase SQL editor.");

        const eventId = room.key.slice("event-".length);
        const update = {};
        const notices = [];

        if (typeof req.body?.closed === "boolean" && req.body.closed !== room.closed) {
            update.chat_closed_at = req.body.closed ? new Date().toISOString() : null;
            update.chat_closed_by = req.body.closed ? actor.name : null;
            notices.push(req.body.closed
                ? `🔒 ${actor.name} closed this room - thanks for chatting!`
                : `🔓 ${actor.name} reopened this room`);
        }

        if (typeof req.body?.name === "string") {
            const name = cleanLine(req.body.name, MAX_ROOM_NAME);
            const current = room.name === room.event_name ? "" : room.name;
            if (name !== current && !(name === room.event_name && !current)) {
                update.chat_room_name = name && name !== room.event_name ? name : null;
                notices.push(`✏️ ${actor.name} renamed this room to "${name || room.event_name}"`);
            }
        }

        if (Object.keys(update).length === 0) throw httpError(400, "Nothing to change.");

        const { error } = await supabase
            .from("events")
            .update(update)
            .eq("id", eventId);

        if (error) throw error;

        // A rename goes before a close, so the closing line is the last one
        for (const body of notices.reverse()) {
            const { error: noticeError } = await supabase
                .from("chat_messages")
                .insert({ room: room.key, kind: "notice", sender_type: "admin", admin_id: actor.id, sender_name: actor.name, body });
            if (noticeError) console.error("CHAT ROOM NOTICE:", noticeError.message);
        }

        const fresh = await roomFor(actor, room.key);

        return res.status(200).json({ success: true, room: publicRoom(fresh), message: notices.join(" · ") });

    }

    catch (error) {
        return sendError(res, error, "CHAT ROOM UPDATE:", "Unable to update the room.");
    }

};


// ==========================================================
// MODERATOR - POST /chat/messages/:id/remove   (singer_id)
// A moderator removes a singer's message in a room. Hosts'
// messages and private chats are out of bounds.
// ==========================================================

const removeAsModerator = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const id = parseInt(req.params.id, 10);

        if (!actor.isModerator) throw httpError(403, "Only chat moderators can remove messages.");
        if (!id) throw httpError(400, "Invalid message id.");

        const { data: current, error: currentError } = await selectMessages(columns => supabase
            .from("chat_messages")
            .select(columns)
            .eq("id", id)
            .maybeSingle());

        if (currentError) throw currentError;
        if (!current || current.deleted) throw httpError(404, "That message wasn't found.");
        if (String(current.room).startsWith("dm-")) throw httpError(403, "Private chats are private.");
        if (current.sender_type === "admin") throw httpError(403, "Only a host can remove a host's message.");

        // Must be able to see the room
        await roomFor(actor, current.room);

        const { data, error } = await selectMessages(columns => supabase
            .from("chat_messages")
            .update({ deleted: true, pinned: false, deleted_by: `${actor.name} (moderator)`, changed_at: new Date().toISOString() })
            .eq("id", id)
            .select(columns)
            .maybeSingle());

        if (error) throw error;

        if (current.image_public_id) deletePhotos([current.image_public_id]);

        return res.status(200).json({ success: true, message: shape(data, actor, new Map()) });

    }

    catch (error) {
        return sendError(res, error, "CHAT MODERATOR REMOVE:", "Unable to remove the message.");
    }

};


// ==========================================================
// ADMIN - POST /admin/chat/moderators   { singer_id, moderator }
// ==========================================================

const setModerator = async (req, res) => {

    try {

        const actor = adminActor(req.admin);
        const singerId = String(req.body?.singer_id || "");

        if (!UUID_RE.test(singerId)) throw httpError(400, "Choose a singer.");

        const { data: singer, error: singerError } = await supabase
            .from("singers")
            .select("id,singer_name")
            .eq("id", singerId)
            .maybeSingle();

        if (singerError) throw singerError;
        if (!singer) throw httpError(404, "That singer wasn't found.");

        const on = req.body?.moderator === true;

        const { error } = on
            ? await supabase.from("chat_moderators").upsert({ singer_id: singerId, added_by: actor.name }, { onConflict: "singer_id" })
            : await supabase.from("chat_moderators").delete().eq("singer_id", singerId);

        if (error) {
            if (/chat_moderators/.test(String(error.message || "")) || error.code === "42P01" || error.code === "PGRST205") {
                throw httpError(503, "Moderators need a one-time database update - run backend/migrations/2026-12-16_chat_room_close.sql in the Supabase SQL editor.");
            }
            throw error;
        }

        moderatorCache.at = 0;

        return res.status(200).json({
            success: true,
            moderator: on,
            message: on
                ? `${singer.singer_name} is now a chat moderator - they can remove singers' messages.`
                : `${singer.singer_name} is no longer a chat moderator.`
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT SET MODERATOR:", "Unable to update the moderator.");
    }

};


// ==========================================================
// POST .../chat/messages/:id/react   { emoji }
// One reaction per person: another emoji replaces it, the same
// one removes it. Singers can react to Announcements too.
// ==========================================================

const lastReact = new Map();

const react = async (req, res) => {

    try {

        const actor = await actorOf(req);
        const id = parseInt(req.params.id, 10);
        const emoji = String(req.body?.emoji || "");

        if (!id) throw httpError(400, "Invalid message.");
        if (!REACTIONS.includes(emoji)) throw httpError(400, "Pick one of the reactions.");

        const { data: message, error } = await supabase
            .from("chat_messages")
            .select("id,room,kind,deleted")
            .eq("id", id)
            .maybeSingle();

        if (error) throw error;
        if (!message || message.deleted || ["clear", "notice"].includes(message.kind)) throw httpError(404, "That message wasn't found.");

        const room = await roomFor(actor, message.room);

        if (!room.can_post && room.kind !== "announcements") throw httpError(403, "This room is closed.");

        if (Date.now() - (lastReact.get(actor.key) || 0) < REACT_GAP_MS) throw httpError(429, "One moment…");
        lastReact.set(actor.key, Date.now());
        trimMap(lastReact, 60 * 1000);

        const { data: existing, error: existingError } = await supabase
            .from("chat_reactions")
            .select("emoji")
            .eq("message_id", id)
            .eq("member_key", actor.key)
            .maybeSingle();

        if (existingError) {
            if (/chat_reactions/.test(String(existingError.message || ""))) {
                throw httpError(503, "Reactions need a one-time database update - run backend/migrations/2026-12-16_chat_reactions.sql in the Supabase SQL editor.");
            }
            throw existingError;
        }

        const { error: saveError } = existing?.emoji === emoji
            ? await supabase.from("chat_reactions").delete().eq("message_id", id).eq("member_key", actor.key)
            : await supabase.from("chat_reactions").upsert({
                message_id: id,
                member_key: actor.key,
                member_name: actor.name,
                emoji,
                reacted_at: new Date().toISOString()
            }, { onConflict: "message_id,member_key" });

        if (saveError) throw saveError;

        // Others' open chats pick up the change
        await supabase
            .from("chat_messages")
            .update({ changed_at: new Date().toISOString() })
            .eq("id", id);

        const { data: fresh, error: freshError } = await selectMessages(columns => supabase
            .from("chat_messages")
            .select(columns)
            .eq("id", id)
            .single());

        if (freshError) throw freshError;

        return res.status(200).json({
            success: true,
            message: shape(fresh, actor, await votesFor([fresh]), await reactionsFor([fresh]))
        });

    }

    catch (error) {
        return sendError(res, error, "CHAT REACT:", "Unable to save your reaction.");
    }

};


module.exports = {
    listRooms,
    unreadTotal,
    getMessages,
    postMessage,
    photoSignature,
    openDm,
    setBlock,
    vote,
    moderateMessage,
    muteSinger,
    clearRoom,
    updateRoom,
    removeAsModerator,
    setModerator,
    react
};

// For tests only
module.exports._test = { loadRooms, cleanMessage, dmRoomKey, parseDm, cleanPoll };
