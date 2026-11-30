const { supabase } = require("../../config/supabase");
const {
    WALLET_MIGRATION_MESSAGE,
    isMissingWalletMigration,
    getBalance
} = require("../../services/walletService");

// ==========================================================
// BEATS INFINITY - ATTENDANCE + REFUNDS + WALLET
// ==========================================================
//
//   PUT /api/v1/wallet/attendance   admin        mark attendance
//   PUT /api/v1/wallet/refund       super admin  refund decision
//   GET /api/v1/wallet              super admin  balances + history
//   GET /api/v1/wallet/my           singer       own balance
//
// Attendance lives on the event roster (event_singers). For a
// Dropped out / No-show singer the Super Admin decides how much
// of what they paid goes back into their wallet (0 = no refund).
// The wallet is used automatically toward their next payment -
// see services/walletService.js.
// ==========================================================

const ATTENDANCE = ["Attended", "Dropped out", "No-show"];
const ABSENT = ["Dropped out", "No-show"];

const clean = value =>
    value === null || value === undefined ? "" : String(value).trim();

const fail = (res, status, message) =>
    res.status(status).json({ success: false, message });

const serverError = (res, label, error) => {
    console.error(label, error);
    return res.status(500).json({
        success: false,
        message: isMissingWalletMigration(error) ? WALLET_MIGRATION_MESSAGE : "Internal server error.",
        error: error?.message
    });
};

const loadRosterRow = async (eventId, singerId) => {
    const { data, error } = await supabase
        .from("event_singers")
        .select("*")
        .eq("event_id", eventId)
        .eq("singer_id", singerId)
        .maybeSingle();

    if (error) throw error;
    return data;
};

