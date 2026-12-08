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

// Mr.Brain is a man: prefer male voices where the device has one
// ("female" is checked first because it contains "male")
const FEMALE_NAME = /female|woman|zira|heera|veena|neerja|sonia|aria|jenny|samantha|karen|moira|tessa|priya|kajal|swara|pallavi|vani|kalpana/i;
const MALE_NAME = /\bmale\b|ravi|prabhat|hemant|madhur|rishi|david|mark|george|daniel|guy|ryan|valluvar|aarav|kunal/i;
const isMale = voice => !FEMALE_NAME.test(voice.name) && MALE_NAME.test(voice.name);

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
    if (lang === "ta") {
        return list.find(isMale) || list[0];
    }
    // Indian English always comes first (male if there is one);
    // other English voices only when the device has no Indian one
    const indian = list.filter(voice => /en-in/i.test(voice.lang.replace("_", "-")));
    if (indian.length > 0) return indian.find(isMale) || indian[0];
    return list.find(isMale) || list[0];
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
        if ((current + sentence).length > 180 && current) {
            parts.push(current.trim());
            current = "";
        }
        current += sentence;
    });
    if (current.trim()) parts.push(current.trim());
    return parts;
};

export const stopSpeaking = () => {
    if (synth) synth.cancel();
};

export const speak = (text, lang = "en") => {
    if (!synth) return;
    const spoken = clean(text);
    if (!spoken) return;
    synth.cancel();
    const voice = pickVoice(lang);
    chunks(spoken).forEach(part => {
        const utterance = new SpeechSynthesisUtterance(part);
        // Always ask for Indian English / Tamil (India), even when the
        // fallback voice is another English one
        utterance.lang = LANG_CODE[lang] || "en-IN";
        if (voice) utterance.voice = voice;
        utterance.rate = lang === "ta" ? 0.95 : 1;
        utterance.pitch = 1;
        synth.speak(utterance);
    });
};

const Recognition = typeof window !== "undefined"
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null;

export const canListen = () => Boolean(Recognition);

// Returns a function that stops listening
export const listen = ({ lang = "en", onPartial, onFinal, onEnd }) => {
    if (!Recognition) {
        onEnd?.();
        return () => {};
    }
    const recognition = new Recognition();
    recognition.lang = LANG_CODE[lang] || "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let finished = false;

    recognition.onresult = event => {
        let text = "";
        let isFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
            text += event.results[i][0].transcript;
            if (event.results[i].isFinal) isFinal = true;
        }
        if (isFinal && !finished) {
            finished = true;
            onFinal?.(text.trim());
        }
        else {
            onPartial?.(text);
        }
    };

    recognition.onerror = () => {
        if (!finished) onEnd?.();
    };

    recognition.onend = () => {
        if (!finished) onEnd?.();
    };

    try {
        recognition.start();
    }
    catch {
        onEnd?.();
    }

    return () => {
        finished = true;
        try { recognition.abort(); } catch { /* already stopped */ }
    };
};
