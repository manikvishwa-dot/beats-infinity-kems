import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { API_V1_URL } from "../../config/api";
import { getActiveEvent } from "../../services/eventService";
import { answerFor, detectLang, fallbackText, findTopic, topicById } from "./brainMatch.js";
import { CHIP_LABELS, CONTACT, STARTERS } from "./brainKnowledge.js";
import BrainAvatar from "./BrainAvatar";
import { canListen, hasVoiceFor, listen, speak, stopSpeaking, unlockSpeech } from "./brainVoice.js";

import "./MrBrain.css";

// ==========================================================
// ASK MR.BRAIN - singer help chatbot (floating, every singer page)
// ==========================================================
//
// Free: answers come from brainKnowledge.js (no AI service).
// Voice uses the phone/browser's own speech engine. Questions
// he can't answer go to the Admin portal's Mr.Brain inbox; an
// admin replies to the singer on WhatsApp.
// ==========================================================

const UI = {
    en: {
        subtitle: "Your Beats Infinity buddy",
        placeholder: "Ask me anything…",
        listening: "Listening… speak now",
        send: "Send",
        askTeam: "Yes, ask the team",
        rephrase: "I'll rephrase",
        maybe: "Did you mean:",
        name: "Your name",
        mobile: "WhatsApp number (10 digits)",
        question: "Your question",
        sendTeam: "Send to the team",
        sending: "Sending…",
        cancel: "Cancel",
        sent: (mobile) => `Done! ✅ I've passed it to the team - they'll WhatsApp you on ${mobile} soon.`,
        voiceOn: "Voice replies on",
        voiceOff: "Voice replies off",
        noTamilVoice: "This phone has no Tamil voice installed, so I'll show Tamil as text only. (Android: Settings → Text-to-speech → install Tamil.)",
        noMic: "Voice typing isn't supported in this browser - try Chrome.",
        teaser: "Hi! I'm Mr.Brain 👋 Need help with joining, songs or payment?",
        open: "Ask Mr.Brain",
        close: "Close chat",
        speakThis: "Read aloud",
        flip: "தமிழில்",
        restart: "Start over",
        tapToZoom: "Tap to enlarge"
    },
    ta: {
        subtitle: "உங்க Beats Infinity நண்பன்",
        placeholder: "எதுவானாலும் கேளுங்க…",
        listening: "கேட்டுக்கிட்டு இருக்கேன்… பேசுங்க",
        send: "அனுப்பு",
        askTeam: "சரி, டீமிடம் கேளு",
        rephrase: "வேற மாதிரி கேட்கிறேன்",
        maybe: "இதைக் கேட்கிறீங்களா:",
        name: "உங்க பெயர்",
        mobile: "WhatsApp நம்பர் (10 இலக்கம்)",
        question: "உங்க கேள்வி",
        sendTeam: "டீமுக்கு அனுப்பு",
        sending: "அனுப்புகிறேன்…",
        cancel: "வேண்டாம்",
        sent: (mobile) => `முடிஞ்சது! ✅ டீமுக்கு அனுப்பிட்டேன் - ${mobile}-க்கு சீக்கிரம் WhatsApp பண்ணுவாங்க.`,
        voiceOn: "குரல் பதில் ஆன்",
        voiceOff: "குரல் பதில் ஆஃப்",
        noTamilVoice: "இந்த போன்ல தமிழ் குரல் நிறுவப்படலை, அதனால தமிழை எழுத்தா மட்டும் காட்டுவேன். (Android: Settings → Text-to-speech → Tamil நிறுவுங்க.)",
        noMic: "இந்த browser-ல குரல் டைப்பிங் இல்லை - Chrome-ல முயற்சி பண்ணுங்க.",
        teaser: "வணக்கம்! நான் மிஸ்டர் பிரெயின் 👋 சேர்வது, பாடல், பணம் - உதவி வேணுமா?",
        open: "மிஸ்டர் பிரெயினிடம் கேளுங்க",
        close: "மூடு",
        speakThis: "சத்தமா படி",
        flip: "English",
        restart: "புதிதாக தொடங்கு",
        tapToZoom: "பெரிதாக்க தொடுங்க"
    }
};

const CHAT_KEY = "mrbChat";
const LANG_KEY = "mrbLang";
const VOICE_KEY = "brainVoice";
const TEASED_KEY = "mrbTeased";

