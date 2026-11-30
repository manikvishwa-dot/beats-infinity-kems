const { supabase } = require("../config/supabase");

// ==========================================================
// BEATS INFINITY - SINGER WALLET
// ==========================================================
//
// A singer who drops out of / doesn't turn up for an event can
// be refunded (fully, partly, or not at all - Super Admin's
// call) into their wallet. The wallet is then used toward their
// next event's fee automatically.
//
// wallet_transactions is a ledger - balance = sum(amount):
//   Refund    +/-  Super Admin refund decision for an event
//   Applied   -    used toward a payment (payments.wallet_amount)
//   Released  +    given back when that payment is rejected, made
//                  free, or its fee reduced below what the wallet
//                  covered
//
// No expiry, no cash-out. See
// migrations/2026-12-01_attendance_wallet.sql
// ==========================================================

const WALLET_MIGRATION_MESSAGE =
    "The wallet needs a database update - run backend/migrations/2026-12-01_attendance_wallet.sql in Supabase first.";

const isMissingWalletMigration = error =>
    /wallet_transactions|wallet_amount|attendance|refund_amount/i.test(error?.message || "");

const sumAmounts = rows =>
    (rows || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);


// ----------------------------------------------------------
// BALANCES
// ----------------------------------------------------------

const getBalance = async singerId => {

    const { data, error } = await supabase
        .from("wallet_transactions")
        .select("amount")
        .eq("singer_id", singerId);

    if (error) throw error;

    return sumAmounts(data);

};

// Map singer_id -> balance (only singers with any wallet history)
const getBalances = async (singerIds = null) => {

    let query = supabase
        .from("wallet_transactions")
        .select("singer_id,amount");

    if (Array.isArray(singerIds)) {
        if (singerIds.length === 0) return new Map();
        query = query.in("singer_id", singerIds);
    }

    const { data, error } = await query;

    if (error) throw error;

    const balances = new Map();

    (data || []).forEach(row => {
        balances.set(row.singer_id, (balances.get(row.singer_id) || 0) + Number(row.amount || 0));
    });

    return balances;

};

// Map event_id -> total refunded to wallets for that event. Used
// to take refunds off an event's revenue.
const getRefundsByEvent = async (eventIds = null) => {

    let query = supabase
        .from("wallet_transactions")
        .select("event_id,amount")
        .eq("kind", "Refund");

    if (Array.isArray(eventIds)) {
        if (eventIds.length === 0) return new Map();
        query = query.in("event_id", eventIds);
    }

    const { data, error } = await query;

    // Before the migration is run there are simply no refunds
    if (error) {
        if (isMissingWalletMigration(error)) return new Map();
        throw error;
    }

    const refunds = new Map();

    (data || []).forEach(row => {
        if (!row.event_id) return;
        refunds.set(row.event_id, (refunds.get(row.event_id) || 0) + Number(row.amount || 0));
    });

    return refunds;

};


// ----------------------------------------------------------
// USE THE WALLET TOWARD A NEW PAYMENT
//
// Called right after a Pending payment is created. Covers as
// much of the fee as the balance allows and records it on the
// payment. Returns the amount applied (0 if none / no wallet).
// Never throws - a wallet problem must not block a payment.
// ----------------------------------------------------------

const applyWalletToPayment = async payment => {

    try {

        if (!payment || payment.status !== "Pending" || Number(payment.wallet_amount || 0) > 0) {
            return 0;
        }

        const fee = Number(payment.amount || 0);
        if (fee <= 0) return 0;

        const balance = await getBalance(payment.singer_id);
        const use = Math.min(balance, fee);

        if (use <= 0) return 0;

        // Claim it on the payment first (guarded, so two requests
        // can't both apply), then write the ledger row.
        const { data: claimed, error: claimError } = await supabase
            .from("payments")
            .update({ wallet_amount: use, updated_at: new Date().toISOString() })
            .eq("id", payment.id)
            .eq("wallet_amount", 0)
            .eq("status", "Pending")
            .select("id")
            .maybeSingle();

        if (claimError || !claimed) {
            if (claimError) console.error("WALLET APPLY - CLAIM:", claimError);
            return 0;
        }

        const { error: txnError } = await supabase
            .from("wallet_transactions")
            .insert({
                singer_id: payment.singer_id,
                amount: -use,
                kind: "Applied",
                event_id: payment.event_id || null,
                payment_id: payment.id,
                reason: "Used toward this event's fee"
            });

        if (txnError) {
            console.error("WALLET APPLY - LEDGER:", txnError);
            await supabase.from("payments").update({ wallet_amount: 0 }).eq("id", payment.id);
            return 0;
        }

        console.log(`👛 WALLET APPLIED: ₹${use} to payment ${payment.id}`);

        return use;

    }
    catch (error) {
        if (!isMissingWalletMigration(error)) {
            console.error("WALLET APPLY EXCEPTION:", error);
        }
        return 0;
    }

};


// ----------------------------------------------------------
// GIVE WALLET MONEY BACK FROM A PAYMENT
//
// keep = how much the payment should still take from the
// wallet afterwards (0 = all of it back). Must run BEFORE the
// payment's amount is lowered below its wallet_amount.
// ----------------------------------------------------------

const releaseWallet = async (payment, keep = 0, reason = null) => {

    const current = Number(payment?.wallet_amount || 0);
    const target = Math.max(0, Math.min(current, Number(keep) || 0));
    const back = current - target;

    if (!payment || back <= 0) return 0;

    const { data: updated, error: updateError } = await supabase
        .from("payments")
        .update({ wallet_amount: target, updated_at: new Date().toISOString() })
        .eq("id", payment.id)
        .eq("wallet_amount", current)
        .select("id")
        .maybeSingle();

    if (updateError) throw updateError;
    if (!updated) return 0;

    const { error: txnError } = await supabase
        .from("wallet_transactions")
        .insert({
            singer_id: payment.singer_id,
            amount: back,
            kind: "Released",
            event_id: payment.event_id || null,
            payment_id: payment.id,
            reason: reason || "Returned from this payment"
        });

    if (txnError) {
        await supabase.from("payments").update({ wallet_amount: current }).eq("id", payment.id);
        throw txnError;
    }

    console.log(`👛 WALLET RELEASED: ₹${back} from payment ${payment.id}`);

    return back;

};

// Same, but a failure is logged instead of thrown - for side
// effects of an action that has already succeeded (reject).
const releaseWalletSafely = async (payment, keep = 0, reason = null) => {
    try {
        return await releaseWallet(payment, keep, reason);
    }
    catch (error) {
        console.error("WALLET RELEASE:", error);
        return 0;
    }
};


module.exports = {
    WALLET_MIGRATION_MESSAGE,
    isMissingWalletMigration,
    getBalance,
    getBalances,
    getRefundsByEvent,
    applyWalletToPayment,
    releaseWallet,
    releaseWalletSafely
};
