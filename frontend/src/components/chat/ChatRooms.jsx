import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { chatClient, uploadChatPhoto } from "../../services/chatService";
import { EffectLayer, EmojiStory, effectFor, emojiOnlyCount, emojiStoryOf, makeEffect } from "./chatFun";

import "./ChatRooms.css";

// ==========================================================
// BEATS INFINITY CHAT ROOMS - Yahoo-style
//
// Room list | messages | who's in the room. Used on the singer
// side (mode "singer") and the admin side (mode "admin" - hosts
// can pin, delete and mute).
//
// LIGHT ON THE SERVER: the room is checked for new messages only
// while this screen is open and visible - every 4 s while people
// are chatting, every 15 s when it's quiet, not at all when the
// tab is hidden or the phone is locked.
// ==========================================================

const FAST_MS = 4000;
const SLOW_MS = 15000;
const QUIET_AFTER_MS = 2 * 60 * 1000;
const MAX_MESSAGE = 500;
const KEEP_MESSAGES = 300;

// Emoji panel tabs (shown in Google's free Noto Color Emoji)
const EMOJI_GROUPS = [
    { label: "😀 Smileys", emojis: ["😀","😃","😄","😁","😆","😂","🤣","😊","😇","🙂","😉","😌","😍","🥰","😘","😋","😛","😜","🤪","😎","🤩","🥳","🤗","🤭","🤔","🤫","😏","😅","😬","😮","😲","😳","🥺","😢","😭","😤","😡","🤯","😴","🤤","😷","🤒","🥴","😵","🤠","🤓","😈","👻","🙈","🙉"] },
    { label: "❤️ Love", emojis: ["❤️","🧡","💛","💚","💙","💜","🤎","🖤","🤍","💖","💗","💓","💞","💕","💘","💝","💟","❣️","💌","💋","😻","💐","🌹","🥀","🌷","🌺","💍","🫶","💑","💏"] },
    { label: "👍 Hands", emojis: ["👍","👎","👌","✌️","🤞","🤟","🤘","🤙","👋","🙌","👏","🙏","🤝","💪","🫡","☝️","👆","👇","👉","👈","✋","🤚","🖐️","🫰","🤌","✍️","💅","🙋","🙆","🙇"] },
    { label: "🎤 Music & party", emojis: ["🎤","🎧","🎶","🎵","🎼","🎹","🎸","🥁","🎺","🎷","🎻","🪕","📻","🎙️","💃","🕺","🎉","🎊","🎈","🎂","🎁","🏆","🥇","🌟","⭐","✨","🔥","💯","🎬","📸"] },
    { label: "☕ Food", emojis: ["☕","🍵","🧃","🥤","🍹","🍰","🧁","🍫","🍩","🍪","🍦","🍕","🍔","🍟","🌮","🍿","🥗","🍛","🍚","🍜","🥘","🍎","🍌","🍉","🍇","🥭","🍓","🥥","🌶️","🍯"] },
    { label: "🌸 Nature", emojis: ["🌸","🌼","🌻","🌞","🌙","⭐","🌈","☁️","⚡","🌊","🌴","🍀","🦋","🐝","🐶","🐱","🦁","🐯","🐘","🦚","🦜","🐒","🐢","🐠","🌍","❄️","🌧️","☔","🔆","🌺"] }
];

// Quick reactions on a message (the server accepts only these)
const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "👏"];

const MUTE_CHOICES = [
    { minutes: 15, label: "15 min" },
    { minutes: 60, label: "1 hour" },
    { minutes: 24 * 60, label: "1 day" },
    { minutes: 0, label: "Unmute" }
];

const ROOM_ICON = { announcements: "📢", event: "🎤", lobby: "🛋️", dm: "💬" };

const EMPTY_POLL = { question: "", options: ["", ""], quiz: false, correct: null };

const timeOf = iso =>
    new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const dayOf = iso =>
    new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

const genderClass = gender =>
    gender === "male" ? "male" : gender === "female" ? "female" : "";

// Colourful initials avatar - the same colours for the same name
const AVATAR_COLOURS = [
    ["#FF8A65", "#FF5E8E"], ["#7C6CF2", "#A78BFA"], ["#34C3A0", "#5EE0B5"],
    ["#4FA8FF", "#6FD3FF"], ["#FFB547", "#FFD166"], ["#F06EB4", "#FF9BD2"],
    ["#26A69A", "#80CBC4"], ["#9575CD", "#CE93D8"], ["#EF5350", "#FF8A80"]
];