let idSeq = 0;
const newId = () => `m${Date.now().toString(36)}${(idSeq += 1)}`;

const readJson = (storage, key, fallback) => {
    try {
        const value = storage.getItem(key);
        return value ? JSON.parse(value) : fallback;
    }
    catch {
        return fallback;
    }
};

const readSinger = () => {
    const singer = readJson(localStorage, "beatsInfinitySinger", null);
    if (!singer) return null;
    const name = singer.singer_name || singer.name || "";
    return {
        id: singer.id || singer.singer_id || null,
        name,
        firstName: name.split(" ")[0] || "",
        mobile: String(singer.mobile_number || singer.mobile || singer.phone || "").replace(/\D/g, "").slice(-10),
        gender: String(singer.gender || "").toLowerCase()
    };
};

// **bold**, *italic* and line breaks - nothing else, no HTML
const renderRich = text => String(text || "").split("\n").map((line, lineIndex) => (
    <span key={lineIndex} className="mrb-line">
        {line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean).map((part, index) => {
            if (part.startsWith("**")) return <b key={index}>{part.slice(2, -2)}</b>;
            if (part.startsWith("*") && part.length > 2) return <i key={index}>{part.slice(1, -1)}</i>;
            return <span key={index}>{part}</span>;
        })}
    </span>
));

