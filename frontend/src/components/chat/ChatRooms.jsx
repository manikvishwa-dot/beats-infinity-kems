import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { chatClient, uploadChatPhoto } from "../../services/chatService";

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

const ROOM_ICON = { announcements: "📢", event: "🎤", lobby: "🛋️", dm: "💬" };

const EMPTY_POLL = { question: "", options: ["", ""], quiz: false, correct: null };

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

    // Part 2: photos, private chats, BUZZ!, polls
    const [photosOn, setPhotosOn] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [shaking, setShaking] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const [pollForm, setPollForm] = useState(null);
    const [votingId, setVotingId] = useState(null);
    const photoInputRef = useRef(null);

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
            lastActivityRef.current = Date.now();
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

        <div className={`chat-shell${shaking ? " is-buzzed" : ""}`}>

            {/* ---------- ROOMS ---------- */}
            <nav className="chat-rooms" aria-label="Chat rooms">
                <h2>Rooms</h2>
                <ul>
                    {rooms.map((room, index) => (
                        <li key={room.key} className={room.kind === "dm" && rooms[index - 1]?.kind !== "dm" ? "chat-dm-start" : undefined}>
                            <button
                                type="button"
                                className={room.key === activeKey ? "active" : ""}
                                onClick={() => { setShowPeople(false); setActiveKey(room.key); }}
                                aria-current={room.key === activeKey ? "true" : undefined}
                            >
                                <span aria-hidden="true">{ROOM_ICON[room.kind] || "💬"}</span>
                                <span className={`chat-room-name${room.kind === "dm" ? ` chat-name ${genderClass(room.other?.gender)}` : ""}`}>
                                    {room.kind === "dm" && room.other?.is_admin ? "⭐ " : ""}{room.name}
                                </span>
                                {room.read_only && room.kind === "event" && <small>closed</small>}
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

                                {message.kind === "clear" || message.kind === "notice" ? (
                                    <div className="chat-day chat-cleared">{message.body}</div>
                                ) : (
                                <div className={`chat-message${message.mine ? " mine" : ""}${message.sender_type === "admin" ? " host" : ""}`}>
                                    <div className="chat-message-head">
                                        <span className={`chat-name ${genderClass(message.sender_gender)}`}>
                                            {message.sender_type === "admin" ? "⭐ " : ""}{message.sender_name}
                                        </span>
                                        {message.sender_type === "admin" && <span className="chat-host-tag">Host</span>}
                                        <time dateTime={message.created_at}>{timeOf(message.created_at)}</time>
                                        {!client.isAdmin && me?.is_moderator && !message.deleted && activeRoom?.kind !== "dm" && message.sender_type === "singer" && message.kind !== "clear" && (
                                            <span className="chat-tools">
                                                <button type="button" title="Remove this message (moderator)" onClick={() => moderate(message, { deleted: true })}>🗑</button>
                                            </span>
                                        )}
                                        {client.isAdmin && !message.deleted && activeRoom?.kind !== "dm" && (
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
                                    ) : (
                                        <p className="chat-body">{message.body}</p>
                                    )}
                                </div>
                                )}

                            </div>
                        );

                    })}

                </div>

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