const initialsOf = name =>
    String(name || "?")
        .replace(/[^\p{L}\p{N}\s]/gu, "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(word => word[0])
        .join("")
        .toUpperCase() || "?";

const colourOf = name => {
    let hash = 0;
    for (const char of String(name || "")) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return AVATAR_COLOURS[hash % AVATAR_COLOURS.length];
};

// Host tools as coloured icons (not emojis), so they never look like
// part of a message: red bin, gold pin, blue mute
const TOOL_PATHS = {
    delete: "M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z",
    pin: "M14 2l8 8-2 2-1-1-4 4v4l-2 2-4-4-5 5-1-1 5-5-4-4 2-2h4l4-4-1-1 2-2Z",
    mute: "M3 9h4l5-4v14l-5-4H3V9Zm13.6.2L18 10.6l1.4-1.4 1.4 1.4-1.4 1.4 1.4 1.4-1.4 1.4-1.4-1.4-1.4 1.4-1.4-1.4 1.4-1.4-1.4-1.4 1.4-1.4Z"
};

function ToolIcon({ name }) {
    return (
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
            <path d={TOOL_PATHS[name]} fill="currentColor" />
        </svg>
    );
}

function Avatar({ name, host = false, online = false, size = 36 }) {
    const [from, to] = host ? ["#FFB547", "#FF7A59"] : colourOf(name);
    return (
        <span
            className="chat-avatar"
            style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${from}, ${to})` }}
            aria-hidden="true"
        >
            {host ? "⭐" : initialsOf(name)}
            {online && <span className="chat-avatar-dot" />}
        </span>
    );
}

// Room tiles: icon + colours by kind
const ROOM_TILE = {
    announcements: ["#FFB547", "#FF7A59"],
    event: ["#7C6CF2", "#B07CFF"],
    lobby: ["#34C3A0", "#4FA8FF"]
};

// "5:20 pm" today, "Mon" this week, else "12 Dec"
const whenOf = iso => {
    const date = new Date(iso);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return timeOf(iso);
    if (now - date < 6 * 86400000) return date.toLocaleDateString("en-IN", { weekday: "short" });
    return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// Same person, same day, within 5 minutes -> one group, one avatar
const sameGroup = (previous, message) =>
    Boolean(previous) &&
    !["clear", "notice"].includes(previous.kind) &&
    previous.sender_key === message.sender_key &&
    dayOf(previous.created_at) === dayOf(message.created_at) &&
    new Date(message.created_at) - new Date(previous.created_at) < 5 * 60 * 1000;

function ChatRooms({ mode = "singer", singerId }) {

    const client = useMemo(() => chatClient(mode, singerId), [mode, singerId]);

    const [rooms, setRooms] = useState([]);
    const [me, setMe] = useState(null);
    const [activeKey, setActiveKey] = useState("");
    const [messages, setMessages] = useState([]);
    const [pinned, setPinned] = useState([]);
    const [online, setOnline] = useState([]);
    const [mutedUntil, setMutedUntil] = useState(null);
    const [draft, setDraft] = useState("");

    // Fun: who's typing, "Seen", screen effects, double-tap heart
    const [typingNames, setTypingNames] = useState([]);
    const [otherReadId, setOtherReadId] = useState(0);
    const [effects, setEffects] = useState([]);
    const [heartPop, setHeartPop] = useState(null);
    const draftRef = useRef("");
    const lastTypedRef = useRef(0);
    const sentTypingRef = useRef(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [notReady, setNotReady] = useState(false);
    const [loadingRoom, setLoadingRoom] = useState(true);
    const [showEmoji, setShowEmoji] = useState(false);
    const [emojiTab, setEmojiTab] = useState(0);
    const [reactFor, setReactFor] = useState(null);
    const [showPeople, setShowPeople] = useState(false);
    // Rooms panel: slides in on phones; can shrink to icons on laptops
    const [roomsOpen, setRoomsOpen] = useState(false);
    const [roomsCollapsed, setRoomsCollapsed] = useState(() => {
        try { return localStorage.getItem("beatsChatRoomsCollapsed") === "1"; }
        catch { return false; }
    });
    const [muteFor, setMuteFor] = useState(null);

    // Part 2: photos, private chats, BUZZ!, polls
    const [photosOn, setPhotosOn] = useState(false);
    // The current event's room, when this singer hasn't signed up yet
    const [invite, setInvite] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [shaking, setShaking] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const [pollForm, setPollForm] = useState(null);
    const [votingId, setVotingId] = useState(null);
    const photoInputRef = useRef(null);
    const emojiPanelRef = useRef(null);
    const emojiToggleRef = useRef(null);

    // Esc closes any open pop-up (emoji panel, reaction picker, poll
    // form, mute menu); a tap outside closes the emoji panel
    const popupOpen = showEmoji || reactFor !== null || pollForm !== null || muteFor !== null || roomsOpen;

    useEffect(() => {

        if (!popupOpen) return undefined;

        const onKey = event => {
            if (event.key !== "Escape") return;
            setRoomsOpen(false);
            setShowEmoji(false);
            setReactFor(null);
            setPollForm(null);
            setMuteFor(null);
        };

        const onPointer = event => {
            const panel = emojiPanelRef.current;
            const toggle = emojiToggleRef.current;
            if (panel && !panel.contains(event.target) && !(toggle && toggle.contains(event.target))) {
                setShowEmoji(false);
            }
            if (!event.target.closest?.(".chat-react-wrap")) setReactFor(null);
        };

        document.addEventListener("keydown", onKey);
        document.addEventListener("pointerdown", onPointer);

        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("pointerdown", onPointer);
        };

    }, [popupOpen]);

    const lastIdRef = useRef(0);
    const sinceRef = useRef("");
    // 0 = no activity yet (checks start slow until someone chats)
    const lastActivityRef = useRef(0);
    const listRef = useRef(null);
    const stickRef = useRef(true);
    const inputRef = useRef(null);

    const activeRoom = rooms.find(room => room.key === activeKey) || null;


    // ------------------------------------------------------
    // ROOMS (and unread counts) - on open, then every minute
    // while the screen is visible
    // ------------------------------------------------------

    const applyRooms = useCallback(result => {
        // Keep a private chat that was just opened, even before its
        // first message shows up in the list
        setRooms(current => {
            const fresh = result.rooms || [];
            const kept = current.filter(room => room.kind === "dm" && !fresh.some(item => item.key === room.key));
            return [...fresh, ...kept];
        });
        setMe(result.me || null);
        setPhotosOn(Boolean(result.photos));
        setInvite(result.current_event_invite || null);
        setActiveKey(current => {
            if (current && (result.rooms || []).some(room => room.key === current)) return current;
            const firstEvent = (result.rooms || []).find(room => room.kind === "event" && !room.read_only);
            return firstEvent?.key || "lobby";
        });
    }, []);

    const failed = useCallback(requestError => {
        if (requestError.notReady) setNotReady(true);
        else setError(requestError.message || "Unable to load the chat.");
        setLoadingRoom(false);
    }, []);

    useEffect(() => {

        let alive = true;

        const load = () => {
            if (document.hidden) return;
            client.rooms()
                .then(result => { if (alive) applyRooms(result); })
                .catch(requestError => { if (alive) failed(requestError); });
        };

        load();
        const timer = setInterval(load, 60000);

        return () => {
            alive = false;
            clearInterval(timer);
        };

    }, [client, applyRooms, failed]);


    // ------------------------------------------------------
    // MESSAGES - first load, then "anything new?" checks
    // ------------------------------------------------------

    const playEffect = useCallback(kind => {
        if (!kind || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        const effect = makeEffect(kind);
        setEffects(current => [...current.slice(-2), effect]);
        setTimeout(() => setEffects(current => current.filter(item => item.id !== effect.id)), 3600);
    }, []);

    const merge = useCallback(result => {

        const incoming = result.messages || [];
        const changed = result.changed || [];

        // Confetti / hearts / flames from someone else's new message
        if (lastIdRef.current > 0) {
            const fun = incoming.find(message => !message.mine && message.kind === "text" && !message.deleted && effectFor(message.body));
            if (fun) playEffect(effectFor(fun.body));
        }

        if (Array.isArray(result.typing)) setTypingNames(result.typing);
        if (typeof result.other_read_id === "number") setOtherReadId(result.other_read_id);

        // BUZZ! from the other person (not when the chat first opens)
        if (lastIdRef.current > 0 && incoming.some(message => message.kind === "buzz" && !message.mine)) {
            setShaking(true);
            setTimeout(() => setShaking(false), 900);
            navigator.vibrate?.([200, 80, 200]);
        }

        if (result.room) {
            setBlocked(Boolean(result.room.blocked));
            // A host may have closed, reopened or renamed the room
            const fresh = result.room;
            setRooms(current => current.map(room =>
                room.key === fresh.key && (room.name !== fresh.name || room.read_only !== fresh.read_only || room.closed_by !== fresh.closed_by)
                    ? { ...room, ...fresh, unread: room.unread }
                    : room
            ));
        }

        // "Room cleared" notice: drop everything before it
        const clearedAt = Math.max(0, ...incoming.filter(message => message.kind === "clear").map(message => message.id));

        if (incoming.length > 0) {
            lastIdRef.current = Math.max(lastIdRef.current, incoming[incoming.length - 1].id);
            lastActivityRef.current = Date.now();
        }

        sinceRef.current = result.server_time || sinceRef.current;

        setMessages(current => {
            const byId = new Map(current.map(message => [message.id, message]));
            changed.forEach(message => { if (byId.has(message.id)) byId.set(message.id, message); });
            incoming.forEach(message => byId.set(message.id, message));
            return [...byId.values()]
                .filter(message => message.id >= clearedAt)
                .sort((a, b) => a.id - b.id)
                .slice(-KEEP_MESSAGES);
        });

        if (clearedAt > 0 && !result.pinned) setPinned([]);

        if (result.pinned) {
            setPinned(result.pinned);
        }
        else if (changed.length > 0) {
            setPinned(current => {
                const byId = new Map(current.map(message => [message.id, message]));
                changed.forEach(message => {
                    if (message.pinned) byId.set(message.id, message);
                    else byId.delete(message.id);
                });
                return [...byId.values()].sort((a, b) => b.id - a.id);
            });
        }

        setOnline(result.online || []);
        setMutedUntil(result.muted_until || null);

    }, [playEffect]);

    useEffect(() => {

        if (!activeKey) return undefined;

        let alive = true;
        let timer = null;

        lastIdRef.current = 0;
        sinceRef.current = "";
        stickRef.current = true;
        // Opening a room counts as activity - check quickly at first
        lastActivityRef.current = Date.now();

        const check = async () => {

            timer = null;

            if (!alive) return;

            if (document.hidden) return; // resumes on visibilitychange

            try {
                // "is typing" while keys were pressed in the last 5 s
                const typingNow = Boolean(draftRef.current.trim()) && Date.now() - lastTypedRef.current < 5000;
                const typingFlag = typingNow ? "1" : sentTypingRef.current ? "0" : "";
                sentTypingRef.current = typingNow;
                const result = await client.messages(activeKey, lastIdRef.current, sinceRef.current, typingFlag);
                if (!alive) return;
                merge(result);
                setError("");
            }
            catch (requestError) {
                if (!alive) return;
                if (requestError.notReady) setNotReady(true);
                else setError(requestError.message || "Unable to load messages.");
            }
            finally {
                if (alive) setLoadingRoom(false);
            }

            if (!alive || document.hidden) return;

            const quiet = Date.now() - lastActivityRef.current > QUIET_AFTER_MS;
            timer = setTimeout(check, quiet ? SLOW_MS : FAST_MS);

        };

        const onVisible = () => {
            if (!document.hidden && !timer && alive) check();
        };

        // A fresh room: start from scratch
        Promise.resolve().then(() => {
            if (!alive) return;
            setMessages([]);
            setPinned([]);
            setOnline([]);
            setTypingNames([]);
            setOtherReadId(0);
            setLoadingRoom(true);
            check();
        });

        document.addEventListener("visibilitychange", onVisible);

        return () => {
            alive = false;
            if (timer) clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };

    }, [activeKey, client, merge]);


    // Keep the view at the bottom unless the reader scrolled up
    useEffect(() => {
        const list = listRef.current;
        if (list && stickRef.current) list.scrollTop = list.scrollHeight;
    }, [messages]);

    const onScroll = () => {
        const list = listRef.current;
        if (!list) return;
        stickRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    };


    // ------------------------------------------------------
    // SEND
    // ------------------------------------------------------

    const muted = Boolean(mutedUntil) && new Date(mutedUntil) > new Date();
    const canPost = Boolean(activeRoom?.can_post) && !muted;

    const handleSend = async event => {

        event?.preventDefault();

        const body = draft.trim();

        if (!body || sending || !canPost) return;

        setSending(true);
        setError("");

        try {
            const result = await client.post(activeKey, body);
            setDraft("");
            draftRef.current = "";
            sentTypingRef.current = false;
            playEffect(effectFor(body));
            setShowEmoji(false);
            lastActivityRef.current = Date.now();
            stickRef.current = true;
            // Shown at once; the next check confirms it (same id)
            setMessages(current =>
                current.some(message => message.id === result.message.id)
                    ? current
                    : [...current, result.message]
            );
            inputRef.current?.focus();
        }
        catch (requestError) {
            setError(requestError.message || "Unable to send your message.");
        }
        finally {
            setSending(false);
        }

    };

    const onKeyDown = event => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            handleSend();
        }
    };

    // ------------------------------------------------------
    // REACTIONS
    // ------------------------------------------------------

    // Emoji-only text: shown big, without a bubble
    const isJumbo = message =>
        message.kind === "text" && !message.deleted && !emojiStoryOf(message.body) && emojiOnlyCount(message.body) > 0;

    // Double-tap / double-click: ❤️ (unless it's already your reaction)
    const loveIt = message => {
        if (!canReact(message)) return;
        window.getSelection?.()?.removeAllRanges();
        setHeartPop(message.id);
        setTimeout(() => setHeartPop(current => (current === message.id ? null : current)), 800);
        const already = (message.reactions || []).some(item => item.emoji === "❤️" && item.mine);
        if (!already) sendReaction(message, "❤️");
    };

    const toggleCollapsed = () => {
        setRoomsCollapsed(current => {
            try { localStorage.setItem("beatsChatRoomsCollapsed", current ? "0" : "1"); }
            catch { /* private browsing - just don't remember */ }
            return !current;
        });
    };

    // Unread in the other rooms - shown on the phone's ☰ Chats button
    const otherUnread = rooms.reduce((sum, room) => sum + (room.key !== activeKey ? room.unread || 0 : 0), 0);

    const canReact = message =>
        !message.deleted &&
        message.kind !== "clear" &&
        message.kind !== "notice" &&
        Boolean(activeRoom) &&
        (activeRoom.can_post || activeRoom.kind === "announcements");

    const sendReaction = async (message, emoji) => {
        setReactFor(null);
        try {
            const result = await client.react(message.id, emoji);
            setError("");
            merge({ messages: [], changed: [result.message], online, muted_until: mutedUntil, server_time: sinceRef.current });
        }
        catch (requestError) {
            if (requestError.status !== 429) setError(requestError.message || "Unable to save your reaction.");
        }
    };

    const addEmoji = emoji => {
        setDraft(current => (current + emoji).slice(0, MAX_MESSAGE));
        inputRef.current?.focus();
    };

    // Shown at once; the next check confirms it (same id)
    const showOwn = message => {
        lastActivityRef.current = Date.now();
        stickRef.current = true;
        setMessages(current =>
            current.some(item => item.id === message.id) ? current : [...current, message]
        );
    };


    // ------------------------------------------------------
    // PHOTOS
    // ------------------------------------------------------

    const sendPhoto = async file => {

        if (!file || uploading || !canPost) return;

        setUploading(true);
        setError("");

        try {
            const photo = await uploadChatPhoto(client, activeKey, file);
            const result = await client.postKind(activeKey, {
                kind: "image",
                ...photo,
                body: draft.trim() || undefined
            });
            setDraft("");
            showOwn(result.message);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to share the photo.");
        }
        finally {
            setUploading(false);
            if (photoInputRef.current) photoInputRef.current.value = "";
        }

    };


    // ------------------------------------------------------
    // PRIVATE CHATS, BUZZ!, BLOCK
    // ------------------------------------------------------

    const startDm = async person => {

        setShowPeople(false);
        setError("");

        try {
            const result = await client.openDm(person.key);
            setRooms(current =>
                current.some(room => room.key === result.room.key) ? current : [...current, result.room]
            );
            setActiveKey(result.room.key);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to start a private chat.");
        }

    };

    const sendBuzz = async () => {
        setError("");
        try {
            const result = await client.postKind(activeKey, { kind: "buzz" });
            showOwn(result.message);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to BUZZ!");
        }
    };

    const toggleBlock = async () => {
        const other = activeRoom?.other;
        if (!other) return;
        if (!blocked && !window.confirm(`Block ${other.name}? They won't be able to send you private messages.`)) return;
        try {
            const result = await client.block(other.key, !blocked);
            setBlocked(result.blocked);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the block.");
        }
    };


    // ------------------------------------------------------
    // POLLS & QUIZZES
    // ------------------------------------------------------

    const votePoll = async (message, option) => {
        setVotingId(message.id);
        setError("");
        try {
            const result = await client.vote(message.id, option);
            merge({ messages: [], changed: [result.message], online, muted_until: mutedUntil, server_time: sinceRef.current });
        }
        catch (requestError) {
            setError(requestError.message || "Unable to record your vote.");
        }
        finally {
            setVotingId(null);
        }
    };

    const sendPoll = async event => {
        event.preventDefault();
        setError("");
        try {
            const result = await client.postKind(activeKey, {
                kind: "poll",
                poll: {
                    question: pollForm.question,
                    options: pollForm.options,
                    quiz: pollForm.quiz,
                    correct: pollForm.correct
                }
            });
            setPollForm(null);
            showOwn(result.message);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to start the poll.");
        }
    };

    const setPollOption = (index, value) =>
        setPollForm(current => ({
            ...current,
            options: current.options.map((option, i) => (i === index ? value : option))
        }));


    // ------------------------------------------------------
    // HOST TOOLS (admins)
    // ------------------------------------------------------

    const moderate = async (message, change) => {
        if (change.deleted && !window.confirm(`Delete this message from ${message.sender_name}?`)) return;
        try {
            const result = client.isAdmin
                ? await client.moderate(message.id, change)
                : await client.remove(message.id);
            merge({ messages: [], changed: [result.message], online, muted_until: mutedUntil, server_time: sinceRef.current });
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the message.");
        }
    };

    const toggleModerator = async person => {
        const making = !person.is_moderator;
        if (!window.confirm(making
            ? `Make ${person.name} a chat moderator?\n\nThey'll be able to remove singers' messages in the rooms (not hosts' messages, not private chats).`
            : `Remove ${person.name} as a chat moderator?`)) return;
        try {
            const result = await client.setModerator(person.singer_id, making);
            setError("");
            setOnline(current => current.map(item => (item.key === person.key ? { ...item, is_moderator: making } : item)));
            window.alert(result.message);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the moderator.");
        }
    };

    const changeRoom = async change => {
        try {
            const result = await client.updateRoom(activeKey, change);
            setError("");
            setRooms(current => current.map(room => (room.key === result.room.key ? { ...room, ...result.room, unread: 0 } : room)));
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the room.");
        }
    };

    const toggleClosed = () => {
        const closing = !activeRoom.read_only;
        if (!window.confirm(closing
            ? `Close ${activeRoom.name}?\n\nEveryone can still read it, but nobody can post. You can reopen it later.`
            : `Reopen ${activeRoom.name} so singers can post again?`)) return;
        changeRoom({ closed: closing });
    };

    const renameRoom = () => {
        const name = window.prompt(`New name for this room (leave empty to use the event name "${activeRoom.event_name}"):`, activeRoom.name);
        if (name === null) return;
        changeRoom({ name: name.trim() });
    };

    const clearActiveRoom = async () => {
        if (!activeRoom) return;
        if (!window.confirm(`Clear ALL messages in ${activeRoom.name}?\n\nThis deletes them (and their photos) for everyone and can't be undone.`)) return;
        try {
            const result = await client.clear(activeKey);
            setError("");
            merge({ messages: [result.notice], changed: [], online, muted_until: mutedUntil, server_time: sinceRef.current });
            window.alert(result.message);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to clear the room.");
        }
    };

    const mute = async (person, minutes) => {
        setMuteFor(null);
        try {
            const result = await client.mute(activeKey, person.singer_id, minutes);
            setError("");
            window.alert(`${person.name}: ${result.message}`);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to mute.");
        }
    };


    // ------------------------------------------------------
    // POLL / QUIZ - in a message, and the host's form
    // ------------------------------------------------------

    const renderPoll = message => {

        const poll = message.poll;
        const voted = poll.my_vote !== null && poll.my_vote !== undefined;
        const showResults = Array.isArray(poll.counts);
        const canVote = !poll.closed && !(poll.quiz && voted) && activeRoom?.kind !== "dm";

        return (
            <div className="chat-poll">
                <p className="chat-poll-question">
                    {poll.quiz ? "🎯 Quiz" : "📊 Poll"}: <b>{poll.question}</b>
                </p>
                <ul>
                    {poll.options.map((option, index) => {
                        const count = showResults ? poll.counts[index] || 0 : 0;
                        const percent = showResults && poll.total ? Math.round((count / poll.total) * 100) : 0;
                        const isCorrect = poll.correct === index;
                        const isMine = poll.my_vote === index;
                        return (
                            <li key={index}>
                                <button
                                    type="button"
                                    className={[
                                        "chat-poll-option",
                                        isMine ? "mine" : "",
                                        poll.quiz && poll.correct !== null && isCorrect ? "correct" : "",
                                        poll.quiz && isMine && poll.correct !== null && !isCorrect ? "wrong" : ""
                                    ].filter(Boolean).join(" ")}
                                    onClick={() => votePoll(message, index)}
                                    disabled={!canVote || votingId === message.id}
                                    aria-pressed={isMine}
                                >
                                    {showResults && <span className="chat-poll-bar" style={{ width: `${percent}%` }} aria-hidden="true" />}
                                    <span className="chat-poll-label">
                                        {poll.quiz && poll.correct !== null && isCorrect ? "✅ " : ""}
                                        {poll.quiz && isMine && poll.correct !== null && !isCorrect ? "❌ " : ""}
                                        {option}
                                    </span>
                                    {showResults && <span className="chat-poll-count">{percent}% ({count})</span>}
                                </button>
                            </li>
                        );
                    })}
                </ul>
                <p className="chat-poll-foot">
                    {poll.total} {poll.total === 1 ? "vote" : "votes"}
                    {poll.closed ? " · closed" : ""}
                    {poll.quiz && poll.right === true ? " · 🎉 You got it right!" : ""}
                    {poll.quiz && poll.right === false ? " · Better luck next time!" : ""}
                    {!voted && !poll.closed && !showResults ? " · tap an answer" : ""}
                    {client.isAdmin && !poll.closed && (
                        <button type="button" onClick={() => moderate(message, { closed: true })}>Close {poll.quiz ? "quiz" : "poll"}</button>
                    )}
                </p>
            </div>
        );

    };

    const renderPollForm = () => (
        <div className="chat-poll-form" role="dialog" aria-label="Start a poll or quiz">
            <div className="chat-poll-form-kind">
                <label><input type="radio" checked={!pollForm.quiz} onChange={() => setPollForm(current => ({ ...current, quiz: false, correct: null }))} /> 📊 Poll</label>
                <label><input type="radio" checked={pollForm.quiz} onChange={() => setPollForm(current => ({ ...current, quiz: true }))} /> 🎯 Quiz (with a right answer)</label>
            </div>
            <input
                type="text"
                maxLength={200}
                placeholder={pollForm.quiz ? "e.g. Which movie is \"Munbe Vaa\" from?" : "e.g. Which song should open the show?"}
                value={pollForm.question}
                onChange={event => setPollForm(current => ({ ...current, question: event.target.value }))}
                aria-label="Question"
            />
            {pollForm.options.map((option, index) => (
                <div key={index} className="chat-poll-form-option">
                    {pollForm.quiz && (
                        <input
                            type="radio"
                            name="chat-poll-correct"
                            checked={pollForm.correct === index}
                            onChange={() => setPollForm(current => ({ ...current, correct: index }))}
                            aria-label={`Option ${index + 1} is the right answer`}
                            title="The right answer"
                        />
                    )}
                    <input
                        type="text"
                        maxLength={80}
                        placeholder={`Option ${index + 1}`}
                        value={option}
                        onChange={event => setPollOption(index, event.target.value)}
                        aria-label={`Option ${index + 1}`}
                    />
                    {pollForm.options.length > 2 && (
                        <button
                            type="button"
                            aria-label={`Remove option ${index + 1}`}
                            onClick={() => setPollForm(current => ({
                                ...current,
                                options: current.options.filter((_, i) => i !== index),
                                correct: current.correct === index ? null : current.correct > index ? current.correct - 1 : current.correct
                            }))}
                        >
                            ✕
                        </button>
                    )}
                </div>
            ))}
            <div className="chat-poll-form-actions">
                {pollForm.options.length < 6 && (
                    <button type="button" onClick={() => setPollForm(current => ({ ...current, options: [...current.options, ""] }))}>
                        ＋ Add option
                    </button>
                )}
                <button type="button" onClick={() => setPollForm(null)}>Cancel</button>
                <button type="button" className="chat-send" onClick={sendPoll}>
                    Post {pollForm.quiz ? "quiz" : "poll"}
                </button>
            </div>
            {pollForm.quiz && <small>Tick the circle next to the right answer. Everyone sees it once they've answered.</small>}
        </div>
    );


    // ------------------------------------------------------
    // RENDER
    // ------------------------------------------------------

    if (notReady) {
        return (
            <div className="chat-shell chat-shell-message">
                {client.isAdmin
                    ? "⚠️ Chat rooms need a one-time database update - run backend/migrations/2026-12-16_chat_rooms.sql and 2026-12-16_chat_part2.sql in the Supabase SQL editor."
                    : "💬 Chat rooms are coming soon."}
            </div>
        );
    }

    return (

        <>

        {invite && !client.isAdmin && (
            <div className="chat-invite" role="note">
                <span className="chat-invite-icon" aria-hidden="true">🎤</span>
                <div>
                    <b>{invite.room_name}</b> chat room is open for this event's singers!
                    <small>Register for the event - pick your songs and send your payment - and the room appears here straight away.</small>
                </div>
                <Link to="/singer-dashboard" className="chat-invite-btn">Pick my songs</Link>
            </div>
        )}

        <div className={`chat-shell${shaking ? " is-buzzed" : ""}${roomsCollapsed ? " rooms-collapsed" : ""}`}>

            {roomsOpen && (
                <button
                    type="button"
                    className="chat-drawer-backdrop"
                    aria-label="Close the chats list"
                    onClick={() => setRoomsOpen(false)}
                />
            )}

            {/* ---------- ROOMS ---------- */}
            <nav className={`chat-rooms${roomsOpen ? " open" : ""}`} aria-label="Chat rooms">
                <h2>
                    <span className="chat-rooms-title">Chats</span>
                    <button
                        type="button"
                        className="chat-rooms-collapse"
                        onClick={toggleCollapsed}
                        aria-label={roomsCollapsed ? "Show room names" : "Shrink to icons"}
                        title={roomsCollapsed ? "Show room names" : "Shrink to icons"}
                    >
                        {roomsCollapsed ? "»" : "«"}
                    </button>
                    <button
                        type="button"
                        className="chat-rooms-close"
                        onClick={() => setRoomsOpen(false)}
                        aria-label="Close the chats list"
                    >
                        ✕
                    </button>
                </h2>
                <ul>
                    {rooms.map((room, index) => (
                        <li key={room.key} className={room.kind === "dm" && rooms[index - 1]?.kind !== "dm" ? "chat-dm-start" : undefined}>
                            <button
                                type="button"
                                className={room.key === activeKey ? "active" : ""}
                                onClick={() => { setShowPeople(false); setRoomsOpen(false); setActiveKey(room.key); }}
                                title={roomsCollapsed ? room.name : undefined}
                                aria-current={room.key === activeKey ? "true" : undefined}
                            >
                                {room.kind === "dm" ? (
                                    <Avatar name={room.name} host={room.other?.is_admin} size={40} />
                                ) : (
                                    <span
                                        className="chat-room-tile"
                                        style={{ background: `linear-gradient(135deg, ${(ROOM_TILE[room.kind] || ROOM_TILE.lobby).join(", ")})` }}
                                        aria-hidden="true"
                                    >
                                        {ROOM_ICON[room.kind] || "💬"}
                                    </span>
                                )}
                                <span className="chat-room-text">
                                    <span className="chat-room-name">
                                        {room.name}
                                        {room.read_only && room.kind === "event" && <small> · closed</small>}
                                    </span>
                                    <span className="chat-room-preview">
                                        {room.last
                                            ? <>{room.last.sender_name && <b>{room.last.sender_name}: </b>}{room.last.preview}</>
                                            : room.kind === "dm" ? "Private chat" : "No messages yet"}
                                    </span>
                                </span>
                                <span className="chat-room-meta">
                                    {room.last && <time dateTime={room.last.created_at}>{whenOf(room.last.created_at)}</time>}
                                    {room.unread > 0 && room.key !== activeKey && (
                                        <span className="chat-unread">{room.unread > 99 ? "99+" : room.unread}</span>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            </nav>

            {/* ---------- MESSAGES ---------- */}
            <section className="chat-main" aria-label={activeRoom?.name || "Messages"}>

                <header className="chat-main-header">
                    <button
                        type="button"
                        className="chat-rooms-toggle"
                        onClick={() => setRoomsOpen(true)}
                        aria-label="Show all chats"
                        aria-expanded={roomsOpen}
                    >
                        ☰ <span>Chats</span>
                        {otherUnread > 0 && <span className="chat-unread">{otherUnread > 99 ? "99+" : otherUnread}</span>}
                    </button>
                    <div>
                        <h2>
                            {activeRoom?.name || "Chat"}
                            {activeRoom?.kind === "dm" && online.some(person => person.key === activeRoom.other?.key) && (
                                <span className="chat-eye chat-emoji" title={`${activeRoom.name} has this chat open`} aria-label={`${activeRoom.name} has this chat open`}>👀</span>
                            )}
                        </h2>
                        <small>
                            <span className="chat-online-count">{online.length} online</span>{" · "}
                            {activeRoom?.kind === "announcements"
                                ? "News from the Beats Infinity team"
                                : activeRoom?.kind === "event"
                                    ? activeRoom.read_only
                                        ? `Closed${activeRoom.closed_by ? ` by ${activeRoom.closed_by}` : ""} - read-only`
                                        : "For singers registered for this event"
                                    : activeRoom?.kind === "dm"
                                        ? "Private chat - only the two of you can see it"
                                        : "Hang out with all Beats Infinity singers"}
                        </small>
                    </div>
                    {activeRoom?.kind === "dm" && !client.isAdmin && activeRoom.other && !activeRoom.other.is_admin && (
                        <button type="button" className="chat-block-btn" onClick={toggleBlock}>
                            {blocked ? "Unblock" : "🚫 Block"}
                        </button>
                    )}
                    {client.isAdmin && activeRoom?.kind === "event" && activeRoom.host_control && (
                        <>
                            <button type="button" className="chat-block-btn chat-host-btn" onClick={renameRoom} title="Rename this room">
                                ✏️ Rename
                            </button>
                            <button type="button" className="chat-block-btn chat-host-btn" onClick={toggleClosed}>
                                {activeRoom.read_only ? "🔓 Reopen room" : "🔒 Close room"}
                            </button>
                        </>
                    )}
                    {client.isAdmin && activeRoom && activeRoom.kind !== "dm" && (
                        <button type="button" className="chat-block-btn" onClick={clearActiveRoom} title="Delete every message in this room">
                            🧹 Clear room
                        </button>
                    )}
                    <button
                        type="button"
                        className="chat-people-toggle"
                        onClick={() => setShowPeople(current => !current)}
                        aria-expanded={showPeople}
                    >
                        🟢 <span className="chat-people-toggle-label">Online</span>
                    </button>
                </header>

                {pinned.length > 0 && (
                    <div className="chat-pinned">
                        {pinned.map(message => (
                            <div key={message.id}>
                                📌 <b>{message.sender_name}:</b> {message.body}
                                {client.isAdmin && (
                                    <button type="button" onClick={() => moderate(message, { pinned: false })}>Unpin</button>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                <div className="chat-list" ref={listRef} onScroll={onScroll} aria-live="polite">

                    {loadingRoom && messages.length === 0 && (
                        <div className="chat-empty">Loading…</div>
                    )}

                    {!loadingRoom && messages.length === 0 && (
                        <div className="chat-empty">
                            {activeRoom?.can_post ? "No messages yet - say hello! 👋" : "No messages yet."}
                        </div>
                    )}

                    {messages.map((message, index) => {

                        const day = dayOf(message.created_at);
                        const showDay = index === 0 || day !== dayOf(messages[index - 1].created_at);
                        const grouped = !showDay && sameGroup(messages[index - 1], message);

                        return (
                            <div key={message.id}>

                                {showDay && <div className="chat-day">{day}</div>}

                                {message.kind === "clear" || message.kind === "notice" ? (
                                    <div className="chat-day chat-cleared">{message.body}</div>
                                ) : (
                                <div className={`chat-row${message.mine ? " mine" : ""}${grouped ? " grouped" : ""}`}>
                                {grouped
                                    ? <span className="chat-avatar-space" aria-hidden="true" />
                                    : <Avatar name={message.sender_name} host={message.sender_type === "admin"} />}
                                <div
                                    className={`chat-message${message.mine ? " mine" : ""}${message.sender_type === "admin" ? " host" : ""}${message.kind === "image" ? " photo" : ""}${isJumbo(message) ? " jumbo" : ""}`}
                                    onDoubleClick={() => loveIt(message)}
                                >
                                    {heartPop === message.id && <span className="chat-heart-pop chat-emoji" aria-hidden="true">❤️</span>}
                                    <div className="chat-message-head">
                                        <span className={`chat-name ${genderClass(message.sender_gender)}`}>
                                            {message.sender_type === "admin" ? "⭐ " : ""}{message.sender_name}
                                        </span>
                                        {message.sender_type === "admin" && <span className="chat-host-tag">Host</span>}
                                        {!client.isAdmin && me?.is_moderator && !message.deleted && activeRoom?.kind !== "dm" && message.sender_type === "singer" && message.kind !== "clear" && (
                                            <span className="chat-tools">
                                                <button type="button" className="chat-tool chat-tool-delete" title="Remove this message (moderator)" aria-label="Remove this message" onClick={() => moderate(message, { deleted: true })}><ToolIcon name="delete" /></button>
                                            </span>
                                        )}
                                        {client.isAdmin && !message.deleted && activeRoom?.kind !== "dm" && (
                                            <span className="chat-tools">
                                                <button type="button" className={`chat-tool chat-tool-pin${message.pinned ? " on" : ""}`} title={message.pinned ? "Unpin" : "Pin to the top"} aria-label={message.pinned ? "Unpin" : "Pin to the top"} onClick={() => moderate(message, { pinned: !message.pinned })}><ToolIcon name="pin" /></button>
                                                <button type="button" className="chat-tool chat-tool-delete" title="Delete" aria-label="Delete this message" onClick={() => moderate(message, { deleted: true })}><ToolIcon name="delete" /></button>
                                                {message.sender_type === "singer" && message.singer_id && (
                                                    <button
                                                        type="button"
                                                        className="chat-tool chat-tool-mute"
                                                        title="Pause this singer's messages"
                                                        aria-label="Pause this singer's messages"
                                                        onClick={() => setMuteFor(current => current === `m${message.id}` ? null : `m${message.id}`)}
                                                    >
                                                        <ToolIcon name="mute" />
                                                    </button>
                                                )}
                                                {muteFor === `m${message.id}` && (
                                                    <span className="chat-mute-menu">
                                                        {MUTE_CHOICES.map(choice => (
                                                            <button
                                                                type="button"
                                                                key={choice.minutes}
                                                                onClick={() => mute({ singer_id: message.singer_id, name: message.sender_name }, choice.minutes)}
                                                            >
                                                                {choice.label}
                                                            </button>
                                                        ))}
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </div>
                                    {message.deleted ? (
                                        <p className="chat-body removed">🚫 Message removed</p>
                                    ) : message.kind === "buzz" ? (
                                        <p className="chat-body chat-buzz">🔔 BUZZ!!!</p>
                                    ) : message.kind === "image" && message.image_url ? (
                                        <>
                                            <a href={message.image_url} target="_blank" rel="noopener noreferrer" className="chat-photo">
                                                <img src={message.image_url} alt={`Photo from ${message.sender_name}`} loading="lazy" />
                                            </a>
                                            {message.body && message.body !== "📷 Photo" && <p className="chat-body">{message.body}</p>}
                                        </>
                                    ) : message.kind === "poll" && message.poll ? (
                                        renderPoll(message)
                                    ) : emojiStoryOf(message.body) ? (
                                        <EmojiStory frames={emojiStoryOf(message.body)} />
                                    ) : isJumbo(message) ? (
                                        <p className={`chat-body chat-big-emoji size-${emojiOnlyCount(message.body)} chat-emoji`}>{message.body}</p>
                                    ) : (
                                        <p className="chat-body">{message.body}</p>
                                    )}
                                    <div className="chat-message-foot">
                                    {canReact(message) && (
                                        <div className="chat-reactions">
                                            {(message.reactions || []).map(item => (
                                                <button
                                                    type="button"
                                                    key={item.emoji}
                                                    className={`chat-reaction${item.mine ? " mine" : ""}`}
                                                    title={item.names.join(", ")}
                                                    aria-label={`${item.emoji} ${item.count}${item.mine ? " - you reacted, tap to remove" : ""}`}
                                                    onClick={() => sendReaction(message, item.emoji)}
                                                >
                                                    <span className="chat-emoji">{item.emoji}</span> {item.count}
                                                </button>
                                            ))}
                                            <span className="chat-react-wrap">
                                                <button
                                                    type="button"
                                                    className="chat-react-add"
                                                    aria-label="React to this message"
                                                    aria-expanded={reactFor === message.id}
                                                    onClick={() => setReactFor(current => (current === message.id ? null : message.id))}
                                                >
                                                    <span className="chat-emoji">😊</span>+
                                                </button>
                                                {reactFor === message.id && (
                                                    <span className="chat-react-picker" role="menu">
                                                        {REACTIONS.map(emoji => (
                                                            <button type="button" role="menuitem" key={emoji} className="chat-emoji" aria-label={`React ${emoji}`} onClick={() => sendReaction(message, emoji)}>
                                                                {emoji}
                                                            </button>
                                                        ))}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                    )}
                                        <time dateTime={message.created_at}>{timeOf(message.created_at)}</time>
                                    </div>
                                </div>
                                </div>
                                )}

                            </div>
                        );

                    })}

                    {activeRoom?.kind === "dm" && messages.length > 0 && messages[messages.length - 1].mine && (
                        <div className="chat-seen">
                            {otherReadId >= messages[messages.length - 1].id ? "Seen ✓✓" : "Sent ✓"}
                        </div>
                    )}

                </div>

                {typingNames.length > 0 && (
                    <div className="chat-typing" aria-live="polite">
                        <span className="chat-typing-dots" aria-hidden="true"><i /><i /><i /></span>
                        {typingNames.length === 1
                            ? `${typingNames[0]} is typing…`
                            : typingNames.length === 2
                                ? `${typingNames[0]} and ${typingNames[1]} are typing…`
                                : "Several people are typing…"}
                    </div>
                )}

                <EffectLayer effects={effects} />

                {error && <div className="chat-error" role="alert">{error}</div>}

                {activeRoom && !activeRoom.can_post ? (
                    <div className="chat-readonly">
                        {activeRoom.kind === "announcements"
                            ? "📢 Only the Beats Infinity team posts here."
                            : `🔒 ${activeRoom.closed_by ? `${activeRoom.closed_by} closed this room` : "This room is closed"} - you can still read it.`}
                    </div>
                ) : muted ? (
                    <div className="chat-readonly">
                        🔇 A host has paused your messages in this room until {new Date(mutedUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.
                    </div>
                ) : (
                    <form className="chat-compose" onSubmit={handleSend}>

                        {pollForm && renderPollForm()}

                        {showEmoji && (
                            <div className="chat-emoji-panel" role="dialog" aria-label="Smileys" ref={emojiPanelRef}>
                                <div className="chat-emoji-tabs" role="tablist">
                                    {EMOJI_GROUPS.map((group, index) => (
                                        <button
                                            type="button"
                                            role="tab"
                                            key={group.label}
                                            className={index === emojiTab ? "active" : ""}
                                            aria-selected={index === emojiTab}
                                            title={group.label.slice(group.label.indexOf(" ") + 1)}
                                            onClick={() => setEmojiTab(index)}
                                        >
                                            {group.label.split(" ")[0]}
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        className="chat-emoji-close"
                                        onClick={() => { setShowEmoji(false); inputRef.current?.focus(); }}
                                        aria-label="Close smileys"
                                        title="Close (Esc)"
                                    >
                                        ✕
                                    </button>
                                </div>
                                {EMOJI_GROUPS[emojiTab].emojis.map(emoji => (
                                    <button type="button" key={emoji} onClick={() => addEmoji(emoji)} aria-label={`Add ${emoji}`}>
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        )}

                        <button
                            type="button"
                            className="chat-emoji-toggle"
                            ref={emojiToggleRef}
                            onClick={() => setShowEmoji(current => !current)}
                            aria-label="Smileys"
                            aria-expanded={showEmoji}
                        >
                            😊
                        </button>

                        {photosOn && (
                            <>
                                <button
                                    type="button"
                                    className="chat-emoji-toggle"
                                    onClick={() => photoInputRef.current?.click()}
                                    disabled={uploading}
                                    aria-label="Share a photo"
                                    title="Share a photo"
                                >
                                    {uploading ? "⏳" : "📷"}
                                </button>
                                <input
                                    ref={photoInputRef}
                                    type="file"
                                    accept="image/*"
                                    hidden
                                    onChange={event => sendPhoto(event.target.files?.[0])}
                                />
                            </>
                        )}

                        {activeRoom?.kind === "dm" && (
                            <button type="button" className="chat-emoji-toggle" onClick={sendBuzz} aria-label="BUZZ!" title="BUZZ! - shakes their chat">
                                🔔
                            </button>
                        )}

                        {client.isAdmin && activeRoom?.kind !== "dm" && (
                            <button
                                type="button"
                                className="chat-emoji-toggle"
                                onClick={() => setPollForm(current => (current ? null : EMPTY_POLL))}
                                aria-label="Start a poll or quiz"
                                title="Start a poll or quiz"
                                aria-expanded={Boolean(pollForm)}
                            >
                                📊
                            </button>
                        )}

                        <textarea
                            ref={inputRef}
                            rows={1}
                            maxLength={MAX_MESSAGE}
                            value={draft}
                            onChange={event => {
                                setDraft(event.target.value);
                                draftRef.current = event.target.value;
                                lastTypedRef.current = Date.now();
                                lastActivityRef.current = Date.now();
                            }}
                            onKeyDown={onKeyDown}
                            placeholder={me ? `Message as ${me.name}…` : "Type a message…"}
                            aria-label="Message"
                        />

                        <button type="submit" className="chat-send" disabled={sending || !draft.trim()}>
                            {sending ? "…" : "Send"}
                        </button>

                    </form>
                )}

            </section>

            {/* ---------- WHO'S HERE ---------- */}
            <aside className={`chat-people${showPeople ? " open" : ""}`} aria-label="Who's in the room">
                <h2>Online now <span className="chat-count">{online.length}</span></h2>
                <ul>
                    {online.map(person => (
                        <li key={person.key}>
                            <Avatar name={person.name} host={person.is_admin} online size={34} />
                            <span className={`chat-name ${genderClass(person.gender)}`}>
                                {person.name}
                            </span>
                            {person.is_admin && <span className="chat-host-tag">Host</span>}
                            {person.is_moderator && <span className="chat-host-tag chat-mod-tag" title="Chat moderator">🛡 Mod</span>}
                            {client.isAdmin && person.singer_id && (
                                <button
                                    type="button"
                                    className="chat-dm-btn"
                                    title={person.is_moderator ? `Remove ${person.name} as a moderator` : `Make ${person.name} a moderator`}
                                    aria-label={person.is_moderator ? `Remove ${person.name} as a moderator` : `Make ${person.name} a moderator`}
                                    onClick={() => toggleModerator(person)}
                                >
                                    🛡
                                </button>
                            )}
                            {person.key !== me?.key && activeRoom?.kind !== "dm" && (
                                <button
                                    type="button"
                                    className="chat-dm-btn"
                                    title={`Private chat with ${person.name}`}
                                    aria-label={`Private chat with ${person.name}`}
                                    onClick={() => startDm(person)}
                                >
                                    💬
                                </button>
                            )}
                            {client.isAdmin && person.singer_id && activeRoom?.kind !== "dm" && (
                                <span className="chat-mute">
                                    <button
                                        type="button"
                                        className="chat-tool chat-tool-mute"
                                        title="Pause this singer's messages"
                                        aria-label={`Pause ${person.name}'s messages`}
                                        onClick={() => setMuteFor(current => current === person.key ? null : person.key)}
                                    >
                                        <ToolIcon name="mute" />
                                    </button>
                                    {muteFor === person.key && (
                                        <span className="chat-mute-menu">
                                            {MUTE_CHOICES.map(choice => (
                                                <button type="button" key={choice.minutes} onClick={() => mute(person, choice.minutes)}>
                                                    {choice.label}
                                                </button>
                                            ))}
                                        </span>
                                    )}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
                {online.length === 0 && <p className="chat-empty">Nobody else right now.</p>}
            </aside>

        </div>

        </>

    );

}

export default ChatRooms;