function MrBrainWidget() {

    const location = useLocation();
    const navigate = useNavigate();

    const hidden = /^\/(admin|superadmin)(\/|$)/.test(location.pathname);

    const [open, setOpen] = useState(false);
    const [lang, setLang] = useState(() => localStorage.getItem(LANG_KEY) === "ta" ? "ta" : "en");
    const [voiceOn, setVoiceOn] = useState(() => localStorage.getItem(VOICE_KEY) === "on");
    const [messages, setMessages] = useState(() => readJson(sessionStorage, CHAT_KEY, []));
    const [typing, setTyping] = useState(false);
    const [input, setInput] = useState("");
    const [listening, setListening] = useState(false);
    // what the singer is saying, shown live while listening
    const [liveText, setLiveText] = useState("");
    // id of the message being read aloud (shows "Speaking... Stop")
    const [speakingId, setSpeakingId] = useState("");
    const [event, setEvent] = useState(null);
    const [zoom, setZoom] = useState(null);
    const [teaser, setTeaser] = useState(false);
    const [notice, setNotice] = useState("");

    const listRef = useRef(null);
    const inputRef = useRef(null);
    const stopListening = useRef(null);
    // the text box was filled by voice -> answer by voice too
    const voiceDraft = useRef(false);
    const eventLoaded = useRef(false);
    const tamilVoiceWarned = useRef(false);

    const t = UI[lang];
    const singer = useMemo(() => (open ? readSinger() : null), [open]);

    // ---------- persistence ----------

    useEffect(() => {
        try { sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-60))); }
        catch { /* storage full or blocked - chat still works */ }
    }, [messages]);

    useEffect(() => { localStorage.setItem(LANG_KEY, lang); }, [lang]);
    useEffect(() => { localStorage.setItem(VOICE_KEY, voiceOn ? "on" : "off"); }, [voiceOn]);

    // ---------- teaser bubble, once per visit ----------

    useEffect(() => {
        if (hidden || open || sessionStorage.getItem(TEASED_KEY)) return undefined;
        const timer = setTimeout(() => {
            setTeaser(true);
            sessionStorage.setItem(TEASED_KEY, "1");
        }, 6000);
        return () => clearTimeout(timer);
    }, [hidden, open]);

    useEffect(() => {
        if (!teaser) return undefined;
        const timer = setTimeout(() => setTeaser(false), 9000);
        return () => clearTimeout(timer);
    }, [teaser]);

    // ---------- live event details, loaded when first opened ----------

    useEffect(() => {
        if (!open || eventLoaded.current) return;
        eventLoaded.current = true;
        getActiveEvent()
            .then(result => setEvent(result?.event || result?.data || (result?.name ? result : null)))
            .catch(() => setEvent(null));
    }, [open]);

    // ---------- scroll to the newest message ----------

    useEffect(() => {
        const list = listRef.current;
        if (list) list.scrollTop = list.scrollHeight;
    }, [messages, typing, open]);

    const say = useCallback((text, messageLang, id = "") => {
        if (messageLang === "ta" && !hasVoiceFor("ta")) {
            if (!tamilVoiceWarned.current) {
                tamilVoiceWarned.current = true;
                setNotice(UI.ta.noTamilVoice);
            }
            return;
        }
        speak(text, messageLang, {
            onStart: () => setSpeakingId(id || "speaking"),
            onEnd: () => setSpeakingId(current => (current === (id || "speaking") ? "" : current))
        });
    }, []);

    const stopTalking = () => {
        stopSpeaking();
        setSpeakingId("");
    };

    const pushBrain = useCallback((message, { speakIt, quick } = {}) => {
        setTyping(true);
        const length = (message.text?.en || "").length;
        // Voice questions get a quick reply, like a real conversation
        const delay = quick ? 350 : Math.min(1400, 450 + length * 4);
        setTimeout(() => {
            const id = newId();
            setTyping(false);
            setMessages(current => [...current, { id, from: "bot", ...message }]);
            if (speakIt && message.text) say(message.text[message.lang], message.lang, id);
        }, delay);
    }, [say]);

    const ctx = useMemo(() => ({ event, singer }), [event, singer]);

    const replyToTopic = useCallback((topic, replyLang, { speakIt, runnerUp, quick } = {}) => {
        const next = [...(topic.next || [])];
        if (runnerUp && !next.includes(runnerUp.id)) next.unshift(runnerUp.id);
        pushBrain({
            kind: "answer",
            topic: topic.id,
            text: answerFor(topic, ctx),
            lang: replyLang,
            shots: topic.shots || [],
            go: topic.go || [],
            next: next.slice(0, 3)
        }, { speakIt, quick });
    }, [ctx, pushBrain]);

    // ---------- asking ----------

    const ask = (raw, { byVoice = false } = {}) => {
        const question = String(raw || "").trim();
        if (!question) return;

        // Tamil question -> Tamil answer, English question -> English
        const replyLang = detectLang(question);
        if (replyLang !== lang) setLang(replyLang);

        setMessages(current => [...current, { id: newId(), from: "me", text: question, voice: byVoice }]);
        setInput("");
        setLiveText("");
        setZoom(null);
        stopTalking();

        const speakIt = voiceOn || byVoice;
        const quick = byVoice;
        const { topic, runnerUp, alternatives } = findTopic(question);

        if (topic) {
            replyToTopic(topic, replyLang, { speakIt, runnerUp, quick });
            return;
        }

        pushBrain({
            kind: "fallback",
            text: fallbackText(),
            lang: replyLang,
            question,
            next: (alternatives || []).map(item => item.id).slice(0, 2)
        }, { speakIt, quick });
    };

    const askTopic = id => {
        const topic = topicById(id);
        if (!topic) return;
        const label = CHIP_LABELS[id]?.[lang] || id;
        setMessages(current => [...current, { id: newId(), from: "me", text: label }]);
        replyToTopic(topic, lang, { speakIt: voiceOn });
    };

    // ---------- escalation to the team ----------

    const openTeamForm = question => {
        const me = readSinger();
        setMessages(current => [
            ...current.map(message => (message.kind === "fallback" ? { ...message, resolved: true } : message)),
            {
                id: newId(),
                from: "bot",
                kind: "form",
                lang,
                form: { question, name: me?.name || "", mobile: me?.mobile || "", busy: false, error: "" }
            }
        ]);
    };

    const updateForm = (id, changes) => setMessages(current => current.map(message => (
        message.id === id ? { ...message, form: { ...message.form, ...changes } } : message
    )));

    const sendTeamForm = async message => {
        const { question, name, mobile } = message.form;
        const digits = String(mobile).replace(/\D/g, "").slice(-10);
        if (!name.trim() || !/^[6-9]\d{9}$/.test(digits) || question.trim().length < 3) {
            updateForm(message.id, {
                error: lang === "ta"
                    ? "பெயர், சரியான 10 இலக்க நம்பர், கேள்வி - மூன்றும் வேணும்."
                    : "Please add your name, a valid 10-digit number and your question."
            });
            return;
        }
        updateForm(message.id, { busy: true, error: "" });
        try {
            const response = await fetch(`${API_V1_URL}/brain/questions`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    question: question.trim(),
                    name: name.trim(),
                    mobile: digits,
                    language: lang,
                    page: location.pathname,
                    singer_id: readSinger()?.id || null
                })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data?.message || "Unable to send.");
            setMessages(current => current.filter(item => item.id !== message.id));
            const shown = `${digits.slice(0, 5)} ${digits.slice(5)}`;
            pushBrain({
                kind: "sent",
                text: { en: UI.en.sent(shown), ta: UI.ta.sent(shown) },
                lang
            }, { speakIt: voiceOn });
        }
        catch (error) {
            updateForm(message.id, {
                busy: false,
                error: error.message || (lang === "ta" ? "அனுப்ப முடியலை." : "Couldn't send.")
            });
        }
    };

    const cancelTeamForm = id => setMessages(current => current.filter(message => message.id !== id));

    // ---------- voice input ----------

    const toggleMic = () => {
        if (listening) {
            stopListening.current?.();
            setListening(false);
            setLiveText("");
            return;
        }
        if (!canListen()) {
            setNotice(t.noMic);
            return;
        }
        // this tap also lets iPhones speak the answer later
        unlockSpeech();
        stopTalking();
        setListening(true);
        setLiveText("");
        // Like WhatsApp voice typing: words go into the box, the singer
        // checks them and taps Send - nothing is sent automatically
        const before = input.trim();
        const join = text => [before, text].filter(Boolean).join(" ");
        stopListening.current = listen({
            lang,
            onText: text => {
                setLiveText(text);
                setInput(join(text));
            },
            onEnd: text => {
                setListening(false);
                setLiveText("");
                if (text) {
                    setInput(join(text));
                    voiceDraft.current = true;
                    setTimeout(() => inputRef.current?.focus(), 50);
                }
            }
        });
    };

    const flipMessage = id => setMessages(current => current.map(message => (
        message.id === id ? { ...message, lang: message.lang === "ta" ? "en" : "ta" } : message
    )));

    const restart = () => {
        stopSpeaking();
        setMessages([]);
        setNotice("");
        setZoom(null);
        greet();
    };

    const greet = () => {
        pushBrain({
            kind: "answer",
            topic: "greeting",
            hero: true,
            text: answerFor(topicById("greeting"), { singer: readSinger() }),
            lang,
            shots: [],
            go: [],
            next: STARTERS
        });
    };

    const openChat = () => {
        setTeaser(false);
        setOpen(true);
        if (messages.length === 0) greet();
    };

    // Stop talking / listening when closed
    const closeChat = () => {
        stopSpeaking();
        stopListening.current?.();
        setListening(false);
        setZoom(null);
        setOpen(false);
    };

    const goTo = action => {
        if (action.href) {
            window.open(action.href, "_blank", "noopener,noreferrer");
            return;
        }
        navigate(action.to);
        if (window.matchMedia("(max-width: 640px)").matches) closeChat();
    };

    if (hidden) return null;

    const lastId = messages[messages.length - 1]?.id;

    return (
        <>
            {!open && teaser && (
                <button type="button" className="mrb-teaser" onClick={openChat}>
                    {t.teaser}
                    <span
                        role="button"
                        tabIndex={0}
                        className="mrb-teaser-x"
                        aria-label={t.close}
                        onClick={event => { event.stopPropagation(); setTeaser(false); }}
                        onKeyDown={event => { if (event.key === "Enter") { event.stopPropagation(); setTeaser(false); } }}
                    >×</span>
                </button>
            )}

            {!open && (
                <button
                    type="button"
                    className="mrb-launcher"
                    onClick={openChat}
                    aria-label={t.open}
                    title={t.open}
                >
                    <BrainAvatar size={62} />
                    <span className="mrb-launcher-label">Ask Mr.Brain</span>
                </button>
            )}

            {open && (
                <section className="mrb-panel" role="dialog" aria-label="Ask Mr.Brain chat">

                    <header className="mrb-head">
                        <div className="mrb-head-avatar">
                            <BrainAvatar size={46} talking={typing} />
                            <span className="mrb-online" aria-hidden="true" />
                        </div>
                        <div className="mrb-head-text">
                            <strong>Ask Mr.Brain</strong>
                            <span>{typing ? (lang === "ta" ? "டைப் பண்றார்…" : "typing…") : t.subtitle}</span>
                        </div>

                        <div className="mrb-lang" role="group" aria-label="Language">
                            <button type="button" className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
                            <button type="button" className={lang === "ta" ? "on" : ""} onClick={() => setLang("ta")}>தமிழ்</button>
                        </div>

                        <button
                            type="button"
                            className={`mrb-icon-btn${voiceOn ? " on" : ""}`}
                            onClick={() => { if (voiceOn) stopTalking(); else unlockSpeech(); setVoiceOn(!voiceOn); }}
                            aria-pressed={voiceOn}
                            title={voiceOn ? t.voiceOn : t.voiceOff}
                            aria-label={voiceOn ? t.voiceOn : t.voiceOff}
                        >
                            {voiceOn ? "🔊" : "🔇"}
                        </button>
                        <button type="button" className="mrb-icon-btn" onClick={restart} title={t.restart} aria-label={t.restart}>↺</button>
                        <button type="button" className="mrb-icon-btn" onClick={closeChat} title={t.close} aria-label={t.close}>✕</button>
                    </header>

                    <div className="mrb-messages" ref={listRef} aria-live="polite">

                        {messages.map(message => {

                            if (message.from === "me") {
                                return (
                                    <div key={message.id} className="mrb-msg me">
                                        <div className={`mrb-bubble${message.voice ? " is-voice" : ""}`}>
                                            {message.voice && <span className="mrb-voice-tag" aria-label="Voice question">🎤</span>}
                                            {message.text}
                                        </div>
                                    </div>
                                );
                            }

                            const ml = message.lang || lang;
                            const mt = UI[ml];

                            if (message.kind === "form") {
                                const form = message.form;
                                return (
                                    <div key={message.id} className="mrb-msg bot">
                                        <div className="mrb-bubble mrb-form">
                                            <label>
                                                {mt.question}
                                                <textarea
                                                    rows={2}
                                                    value={form.question}
                                                    onChange={event => updateForm(message.id, { question: event.target.value })}
                                                />
                                            </label>
                                            <label>
                                                {mt.name}
                                                <input value={form.name} onChange={event => updateForm(message.id, { name: event.target.value })} />
                                            </label>
                                            <label>
                                                {mt.mobile}
                                                <input
                                                    inputMode="numeric"
                                                    maxLength={14}
                                                    value={form.mobile}
                                                    onChange={event => updateForm(message.id, { mobile: event.target.value })}
                                                />
                                            </label>
                                            {form.error && <p className="mrb-form-error">{form.error}</p>}
                                            <div className="mrb-form-btns">
                                                <button type="button" className="ghost" onClick={() => cancelTeamForm(message.id)} disabled={form.busy}>{mt.cancel}</button>
                                                <button type="button" className="primary" onClick={() => sendTeamForm(message)} disabled={form.busy}>
                                                    {form.busy ? mt.sending : mt.sendTeam}
                                                </button>
                                            </div>
                                            <p className="mrb-form-alt">
                                                {ml === "ta" ? "அல்லது நேரடியா: " : "Or directly: "}
                                                <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer">WhatsApp {CONTACT.whatsapp}</a>
                                            </p>
                                        </div>
                                    </div>
                                );
                            }

                            const text = message.text?.[ml] || "";

                            return (
                                <div key={message.id} className="mrb-msg bot">
                                    <div className="mrb-msg-avatar"><BrainAvatar size={28} /></div>
                                    <div className="mrb-msg-body">
                                        {message.hero && (
                                            <div className="mrb-hero"><BrainAvatar full size={170} /></div>
                                        )}
                                        <div className="mrb-bubble">{renderRich(text)}</div>

                                        {message.shots?.length > 0 && (
                                            <div className="mrb-shots">
                                                {message.shots.map(shot => (
                                                    <figure key={shot.src} className="mrb-shot" onClick={() => setZoom({ src: shot.src, caption: shot[ml] })}>
                                                        <img
                                                            src={shot.src}
                                                            alt={shot[ml]}
                                                            loading="lazy"
                                                            onError={event => { event.currentTarget.closest("figure").style.display = "none"; }}
                                                        />
                                                        <figcaption>{shot[ml]}</figcaption>
                                                    </figure>
                                                ))}
                                            </div>
                                        )}

                                        {message.kind === "fallback" && !message.resolved && (
                                            <div className="mrb-actions">
                                                <button type="button" className="primary" onClick={() => openTeamForm(message.question)}>{mt.askTeam}</button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setMessages(current => current.map(item => (item.id === message.id ? { ...item, resolved: true } : item)));
                                                        inputRef.current?.focus();
                                                    }}
                                                >{mt.rephrase}</button>
                                            </div>
                                        )}

                                        {message.go?.length > 0 && (
                                            <div className="mrb-actions">
                                                {message.go.map(action => (
                                                    <button type="button" key={action.to || action.href} className="go" onClick={() => goTo(action)}>
                                                        {action[ml]} →
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        <div className="mrb-msg-tools">
                                            <button type="button" onClick={() => { unlockSpeech(); say(text, ml, message.id); }} title={mt.speakThis} aria-label={mt.speakThis}>🔊</button>
                                            {message.text?.en && message.text?.ta && (
                                                <button type="button" onClick={() => flipMessage(message.id)}>{mt.flip}</button>
                                            )}
                                        </div>

                                        {message.id === lastId && message.next?.length > 0 && (
                                            <div className="mrb-chips">
                                                {message.kind === "fallback" && <span className="mrb-chips-label">{mt.maybe}</span>}
                                                {message.next.map(id => (
                                                    <button type="button" key={id} onClick={() => askTopic(id)}>
                                                        {CHIP_LABELS[id]?.[lang] || id}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {typing && (
                            <div className="mrb-msg bot">
                                <div className="mrb-msg-avatar"><BrainAvatar size={28} talking /></div>
                                <div className="mrb-bubble mrb-typing" aria-label="Mr.Brain is typing"><span /><span /><span /></div>
                            </div>
                        )}
                    </div>

                    {notice && (
                        <div className="mrb-notice">
                            {notice}
                            <button type="button" onClick={() => setNotice("")} aria-label={t.close}>×</button>
                        </div>
                    )}

                    {speakingId && !listening && (
                        <div className="mrb-speaking" role="status">
                            <span className="mrb-bars" aria-hidden="true"><i /><i /><i /><i /></span>
                            {lang === "ta" ? "மிஸ்டர் பிரெயின் பேசுகிறார்…" : "Mr.Brain is speaking…"}
                            <button type="button" onClick={stopTalking}>■ {lang === "ta" ? "நிறுத்து" : "Stop"}</button>
                        </div>
                    )}

                    {listening && (
                        <div className="mrb-listening" role="status">
                            <button type="button" className="mrb-mic-big live" onClick={toggleMic} aria-label={lang === "ta" ? "நிறுத்து" : "Stop listening"}>
                                <span className="mrb-mic-icon" aria-hidden="true">🎤</span>
                            </button>
                            <div className="mrb-listening-text">
                                <strong>{t.listening}</strong>
                                {liveText && <em className="mrb-live-words">“{liveText}”</em>}
                                <span>
                                    {lang === "ta"
                                        ? "தமிழில் கேட்கிறேன் · English-ல பேச மேலே EN அழுத்துங்க"
                                        : "Listening in English · to speak Tamil, tap தமிழ் above"}
                                </span>
                            </div>
                            <button type="button" className="mrb-listening-stop" onClick={toggleMic}>{lang === "ta" ? "முடிந்தது" : "Done"}</button>
                        </div>
                    )}

                    <form
                        className="mrb-input"
                        hidden={listening}
                        onSubmit={event => {
                            event.preventDefault();
                            const byVoice = voiceDraft.current;
                            voiceDraft.current = false;
                            ask(input, { byVoice });
                        }}
                    >
                        <button
                            type="button"
                            className="mrb-mic-big"
                            onClick={toggleMic}
                            aria-label={lang === "ta" ? "பேசி கேளுங்க" : "Ask by voice"}
                            title={lang === "ta" ? "பேசி கேளுங்க" : "Tap and ask by voice"}
                        >
                            <span className="mrb-mic-icon" aria-hidden="true">🎤</span>
                        </button>
                        <input
                            ref={inputRef}
                            value={input}
                            onChange={event => {
                                setInput(event.target.value);
                                if (!event.target.value) voiceDraft.current = false;
                            }}
                            placeholder={t.placeholder}
                            aria-label={t.placeholder}
                            maxLength={500}
                        />
                        <button type="submit" className="mrb-send" disabled={!input.trim()} aria-label={t.send}>➤</button>
                    </form>

                    {zoom && (
                        <div className="mrb-zoom" onClick={() => setZoom(null)} role="dialog" aria-label={zoom.caption}>
                            <img src={zoom.src} alt={zoom.caption} />
                            <p>{zoom.caption}</p>
                        </div>
                    )}
                </section>
            )}
        </>
    );
}

export default MrBrainWidget;
