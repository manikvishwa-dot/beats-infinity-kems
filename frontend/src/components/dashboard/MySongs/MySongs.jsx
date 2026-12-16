import {
    useEffect,
    useRef,
    useState
} from "react";

import {
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button
} from "@mui/material";

import {
    useNavigate
} from "react-router-dom";

import { API_V1_URL } from "../../../config/api";
import { getActiveEvent } from "../../../services/eventService";

import SongPicker from "./SongPicker";
import AvailableSongs from "./AvailableSongs";
import ChangeMySongs from "./ChangeMySongs";
import {
    getAvailableSongs,
    selectPoolSong,
    releasePoolSong,
    checkSongDuplicate
} from "../../../services/songPoolService";
import {
    getSongDraft,
    saveSongDraft
} from "../../../services/songDraftService";

import "./MySongs.css";


const API_URL =
    API_V1_URL;


// 6 songs IN ALL. Women: 6 duets. Men: duets + male duets (sung
// together with another man) + 1 optional solo, adding up to 6.
// Male duets and the solo are stored apart from the duets, so
// man + woman pairing never sees them.
const MAX_SONGS =
    6;

// Singers may star up to 2 of their duets as top priority (★)
const MAX_PREFERRED =
    2;

const isSolo = item => item?.kind === "solo";

// Two men singing one song together (male singers only)
const isMaleDuet = item => item?.kind === "male_duet";

// A man + woman duet - the only kind matched with the opposite gender
const isDuet = item => !isSolo(item) && !isMaleDuet(item);

const kindOf = kind =>
    kind === "solo" || kind === "male_duet" ? kind : "duet";

const songKey = (title, movie) =>
    `${String(title || "").toLowerCase().replace(/[^a-z0-9]/g, "")}|${String(movie || "").toLowerCase().replace(/[^a-z0-9]/g, "")}`;


