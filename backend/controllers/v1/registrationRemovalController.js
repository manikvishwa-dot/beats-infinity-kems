const { supabase } = require("../../config/supabase");
const { releaseWallet } = require("../../services/walletService");

// ==========================================================
// REMOVE A SINGER'S REGISTRATION FROM ONE EVENT (admin)
// ==========================================================
//
// GET    /api/v1/admin/registrations/:singerId/:eventId/removal
//        Preview only - what would be removed. Changes nothing.
// DELETE /api/v1/admin/registrations/:singerId/:eventId
//        Removes it.
//
// Removes, for that singer and that event only:
//   - their payments (any wallet money a payment used goes back
//     to their wallet first; wallet refunds are kept)
//   - their song requests and saved song list (draft)
//   - every pairing they are in, including Available Songs picks
//     (their partners' songs go back to "not paired")
//   - their Final List roster entry and Final List queue/done marks
//   - their own song copies for the event, when nothing else uses them
//
// The singer's account, their other events and their wallet
// refunds are NOT touched. Logged in the pairing change log.
// ==========================================================

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const httpError = (status, message) =>
    Object.assign(new Error(message), { status });

const missingTable = (error, table) =>
    Boolean(error) && new RegExp(table, "i").test(error.message || "") &&
    /exist|find|schema cache/i.test(error.message || "");

const idList = values =>
    [...new Set((values || []).filter(Boolean).map(String))];

const inChunks = async (ids, run) => {
    for (let i = 0; i < ids.length; i += 200) await run(ids.slice(i, i + 200));
};


// ----------------------------------------------------------
// Everything linked to (singer, event)
// ----------------------------------------------------------

const loadPlan = async (singerId, eventId) => {

    if (!UUID.test(singerId || "") || !UUID.test(eventId || "")) {
        throw httpError(400, "A valid singer and event are required.");
    }

    const [{ data: singer, error: singerError }, { data: event, error: eventError }] = await Promise.all([
        supabase.from("singers").select("id,singer_name,gender").eq("id", singerId).maybeSingle(),
        supabase.from("events").select("id,name").eq("id", eventId).maybeSingle()
    ]);

    if (singerError) throw singerError;
    if (eventError) throw eventError;
    if (!singer) throw httpError(404, "Singer not found.");
    if (!event) throw httpError(404, "Event not found.");

    const { data: payments, error: paymentsError } = await supabase
        .from("payments")
        .select("id,singer_id,event_id,status,amount,wallet_amount,payment_type,selected_song_ids,solo_song_id")
        .eq("singer_id", singerId)
        .eq("event_id", eventId);

    if (paymentsError) throw paymentsError;

    const { data: requests, error: requestsError } = await supabase
        .from("song_requests")
        .select("id,song_id")
        .eq("singer_id", singerId)
        .eq("event_id", eventId);

    if (requestsError) throw requestsError;

    const { data: pairings, error: pairingsError } = await supabase
        .from("pairings")
        .select("id,song_id,male_singer_id,female_singer_id,status,source,requested_by,requester_song_id")
        .eq("event_id", eventId)
        .or(`male_singer_id.eq.${singerId},female_singer_id.eq.${singerId},requested_by.eq.${singerId}`);

    if (pairingsError) throw pairingsError;

    // names for the preview (admin-only)
    const partnerIds = idList((pairings || []).flatMap(row => [row.male_singer_id, row.female_singer_id]))
        .filter(id => id !== singerId);
    const pairSongIds = idList((pairings || []).map(row => row.song_id));

    const [{ data: partners }, { data: pairSongs }] = await Promise.all([
        partnerIds.length
            ? supabase.from("singers").select("id,singer_name").in("id", partnerIds)
            : Promise.resolve({ data: [] }),
        pairSongIds.length
            ? supabase.from("songs").select("id,title,movie").in("id", pairSongIds)
            : Promise.resolve({ data: [] })
    ]);

    const partnerName = new Map((partners || []).map(row => [row.id, row.singer_name]));
    const songTitle = new Map((pairSongs || []).map(row => [row.id, row.title]));

    const { data: draft, error: draftError } = await supabase
        .from("song_drafts")
        .select("singer_id")
        .eq("singer_id", singerId)
        .eq("event_id", eventId)
        .maybeSingle();

    if (draftError && !missingTable(draftError, "song_drafts")) throw draftError;

    const { data: roster, error: rosterError } = await supabase
        .from("event_singers")
        .select("id")
        .eq("singer_id", singerId)
        .eq("event_id", eventId)
        .maybeSingle();

    if (rosterError && !missingTable(rosterError, "event_singers")) throw rosterError;

    // The singer's own song copies for this event
    const ownSongIds = idList([
        ...(payments || []).flatMap(payment => [
            ...(Array.isArray(payment.selected_song_ids) ? payment.selected_song_ids : []),
            payment.solo_song_id
        ]),
        ...(requests || []).map(row => row.song_id),
        ...(pairings || []).filter(row => row.requested_by === singerId).map(row => row.requester_song_id)
    ]);

    return {
        singer,
        event,
        payments: payments || [],
        requests: requests || [],
        pairings: (pairings || []).map(row => ({
            ...row,
            partner: partnerName.get(row.male_singer_id === singerId ? row.female_singer_id : row.male_singer_id) || null,
            title: songTitle.get(row.song_id) || null
        })),
        hasDraft: Boolean(draft),
        onRoster: Boolean(roster),
        ownSongIds
    };

};

