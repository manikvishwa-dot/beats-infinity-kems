import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { chatClient } from "../../services/chatService";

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

const EMOJIS = [
    "😀", "😂", "🤣", "😊", "😍", "🥰", "😎", "🤩", "😇", "🙂",
    "😉", "😋", "🤔", "😅", "😢", "😭", "😮", "😴", "🥳", "🤗",
    "🙏", "👏", "🙌", "👍", "👌", "✌️", "💪", "🤝", "👋", "🫶",
    "❤️", "💖", "💯", "✨", "🔥", "🌟", "🎉", "🎊", "🎂", "🌸",
    "🎤", "🎶", "🎵", "🎼", "🎧", "🎹", "🎸", "🥁", "🎺", "🎻"
];

const MUTE_CHOICES = [
    { minutes: 15, label: "15 min" },
    { minutes: 60, label: "1 hour" },
    { minutes: 24 * 60, label: "1 day" },
    { minutes: 0, label: "Unmute" }
];

const ROOM_ICON = { announcements: "📢", event: "🎤", lobby: "🛋️" };

const timeOf = iso =>
    new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const dayOf = iso =>
    new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

const genderClass = gender =>
    gender === "male" ? "male" : gender === "female" ? "female" : "";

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
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [notReady, setNotReady] = useState(false);
    const [loadingRoom, setLoadingRoom] = useState(true);
    const [showEmoji, setShowEmoji] = useState(false);
    const [showPeople, setShowPeople] = useState(false);
    const [muteFor, setMuteFor] = useState(null);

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
        setRooms(result.rooms || []);
        setMe(result.me || null);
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

    const merge = useCallback(result => {

        const incoming = result.messages || [];
        const changed = result.changed || [];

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
                .sort((a, b) => a.id - b.id)
                .slice(-KEEP_MESSAGES);
        });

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

    }, []);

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
                const result = await client.messages(activeKey, lastIdRef.current, sinceRef.current);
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

    const addEmoji = emoji => {
        setDraft(current => (current + emoji).slice(0, MAX_MESSAGE));
        inputRef.current?.focus();
    };


    // ------------------------------------------------------
    // HOST TOOLS (admins)
    // ------------------------------------------------------

    const moderate = async (message, change) => {
        if (change.deleted && !window.confirm(`Delete this message from ${message.sender_name}?`)) return;
        try {
            const result = await client.moderate(message.id, change);
            merge({ messages: [], changed: [result.message], online, muted_until: mutedUntil, server_time: sinceRef.current });
        }
        catch (requestError) {
            setError(requestError.message || "Unable to update the message.");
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
    // RENDER
    // ------------------------------------------------------

    if (notReady) {
        return (
            <div className="chat-shell chat-shell-message">
                {client.isAdmin
                    ? "⚠️ Chat rooms need a one-time database update - run backend/migrations/2026-12-16_chat_rooms.sql in the Supabase SQL editor."
                    : "💬 Chat rooms are coming soon."}
            </div>
        );
    }

    return (

        <div className="chat-shell">

            {/* ---------- ROOMS ---------- */}
            <nav className="chat-rooms" aria-label="Chat rooms">
                <h2>Rooms</h2>
                <ul>
                    {rooms.map(room => (
                        <li key={room.key}>
                            <button
                                type="button"
                                className={room.key === activeKey ? "active" : ""}
                                onClick={() => { setShowPeople(false); setActiveKey(room.key); }}
                                aria-current={room.key === activeKey ? "true" : undefined}
                            >
                                <span aria-hidden="true">{ROOM_ICON[room.kind] || "💬"}</span>
                                <span className="chat-room-name">{room.name}</span>
                                {room.read_only && room.kind === "event" && <small>ended</small>}
                                {room.unread > 0 && room.key !== activeKey && (
                                    <span className="chat-unread">{room.unread > 99 ? "99+" : room.unread}</span>
                                )}
                            </button>
                        </li>
                    ))}
                </ul>
            </nav>

            {/* ---------- MESSAGES ---------- */}
            <section className="chat-main" aria-label={activeRoom?.name || "Messages"}>

                <header className="chat-main-header">
                    <div>
                        <h2>{ROOM_ICON[activeRoom?.kind] || "💬"} {activeRoom?.name || "Chat"}</h2>
                        <small>
                            {activeRoom?.kind === "announcements"
                                ? "News from the Beats Infinity team"
                                : activeRoom?.kind === "event"
                                    ? activeRoom.read_only
                                        ? "This event is over - the room is read-only"
                                        : "For singers registered for this event"
                                    : "Hang out with all Beats Infinity singers"}
                        </small>
                    </div>
                    <button
                        type="button"
                        className="chat-people-toggle"
                        onClick={() => setShowPeople(current => !current)}
                        aria-expanded={showPeople}
                    >
                        🟢 {online.length} here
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

                        return (
                            <div key={message.id}>

                                {showDay && <div className="chat-day">{day}</div>}

                                <div className={`chat-message${message.mine ? " mine" : ""}${message.sender_type === "admin" ? " host" : ""}`}>
                                    <div className="chat-message-head">
                                        <span className={`chat-name ${genderClass(message.sender_gender)}`}>
                                            {message.sender_type === "admin" ? "⭐ " : ""}{message.sender_name}
                                        </span>
                                        {message.sender_type === "admin" && <span className="chat-host-tag">Host</span>}
                                        <time dateTime={message.created_at}>{timeOf(message.created_at)}</time>
                                        {client.isAdmin && !message.deleted && (
                                            <span className="chat-tools">
                                                <button type="button" title={message.pinned ? "Unpin" : "Pin to the top"} onClick={() => moderate(message, { pinned: !message.pinned })}>📌</button>
                                                <button type="button" title="Delete" onClick={() => moderate(message, { deleted: true })}>🗑</button>
                                                {message.sender_type === "singer" && message.singer_id && (
                                                    <button
                                                        type="button"
                                                        title="Pause this singer's messages"
                                                        onClick={() => setMuteFor(current => current === `m${message.id}` ? null : `m${message.id}`)}
                                                    >
                                                        🔇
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
                                        <p className="chat-body removed">🚫 Message removed by a host</p>
                                    ) : (
                                        <p className="chat-body">{message.body}</p>
                                    )}
                                </div>

                            </div>
                        );

                    })}

                </div>

                {error && <div className="chat-error" role="alert">{error}</div>}

                {activeRoom && !activeRoom.can_post ? (
                    <div className="chat-readonly">
                        {activeRoom.kind === "announcements"
                            ? "📢 Only the Beats Infinity team posts here."
                            : "🔒 This event is over - the room is read-only."}
                    </div>
                ) : muted ? (
                    <div className="chat-readonly">
                        🔇 A host has paused your messages in this room until {new Date(mutedUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.
                    </div>
                ) : (
                    <form className="chat-compose" onSubmit={handleSend}>

                        {showEmoji && (
                            <div className="chat-emoji-panel" role="dialog" aria-label="Smileys">
                                {EMOJIS.map(emoji => (
                                    <button type="button" key={emoji} onClick={() => addEmoji(emoji)} aria-label={`Add ${emoji}`}>
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        )}

                        <button
                            type="button"
                            className="chat-emoji-toggle"
                            onClick={() => setShowEmoji(current => !current)}
                            aria-label="Smileys"
                            aria-expanded={showEmoji}
                        >
                            😊
                        </button>

                        <textarea
                            ref={inputRef}
                            rows={1}
                            maxLength={MAX_MESSAGE}
                            value={draft}
                            onChange={event => setDraft(event.target.value)}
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
                <h2>In this room ({online.length})</h2>
                <ul>
                    {online.map(person => (
                        <li key={person.key}>
                            <span className="chat-online-dot" aria-hidden="true" />
                            <span className={`chat-name ${genderClass(person.gender)}`}>
                                {person.is_admin ? "⭐ " : ""}{person.name}
                            </span>
                            {person.is_admin && <span className="chat-host-tag">Host</span>}
                            {client.isAdmin && person.singer_id && (
                                <span className="chat-mute">
                                    <button
                                        type="button"
                                        title="Pause this singer's messages"
                                        onClick={() => setMuteFor(current => current === person.key ? null : person.key)}
                                    >
                                        🔇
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

    );

}

export default ChatRooms;
