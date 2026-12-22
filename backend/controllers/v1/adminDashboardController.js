const { supabase } = require("../../config/supabase");
const { addPairedPartners } = require("../../utils/pairedSongs");

// ==========================================================
// BEATS INFINITY - ADMIN DASHBOARD CONTROLLER
// ==========================================================
//
// Singer / Song 1-5 / Payment Status overview.
//
// IMPORTANT:
//
// Songs are sourced from payments.selected_song_ids, NOT
// song_requests. song_requests rows only exist once a payment
// has been marked "Paid" (the confirm_payment_and_submit_songs
// RPC creates them). Admin needs to see a singer's 5 selected
// songs as soon as they submit payment, even while it is still
// "Pending" - so the dashboard reads directly from the latest
// payment per singer.
// ==========================================================


// ==========================================================
// GET SINGERS OVERVIEW
//
// GET /api/v1/admin/singers-overview
// ==========================================================

const getSingersOverview = async (req, res) => {

    try {

        // --------------------------------------------------
        // LATEST PAYMENT PER (SINGER, EVENT)
        //
        // Scoped to one or more events when ?event_id= is given
        // (comma-separated for a multi-event comparison, up to 3)
        // - the overview otherwise mixes every event's payments
        // together, which is only meaningful for the currently
        // active event's day-to-day admin work. Keying by the
        // (singer, event) pair rather than singer alone means a
        // singer who took part in more than one selected event
        // gets one row per event, not just their latest ever.
        // --------------------------------------------------

        const eventIds = (req.query.event_id || "")
            .split(",")
            .map(value => value.trim())
            .filter(Boolean);

        let paymentsQuery = supabase

            .from("payments")

            // "*" so preferred_song_ids (★) comes along when that
            // column exists, without failing when it doesn't
            .select("*")

            .order(
                "created_at",
                { ascending: false }
            );

        if (eventIds.length > 0) {

            paymentsQuery = paymentsQuery.in("event_id", eventIds);

        }

        const {
            data: payments,
            error: paymentsError
        } = await paymentsQuery;


        if (paymentsError) {

            console.error(
                "ADMIN OVERVIEW - PAYMENTS:",
                paymentsError
            );

            return res.status(500).json({

                success: false,

                message:
                    "Unable to load payments.",

                error:
                    paymentsError.message

            });

        }


        const latestPaymentByKey =
            new Map();


        (payments || []).forEach(
            payment => {

                const key =
                    `${payment.singer_id}:${payment.event_id || "none"}`;

                if (
                    !latestPaymentByKey.has(
                        key
                    )
                ) {

                    latestPaymentByKey.set(
                        key,
                        payment
                    );

                }

            }
        );


        const paymentKeys =
            [...latestPaymentByKey.keys()];


        if (paymentKeys.length === 0) {

            return res.status(200).json({

                success: true,

                singers: []

            });

        }


        const singerIds =
            [
                ...new Set(
                    [...latestPaymentByKey.values()].map(
                        payment => payment.singer_id
                    )
                )
            ];


        // --------------------------------------------------
        // EVENT NAMES (for display / Excel "Event Name" column)
        // --------------------------------------------------

        const resultEventIds =
            [
                ...new Set(
                    [...latestPaymentByKey.values()]
                        .map(payment => payment.event_id)
                        .filter(Boolean)
                )
            ];

        let eventNameById = new Map();

        if (resultEventIds.length > 0) {

            const { data: eventRows, error: eventsError } = await supabase
                .from("events")
                .select("id,name")
                .in("id", resultEventIds);

            if (eventsError) {

                console.error(
                    "ADMIN OVERVIEW - EVENTS:",
                    eventsError
                );

            }
            else {

                eventNameById = new Map(
                    (eventRows || []).map(event => [event.id, event.name])
                );

            }

        }


        // --------------------------------------------------
        // SINGERS
        // --------------------------------------------------

        const {
            data: singers,
            error: singersError
        } = await supabase

            .from("singers")

            .select(
                "id,singer_name,mobile_number,gender"
            )

            .in(
                "id",
                singerIds
            );


        if (singersError) {

            console.error(
                "ADMIN OVERVIEW - SINGERS:",
                singersError
            );

            return res.status(500).json({

                success: false,

                message:
                    "Unable to load singers.",

                error:
                    singersError.message

            });

        }


        // --------------------------------------------------
        // SONGS
        // --------------------------------------------------

        const allSongIds =
            [
                ...new Set(

                    (payments || [])

                        .flatMap(
                            payment =>
                                Array.isArray(
                                    payment.selected_song_ids
                                )
                                    ? payment.selected_song_ids
                                    : []
                        )

                )

            ];


        let songs = [];


        if (allSongIds.length > 0) {

            const {
                data: songRows,
                error: songsError
            } = await supabase

                .from("songs")

                .select(
                    "id,title,movie"
                )

                .in(
                    "id",
                    allSongIds
                );


            if (songsError) {

                console.error(
                    "ADMIN OVERVIEW - SONGS:",
                    songsError
                );

                return res.status(500).json({

                    success: false,

                    message:
                        "Unable to load songs.",

                    error:
                        songsError.message

                });

            }


            songs =
                songRows || [];

        }


        const songMap =
            new Map(
                songs.map(
                    song => [song.id, song]
                )
            );


        const singerMap =
            new Map(
                (singers || []).map(
                    singer => [singer.id, singer]
                )
            );


        // --------------------------------------------------
        // BUILD ROWS - one per (singer, event) pair
        // --------------------------------------------------

        const rows =
            paymentKeys

                .map(
                    key => {

                        const payment =
                            latestPaymentByKey.get(key);

                        const singer =
                            singerMap.get(payment.singer_id);


                        if (!singer) {

                            return null;

                        }


                        const songs =
                            (
                                Array.isArray(
                                    payment.selected_song_ids
                                )
                                    ? payment.selected_song_ids
                                    : []
                            )

                                .map(
                                    songId => ({

                                        song_id:
                                            songId,

                                        title:
                                            songMap.get(songId)?.title ||
                                            null,

                                        movie:
                                            songMap.get(songId)?.movie ||
                                            null,

                                        // starred by the singer as a top pick
                                        preferred:
                                            Array.isArray(payment.preferred_song_ids) &&
                                            payment.preferred_song_ids.map(String).includes(String(songId))

                                    })
                                );


                        return {

                            singer_id:
                                payment.singer_id,

                            singer_name:
                                singer.singer_name,

                            mobile_number:
                                singer.mobile_number,

                            gender:
                                singer.gender,

                            songs,

                            payment_id:
                                payment.id,

                            payment_status:
                                payment.status,

                            payment_type:
                                payment.payment_type || null,

                            payment_amount:
                                payment.amount,

                            event_id:
                                payment.event_id || null,

                            event_name:
                                eventNameById.get(payment.event_id) || "—"

                        };

                    }

                )

                .filter(
                    row => row !== null
                )

                .sort(
                    (a, b) =>
                        a.singer_name.localeCompare(
                            b.singer_name
                        ) ||
                        a.event_name.localeCompare(
                            b.event_name
                        )
                );


        // Songs already in an approved pairing (Registrations page
        // highlights them). Only extra detail - if it can't be
        // loaded, the overview is still returned without it.

        try {

            await addPairedPartners(rows, resultEventIds);

        }
        catch (pairedError) {

            console.error(
                "ADMIN OVERVIEW - PAIRED SONGS:",
                pairedError
            );

        }


        return res.status(200).json({

            success: true,

            singers:
                rows

        });

    }

    catch (error) {

        console.error(
            "ADMIN OVERVIEW EXCEPTION:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Internal server error.",

            error:
                error.message

        });

    }

};