// What the singer actually paid for this event (fee value of
// their confirmed payments - cash plus any wallet money used)
const loadPaidForEvent = async (eventId, singerId) => {
    const { data, error } = await supabase
        .from("payments")
        .select("amount")
        .eq("event_id", eventId)
        .eq("singer_id", singerId)
        .eq("status", "Paid");

    if (error) throw error;
    return (data || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
};

const loadRefundedForEvent = async (eventId, singerId) => {
    const { data, error } = await supabase
        .from("wallet_transactions")
        .select("amount")
        .eq("event_id", eventId)
        .eq("singer_id", singerId)
        .eq("kind", "Refund");

    if (error) throw error;
    return (data || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
};

// Songs still on this event's Final List for the singer
const countListedSongs = async (eventId, singerId) => {
    const [pairings, solos] = await Promise.all([
        supabase
            .from("pairings")
            .select("id", { count: "exact", head: true })
            .eq("event_id", eventId)
            .in("status", ["Approved", "Pending"])
            .or(`male_singer_id.eq.${singerId},female_singer_id.eq.${singerId}`),
        supabase
            .from("songs")
            .select("id", { count: "exact", head: true })
            .eq("event_id", eventId)
            .eq("solo_singer_id", singerId)
            .eq("solo_status", "Approved")
    ]);

    return (pairings.count || 0) + (solos.count || 0);
};


// ==========================================================
// MARK ATTENDANCE - ADMIN
//
// PUT /api/v1/wallet/attendance
// Body: { event_id, singer_id, attendance }   (null clears it)
// ==========================================================

const setAttendance = async (req, res) => {
    try {
        const eventId = clean(req.body?.event_id);
        const singerId = clean(req.body?.singer_id);
        const raw = req.body?.attendance;
        const attendance = raw === null || raw === "" || raw === undefined ? null : clean(raw);

        if (!eventId || !singerId) {
            return fail(res, 400, "event_id and singer_id are required.");
        }

        if (attendance !== null && !ATTENDANCE.includes(attendance)) {
            return fail(res, 400, `Attendance must be one of: ${ATTENDANCE.join(", ")}.`);
        }

        const row = await loadRosterRow(eventId, singerId);
        const now = new Date().toISOString();

        const update = { attendance, attendance_updated_at: now };

        // Back to attending: a refund already given must be undone
        // by the Super Admin first; a "no refund" decision is cleared.
        if (row && !ABSENT.includes(attendance) && row.refund_amount !== null) {

            if (Number(row.refund_amount) > 0) {
                return fail(
                    res,
                    400,
                    `₹${row.refund_amount} was refunded to this singer's wallet for being absent. A Super Admin must change the refund to ₹0 first.`
                );
            }

            Object.assign(update, {
                refund_amount: null,
                refund_reason: null,
                refund_decided_at: null,
                refund_decided_by: null
            });
        }

        const result = row
            ? await supabase.from("event_singers").update(update).eq("id", row.id).select().single()
            : await supabase.from("event_singers").insert({
                event_id: eventId,
                singer_id: singerId,
                source: "attendance",
                ...update
            }).select().single();

        if (result.error) throw result.error;

        const listedSongs = ABSENT.includes(attendance)
            ? await countListedSongs(eventId, singerId)
            : 0;

        console.log(`📋 ATTENDANCE: ${singerId} @ ${eventId} -> ${attendance || "(cleared)"} [by ${req.admin?.username}]`);

        return res.status(200).json({
            success: true,
            message: attendance ? `Marked as ${attendance}.` : "Attendance cleared.",
            roster: result.data,
            listed_songs: listedSongs
        });
    }
    catch (error) {
        return serverError(res, "SET ATTENDANCE:", error);
    }
};


// ==========================================================
// REFUND DECISION - SUPER ADMIN
//
// PUT /api/v1/wallet/refund
// Body: { event_id, singer_id, refund_amount, reason }
//
// refund_amount = total to refund for this event (0 = none),
// at most what they paid. Changing an earlier decision writes
// only the difference to the wallet; lowering it is refused if
// that money was already used toward a later payment.
// ==========================================================

const setRefund = async (req, res) => {
    try {
        const eventId = clean(req.body?.event_id);
        const singerId = clean(req.body?.singer_id);
        const reason = clean(req.body?.reason);
        const rawAmount = req.body?.refund_amount;
        const refund = Number(rawAmount);

        if (!eventId || !singerId) {
            return fail(res, 400, "event_id and singer_id are required.");
        }

        if (rawAmount === "" || rawAmount === null || rawAmount === undefined || !Number.isInteger(refund) || refund < 0) {
            return fail(res, 400, "Enter the refund in whole rupees (0 for no refund).");
        }

        if (reason.length < 3) {
            return fail(res, 400, "Please give a reason for this decision.");
        }

        const row = await loadRosterRow(eventId, singerId);

        if (!row || !ABSENT.includes(row.attendance)) {
            return fail(res, 400, "Mark the singer as Dropped out or No-show before deciding a refund.");
        }

        const paid = await loadPaidForEvent(eventId, singerId);

        if (refund > paid) {
            return fail(
                res,
                400,
                paid > 0
                    ? `The refund can't be more than the ₹${paid} they paid for this event.`
                    : "This singer has no confirmed payment for this event, so there is nothing to refund. Approve their payment first if they did pay."
            );
        }

        const already = await loadRefundedForEvent(eventId, singerId);
        const delta = refund - already;

        if (delta < 0) {
            const balance = await getBalance(singerId);

            if (balance < -delta) {
                const lowest = refund + (-delta - balance);
                return fail(
                    res,
                    400,
                    `Part of the earlier ₹${already} refund has already been used toward a later payment. The refund can be lowered to ₹${lowest} at the least.`
                );
            }
        }

        if (delta !== 0) {
            const { error: txnError } = await supabase
                .from("wallet_transactions")
                .insert({
                    singer_id: singerId,
                    amount: delta,
                    kind: "Refund",
                    event_id: eventId,
                    reason,
                    created_by: req.admin?.username || null
                });

            if (txnError) throw txnError;
        }

        const { data: updated, error: updateError } = await supabase
            .from("event_singers")
            .update({
                refund_amount: refund,
                refund_reason: reason,
                refund_decided_at: new Date().toISOString(),
                refund_decided_by: req.admin?.username || null
            })
            .eq("id", row.id)
            .select()
            .single();

        if (updateError) throw updateError;

        const balance = await getBalance(singerId);

        console.log(`👛 REFUND DECISION: ${singerId} @ ${eventId} ₹${refund} (was ₹${already}) [by ${req.admin?.username}]`);

        return res.status(200).json({
            success: true,
            message: refund > 0
                ? `₹${refund} refunded to the singer's wallet.`
                : "Recorded: no refund.",
            roster: updated,
            wallet_balance: balance
        });
    }
    catch (error) {
        return serverError(res, "SET REFUND:", error);
    }
};


// ==========================================================
// ALL WALLETS - SUPER ADMIN
//
// GET /api/v1/wallet
// Every singer with wallet history: balance + ledger rows.
// ==========================================================

const getWallets = async (req, res) => {
    try {
        const { data: txns, error } = await supabase
            .from("wallet_transactions")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) throw error;

        const rows = txns || [];
        const singerIds = [...new Set(rows.map(row => row.singer_id))];
        const eventIds = [...new Set(rows.map(row => row.event_id).filter(Boolean))];

        const [singersResult, eventsResult] = await Promise.all([
            singerIds.length
                ? supabase.from("singers").select("id,singer_name,mobile_number").in("id", singerIds)
                : Promise.resolve({ data: [] }),
            eventIds.length
                ? supabase.from("events").select("id,name").in("id", eventIds)
                : Promise.resolve({ data: [] })
        ]);

        const singerById = new Map((singersResult.data || []).map(s => [s.id, s]));
        const eventNameById = new Map((eventsResult.data || []).map(e => [e.id, e.name]));

        const wallets = new Map();

        rows.forEach(row => {
            if (!wallets.has(row.singer_id)) {
                const singer = singerById.get(row.singer_id) || {};
                wallets.set(row.singer_id, {
                    singer_id: row.singer_id,
                    singer_name: singer.singer_name || "Unknown Singer",
                    mobile_number: singer.mobile_number || null,
                    balance: 0,
                    transactions: []
                });
            }

            const wallet = wallets.get(row.singer_id);
            wallet.balance += Number(row.amount || 0);
            wallet.transactions.push({
                id: row.id,
                amount: row.amount,
                kind: row.kind,
                event_name: row.event_id ? eventNameById.get(row.event_id) || "—" : null,
                reason: row.reason,
                created_by: row.created_by,
                created_at: row.created_at
            });
        });

        const list = [...wallets.values()]
            .sort((a, b) => b.balance - a.balance || a.singer_name.localeCompare(b.singer_name));

        return res.status(200).json({
            success: true,
            total_balance: list.reduce((sum, w) => sum + w.balance, 0),
            wallets: list
        });
    }
    catch (error) {
        return serverError(res, "GET WALLETS:", error);
    }
};


// ==========================================================
// MY WALLET - SINGER
//
// GET /api/v1/wallet/my?singer_id=UUID
// ==========================================================

const getMyWallet = async (req, res) => {
    try {
        const singerId = clean(req.query.singer_id);

        if (!singerId) {
            return fail(res, 400, "singer_id is required.");
        }

        const balance = await getBalance(singerId);

        return res.status(200).json({ success: true, balance });
    }
    catch (error) {
        if (isMissingWalletMigration(error)) {
            return res.status(200).json({ success: true, balance: 0 });
        }
        return serverError(res, "GET MY WALLET:", error);
    }
};


module.exports = {
    setAttendance,
    setRefund,
    getWallets,
    getMyWallet
};
