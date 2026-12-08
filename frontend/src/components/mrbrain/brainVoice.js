// ==========================================================
// ASK MR.BRAIN - VOICE (free: the browser's own speech engine)
// ==========================================================
//
// Speaking: speechSynthesis - every modern browser. Tamil needs
//   a Tamil voice on the device (most Android phones have one;
//   on others Mr.Brain shows Tamil as text only).
// Listening: SpeechRecognition - Chrome / Android / Edge /
//   iPhone Safari; en-IN or ta-IN.
// ==========================================================

import RECORDED from "./brainAudio.js";

const synth = typeof window !== "undefined" ? window.speechSynthesis : null;

const LANG_CODE = { en: "en-IN", ta: "ta-IN" };

// Crisp and clear first. Phones ship joke / old voices too (iPhone
// "Grandpa", "Eddy", "Bubbles"..., Windows "Microsoft Ravi") - those
// sound shaky, like an old man, so they are never picked.
const JOKE_OR_OLD = /grandpa|grandma|eddy|flo\b|reed|rocko|sandy|shelley|albert|bad news|good news|bahh|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|princess|deranged|hysterical|pipe organ|espeak|eloquence|compact|microsoft (ravi|heera|hemant|kalpana|valluvar)\b(?!.*(online|natural))/i;
// Known crisp voices, best first
const CRISP = [
    /online \(natural\).*india|neerja|prabhat|aarav|ananya|kavya|kunal|rehaan|aashi|pallavi online|valluvar online/i, // Edge / Windows natural
    /google.*(india|हिन्दी)|en-in-x|ta-in-x|tamil india/i,                                                             // Google (Android / Chrome)
    /rishi|veena|isha|natural|neural|premium|enhanced|siri/i,                                                       // iPhone / Mac good voices
    /google/i
];

const voiceScore = (voice, lang) => {
    const name = voice.name || "";
    if (JOKE_OR_OLD.test(name)) return -100;
    let score = 0;
    const tier = CRISP.findIndex(pattern => pattern.test(name));
    if (tier >= 0) score += 20 - tier * 4;
    if (voice.localService === false) score += 2;
    if (lang === "en" && /en-in/i.test(String(voice.lang).replace("_", "-"))) score += 5;
    return score;
};

const voicesFor = lang => {
    if (!synth) return [];
    const prefix = lang === "ta" ? "ta" : "en";
    return synth.getVoices().filter(voice => String(voice.lang || "").toLowerCase().replace("_", "-").startsWith(prefix));
};

// Voices load late in Chrome - ask once early
if (synth) {
    synth.getVoices();
    if (typeof synth.addEventListener === "function") {
        synth.addEventListener("voiceschanged", () => synth.getVoices());
    }
}

export const hasVoiceFor = lang => {
    if (lang === "ta" && RECORDED.ta?.length) return true;
    if (!synth) return Boolean(RECORDED[lang]?.length);
    if (lang !== "ta") return true;
    return voicesFor("ta").length > 0;
};

// Good voices for a language, best first (joke / old ones left out
// unless nothing else exists)
export const voiceList = lang => {
    const all = voicesFor(lang);
    const sorted = [...all].sort((x, y) => voiceScore(y, lang) - voiceScore(x, lang));
    const good = sorted.filter(voice => voiceScore(voice, lang) > -100);
    return good.length > 0 ? good : sorted;
};

const VOICE_KEY = lang => `mrbVoiceName_${lang}`;

const pickVoice = lang => {
    const list = voiceList(lang);
    if (list.length === 0) return null;
    let saved = "";
    try { saved = localStorage.getItem(VOICE_KEY(lang)) || ""; } catch { /* private mode */ }
    return list.find(voice => voice.name === saved) || list[0];
};