// ==========================================================
// GET ALL SINGERS (ROSTER)
//
// GET /api/v1/admin/singers
//
// Every registered singer, regardless of payment status -
// for the "who is enrolled" roster view (name, gender, DOB,
// mobile). Not filtered by song selection / payment like
// getSingersOverview above.
// ==========================================================

const getAllSingers = async (req, res) => {

    try {

        const {
            data: singers,
            error
        } = await supabase

            .from("singers")

            .select(
                "id,singer_name,gender,date_of_birth,mobile_number,created_at"
            )

            .order(
                "singer_name",
                { ascending: true }
            );


        if (error) {

            console.error(
                "GET ALL SINGERS:",
                error
            );

            return res.status(500).json({

                success: false,

                message:
                    "Unable to load singers.",

                error:
                    error.message

            });

        }


        return res.status(200).json({

            success: true,

            singers:
                singers || []

        });

    }

    catch (error) {

        console.error(
            "GET ALL SINGERS EXCEPTION:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Internal server error.",

            error:
                error.message

        });

    }

};


// ==========================================================
// BULK UPDATE SINGERS (Excel import)
//
// PUT /api/v1/admin/singers/bulk
//
// Body: { rows: [{ id, singer_name, gender, date_of_birth,
//                   mobile_number }] }
//
// Each row is matched to an existing singer by id - this
// endpoint never creates new singers (registration must go
// through the OTP flow). Rows without a recognized id are
// reported back as errors rather than silently skipped.
// ==========================================================

