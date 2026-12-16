import { useEffect, useState } from "react";

// ==========================================================
// CHAT FUN - big emojis, emoji stories, screen effects
//
//   "😂🔥"          emoji-only message -> shown big, bounces in
//   "😊+😄+😂"      emoji story -> plays like a little flipbook
//   "🎉" / "🥳"     confetti over the chat
//   "❤️" / "😍"     floating hearts
//   "🔥"            flames rising
//
// All of it runs in the browser - nothing extra is stored.
// ==========================================================

const segmenter = typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

const graphemes = text =>
    segmenter
        ? [...segmenter.segment(text)].map(part => part.segment)
        : Array.from(text);

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const NOT_EMOJI_RE = /[^\p{Extended_Pictographic}\p{Emoji_Component}‍️⃣\s]/u;

const isEmoji = cluster => EMOJI_RE.test(cluster) && !NOT_EMOJI_RE.test(cluster);

// 1-6 emojis and nothing else -> how many (0 = not emoji-only)
export const emojiOnlyCount = text => {
    const value = String(text || "").trim();
    if (!value || NOT_EMOJI_RE.test(value)) return 0;
    const parts = graphemes(value).filter(part => part.trim());
    if (parts.length === 0 || parts.length > 6 || !parts.every(isEmoji)) return 0;
    return parts.length;
};

// "😊+😄+😂" -> ["😊", "😄", "😂"]; anything else -> null
export const emojiStoryOf = text => {
    const value = String(text || "").trim();
    if (!value.includes("+")) return null;
    const frames = value.split("+").map(part => part.trim());
    if (frames.length < 2 || frames.length > 12) return null;
    if (!frames.every(frame => frame && graphemes(frame).length === 1 && isEmoji(frame))) return null;
    return frames;
};

export function EmojiStory({ frames }) {

    const [index, setIndex] = useState(0);

    useEffect(() => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        if (reduce) return undefined;
        const timer = setInterval(() => setIndex(current => (current + 1) % frames.length), 520);
        return () => clearInterval(timer);
    }, [frames.length]);

    return (
        <span className="chat-story" role="img" aria-label={`Emoji story: ${frames.join(" then ")}`}>
            <span key={index} className="chat-story-frame chat-emoji">{frames[index]}</span>
            <span className="chat-story-dots" aria-hidden="true">
                {frames.map((frame, i) => <i key={i} className={i === index ? "on" : ""} />)}
            </span>
        </span>
    );

}


// ----------------------------------------------------------
// SCREEN EFFECTS
// ----------------------------------------------------------

const EFFECTS = [
    { kind: "confetti", match: ["🎉", "🎊", "🥳"] },
    { kind: "hearts", match: ["❤️", "❤", "😍", "🥰", "💖", "💕", "😘"] },
    { kind: "fire", match: ["🔥"] }
];

const CONFETTI_COLOURS = ["#6C5CE7", "#FF7A59", "#FFD166", "#34C3A0", "#F06EB4", "#4FA8FF"];

// Which effect (if any) a message sets off: the message must be
// only emojis, and contain one of the trigger emojis
export const effectFor = text => {
    if (!emojiOnlyCount(text)) return null;
    const value = String(text);
    const found = EFFECTS.find(effect => effect.match.some(emoji => value.includes(emoji)));
    return found ? found.kind : null;
};

let nextEffectId = 1;

// Built when the effect starts (not while drawing), so each piece
// keeps its random spot
export const makeEffect = kind => {
    const count = kind === "confetti" ? 46 : 18;
    const pieces = Array.from({ length: count }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * (kind === "confetti" ? 0.5 : 0.9),
        duration: (kind === "confetti" ? 1.6 : 2.1) + Math.random() * 0.9,
        drift: (Math.random() - 0.5) * 120,
        spin: (Math.random() - 0.5) * 900,
        size: kind === "confetti" ? 6 + Math.random() * 6 : 18 + Math.random() * 16,
        colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]
    }));
    return { id: nextEffectId++, kind, pieces };
};

export function EffectLayer({ effects }) {

    if (effects.length === 0) return null;

    return (
        <div className="chat-fx" aria-hidden="true">
            {effects.map(effect => (
                <div key={effect.id} className={`chat-fx-${effect.kind}`}>
                    {effect.pieces.map(piece => (
                        <span
                            key={piece.id}
                            className="chat-fx-piece"
                            style={{
                                left: `${piece.left}%`,
                                animationDelay: `${piece.delay}s`,
                                animationDuration: `${piece.duration}s`,
                                "--drift": `${piece.drift}px`,
                                "--spin": `${piece.spin}deg`,
                                ...(effect.kind === "confetti"
                                    ? { width: piece.size, height: piece.size * 0.45, background: piece.colour }
                                    : { fontSize: piece.size })
                            }}
                        >
                            {effect.kind === "hearts" ? "❤️" : effect.kind === "fire" ? "🔥" : null}
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );

}