function MySongs() {

    const navigate = useNavigate();

    // Cached for the lifetime of this mount so both the "already
    // submitted?" check and the eventual song-creation payload use
    // the exact same event, fetched only once.
    const activeEventIdRef = useRef(undefined);

    const getOrFetchActiveEventId = async () => {

        if (activeEventIdRef.current !== undefined) {

            return activeEventIdRef.current;

        }

        try {

            const result = await getActiveEvent();
            activeEventIdRef.current = result.event?.id || null;

        }
        catch {

            // Best-effort - proceed unscoped rather than block on
            // this lookup failing.
            activeEventIdRef.current = null;

        }

        return activeEventIdRef.current;

    };


    // ==========================================================
    // STATE
    // ==========================================================


    // ==========================================================
    // SELECTED SONGS
    //
    // IMPORTANT:
    //
    // These are LOCAL selections.
    //
    // Nothing is written to song_requests until the user
    // clicks CONTINUE TO PAYMENT.
    // ==========================================================

    const [selectedSongs, setSelectedSongs] =
        useState([]);

    const [, setRequestedSongs] =
        useState([]);


    // ==========================================================
    // SONG ACTION STATE
    // ==========================================================

    const [removingRequestId, setRemovingRequestId] =
        useState(null);

    // true once the singer has paid - My Songs then shows the
    // after-payment list (ChangeMySongs) instead of the picker
    const [afterPayment, setAfterPayment] =
        useState(false);


    // ==========================================================
    // LOADING
    // ==========================================================

    const [loadingSelectedSongs, setLoadingSelectedSongs] =
        useState(false);


    // ==========================================================
    // SUBMISSION STATE
    // ==========================================================

    const [submitDialogOpen, setSubmitDialogOpen] =
        useState(false);

    const [submittingSongs, setSubmittingSongs] =
        useState(false);

    const [submissionComplete, setSubmissionComplete] =
        useState(false);

    const [submissionMessage, setSubmissionMessage] =
        useState("");

    const [submissionError, setSubmissionError] =
        useState("");



    // ==========================================================
    // GET CURRENT SINGER ID
    //
    // Supports the common storage formats used by the
    // Beats Infinity login flow.
    // ==========================================================

    const getSingerId =
        () => {

            const directKeys = [
    "singer_id",
    "singerId",
    "singerID",
    "loggedInSingerId",
    "currentSingerId",
    "beatsInfinitySingerId"
];


            for (
                const key of directKeys
            ) {

                const value =
                    localStorage.getItem(
                        key
                    );


                if (
                    value
                ) {

                    return value;

                }

            }


const objectKeys = [
    "singer",
    "currentSinger",
    "loggedInSinger",
    "user",
    "currentUser",
    "beatsInfinitySinger"
];


            for (
                const key of objectKeys
            ) {

                try {

                    const raw =
                        localStorage.getItem(
                            key
                        );


                    if (
                        !raw
                    ) {

                        continue;

                    }


                    const parsed =
                        JSON.parse(
                            raw
                        );


                    const id =
                        parsed?.id ||
                        parsed?.singer_id ||
                        parsed?.singerId;


                    if (
                        id
                    ) {

                        return String(
                            id
                        );

                    }

                }

                catch (
                    error
                ) {

                    // Ignore invalid localStorage JSON.

                }

            }


            return null;

        };


    // ==========================================================
    // SINGER GENDER - solo songs are for male singers only
    // ==========================================================

    const [isMaleSinger] = useState(() => {

        try {

            const singer = JSON.parse(
                localStorage.getItem("beatsInfinitySinger") || "null"
            );

            return String(singer?.gender || "").toLowerCase() === "male";

        }
        catch {

            return false;

        }

    });


    // ==========================================================
    // NORMALIZE SONG
    // ==========================================================

    const normalizeSong =
        (
            song,
            index = 0
        ) => {

            return {

                // videoId is the stable identifier the YouTube search
                // API actually returns - falling back to the array
                // index (as this used to) meant two DIFFERENT songs
                // from two DIFFERENT searches could collide on the
                // same id whenever they happened to land at the same
                // results-grid position, wrongly showing "✓ Selected"
                // for an unrelated song.
                id:
                    String(
                        song?.id ||
                        song?.videoId ||
                        song?.trackId ||
                        song?.providerId ||
                        `song-${index}`
                    ),

                title:
                    song?.title ||
                    song?.trackName ||
                    song?.name ||
                    "Unknown Song",

                artist:
                    song?.artist ||
                    song?.artistName ||
                    song?.music_director ||
                    song?.musicDirector ||
                    "Unknown Artist",

                movie:
                    song?.movie ||
                    song?.collectionName ||
                    song?.album ||
                    "",

                album:
                    song?.album ||
                    song?.collectionName ||
                    "",

                provider:
                    song?.provider ||
                    "Music Provider",

                thumbnail:
                    song?.thumbnail ||
                    song?.artworkUrl100 ||
                    song?.artworkUrl ||
                    "",

                isDuet:
                    Boolean(
                        song?.isDuet ||
                        song?.is_duet
                    ),

                original:
                    song

            };

        };


    // ==========================================================
    // LOAD FINAL SUBMITTED SONGS
    //
    // We DO NOT load Requested / Cancelled / old temporary
    // records.
    //
    // Only "Submitted for Pairing" records belong here.
    // ==========================================================

    const loadSubmittedSongs =
        async () => {

            const singerId =
                getSingerId();


            // --------------------------------------------------
            // If login information is unavailable, start fresh.
            //
            // This prevents another singer's songs appearing.
            // --------------------------------------------------

            if (
                !singerId
            ) {

                setSelectedSongs([]);

                setRequestedSongs([]);

                setSubmissionComplete(
                    false
                );

                setLoadingSelectedSongs(
                    false
                );

                return;

            }


            try {

                setLoadingSelectedSongs(
                    true
                );


                const activeEventId =
                    await getOrFetchActiveEventId();


                // Scoped to the currently active event, so a
                // singer's OLD submission from a past event never
                // shows up (or locks the form) under a new one.
                const url =
                    `${API_URL}/song-requests?status=${encodeURIComponent(
                        "Submitted for Pairing"
                    )}&singer_id=${encodeURIComponent(
                        singerId
                    )}${
                        activeEventId
                            ? `&event_id=${encodeURIComponent(activeEventId)}`
                            : ""
                    }`;


                const response =
                    await fetch(
                        url
                    );


                const data =
                    await response.json();


                if (
                    !response.ok ||
                    !data.success
                ) {

                    throw new Error(
                        data.message ||
                        "Unable to load submitted songs."
                    );

                }


                const requests =
                    Array.isArray(
                        data.requests
                    )
                        ? data.requests
                        : [];


                // ------------------------------------------------
                // Submitted requests are the duets (6, or 5 for
                // singers who submitted before the 6-duet rule).
                // ------------------------------------------------

                const finalRequests =
                    requests.slice(
                        0,
                        MAX_SONGS
                    );


                if (
                    finalRequests.length ===
                    0
                ) {

                    setSelectedSongs([]);

                    setRequestedSongs([]);

                    setSubmissionComplete(
                        false
                    );

                    return;

                }


                // ------------------------------------------------
                // The payment holds the optional solo and the ★
                // preferred songs.
                // ------------------------------------------------

                let paidPayment = null;

                try {

                    const paymentResponse =
                        await fetch(
                            `${API_URL}/payments/my?singer_id=${encodeURIComponent(singerId)}`
                        );

                    const paymentData =
                        await paymentResponse.json();

                    if (paymentData?.payment?.status === "Paid") {
                        paidPayment = paymentData.payment;
                    }

                }
                catch (paymentError) {

                    console.error("Unable to load payment:", paymentError);

                }

                const preferredIds = new Set(
                    Array.isArray(paidPayment?.preferred_song_ids)
                        ? paidPayment.preferred_song_ids.map(String)
                        : []
                );


                // ------------------------------------------------
                // Load actual song records.
                // ------------------------------------------------

                const enriched =
                    await Promise.all(

                        finalRequests.map(
                            async request => {

                                try {

                                    const songResponse =
                                        await fetch(
                                            `${API_URL}/songs/${request.song_id}`
                                        );


                                    const songData =
                                        await songResponse.json();


                                    if (
                                        !songResponse.ok ||
                                        !songData.success ||
                                        !songData.song
                                    ) {

                                        return null;

                                    }


                                    return {

                                        requestId:
                                            request.id,

                                        kind:
                                            "duet",

                                        preferred:
                                            preferredIds.has(String(request.song_id)),

                                        songId:
                                            String(
                                                request.song_id
                                            ),

                                        status:
                                            request.status ||
                                            "Submitted for Pairing",

                                        requestedAt:
                                            request.requested_at,

                                        notes:
                                            request.notes,

                                        song:
                                            normalizeSong(
                                                songData.song
                                            )

                                    };

                                }

                                catch (
                                    error
                                ) {

                                    console.error(
                                        "Unable to load submitted song:",
                                        error
                                    );


                                    return null;

                                }

                            }

                        )

                    );


                const validSongs =
                    enriched.filter(
                        item =>
                            item !== null
                    );


                // ------------------------------------------------
                // The optional solo lives on the payment, not in
                // song_requests (so pairing never sees it).
                // ------------------------------------------------

                try {

                    const soloSongId =
                        paidPayment?.solo_song_id || null;

                    if (soloSongId) {

                        const soloResponse =
                            await fetch(`${API_URL}/songs/${soloSongId}`);

                        const soloData =
                            await soloResponse.json();

                        if (soloResponse.ok && soloData.song) {

                            validSongs.push({
                                requestId: `solo-${soloSongId}`,
                                kind: "solo",
                                songId: String(soloSongId),
                                status: "Submitted",
                                requestedAt: null,
                                notes: null,
                                song: normalizeSong(soloData.song)
                            });

                        }

                    }

                }
                catch (soloError) {

                    console.error("Unable to load solo song:", soloError);

                }


                // Male duets also live on the payment, like the solo
                const maleDuetIds =
                    Array.isArray(paidPayment?.male_duet_song_ids)
                        ? paidPayment.male_duet_song_ids
                        : [];

                for (const maleDuetId of maleDuetIds) {

                    try {

                        const maleResponse =
                            await fetch(`${API_URL}/songs/${maleDuetId}`);

                        const maleData =
                            await maleResponse.json();

                        if (maleResponse.ok && maleData.song) {

                            validSongs.push({
                                requestId: `male-duet-${maleDuetId}`,
                                kind: "male_duet",
                                songId: String(maleDuetId),
                                status: "Submitted",
                                requestedAt: null,
                                notes: null,
                                song: normalizeSong(maleData.song)
                            });

                        }

                    }
                    catch (maleError) {

                        console.error("Unable to load male duet song:", maleError);

                    }

                }


                setSelectedSongs(
                    validSongs
                );


                setRequestedSongs(

                    validSongs.map(
                        item =>
                            String(
                                item.songId
                            )
                    )

                );


                // ------------------------------------------------
                // Any submitted songs mean the selection is final -
                // lock it.
                // ------------------------------------------------

                if (
                    validSongs.length > 0
                ) {

                    setSubmissionComplete(
                        true
                    );

                    setSubmissionMessage(
                        "Your songs have already been submitted for pairing."
                    );

                }

                else {

                    setSubmissionComplete(
                        false
                    );

                }

            }

            catch (
                error
            ) {

                console.error(
                    "Load submitted songs failed:",
                    error
                );


                const restored =
                    await restorePendingPaymentSelection();

                if (!restored) {
                    setSelectedSongs([]);

                    setRequestedSongs([]);

                    setSubmissionComplete(
                        false
                    );
                }

            }

            finally {

                setLoadingSelectedSongs(
                    false
                );

            }

        };


    // ==========================================================
    // RESTORE LOCAL PENDING PAYMENT SELECTION
    // ==========================================================

    const restorePendingPaymentSelection = async () => {
        try {
            const raw = sessionStorage.getItem(
                "beatsInfinityPendingSongSelection"
            );

            if (!raw) {
                return false;
            }

            const pending = JSON.parse(raw);

            if (
                !Array.isArray(pending?.songs) ||
                pending.songs.length !== MAX_SONGS
            ) {
                return false;
            }

            // A pending selection saved under a past event is
            // stale once a new event goes live - discard it rather
            // than restoring last cycle's picks.
            const activeEventId = await getOrFetchActiveEventId();

            if (
                pending.eventId !==
                undefined &&
                pending.eventId !==
                activeEventId
            ) {

                sessionStorage.removeItem(
                    "beatsInfinityPendingSongSelection"
                );

                return false;

            }

            const restoredSongs =
                pending.songs.map(
                    item => ({
                        requestId:
                            item.requestId ||
                            `pending-${item.songId}`,
                        kind:
                            kindOf(item.kind),
                        preferred:
                            kindOf(item.kind) === "duet" && Boolean(item.preferred),
                        fromPool:
                            Boolean(item.fromPool),
                        pairingId:
                            item.pairingId || null,
                        songId:
                            String(item.songId),
                        databaseSongId:
                            item.databaseSongId ||
                            String(item.songId),
                        status:
                            "Selected",
                        requestedAt:
                            null,
                        notes:
                            "Payment pending admin confirmation",
                        song:
                            normalizeSong(
                                item.song ||
                                item
                            )
                    })
                );

            setSelectedSongs(
                restoredSongs
            );

            setRequestedSongs(
                restoredSongs.map(
                    item =>
                        String(item.songId)
                )
            );

            setSubmissionComplete(
                false
            );

            setSubmissionMessage(
                "Your payment notification is pending admin confirmation."
            );

            return true;
        }
        catch (error) {
            console.error(
                "Unable to restore pending payment selection:",
                error
            );

            return false;
        }
    };


    // ==========================================================
    // INITIAL LOAD
    // ==========================================================

    // (runs below, once loadPool exists)


    // ==========================================================
    // AVAILABLE SONGS FOR PAIRING
    //
    // Up to pool.limit of the 6 duets can be taken from songs
    // the opposite gender picked. Each is reserved on the server
    // straight away (Pending, for the team to approve), so it is
    // added to the list as already saved (databaseSongId = the
    // singer's own copy of the song).
    // ==========================================================

    const [pool, setPool] = useState({
        songs: [],
        // Other men's male duets a man can join
        maleDuets: [],
        fromGender: null,
        limit: 3,
        used: 0,
        rejected: [],
        available: false
    });

    const [poolBusyId, setPoolBusyId] = useState(null);
    const [poolMessage, setPoolMessage] = useState(null);

    const poolItem = request => ({
        requestId: `pool-${request.pairing_id}`,
        kind: request.kind === "male_duet" ? "male_duet" : "duet",
        fromPool: true,
        pairingId: request.pairing_id,
        poolStatus: request.status,
        songId: String(request.requester_song_id),
        databaseSongId: String(request.requester_song_id),
        status: "Selected",
        requestedAt: null,
        notes: null,
        song: {
            id: String(request.requester_song_id),
            title: request.title,
            movie: request.movie,
            album: request.movie,
            artist: "",
            provider: "Available Songs",
            thumbnail: "",
            isDuet: true
        }
    });

    const loadPool = async ({ merge = false } = {}) => {

        const singerId = getSingerId();

        if (!singerId) return;

        try {

            const result = await getAvailableSongs(singerId);

            const requests = result.my_requests || [];

            setPool({
                songs: result.songs || [],
                maleDuets: result.male_duets || [],
                fromGender: result.from_gender,
                limit: result.limit || 3,
                used: result.used || 0,
                rejected: result.locked
                    ? []
                    : requests.filter(item => item.status === "Rejected").slice(0, 3),
                available: !result.locked
            });

            // Songs taken earlier (e.g. before a page reload) belong
            // on the list until the singer pays or removes them
            if (merge && !result.locked) {

                const active = requests.filter(item =>
                    item.status === "Pending" || item.status === "Approved"
                );

                setSelectedSongs(current => {
                    const have = new Set(current.map(item => String(item.databaseSongId || item.songId)));
                    const extra = active
                        .filter(item => !have.has(String(item.requester_song_id)))
                        .map(poolItem);
                    return extra.length ? [...current, ...extra] : current;
                });

            }

        }
        catch (error) {

            // Not fatal - singers can still type all 6 songs
            console.error("Available songs load failed:", error);
            setPool(current => ({ ...current, available: false }));

        }

    };

    // kind "male_duet" = joining another man's male duet
    const handlePoolSelect = async (song, kind = "duet") => {

        if (submissionComplete) return;

        const singerId = getSingerId();

        if (!singerId) {
            setPoolMessage({ type: "error", text: "Please log in again." });
            return;
        }

        setPoolBusyId(song.song_id);
        setPoolMessage(null);

        try {

            const result = await selectPoolSong(singerId, song.song_id, kind);

            setSelectedSongs(current => [...current, poolItem({ kind, ...result.request })]);
            setPoolMessage({ type: "success", text: result.message });

        }
        catch (error) {

            setPoolMessage({ type: "error", text: error.message || "Unable to select this song." });

        }
        finally {

            setPoolBusyId(null);
            loadPool();

        }

    };


    // ==========================================================
    // SAVED SONG LIST (draft)
    //
    // Typed songs and ★ stars are saved on the server after every
    // change, so they stay in the singer's login after leaving
    // the page, logging out or switching phones. Only this singer
    // sees them - they reach Available Songs for Pairing only once
    // the singer taps I HAVE MADE THE PAYMENT. Pool songs are
    // already saved as Pending pairings, so only their ★ is kept.
    //
    // Saving starts only after the saved list has been loaded, so
    // an empty page can never overwrite it.
    // ==========================================================

    // A typed song on the list (not yet a database song - that
    // happens at Proceed to Payment)
    const makeTypedItem = ({ title, movie, kind, preferred }) => {

        const localId = `pick-${songKey(title, movie)}`;

        return {
            requestId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${localId}`,
            songId: localId,
            kind,
            preferred: kind === "duet" && Boolean(preferred),
            status: "Selected",
            requestedAt: null,
            notes: null,
            song: {
                id: localId,
                title,
                movie,
                album: movie,
                artist: "",
                provider: "Beats Infinity",
                thumbnail: "",
                isDuet: kind !== "solo",
                isMaleDuet: kind === "male_duet"
            }
        };

    };

    const [draftReady, setDraftReady] = useState(false);
    const lastSavedDraftRef = useRef(null);
    const draftSaveChainRef = useRef(Promise.resolve());

    const draftPayloadOf = items => ({
        songs: items
            .filter(item => !item.fromPool && item.song?.title)
            .map(item => ({
                title: item.song.title,
                movie: item.song.movie || "",
                kind: kindOf(item.kind),
                preferred: isDuet(item) && Boolean(item.preferred)
            })),
        preferredPool: items
            .filter(item => item.fromPool && item.preferred && item.pairingId)
            .map(item => String(item.pairingId))
    });

    const loadDraft = async () => {

        const singerId = getSingerId();

        if (!singerId) return;

        try {

            const draft = await getSongDraft(singerId);

            if (draft.locked) return;

            const starredPool = new Set((draft.preferred_pool || []).map(String));

            setSelectedSongs(current => {

                const have = new Set(current.map(item => songKey(item.song?.title, item.song?.movie)));
                // 6 songs in all, at most 1 solo
                let total = current.length;
                let hasSolo = current.some(isSolo);

                const restored = [];

                (draft.songs || []).forEach(saved => {
                    const kind = kindOf(saved.kind);
                    const key = songKey(saved.title, saved.movie);
                    if (!saved.title || have.has(key)) return;
                    if (total >= MAX_SONGS || (kind === "solo" && hasSolo)) return;
                    have.add(key);
                    total += 1;
                    if (kind === "solo") hasSolo = true;
                    restored.push(makeTypedItem({ ...saved, kind }));
                });

                const next = [
                    ...current.map(item =>
                        item.fromPool && starredPool.has(String(item.pairingId))
                            ? { ...item, preferred: true }
                            : item
                    ),
                    ...restored
                ];

                lastSavedDraftRef.current = JSON.stringify(draftPayloadOf(next));

                return next;

            });

            setRequestedSongs(current => [
                ...current,
                ...(draft.songs || []).map(saved => `pick-${songKey(saved.title, saved.movie)}`)
            ]);

            setDraftReady(true);

        }
        catch (error) {

            // Couldn't read the saved list - don't save over it
            console.error("Loading saved songs failed:", error);

        }

    };

    useEffect(() => {

        if (!draftReady || submissionComplete) return;

        const singerId = getSingerId();

        if (!singerId) return;

        const payload = draftPayloadOf(selectedSongs);
        const text = JSON.stringify(payload);

        if (text === lastSavedDraftRef.current) return;

        lastSavedDraftRef.current = text;

        // One save at a time, in order, so a slow request can't
        // overwrite a newer list
        draftSaveChainRef.current = draftSaveChainRef.current
            .then(() => saveSongDraft(singerId, payload.songs, payload.preferredPool))
            .catch(error => {
                lastSavedDraftRef.current = null;
                console.error("Saving your songs failed:", error);
            });

    }, [selectedSongs, draftReady, submissionComplete]);


    useEffect(() => {

        loadSubmittedSongs()
            .then(() => loadPool({ merge: true }))
            .then(loadDraft);

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);


    // ==========================================================
    // ADD A PICKED SONG (from SongPicker)
    //
    // Saved to the singer's own song list (draft) straight away -
    // other singers see it only after I HAVE MADE THE PAYMENT.
    // Returns an error message, or null when added.
    // ==========================================================

    const addPickedSong =
        async ({ title, movie, kind }) => {

            if (submissionComplete) {
                return "Your songs are already submitted.";
            }

            const key = songKey(title, movie);

            if (
                selectedSongs.some(
                    item => songKey(item.song?.title, item.song?.movie) === key
                )
            ) {
                return "You've already added this song.";
            }

            // 6 songs in all - duets, male duets and the solo together
            if (selectedSongs.length >= MAX_SONGS) {

                return `You've already added all ${MAX_SONGS} songs.`;

            }

            if (kind === "male_duet" && !isMaleSinger) {

                return "Male duets are only for male singers.";

            }

            if (kind === "solo") {

                if (!isMaleSinger) {
                    return "Solo songs are only for male singers.";
                }

                if (selectedSongs.some(isSolo)) {
                    return "You've already added your solo song.";
                }

            }

            // No-duplicates rule (from the events where it's on):
            // a song another singer already picked can't be typed in
            const singerId = getSingerId();

            if (singerId) {

                try {

                    let check = await checkSongDuplicate(singerId, title, movie);

                    if (check.blocked) {
                        return check.message || "A similar song already exists in the catalogue.";
                    }

                    if (check.needs_confirmation) {

                        const other = `"${check.match.title}"${check.match.movie ? ` (${check.match.movie})` : ""}`;

                        const different = window.confirm(
                            `Another singer picked ${other}.\n\n` +
                            `Is your song "${title}" (${movie}) a DIFFERENT song?\n\n` +
                            "OK = Yes, it's a different song - add it\n" +
                            "Cancel = No, it's the same song"
                        );

                        if (!different) {
                            return `${other} is already picked by another singer - please choose a different song.`;
                        }

                        check = await checkSongDuplicate(singerId, title, movie, true);

                    }

                }
                catch (error) {

                    // The payment step checks again - don't block here
                    console.error("Duplicate check failed:", error);

                }

            }

            const item = makeTypedItem({ title, movie, kind });

            setSelectedSongs(current => [...current, item]);

            setRequestedSongs(current => [...current, item.songId]);

            return null;

        };


    // ==========================================================
    // ★ PREFERRED - up to MAX_PREFERRED duets, local until
    // Proceed to Payment (saved with the payment).
    // ==========================================================

    const [preferredNotice, setPreferredNotice] =
        useState("");

    const togglePreferred =
        requestId => {

            if (submissionComplete) {
                return;
            }

            const item = selectedSongs.find(entry => entry.requestId === requestId);

            if (!item || !isDuet(item)) {
                return;
            }

            const starredCount =
                selectedSongs.filter(entry => isDuet(entry) && entry.preferred).length;

            if (!item.preferred && starredCount >= MAX_PREFERRED) {
                setPreferredNotice(
                    `You can star up to ${MAX_PREFERRED} songs. Tap a ★ to remove it first.`
                );
                return;
            }

            setPreferredNotice("");

            setSelectedSongs(current =>
                current.map(entry =>
                    entry.requestId === requestId
                        ? { ...entry, preferred: !entry.preferred }
                        : entry
                )
            );

        };


    // ==========================================================
    // REMOVE SELECTED SONG
    //
    // IMPORTANT:
    //
    // NO DATABASE DELETE.
    //
    // The song has not been submitted yet.
    // ==========================================================

    const removeSelectedSong =
        async requestId => {

            if (
                !requestId
            ) {

                return;

            }


            if (
                submissionComplete
            ) {

                return;

            }


            const confirmed =
                window.confirm(
                    "Remove this song from your selected songs?"
                );


            if (
                !confirmed
            ) {

                return;

            }


            setRemovingRequestId(
                requestId
            );


            try {

                const removedSong =
                    selectedSongs.find(
                        item =>
                            item.requestId ===
                            requestId
                    );


                // Taken from Available Songs - give it back first
                if (removedSong?.fromPool) {
                    await releasePoolSong(getSingerId(), removedSong.pairingId);
                    loadPool();
                }

                // ------------------------------------------------
                // LOCAL REMOVE ONLY
                // ------------------------------------------------

                setSelectedSongs(
                    current =>
                        current.filter(
                            item =>
                                item.requestId !==
                                requestId
                        )
                );


                if (
                    removedSong
                ) {

                    setRequestedSongs(
                        current =>
                            current.filter(
                                id =>
                                    id !==
                                    String(
                                        removedSong.songId
                                    )
                            )
                    );

                }


                console.log(
                    "🗑️ SONG REMOVED LOCALLY:",
                    removedSong?.song?.title
                );


            }

            catch (
                error
            ) {

                console.error(
                    "Remove song failed:",
                    error
                );


                alert(
                    error.message ||
                    "Unable to remove song."
                );

            }

            finally {

                setRemovingRequestId(
                    null
                );

            }

        };


    // ==========================================================
    // OPEN SUBMISSION DIALOG
    //
    // EXACTLY 6 DUETS REQUIRED (solo optional).
    // ==========================================================

    const openSubmitDialog =
        () => {

            setSubmissionError("");


            const songTotal =
                selectedSongs.length;

            if (
                songTotal !==
                MAX_SONGS
            ) {

                setSubmissionError(
                    `Please add all ${MAX_SONGS} songs before submitting. You currently have ${songTotal}/${MAX_SONGS}.`
                );

                return;

            }


            if (
                submissionComplete
            ) {

                return;

            }


            setSubmitDialogOpen(
                true
            );

        };


    // ==========================================================
    // CLOSE SUBMISSION DIALOG
    // ==========================================================

    const closeSubmitDialog =
        () => {

            if (
                submittingSongs
            ) {

                return;

            }


            setSubmitDialogOpen(
                false
            );

        };


    // ==========================================================
    // PROCEED TO PAYMENT
    //
    // IMPORTANT:
    //
    // Selecting songs does NOT create song_requests.
    //
    // Here we only make sure the selected songs exist in `songs`,
    // save their real database UUIDs locally, and open the
    // payment page.
    //
    // song_requests are created ONLY after admin confirms payment.
    // ==========================================================

    const submitSongsForPairing =
    async () => {

        const songTotal =
            selectedSongs.length;

        if (
            songTotal !== MAX_SONGS
        ) {
            setSubmissionError(
                `Please add all ${MAX_SONGS} songs before continuing. You currently have ${songTotal}/${MAX_SONGS}.`
            );

            return;
        }


        const singerId =
            getSingerId();


        if (!singerId) {
            setSubmissionError(
                "Unable to identify the logged-in singer. Please log in again."
            );

            return;
        }


        setSubmittingSongs(true);
        setSubmissionError("");


        try {
            const databaseSongs = [];

            // Scope any newly-created songs rows to whichever event
            // is currently active, so pairing/reporting can tell
            // this selection cycle apart from past events. Falls
            // back to null (unscoped/legacy) if none is active yet.
            const activeEventId = await getOrFetchActiveEventId();


            // --------------------------------------------------
            // SAVE / VALIDATE THE FIVE SONGS
            // --------------------------------------------------

            for (
                const selectedItem
                of selectedSongs
            ) {
                const song =
                    selectedItem.song ||
                    {};

                // If this item already has a real database UUID,
                // do not create another songs row.
                if (
                    selectedItem.databaseSongId
                ) {
                    databaseSongs.push({
                        localItem:
                            selectedItem,
                        databaseSong:
                            song,
                        databaseSongId:
                            String(
                                selectedItem.databaseSongId
                            )
                    });

                    continue;
                }


                const songPayload = {
                    title:
                        song.title ||
                        "Unknown Song",
                    movie:
                        song.movie ||
                        null,
                    album:
                        song.album ||
                        song.movie ||
                        null,
                    music_director:
                        song.artist ||
                        null,
                    language:
                        "Tamil",
                    year:
                        null,
                    duration:
                        null,
                    thumbnail:
                        song.thumbnail ||
                        "",
                    provider:
                        song.provider ||
                        "Music Provider",
                    karaoke_available:
                        true,
                    difficulty:
                        "Medium",
                    male_singers:
                        [],
                    female_singers:
                        [],
                    theme_tags:
                        [],
                    is_duet:
                        !isSolo(selectedItem),
                    song_type:
                        isSolo(selectedItem)
                            ? "Solo"
                            : "Duet",
                    event_id:
                        activeEventId
                };


                const songResponse =
                    await fetch(
                        `${API_URL}/songs`,
                        {
                            method:
                                "POST",
                            headers: {
                                "Content-Type":
                                    "application/json"
                            },
                            body:
                                JSON.stringify(
                                    songPayload
                                )
                        }
                    );


                const songData =
                    await songResponse.json();


                if (
                    !songResponse.ok ||
                    !songData.success ||
                    !songData.song?.id
                ) {
                    throw new Error(
                        songData.message ||
                        `Unable to save song "${song.title}".`
                    );
                }


                databaseSongs.push({
                    localItem:
                        selectedItem,
                    databaseSong:
                        songData.song,
                    databaseSongId:
                        String(
                            songData.song.id
                        )
                });
            }


            if (
                databaseSongs.length !==
                selectedSongs.length
            ) {
                throw new Error(
                    "Unable to save the selected songs."
                );
            }


            // --------------------------------------------------
            // SAVE PAYMENT-PENDING SELECTION
            // --------------------------------------------------

            const pendingSelection = {
                singerId,
                eventId:
                    activeEventId,
                createdAt:
                    new Date().toISOString(),
                songs:
                    databaseSongs.map(
                        (item, index) => ({
                            requestId:
                                `payment-${Date.now()}-${index}`,
                            kind:
                                kindOf(item.localItem.kind),
                            preferred:
                                isDuet(item.localItem) &&
                                Boolean(item.localItem.preferred),
                            fromPool:
                                Boolean(item.localItem.fromPool),
                            pairingId:
                                item.localItem.pairingId || null,
                            songId:
                                item.databaseSongId,
                            databaseSongId:
                                item.databaseSongId,
                            title:
                                item.databaseSong?.title ||
                                item.localItem?.song?.title ||
                                "Selected Song",
                            movie:
                                item.databaseSong?.movie ||
                                item.localItem?.song?.movie ||
                                "",
                            song:
                                item.databaseSong ||
                                item.localItem?.song ||
                                {}
                        })
                    )
            };


            sessionStorage.setItem(
                "beatsInfinityPendingSongSelection",
                JSON.stringify(
                    pendingSelection
                )
            );


            console.log(
                "💳 Songs prepared for payment:",
                pendingSelection
            );


            setSubmitDialogOpen(false);


            navigate(
                "/singer-payment"
            );
        }
        catch (error) {
            console.error(
                "❌ PAYMENT PREPARATION ERROR:",
                error
            );

            setSubmissionError(
                error.message ||
                "Unable to continue to payment."
            );
        }
        finally {
            setSubmittingSongs(false);
        }
    };


    // ==========================================================
    // RENDER
    // ==========================================================

    const duetSongs = selectedSongs.filter(isDuet);
    const maleDuetSongs = selectedSongs.filter(isMaleDuet);
    const soloSong = selectedSongs.find(isSolo) || null;

    // 6 songs in all - duets + male duets + the solo
    const songTotal = selectedSongs.length;
    const songsFull = songTotal >= MAX_SONGS;

    const remaining = Math.max(MAX_SONGS - songTotal, 0);
    const progressPercent = Math.min((songTotal / MAX_SONGS) * 100, 100);

    const starredCount = duetSongs.filter(item => item.preferred).length;

    const renderStar = item => {

        if (!isDuet(item)) {
            return null;
        }

        if (submissionComplete) {
            return item.preferred ? (
                <span className="song-row-star is-on is-static" title="Your preferred song" aria-label="Preferred song">★</span>
            ) : null;
        }

        const full = !item.preferred && starredCount >= MAX_PREFERRED;

        return (
            <button
                type="button"
                className={`song-row-star${item.preferred ? " is-on" : ""}${full ? " is-full" : ""}`}
                onClick={() => togglePreferred(item.requestId)}
                aria-pressed={Boolean(item.preferred)}
                aria-label={item.preferred ? "Remove from preferred songs" : "Mark as preferred song"}
                title={
                    item.preferred
                        ? "Preferred - tap to remove"
                        : full
                            ? `You've starred ${MAX_PREFERRED} songs already`
                            : "Tap to mark as a preferred song"
                }
            >
                {item.preferred ? "★" : "☆"}
            </button>
        );

    };

    const renderSongRow = (item, { onAction, actionLabel, actionBusy, actionDisabled, actionVariant, statusLabel }) => {

        const song = item.song || {};

        return (

            <div className={`song-row${item.preferred ? " is-preferred" : ""}`} key={item.requestId || item.id}>


                {song.thumbnail ? (
                    <img src={song.thumbnail} alt={song.title} className="song-row-thumb" />
                ) : (
                    <div className="song-row-thumb song-row-thumb-fallback">🎵</div>
                )}

                <div className="song-row-info">
                    <div className="song-row-title">
                        <span>{song.title || "Unknown Song"}</span>
                        {renderStar(item)}
                    </div>
                    <div className="song-row-subtitle">
                        {song.movie
                            ? `Movie: ${song.movie}`
                            : song.music_director || song.artist || ""}
                    </div>
                    {statusLabel && (
                        <div className="song-row-status">
                            {statusLabel}
                            {item.preferred ? " · ★ Preferred" : ""}
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    className={`song-row-action ${actionVariant || ""}`}
                    onClick={onAction}
                    disabled={actionDisabled}
                >
                    {actionBusy ? "..." : actionLabel}
                </button>

            </div>

        );

    };

    const renderSelectedRow = item => {

        const isRemoving = removingRequestId === item.requestId;
        const isSubmitted =
            item.status === "Submitted for Pairing" ||
            item.status === "Submitted";

        return renderSongRow(item, {
            onAction: () => removeSelectedSong(item.requestId),
            actionLabel: isRemoving ? "Removing" : "Remove",
            actionBusy: isRemoving,
            actionDisabled: submissionComplete || isRemoving,
            actionVariant: "danger",
            statusLabel: isSubmitted
                ? isSolo(item) ? "Submitted (solo)" : isMaleDuet(item) ? "Submitted (male duet)" : "Submitted for pairing"
                : item.fromPool
                    ? item.poolStatus === "Approved"
                        ? "From Available Songs · approved"
                        : "From Available Songs · awaiting team approval"
                    : "Added"
        });

    };

    return (

        <section className="my-songs-section">

            {/* After payment: change songs that aren't paired yet */}
            <ChangeMySongs singerId={getSingerId()} onActiveChange={setAfterPayment} />

            {!afterPayment && (<>

            {/* ==================================================
                SELECTED SONGS
            ================================================== */}

            <div className="selected-songs-section">

                <div className="my-songs-panel-header">
                    <h2>My Songs</h2>
                    <span className="my-songs-panel-count">
                        {songTotal}/{MAX_SONGS} songs
                    </span>
                </div>

                <div className="songs-progress-track">
                    <div className="songs-progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>

                <p className="song-search-hint">
                    {isMaleSinger
                        ? `Add ${MAX_SONGS} songs in all - duets (up to ${pool.limit} from Available Songs for Pairing), male duets to sing with another man, and 1 solo if you like.`
                        : `Add ${MAX_SONGS} duet songs - up to ${pool.limit} from Available Songs for Pairing, the rest typed in.`}
                    {" "}More choices help us find you the best duet partners.
                </p>

                {loadingSelectedSongs && (
                    <div className="no-songs-compact">Loading your songs...</div>
                )}

                {!loadingSelectedSongs && selectedSongs.length === 0 && (
                    <div className="no-songs-compact">
                        No songs added yet - type a song name below to add your first one.
                    </div>
                )}

                {!loadingSelectedSongs && duetSongs.length > 0 && (


                    <>

                        <h3 className="my-songs-group-title">Duet songs</h3>

                        {!submissionComplete && (
                            <p className="song-preferred-hint">
                                ☆ Click the Star option if you want to make it a preferred song.
                                This is only applicable for {MAX_PREFERRED} songs of your choice.
                                <b> {starredCount}/{MAX_PREFERRED} starred</b>
                            </p>
                        )}

                        {preferredNotice && !submissionComplete && (
                            <div className="songs-status-banner error">{preferredNotice}</div>
                        )}

                        <div className="song-row-list">
                            {duetSongs.map(item => renderSelectedRow(item))}
                        </div>

                    </>

                )}

                {!loadingSelectedSongs && maleDuetSongs.length > 0 && (

                    <>

                        <h3 className="my-songs-group-title">Male duets (with another male singer)</h3>

                        <div className="song-row-list">
                            {maleDuetSongs.map(item => renderSelectedRow(item))}
                        </div>

                    </>

                )}

                {!loadingSelectedSongs && soloSong && (

                    <>

                        <h3 className="my-songs-group-title">Solo song (optional)</h3>

                        <div className="song-row-list">
                            {renderSelectedRow(soloSong)}
                        </div>

                    </>

                )}

                {!loadingSelectedSongs && selectedSongs.length > 0 && (

                    submissionComplete ? (

                        <div className="songs-status-banner success">
                            ✅ Songs submitted - {submissionMessage}
                        </div>

                    ) : (

                        <>

                            {submissionError && (
                                <div className="songs-status-banner error">{submissionError}</div>
                            )}

                            <button
                                type="button"
                                className="proceed-payment-btn"
                                onClick={openSubmitDialog}
                                disabled={submittingSongs || songTotal !== MAX_SONGS}
                            >
                                {songTotal === MAX_SONGS
                                    ? "Proceed to Payment"
                                    : `Add ${remaining} more song${remaining === 1 ? "" : "s"} to continue`}
                            </button>

                        </>

                    )

                )}

            </div>


            {/* ==================================================
                ADD A SONG
            ================================================== */}

            {!submissionComplete && !loadingSelectedSongs && pool.available && (

                <div className="song-search-section">

                    {poolMessage && (
                        <div className={`songs-status-banner ${poolMessage.type}`}>
                            {poolMessage.text}
                        </div>
                    )}

                    <AvailableSongs
                        songs={pool.songs}
                        fromGender={pool.fromGender}
                        limit={pool.limit}
                        used={pool.used}
                        duetsFull={songsFull}
                        myTitles={new Set(selectedSongs.map(item => String(item.song?.title || "").trim().toLowerCase()))}
                        busySongId={poolBusyId}
                        rejected={pool.rejected}
                        onSelect={handlePoolSelect}
                    />

                    {isMaleSinger && (
                        <AvailableSongs
                            variant="male_duet"
                            songs={pool.maleDuets}
                            duetsFull={songsFull}
                            myTitles={new Set(selectedSongs.map(item => String(item.song?.title || "").trim().toLowerCase()))}
                            busySongId={poolBusyId}
                            rejected={[]}
                            onSelect={song => handlePoolSelect(song, "male_duet")}
                        />
                    )}

                </div>

            )}

            {!submissionComplete && !loadingSelectedSongs && (

                <div className="song-search-section">

                    <div className="my-songs-panel-header">
                        <h2>Add a Song</h2>
                    </div>

                    <p className="songs-visibility-note">
                        ℹ️ Your songs are saved in your login - only you can see them until you pay.
                        They are shown to other singers in Available Songs for Pairing (without your
                        name) only after you tap <b>I HAVE MADE THE PAYMENT</b>.
                    </p>

                    <SongPicker
                        isMale={isMaleSinger}
                        songCount={songTotal}
                        songLimit={MAX_SONGS}
                        hasSolo={Boolean(soloSong)}
                        disabled={submittingSongs}
                        onAdd={addPickedSong}
                    />

                    {songsFull && (
                        <p className="song-search-hint">
                            ✅ All songs added - tap Proceed to Payment above.
                        </p>
                    )}

                </div>

            )}


            </>)}

            {/* ==================================================
                SUBMISSION CONFIRMATION DIALOG
            ================================================== */}

            <Dialog open={submitDialogOpen} onClose={closeSubmitDialog} fullWidth maxWidth="sm">

                <DialogTitle>Confirm Your Songs</DialogTitle>

                <DialogContent>
                    <p>
                        You're about to lock in your {songTotal} songs
                        ({[
                            duetSongs.length ? `${duetSongs.length} duet${duetSongs.length === 1 ? "" : "s"}` : "",
                            maleDuetSongs.length ? `${maleDuetSongs.length} male duet${maleDuetSongs.length === 1 ? "" : "s"}` : "",
                            soloSong ? "1 solo" : ""
                        ].filter(Boolean).join(" + ")}) for payment and pairing.
                    </p>
                    <p>Make sure your selection is correct - it can't be changed after this.</p>

                    {submissionError && (
                        <p className="dialog-error-text">{submissionError}</p>
                    )}
                </DialogContent>

                <DialogActions>

                    <Button onClick={closeSubmitDialog} disabled={submittingSongs}>
                        Cancel
                    </Button>

                    <Button
                        variant="contained"
                        onClick={submitSongsForPairing}
                        disabled={submittingSongs || songTotal !== MAX_SONGS}
                    >
                        {submittingSongs ? "Submitting..." : "Proceed to Payment"}
                    </Button>

                </DialogActions>

            </Dialog>

        </section>

    );

}


export default MySongs;
