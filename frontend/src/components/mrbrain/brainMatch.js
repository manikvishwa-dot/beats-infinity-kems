import { OPENERS, TOPICS } from "./brainKnowledge.js";

// ==========================================================
// ASK MR.BRAIN - MATCHING (no AI: keyword + fuzzy matching)
// ==========================================================
//
// Scores every topic against the question:
//   phrase found as a whole         2 + 0.5 per word
//   word found (or a typo of it)    1.5   (weak words 0.75)
//   Tamil word as a prefix          1.5   (Tamil adds endings:
//                                          "பாடல்களை" ~ "பாடல்")
// The best topic wins if it reaches 1.5; otherwise Mr.Brain offers
// to send the question to the team.
// ==========================================================

const TAMIL = /[஀-௿]/;

// Common words that point somewhere but shouldn't decide alone
const WEAK = new Set([
    "where", "when", "time", "date", "show", "place", "pay", "app", "star", "call", "full",
    "event", "song", "songs", "help", "change", "amount", "pool", "cost", "pair", "direct",
    "cash", "credit", "balance", "great", "super", "enga", "eppo", "admin", "human", "approval"
]);

export const isTamil = text => TAMIL.test(String(text || ""));

// Tamil typed in English letters ("pin marandhuten", "eppadi pay pannanum")
const TANGLISH = new RegExp(
    "\\b(eppadi|epdi|enna|ennanu|panna|pannanum|pannradhu|pannuradhu|pannalam|iruka|irukka|irukku|irukuma|kidaikuma|kedaikuma|" +
    "marandhuten|maranthuten|marandhu|maranthu|paatu|paattu|evlo|evvalavu|enga|engae|eppo|venum|vendum|sollunga|sollu|" +
    "aagala|aagudhu|nadakum|nadakkum|saapadu|sapadu|kattanum|kattalam|yaaru|neenga|unga|illa|illaya|seri|vanakkam|nandri|" +
    "podanum|podalam|varalama|vanga|theriyala|purila|mudiyala)\\b"
);

// Which language to answer in: Tamil for Tamil (script or Tanglish),
// English for English
export const detectLang = text => (
    isTamil(text) || TANGLISH.test(normalize(text)) ? "ta" : "en"
);

export const normalize = text => String(text || "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9஀-௿]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Edit distance, capped (only used on short words)
const distance = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i += 1) {
        let previous = row[0];
        row[0] = i;
        for (let j = 1; j <= b.length; j += 1) {
            const current = row[j];
            row[j] = Math.min(
                row[j] + 1,
                row[j - 1] + 1,
                previous + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
            previous = current;
        }
    }
    return row[b.length];
};

const wordMatches = (token, key) => {
    if (token === key) return true;
    if (TAMIL.test(key)) return key.length >= 2 && token.startsWith(key);
    // "registering" ~ "register", "songs" ~ "song"
    if (key.length >= 4 && token.startsWith(key)) return true;
    // one typo allowed in longer words, two in very long ones
    if (key.length >= 5) return distance(token, key) <= (key.length >= 9 ? 2 : 1);
    return false;
};

// Pre-normalised keys, once
const INDEX = TOPICS.map(topic => ({
    topic,
    keys: topic.keys.map(key => {
        const text = normalize(key);
        return { text, words: text.split(" "), phrase: text.includes(" ") };
    })
}));

export const rankTopics = question => {

    const text = normalize(question);
    if (!text) return [];

    const padded = ` ${text} `;
    const tokens = text.split(" ");

    return INDEX
        .map(({ topic, keys }) => {
            let score = 0;
            const used = new Set();
            keys.forEach(key => {
                if (key.phrase) {
                    if (padded.includes(` ${key.text} `)) {
                        score += 2 + key.words.length * 0.5;
                        key.words.forEach(word => used.add(word));
                    }
                    return;
                }
                if (used.has(key.text)) return;
                if (tokens.some(token => wordMatches(token, key.text))) {
                    score += WEAK.has(key.text) ? 0.75 : 1.5;
                    used.add(key.text);
                }
            });
            return { topic, score: score * (topic.boost || 1) };
        })
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score);

};

export const THRESHOLD = 1.5;

export const findTopic = question => {
    const ranked = rankTopics(question);
    const best = ranked[0];
    if (!best || best.score < THRESHOLD || best.topic.escalate) {
        return {
            topic: null,
            alternatives: ranked.filter(item => !item.topic.escalate).slice(0, 2).map(item => item.topic)
        };
    }
    // A close runner-up becomes a suggestion chip
    const runnerUp = ranked[1] && ranked[1].score >= THRESHOLD && ranked[1].score >= best.score - 1
        ? ranked[1].topic
        : null;
    return { topic: best.topic, runnerUp };
};

const pick = list => list[Math.floor(Math.random() * list.length)];

const resolve = (value, ctx) => {
    const result = typeof value === "function" ? value(ctx) : value;
    return Array.isArray(result) ? pick(result) : result;
};

// Both languages at once, so a message can be flipped later
export const answerFor = (topic, ctx) => {
    const withOpener = !topic.noOpener && Math.random() < 0.6;
    const openerIndex = Math.floor(Math.random() * OPENERS.en.length);
    return {
        en: `${withOpener ? OPENERS.en[openerIndex] : ""}${resolve(topic.en, ctx)}`,
        ta: `${withOpener ? OPENERS.ta[openerIndex] : ""}${resolve(topic.ta, ctx)}`
    };
};

export const topicById = id => TOPICS.find(topic => topic.id === id);

export const FALLBACKS = [
    {
        en: "Hmm, that one's not in my notes yet 🤔 Shall I ask the team for you? They'll reply on WhatsApp.",
        ta: "ம்ம், இது பத்தி எனக்கு இன்னும் தெரியல 🤔 Team-கிட்ட கேட்டு சொல்லட்டுமா? அவங்க WhatsApp-ல பதில் சொல்லுவாங்க."
    },
    {
        en: "I don't want to guess on this one 😅 Want me to pass it to the team? They'll WhatsApp you.",
        ta: "இதுல சும்மா guess பண்ணி சொல்ல விரும்பல 😅 Team-க்கு அனுப்பட்டுமா? அவங்க WhatsApp பண்ணுவாங்க."
    },
    {
        en: "Good one - but I'm not sure about it. I can send it to the team and they'll get back to you on WhatsApp 📲",
        ta: "நல்ல கேள்வி - ஆனா எனக்கு sure-ஆ தெரியல. Team-க்கு அனுப்புனா WhatsApp-ல பதில் சொல்லுவாங்க 📲"
    }
];

export const fallbackText = () => pick(FALLBACKS);
