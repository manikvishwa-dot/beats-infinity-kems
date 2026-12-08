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

const synth = typeof window !== "undefined" ? window.speechSynthesis : null;

const LANG_CODE = { en: "en-IN", ta: "ta-IN" };

// Crisp and clear first: natural / network voices beat the old
// built-in ones (e.g. Windows "Microsoft Ravi" sounds shaky and
// robotic). Among equally good voices: Indian English, then male.
const NATURAL = /natural|neural|online|google|enhanced|premium|siri|wavenet/i;
const ROBOTIC = /espeak|compact|eloquence|desktop/i;
const FEMALE_NAME = /female|woman|zira|heera|veena|neerja|sonia|aria|jenny|samantha|karen|moira|tessa|priya|kajal|swara|pallavi|vani|kalpana/i;
const MALE_NAME = /\bmale\b|ravi|prabhat|hemant|madhur|rishi|david|mark|george|daniel|guy|ryan|valluvar|aarav|kunal/i;
const isMale = voice => !FEMALE_NAME.test(voice.name) && MALE_NAME.test(voice.name);

const voiceScore = (voice, lang) => {
    let score = 0;
    if (NATURAL.test(voice.name)) score += 6;
    if (voice.localService === false) score += 2;
    if (ROBOTIC.test(voice.name)) score -= 6;
    if (lang === "en" && /en-in/i.test(String(voice.lang).replace("_", "-"))) score += 3;
    if (isMale(voice)) score += 1;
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
    if (!synth) return false;
    if (lang !== "ta") return true;
    return voicesFor("ta").length > 0;
};

const pickVoice = lang => {
    const list = voicesFor(lang);
    if (list.length === 0) return null;
    return [...list].sort((x, y) => voiceScore(y, lang) - voiceScore(x, lang))[0];
};

// Read like a person: no markdown, no emoji, "1️⃣" -> "1."
const clean = text => String(text || "")
    .replace(/(\d)️?⃣/g, "$1. ")
    .replace(/\*\*|\*/g, "")
    .replace(/[→•]/g, " ")
    .replace(/\p{Extended_Pictographic}|️/gu, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

// Long text in sentence-sized pieces (Chrome cuts long ones off)
const chunks = text => {
    const sentences = text.match(/[^.!?।]+[.!?।]*/g) || [text];
    const parts = [];
    let current = "";
    sentences.forEach(sentence => {
        if ((current + sentence).length > 220 && current) {
            parts.push(current.trim());
            current = "";
        }
        current += sentence;
    });
    if (current.trim()) parts.push(current.trim());
    return parts;
};

let speakTimer = null;

export const stopSpeaking = () => {
    clearTimeout(speakTimer);
    if (synth) synth.cancel();
};

// iPhone only lets a page speak after a tap: call this from the
// mic / speaker tap so later spoken answers are allowed.
export const unlockSpeech = () => {
    if (!synth) return;
    try {
        const silent = new SpeechSynthesisUtterance(" ");
        silent.volume = 0;
        synth.speak(silent);
    }
    catch { /* not supported */ }
};

// onStart / onEnd let the chat show "Speaking..." with a Stop button
export const speak = (text, lang = "en", { onStart, onEnd } = {}) => {
    if (!synth) return;
    const spoken = clean(text);
    if (!spoken) return;
    stopSpeaking();
    const voice = pickVoice(lang);
    const parts = chunks(spoken);
    // A short pause after cancel() - speaking straight away makes
    // Chrome stutter
    speakTimer = setTimeout(() => {
        parts.forEach((part, index) => {
            const utterance = new SpeechSynthesisUtterance(part);
            if (voice) utterance.voice = voice;
            utterance.lang = voice?.lang || LANG_CODE[lang] || "en-IN";
            utterance.rate = 1;
            utterance.pitch = 1;
            utterance.volume = 1;
            if (index === 0) utterance.onstart = () => onStart?.();
            if (index === parts.length - 1) {
                utterance.onend = () => onEnd?.();
                utterance.onerror = () => onEnd?.();
            }
            synth.speak(utterance);
        });
    }, 120);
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
        recognition.continuous = false;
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
            if (FATAL.includes(code)) finish(code);
            // "no-speech" / "aborted": the next round carries on
        };
        recognition.onend = () => {
            if (finished) return;
            committed = fullText();
            current = "";
            if (stopped) {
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
