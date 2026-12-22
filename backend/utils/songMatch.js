// ==========================================================
// SONG MATCHING - is this the same song someone already picked?
// ==========================================================
//
// Song titles are typed by singers, mostly Tamil written in
// English letters, so the same song arrives spelt many ways:
//
//   Kadhal Pisase / Kadhal Pisasu / Kaadhal Pisase / KADHAL PISASE
//   Neruppu Kootham / Neruppu Kootam
//
// songKey() folds a title to a "sound-alike" key:
//   - case, spaces and punctuation ignored
//   - long vowels shortened (aa->a, ee->i, oo->u ...)
//   - aspirated consonants simplified (th->t, dh->d, zh->l ...)
//   - k/g, t/d, p/b treated alike (one Tamil letter each)
//   - doubled letters collapsed (pp->p)
//   - each word's final vowel dropped (pisase / pisasu -> pisas)
//
// compareSongs() then says how sure we are that two picks are
// the same song:
//   exact     - same key (and the movies agree)  -> block
//   similar   - only a small spelling difference -> block
//   uncertain - could be the same song           -> ask the
//               singer, and log it for the admin
//   none      - different songs
// A title match with a clearly different movie is "uncertain",
// never a block - two films can have songs with the same name.
// ==========================================================

const WORD_RULES = [
    [/zh/g, "l"],
    [/aa+/g, "a"],
    [/ee+/g, "i"],
    [/ii+/g, "i"],
    [/oo+/g, "u"],
    [/uu+/g, "u"],
    [/ou/g, "u"],
    [/ay/g, "ai"],
    [/th/g, "t"],
    [/dh/g, "d"],
    [/kh/g, "k"],
    [/gh/g, "g"],
    [/bh/g, "b"],
    [/ph/g, "p"],
    [/sh/g, "s"],
    [/ch/g, "s"],
    [/w/g, "v"],
    [/q/g, "k"],
    [/c/g, "k"],
    [/f/g, "p"],
    // One Tamil letter each: க k/g, த t/d, ப p/b
    [/g/g, "k"],
    [/d/g, "t"],
    [/b/g, "p"],
    [/(.)\1+/g, "$1"]
];

const foldWord = word => {

    let folded = word;

    WORD_RULES.forEach(([pattern, replacement]) => {
        folded = folded.replace(pattern, replacement);
    });

    // pisase / pisasu / pisasi -> pisas (short words kept whole)
    if (folded.length > 3) {
        folded = folded.replace(/[aeiou]+$/, "") || folded;
    }

    return folded;

};

const songKey = value =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean)
        .map(foldWord)
        .join("");

// 0..1 - 1 means identical
const similarity = (a, b) => {

    if (a === b) return 1;
    if (!a || !b) return 0;

    const previous = Array.from({ length: b.length + 1 }, (_, i) => i);

    for (let i = 1; i <= a.length; i += 1) {

        let diagonal = previous[0];
        previous[0] = i;

        for (let j = 1; j <= b.length; j += 1) {
            const above = previous[j];
            previous[j] = Math.min(
                previous[j] + 1,
                previous[j - 1] + 1,
                diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
            diagonal = above;
        }

    }

    return 1 - previous[b.length] / Math.max(a.length, b.length);

};

const SIMILAR = 0.88;
const UNCERTAIN = 0.72;
const MOVIE_AGREES = 0.7;

// { level: "exact" | "similar" | "uncertain" | "none", score }
const compareSongs = (a, b) => {

    const titleA = songKey(a.title);
    const titleB = songKey(b.title);

    if (!titleA || !titleB) {
        return { level: "none", score: 0 };
    }

    const titleScore = similarity(titleA, titleB);

    const movieA = songKey(a.movie);
    const movieB = songKey(b.movie);

    // Unknown movie on either side = no evidence against
    const movieAgrees =
        !movieA || !movieB || similarity(movieA, movieB) >= MOVIE_AGREES;

    if (titleScore === 1) {
        return { level: movieAgrees ? "exact" : "uncertain", score: titleScore };
    }

    if (titleScore >= SIMILAR) {
        return { level: movieAgrees ? "similar" : "uncertain", score: titleScore };
    }

    if (titleScore >= UNCERTAIN && movieAgrees) {
        return { level: "uncertain", score: titleScore };
    }

    return { level: "none", score: titleScore };

};

const LEVEL_RANK = { none: 0, uncertain: 1, similar: 2, exact: 3 };

// Best match for `song` among `candidates` ([{ title, movie, ... }])
// -> { level, score, candidate } or null when nothing matches
const findBestMatch = (song, candidates) => {

    let best = null;

    candidates.forEach(candidate => {

        const result = compareSongs(song, candidate);

        if (result.level === "none") return;

        if (
            !best ||
            LEVEL_RANK[result.level] > LEVEL_RANK[best.level] ||
            (LEVEL_RANK[result.level] === LEVEL_RANK[best.level] && result.score > best.score)
        ) {
            best = { ...result, candidate };
        }

    });

    return best;

};

const isBlocking = level => level === "exact" || level === "similar";

// Which of a singer's own picks is this (paired) song? By id, else by
// title and movie. The same title with the movie typed differently
// still counts - these are all this one singer's songs.
// song / picks: { song_id, title, movie }
const findOwnPick = (song, picks) => {

    const byId = picks.find(pick => String(pick.song_id) === String(song.song_id));

    if (byId) return byId;
    if (!song.title) return null;

    const best = findBestMatch(song, picks.filter(pick => pick.title));

    return best && (isBlocking(best.level) || best.score === 1) ? best.candidate : null;

};

module.exports = {
    songKey,
    similarity,
    compareSongs,
    findBestMatch,
    isBlocking,
    findOwnPick
};