const summaryOf = plan => ({
    singer: plan.singer.singer_name,
    event: plan.event.name,
    payments: plan.payments.map(payment => ({
        status: payment.status,
        amount: Number(payment.amount || 0),
        wallet_amount: Number(payment.wallet_amount || 0),
        payment_type: payment.payment_type || null
    })),
    song_requests: plan.requests.length,
    songs: plan.ownSongIds.length,
    pairings: plan.pairings.map(row => ({
        song: row.title || "Unknown song",
        partner: row.partner,
        status: row.status
    })),
    has_draft: plan.hasDraft,
    on_roster: plan.onRoster
});


// ==========================================================
// GET /api/v1/admin/registrations/:singerId/:eventId/removal
// ==========================================================

const previewRemoval = async (req, res) => {

    try {

        const plan = await loadPlan(req.params.singerId, req.params.eventId);

        return res.status(200).json({ success: true, preview: summaryOf(plan) });

    }
    catch (error) {

        if (!error.status) console.error("REMOVE REGISTRATION - PREVIEW:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Unable to check this registration."
        });

    }

};


// ==========================================================
// DELETE /api/v1/admin/registrations/:singerId/:eventId
// ==========================================================

const removeRegistration = async (req, res) => {

    try {

        const plan = await loadPlan(req.params.singerId, req.params.eventId);
        const { singer, event } = plan;

        // 1. Wallet money a payment used goes back to the wallet
        for (const payment of plan.payments) {
            if (Number(payment.wallet_amount || 0) > 0) {
                await releaseWallet(payment, 0, "Registration removed by admin");
            }
        }

        // 2. Final List queue / done marks for their rows
        const refs = [
            ...plan.pairings.map(row => `pairing:${row.id}`),
            ...plan.payments.map(payment => payment.solo_song_id).filter(Boolean).map(id => `solo:${id}`)
        ];

        if (refs.length) {
            for (const table of ["final_list_queue", "final_list_progress"]) {
                const { error } = await supabase.from(table).delete().eq("event_id", event.id).in("row_ref", refs);
                if (error && !missingTable(error, table)) throw error;
            }
        }

        // 3. Pairings, song requests, payments
        await inChunks(plan.pairings.map(row => row.id), async ids => {
            const { error } = await supabase.from("pairings").delete().in("id", ids);
            if (error) throw error;
        });

        await inChunks(plan.requests.map(row => row.id), async ids => {
            const { error } = await supabase.from("song_requests").delete().in("id", ids);
            if (error) throw error;
        });

        await inChunks(plan.payments.map(row => row.id), async ids => {
            const { error } = await supabase.from("payments").delete().in("id", ids);
            if (error) throw error;
        });

        // 4. Saved song list + Final List roster
        for (const table of ["song_drafts", "event_singers"]) {
            const { error } = await supabase.from(table).delete().eq("singer_id", singer.id).eq("event_id", event.id);
            if (error && !missingTable(error, table)) throw error;
        }

        // 5. Their song copies, only where nothing else still uses them
        let songsRemoved = 0;

        if (plan.ownSongIds.length) {

            const stillUsed = new Set();

            const { data: eventPayments, error: eventPaymentsError } = await supabase
                .from("payments")
                .select("selected_song_ids,solo_song_id")
                .eq("event_id", event.id);

            if (eventPaymentsError) throw eventPaymentsError;

            (eventPayments || []).forEach(payment => {
                (Array.isArray(payment.selected_song_ids) ? payment.selected_song_ids : []).forEach(id => stillUsed.add(String(id)));
                if (payment.solo_song_id) stillUsed.add(String(payment.solo_song_id));
            });

            await inChunks(plan.ownSongIds, async ids => {
                for (const column of ["song_id", "source_song_id", "requester_song_id"]) {
                    const { data, error } = await supabase.from("pairings").select(column).in(column, ids);
                    if (error) throw error;
                    (data || []).forEach(row => stillUsed.add(String(row[column])));
                }
                const { data, error } = await supabase.from("song_requests").select("song_id").in("song_id", ids);
                if (error) throw error;
                (data || []).forEach(row => stillUsed.add(String(row.song_id)));
            });

            const unused = plan.ownSongIds.filter(id => !stillUsed.has(id));

            // One at a time, so a song some other table still points
            // at is simply kept instead of failing the removal
            for (const id of unused) {
                const { error } = await supabase.from("songs").delete().eq("id", id);
                if (error) console.warn(`REMOVE REGISTRATION - kept song ${id}:`, error.message);
                else songsRemoved += 1;
            }

        }

        // 6. Change log
        const { error: logError } = await supabase
            .from("pairing_change_log")
            .insert({
                event_id: event.id,
                action: "singer_removed",
                kind: "singer",
                before_value: {
                    singer: singer.singer_name,
                    gender: singer.gender,
                    removed: true,
                    pairings_removed: plan.pairings.length,
                    payment_status: plan.payments[0]?.status || null
                },
                after_value: null,
                changed_by: req.admin?.id || null,
                changed_by_name: req.admin?.full_name || req.admin?.username || null
            });

        if (logError) console.error("REMOVE REGISTRATION - LOG:", logError.message);

        console.log(`🗑️ REGISTRATION REMOVED: ${singer.singer_name} from ${event.name} by ${req.admin?.username || "admin"}`);

        return res.status(200).json({
            success: true,
            message: `${singer.singer_name} has been removed from ${event.name}.`,
            removed: { ...summaryOf(plan), songs: songsRemoved }
        });

    }
    catch (error) {

        if (!error.status) console.error("REMOVE REGISTRATION:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status
                ? error.message
                : "Unable to remove this registration. Some of it may already be removed - please refresh and check."
        });

    }

};


module.exports = {
    previewRemoval,
    removeRegistration
};
