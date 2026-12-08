// ==========================================================
// ASK MR.BRAIN - record the natural voice clips
// ==========================================================
//
//   npm run brain:audio
//
// Records every fixed sentence of Mr.Brain's answers (English and
// Tamil) once, with Microsoft's free natural voices through the
// Edge read-aloud service (python package "edge-tts"):
//   English: en-IN-PrabhatNeural   Tamil: ta-IN-ValluvarNeural
//
// Run it again after changing any answer in brainKnowledge.js, or
// after creating a new event (so its name / date / venue are
// recorded too), then commit and push.
//
// Needs: Python + "pip install edge-tts". Existing clips are kept;
// only new sentences are recorded, and unused clips are deleted.
// ==========================================================

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAIN = join(ROOT, "src", "components", "mrbrain");
const OUT = join(ROOT, "public", "mr-brain", "audio");
const MANIFEST = join(BRAIN, "brainAudio.js");

const VOICES = {
    en: { voice: "en-IN-PrabhatNeural", rate: "+5%" },
    ta: { voice: "ta-IN-ValluvarNeural", rate: "+0%" }
};

const load = file => import(pathToFileURL(join(BRAIN, file)).href);
const { TOPICS, OPENERS } = await load("brainKnowledge.js");
const { FALLBACKS } = await load("brainMatch.js");
const { speechSentences, clipKey } = await load("brainVoice.js");

// ---------- the live event, so its details are recorded too ----------

const apiBase = (() => {
    try {
        const env = readFileSync(join(ROOT, ".env.production"), "utf8");
        return (env.match(/VITE_API_BASE_URL=(.+)/)?.[1] || "").trim();
    }
    catch {
        return "";
    }
})();

let liveEvent = null;
if (apiBase) {
    try {
        const response = await fetch(`${apiBase}/api/v1/events/active`, { signal: AbortSignal.timeout(90000) });
        liveEvent = (await response.json())?.event || null;
        console.log(liveEvent ? `Live event: ${liveEvent.name}` : "No live event right now.");
    }
    catch {
        console.log("Couldn't reach the backend - the live event's details won't be recorded this time.");
    }
}

// ---------- every text Mr.Brain can say ----------

const contexts = [
    {},
    { singer: { gender: "female" } },
    { singer: { gender: "male" } },
    { event: null },
    ...(liveEvent ? [{ event: liveEvent }] : [])
];

const texts = { en: new Set(), ta: new Set() };
const add = (lang, value) => {
    if (!value) return;
    if (Array.isArray(value)) value.forEach(item => add(lang, item));
    else if (typeof value === "function") contexts.forEach(ctx => add(lang, value(ctx)));
    else texts[lang].add(String(value));
};

for (const topic of TOPICS) {
    add("en", topic.en);
    add("ta", topic.ta);
}
for (const lang of ["en", "ta"]) {
    OPENERS[lang].forEach(opener => add(lang, opener));
    FALLBACKS.forEach(fallback => add(lang, fallback[lang]));
}

// ---------- sentences -> clips ----------

const wanted = { en: new Map(), ta: new Map() };
for (const lang of ["en", "ta"]) {
    for (const text of texts[lang]) {
        for (const sentence of speechSentences(text, lang)) {
            wanted[lang].set(clipKey(lang, sentence), sentence);
        }
    }
}

mkdirSync(OUT, { recursive: true });

const record = (lang, key, sentence) => new Promise((resolve, reject) => {
    const { voice, rate } = VOICES[lang];
    execFile("python", ["-m", "edge_tts", "--voice", voice, `--rate=${rate}`, "--text", sentence, "--write-media", join(OUT, `${key}.mp3`)],
        { timeout: 60000 },
        error => (error ? reject(error) : resolve()));
});

const jobs = [];
for (const lang of ["en", "ta"]) {
    for (const [key, sentence] of wanted[lang]) {
        if (!existsSync(join(OUT, `${key}.mp3`))) jobs.push({ lang, key, sentence });
    }
}

console.log(`${wanted.en.size} English + ${wanted.ta.size} Tamil sentences, ${jobs.length} to record.`);

let done = 0;
const failed = [];
const worker = async () => {
    while (jobs.length > 0) {
        const job = jobs.shift();
        let ok = false;
        for (let attempt = 0; attempt < 3 && !ok; attempt += 1) {
            try {
                await record(job.lang, job.key, job.sentence);
                ok = true;
            }
            catch { /* retry */ }
        }
        if (!ok) failed.push(job);
        done += 1;
        if (done % 20 === 0) console.log(`  recorded ${done}...`);
    }
};
await Promise.all([worker(), worker(), worker(), worker()]);

// ---------- tidy up + manifest ----------

const keep = new Set(["silence.mp3"]);
const manifest = { en: [], ta: [] };
for (const lang of ["en", "ta"]) {
    for (const key of wanted[lang].keys()) {
        if (existsSync(join(OUT, `${key}.mp3`))) {
            keep.add(`${key}.mp3`);
            manifest[lang].push(key);
        }
    }
    manifest[lang].sort();
}

let removed = 0;
for (const file of readdirSync(OUT)) {
    if (file.endsWith(".mp3") && !keep.has(file)) {
        unlinkSync(join(OUT, file));
        removed += 1;
    }
}

writeFileSync(MANIFEST, [
    "// Generated by \"npm run brain:audio\" - do not edit by hand.",
    "// Keys of the natural-voice clips in /mr-brain/audio/ (one per sentence).",
    `export default ${JSON.stringify(manifest, null, 4)};`,
    ""
].join("\n"));

console.log(`Done: ${manifest.en.length} English + ${manifest.ta.length} Tamil clips${removed ? `, ${removed} old clips removed` : ""}.`);
if (failed.length > 0) {
    console.log(`${failed.length} sentences couldn't be recorded (they'll use the phone's voice) - run again to retry:`);
    failed.slice(0, 10).forEach(job => console.log(`  [${job.lang}] ${job.sentence}`));
    process.exitCode = 1;
}