// Short, friendly voice name for the "Change voice" button
export const currentVoiceName = lang => {
    const voice = pickVoice(lang);
    if (!voice) return "";
    return voice.name.replace(/^(Microsoft|Google)\s+/i, "").replace(/\s*[-(].*$/, "").trim() || voice.name;
};

// Switch to the next good voice and remember it
export const nextVoice = lang => {
    const list = voiceList(lang);
    if (list.length < 2) return currentVoiceName(lang);
    const current = pickVoice(lang);
    const next = list[(list.indexOf(current) + 1) % list.length];
    try { localStorage.setItem(VOICE_KEY(lang), next.name); } catch { /* private mode */ }
    return currentVoiceName(lang);
};

export const voiceCount = lang => voiceList(lang).length;

// Read like a person: no markdown, no emoji, "1️⃣" -> "1,"
const clean = text => String(text || "")
    .replace(/(\d)️?⃣/g, "$1, ")
    .replace(/\*\*|\*/g, "")
    .replace(/[→•]/g, " ")
    .replace(/\p{Extended_Pictographic}|️/gu, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

// Tamil voices stumble on English letters ("Login page-ல"), so the
// spoken copy writes English words the way Tamil speakers say them.
// The text on screen is not changed.
const TA_SAY = {
    about: "அபவுட்",
    add: "ஆட்",
    admin: "அட்மின்",
    already: "ஆல்ரெடி",
    android: "ஆண்ட்ராய்டு",
    announce: "அனவுன்ஸ்",
    app: "ஆப்",
    approval: "அப்ரூவல்",
    as: "ஆஸ்",
    available: "அவைலபிள்",
    awaiting: "அவெயிட்டிங்",
    beats: "பீட்ஸ்",
    bike: "பைக்",
    by: "பை",
    call: "கால்",
    car: "கார்",
    cash: "கேஷ்",
    chance: "சான்ஸ்",
    check: "செக்",
    choice: "சாய்ஸ்",
    chrome: "க்ரோம்",
    community: "கம்யூனிட்டி",
    confirm: "கன்ஃபர்ம்",
    contact: "கான்டாக்ட்",
    dashboard: "டேஷ்போர்டு",
    decent: "டீசன்ட்",
    details: "டீடெயில்ஸ்",
    different: "டிஃபரண்ட்",
    digit: "டிஜிட்",
    dress: "டிரஸ்",
    duet: "டூயட்",
    duets: "டூயட்ஸ்",
    easy: "ஈஸி",
    email: "ஈமெயில்",
    event: "ஈவென்ட்",
    events: "ஈவென்ட்ஸ்",
    exists: "எக்ஸிஸ்ட்ஸ்",
    expire: "எக்ஸ்பையர்",
    extra: "எக்ஸ்ட்ரா",
    face: "ஃபேஸ்",
    fee: "ஃபீ",
    female: "ஃபீமேல்",
    fill: "ஃபில்",
    fingerprint: "ஃபிங்கர்பிரிண்ட்",
    fix: "ஃபிக்ஸ்",
    for: "ஃபார்",
    forgot: "ஃபர்காட்",
    friend: "ஃப்ரெண்ட்",
    full: "ஃபுல்",
    gallery: "கேலரி",
    gender: "ஜெண்டர்",
    gpay: "ஜீபே",
    google: "கூகுள்",
    guess: "கெஸ்",
    happy: "ஹேப்பி",
    have: "ஹேவ்",
    help: "ஹெல்ப்",
    helper: "ஹெல்ப்பர்",
    home: "ஹோம்",
    i: "ஐ",
    id: "ஐடி",
    in: "இன்",
    infinity: "இன்ஃபினிட்டி",
    instagram: "இன்ஸ்டாகிராம்",
    install: "இன்ஸ்டால்",
    iphone: "ஐஃபோன்",
    january: "ஜனவரி",
    join: "ஜாயின்",
    karaoke: "கரோக்கி",
    list: "லிஸ்ட்",
    live: "லைவ்",
    lock: "லாக்",
    login: "லாகின்",
    made: "மேட்",
    male: "மேல்",
    match: "மேட்ச்",
    message: "மெசேஜ்",
    mobile: "மொபைல்",
    my: "மை",
    number: "நம்பர்",
    ok: "ஓகே",
    on: "ஆன்",
    online: "ஆன்லைன்",
    open: "ஓப்பன்",
    optional: "ஆப்ஷனல்",
    otp: "ஓடிபி",
    page: "பேஜ்",
    paid: "பெய்டு",
    pairing: "பேரிங்",
    pant: "பேண்ட்",
    parking: "பார்க்கிங்",
    partner: "பார்ட்னர்",
    payment: "பேமெண்ட்",
    paytm: "பேடிஎம்",
    pending: "பெண்டிங்",
    phone: "ஃபோன்",
    phonepe: "ஃபோன்பே",
    photos: "ஃபோட்டோஸ்",
    pin: "பின்",
    play: "ப்ளே",
    preferred: "ப்ரிஃபர்டு",
    proceed: "ப்ரொசீட்",
    qr: "க்யூஆர்",
    quick: "க்விக்",
    ready: "ரெடி",
    refund: "ரீஃபண்ட்",
    register: "ரெஜிஸ்டர்",
    registration: "ரெஜிஸ்ட்ரேஷன்",
    road: "ரோடு",
    safari: "சஃபாரி",
    scan: "ஸ்கேன்",
    screen: "ஸ்க்ரீன்",
    seat: "சீட்",
    seats: "சீட்ஸ்",
    select: "செலக்ட்",
    selected: "செலக்டட்",
    set: "செட்",
    share: "ஷேர்",
    shorts: "ஷார்ட்ஸ்",
    similar: "சிமிலர்",
    singer: "சிங்கர்",
    singers: "சிங்கர்ஸ்",
    singing: "சிங்கிங்",
    site: "சைட்",
    solo: "சோலோ",
    solos: "சோலோஸ்",
    song: "சாங்",
    songs: "சாங்ஸ்",
    spelling: "ஸ்பெல்லிங்",
    stage: "ஸ்டேஜ்",
    star: "ஸ்டார்",
    status: "ஸ்டேட்டஸ்",
    store: "ஸ்டோர்",
    sure: "ஷ்யூர்",
    team: "டீம்",
    tension: "டென்ஷன்",
    the: "தி",
    this: "திஸ்",
    tip: "டிப்",
    to: "டு",
    transaction: "ட்ரான்ஸாக்ஷன்",
    type: "டைப்",
    upi: "யுபிஐ",
    venue: "வென்யூ",
    walk: "வாக்",
    wallet: "வாலட்",
    website: "வெப்சைட்",
    welcome: "வெல்கம்",
    whatsapp: "வாட்ஸ்அப்",
    a: "ஒரு",
    sapthaswarangal: "சப்தஸ்வரங்கள்",
    officialbeatsinfinity: "அஃபிஷியல் பீட்ஸ் இன்ஃபினிட்டி"
};

const VOWEL_SIGN = { அ: "", ஆ: "ா", இ: "ி", ஈ: "ீ", உ: "ு", ஊ: "ூ", எ: "ெ", ஏ: "ே", ஐ: "ை", ஒ: "ொ", ஓ: "ோ" };

const tamilSay = text => text
    .replace(/beatsinfinity23@gmail\.com/gi, "பீட்ஸ் இன்ஃபினிட்டி 23 அட் ஜிமெயில் டாட் காம்")
    .replace(/₹\s?(\d+)/g, "$1 ரூபாய்")
    .replace(/[∞@]/g, " ")
    // "Forgot PIN? தட்டுங்க" is one sentence, not a question
    .replace(/([A-Za-z])\?(?=\s)/g, "$1")
    .replace(/[A-Za-z][A-Za-z0-9]*/g, word => TA_SAY[word.toLowerCase()] || word)
    // suffixes joined back the way they are said:
    // "நம்பர்-உம்" -> "நம்பரும்", "ரெடி-ஆ" -> "ரெடியா", "பேஜ்-ல" -> "பேஜ்ல"
    .replace(/்-([அஆஇஈஉஊஎஏஐஒஓ])/g, (match, vowel) => VOWEL_SIGN[vowel])
    .replace(/([\u0B80-\u0BFF])-([அஆஇஈஉஊஎஏஐஒஓ])/g, (match, last, vowel) => `${last}ய${VOWEL_SIGN[vowel]}`)
    .replace(/([\u0B80-\u0BFF])-([\u0B80-\u0BFF])/g, "$1$2")
    // short words double the last letter before a vowel: "\u0BAA\u0BBF\u0BA9\u0BC1\u0BAE\u0BCD" -> "\u0BAA\u0BBF\u0BA9\u0BCD\u0BA9\u0BC1\u0BAE\u0BCD"
    .replace(/\u0BAA\u0BBF\u0BA9([\u0BBE\u0BBF\u0BC1\u0BC8\u0BCA\u0BCB])/g, "\u0BAA\u0BBF\u0BA9\u0BCD\u0BA9$1")
    .replace(/\s+/g, " ");

// The spoken sentences of a message. The same function is used by
// scripts/brain-audio.mjs, so each sentence finds its recorded clip.
export const speechSentences = (text, lang = "en") => (lang === "ta"
    ? tamilSay(clean(text).replace(/Mr\.\s?Brain/g, "மிஸ்டர் பிரெயின்"))
    : clean(text).replace(/Mr\.\s?Brain/g, "Mister Brain"))
    .replace(/([.!?।])\s+/g, "$1\u0001")
    .split("\u0001")
    .map(sentence => sentence.trim())
    .filter(sentence => /[\p{L}\p{N}]/u.test(sentence));

// Short stable id for a sentence (FNV-1a) - the clip's file name
export const clipKey = (lang, sentence) => {
    let hash = 0x811c9dc5;
    const input = `${lang}|${sentence}`;
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
};

// ---------- natural recorded voice (Prabhat / Valluvar) ----------
// Every fixed sentence of Mr.Brain's answers is recorded once as a
// small mp3 (npm run brain:audio). Live bits (a singer's name, seat
// counts, a new event) fall back to the phone's own voice.

const AUDIO_BASE = "/mr-brain/audio/";
const recorded = {
    en: new Set(RECORDED.en || []),
    ta: new Set(RECORDED.ta || [])
};
const hasClip = (lang, sentence) => recorded[lang]?.has(clipKey(lang, sentence));

export const isFullyRecorded = (text, lang) => {
    const sentences = speechSentences(text, lang);
    return sentences.length > 0 && sentences.every(sentence => hasClip(lang, sentence));
};

let player = null;
const getPlayer = () => {
    if (!player && typeof Audio !== "undefined") {
        player = new Audio();
        player.preload = "auto";
    }
    return player;
};

let speakTimer = null;
let speakToken = 0;

export const stopSpeaking = () => {
    clearTimeout(speakTimer);
    speakToken += 1;
    if (player) {
        player.onended = null;
        player.onerror = null;
        player.pause();
    }
    if (synth) synth.cancel();
};

// iPhone only lets a page play sound after a tap: call this from the
// Send / speaker / voice taps so later spoken answers are allowed.
export const unlockSpeech = () => {
    const audio = getPlayer();
    if (audio && audio.paused) {
        audio.src = `${AUDIO_BASE}silence.mp3`;
        audio.play().catch(() => {});
    }
    if (!synth) return;
    try {
        const silent = new SpeechSynthesisUtterance(" ");
        silent.volume = 0;
        synth.speak(silent);
    }
    catch { /* not supported */ }
};

const speakWithDevice = (text, lang, { onStart, onDone }) => {
    // no Tamil voice on this phone: skip rather than mumble in English
    if (!synth || (lang === "ta" && voicesFor("ta").length === 0)) {
        onDone();
        return;
    }
    const voice = pickVoice(lang);
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || LANG_CODE[lang] || "en-IN";
    // a touch brisker for English; Tamil at natural pace
    utterance.rate = lang === "ta" ? 1 : 1.08;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.onstart = onStart;
    utterance.onend = onDone;
    utterance.onerror = onDone;
    synth.speak(utterance);
};

// onStart / onEnd let the chat show "Speaking..." with a Stop button
export const speak = (text, lang = "en", { onStart, onEnd } = {}) => {
    const sentences = speechSentences(text, lang);
    if (sentences.length === 0) return;
    stopSpeaking();
    const token = speakToken;

    // recorded clips where we have them; the rest grouped into
    // sentence-sized pieces for the phone's voice
    const steps = [];
    sentences.forEach(sentence => {
        if (getPlayer() && hasClip(lang, sentence)) {
            steps.push({ clip: `${AUDIO_BASE}${clipKey(lang, sentence)}.mp3`, text: sentence });
            return;
        }
        const last = steps[steps.length - 1];
        if (last && !last.clip && `${last.text} ${sentence}`.length <= 220) last.text = `${last.text} ${sentence}`;
        else steps.push({ text: sentence });
    });

    let started = false;
    const begin = () => {
        if (started || token !== speakToken) return;
        started = true;
        onStart?.();
    };

    const run = index => {
        if (token !== speakToken) return;
        if (index >= steps.length) {
            onEnd?.();
            return;
        }
        const step = steps[index];
        const next = () => run(index + 1);
        const device = () => speakWithDevice(step.text, lang, { onStart: begin, onDone: next });
        if (!step.clip) {
            device();
            return;
        }
        const audio = getPlayer();
        audio.onended = next;
        audio.onerror = () => {
            audio.onerror = null;
            device();
        };
        audio.src = step.clip;
        audio.play().then(begin).catch(() => {
            audio.onerror = null;
            device();
        });
    };

    // A short pause after stopping - starting straight away makes
    // Chrome stutter
    speakTimer = setTimeout(() => run(0), 120);
};

const Recognition = typeof window !== "undefined"
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null;

export const canListen = () => Boolean(Recognition);

const UA = typeof navigator !== "undefined" ? navigator.userAgent : "";
export const IS_IOS = /iPad|iPhone|iPod/.test(UA)
    || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// Instagram / Facebook / WhatsApp in-app browsers have no voice typing
const IN_APP = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(UA);

// "ok" | "none" (browser can't) | "inapp" (open in Chrome/Safari)
export const voiceSupport = () => {
    if (IN_APP) return "inapp";
    return Recognition ? "ok" : "none";
};

// Voice typing, like WhatsApp: keeps listening through short pauses
// and only reports text - nothing is sent until the singer taps Send.
// Each listening round is short (works on Android + iPhone alike) and
// restarts by itself until the singer stops talking or taps Done.
//   onState("starting" | "listening")
//   onText(text)   live transcript so far
//   onEnd(text, errorCode)  finished; errorCode only when it failed
// Returns a function that stops listening.
const SILENCE_AFTER_SPEECH = 2500;
const SILENCE_NO_SPEECH = 9000;
const FATAL = ["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported", "bad-grammar"];

export const listen = ({ lang = "en", onState, onText, onEnd }) => {
    if (!Recognition) {
        onEnd?.("", "none");
        return () => {};
    }

    // iPhone refuses to restart the mic without a fresh tap, so there
    // it is one continuous session instead of restarting rounds
    const oneSession = IS_IOS;
    let rounds = 0;
    let committed = "";   // text from earlier rounds
    let current = "";     // text of this round
    let stopped = false;
    let finished = false;
    let heardAnything = false;
    let lastSpeechAt = Date.now();
    let recognition = null;
    let watchdog = null;

    const fullText = () => [committed, current].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

    const finish = error => {
        if (finished) return;
        finished = true;
        stopped = true;
        clearInterval(watchdog);
        try { recognition?.abort(); } catch { /* already stopped */ }
        onEnd?.(fullText(), error || "");
    };

    const startRound = () => {
        recognition = new Recognition();
        recognition.lang = LANG_CODE[lang] || "en-IN";
        recognition.interimResults = true;
        recognition.continuous = oneSession;
        rounds += 1;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => onState?.("listening");
        recognition.onresult = event => {
            let text = "";
            for (let i = 0; i < event.results.length; i += 1) {
                text += ` ${event.results[i][0].transcript}`;
            }
            text = text.replace(/\s+/g, " ").trim();
            if (text && text !== current) {
                current = text;
                heardAnything = true;
                lastSpeechAt = Date.now();
                onText?.(fullText());
            }
        };
        recognition.onerror = event => {
            const code = event?.error || "";
            if (!FATAL.includes(code)) return;
            // a later round refused to restart: keep what we heard
            if (rounds > 1 || heardAnything) finish();
            // iPhone answers Tamil with "service-not-allowed"
            else if (IS_IOS && lang === "ta" && code === "service-not-allowed") finish("ios-tamil");
            else finish(code);
            // "no-speech" / "aborted": the next round carries on
        };
        recognition.onend = () => {
            if (finished) return;
            committed = fullText();
            current = "";
            if (stopped || oneSession) {
                finish();
                return;
            }
            try {
                startRound();
            }
            catch {
                finish(heardAnything ? "" : "start-failed");
            }
        };
        recognition.start();
    };

    onState?.("starting");
    try {
        startRound();
    }
    catch {
        finish("start-failed");
        return () => {};
    }

    // Stop by itself once the singer has finished talking
    watchdog = setInterval(() => {
        const quiet = Date.now() - lastSpeechAt;
        if (heardAnything ? quiet > SILENCE_AFTER_SPEECH : quiet > SILENCE_NO_SPEECH) {
            stopped = true;
            try { recognition?.stop(); } catch { finish(); }
            setTimeout(() => finish(), 800);
        }
    }, 300);

    return () => {
        stopped = true;
        try { recognition?.stop(); } catch { finish(); }
        setTimeout(() => finish(), 800);
    };
};