const ALLOWED_BULK_SINGER_FIELDS = [
    "singer_name",
    "gender",
    "date_of_birth",
    "mobile_number"
];

// Phone: digits only, last 10 (drops a +91 / 0 prefix)
const cleanMobile = value => String(value || "").replace(/\D/g, "").slice(-10);

// Date of birth: "YYYY-MM-DD", a date in the past
const cleanDob = value => {
    const text = String(value || "").trim();
    let date = null;

    if (/^\d{4}-\d{2}-\d{2}$/.test(text.slice(0, 10))) {
        date = new Date(`${text.slice(0, 10)}T00:00:00Z`);
    }
    else if (text) {
        // e.g. a date cell from Excel
        const parsed = new Date(text);
        if (!Number.isNaN(parsed.getTime())) date = parsed;
    }

    if (!date || Number.isNaN(date.getTime())) return null;
    if (date.getTime() > Date.now() || date.getUTCFullYear() < 1900) return null;

    return date.toISOString().slice(0, 10);
};

const bulkUpdateSingers = async (req, res) => {

    try {

        const rows = Array.isArray(req.body?.rows)
            ? req.body.rows
            : [];

        if (rows.length === 0) {

            return res.status(400).json({
                success: false,
                message: "No rows provided."
            });

        }

        const results = [];

        for (const row of rows) {

            const id = String(row.id || "").trim();

            if (!id) {

                results.push({
                    id: null,
                    status: "error",
                    message: "Missing singer id - row skipped."
                });

                continue;

            }

            const updateData = {};

            ALLOWED_BULK_SINGER_FIELDS.forEach(field => {

                if (row[field] !== undefined && row[field] !== null && String(row[field]).trim() !== "") {

                    updateData[field] = String(row[field]).trim();

                }

            });

            if (Object.keys(updateData).length === 0) {

                results.push({
                    id,
                    status: "error",
                    message: "No editable fields provided."
                });

                continue;

            }

            if (updateData.mobile_number !== undefined) {
                const mobile = cleanMobile(updateData.mobile_number);
                if (!/^\d{10}$/.test(mobile)) {
                    results.push({ id, status: "error", message: "Mobile number must have 10 digits." });
                    continue;
                }
                updateData.mobile_number = mobile;
            }

            if (updateData.date_of_birth !== undefined) {
                const dob = cleanDob(updateData.date_of_birth);
                if (!dob) {
                    results.push({ id, status: "error", message: "Date of birth must be a past date (YYYY-MM-DD)." });
                    continue;
                }
                updateData.date_of_birth = dob;
            }

            if (updateData.gender !== undefined) {
                const g = updateData.gender.toLowerCase();
                if (g !== "male" && g !== "female") {
                    results.push({ id, status: "error", message: "Gender must be Male or Female." });
                    continue;
                }
                updateData.gender = g === "male" ? "Male" : "Female";
            }

            updateData.updated_at = new Date().toISOString();

            const { data, error } = await supabase
                .from("singers")
                .update(updateData)
                .eq("id", id)
                .select("id,singer_name")
                .maybeSingle();

            if (error) {

                results.push({
                    id,
                    status: "error",
                    message: error.code === "23505"
                        ? "That mobile number is already used by another singer."
                        : error.message
                });

                continue;

            }

            if (!data) {

                results.push({
                    id,
                    status: "error",
                    message: "Singer not found."
                });

                continue;

            }

            results.push({
                id,
                status: "updated",
                message: `Updated ${data.singer_name}.`
            });

        }

        const updated = results.filter(row => row.status === "updated").length;
        const failed = results.length - updated;

        return res.status(200).json({
            success: true,
            message: `${updated} singer(s) updated, ${failed} failed.`,
            results
        });

    }

    catch (error) {

        console.error(
            "BULK UPDATE SINGERS EXCEPTION:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Internal server error.",
            error: error.message
        });

    }

};


module.exports = {
    getSingersOverview,
    getAllSingers,
    bulkUpdateSingers
};
