import { useState } from "react";

import { setRefund } from "../../services/walletService";

import "./Wallet.css";

// ==========================================================
// REFUND DECISION (Super Admin)
//
// For a singer marked Dropped out / No-show: how much of what
// they paid for this event goes to their wallet - all of it,
// part of it, or nothing. A reason is always required. Can be
// changed later (the wallet gets only the difference).
// ==========================================================

const formatRupees = value =>
    `₹${Number(value || 0).toLocaleString("en-IN")}`;

const RefundDialog = ({ payment, onClose, onSaved }) => {

    const name = payment.singer?.singer_name || "this singer";
    const paid = payment.status === "Paid" ? Number(payment.amount || 0) : 0;
    const current = payment.refund_amount;

    const initialChoice =
        current === null || current === undefined
            ? (paid > 0 ? "full" : "none")
            : Number(current) === 0
                ? "none"
                : Number(current) === paid ? "full" : "partial";

    const [choice, setChoice] = useState(initialChoice);
    const [partial, setPartial] = useState(
        initialChoice === "partial" ? String(current) : ""
    );
    const [reason, setReason] = useState(payment.refund_reason || "");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const amount =
        choice === "full" ? paid
            : choice === "none" ? 0
                : Number(partial || 0);

    const handleSubmit = async event => {
        event.preventDefault();
        setError("");

        if (choice === "partial" && (!Number.isInteger(amount) || amount < 1 || amount >= paid)) {
            setError(`Enter a partial amount between ₹1 and ₹${Math.max(paid - 1, 1)}.`);
            return;
        }

        if (reason.trim().length < 3) {
            setError("Please give a reason for this decision.");
            return;
        }

        setSaving(true);

        try {
            const result = await setRefund(payment.event_id, payment.singer_id, amount, reason.trim());
            onSaved(result);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to save the refund decision.");
            setSaving(false);
        }
    };

    return (
        <div
            className="wallet-backdrop"
            onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}
        >
            <form
                className="wallet-dialog"
                onSubmit={handleSubmit}
                role="dialog"
                aria-modal="true"
                aria-labelledby="refund-dialog-title"
            >
                <h3 id="refund-dialog-title">Refund for {name}</h3>

                <p className="wallet-dialog-sub">
                    {payment.attendance} · {payment.event_name}
                    <br />
                    Paid for this event: <strong>{formatRupees(paid)}</strong>
                </p>

                {paid === 0 && (
                    <p className="wallet-dialog-warn">
                        There's no confirmed payment for this event, so there is nothing to refund. If they did pay, approve their payment first.
                    </p>
                )}

                <div className="wallet-choices" role="radiogroup" aria-label="Refund">
                    <label className={choice === "full" ? "is-picked" : ""}>
                        <input
                            type="radio"
                            name="refund-choice"
                            checked={choice === "full"}
                            onChange={() => setChoice("full")}
                            disabled={paid === 0}
                        />
                        <span>
                            <strong>Full refund to wallet</strong>
                            <em>{formatRupees(paid)}</em>
                        </span>
                    </label>

                    <label className={choice === "partial" ? "is-picked" : ""}>
                        <input
                            type="radio"
                            name="refund-choice"
                            checked={choice === "partial"}
                            onChange={() => setChoice("partial")}
                            disabled={paid < 2}
                        />
                        <span>
                            <strong>Partial refund to wallet</strong>
                            {choice === "partial" ? (
                                <span className="wallet-partial-input">
                                    ₹
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={partial}
                                        onChange={event => setPartial(event.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                                        aria-label="Partial refund amount"
                                        autoFocus
                                    />
                                </span>
                            ) : (
                                <em>Choose an amount</em>
                            )}
                        </span>
                    </label>

                    <label className={choice === "none" ? "is-picked" : ""}>
                        <input
                            type="radio"
                            name="refund-choice"
                            checked={choice === "none"}
                            onChange={() => setChoice("none")}
                        />
                        <span>
                            <strong>No refund</strong>
                            <em>Stays as event income</em>
                        </span>
                    </label>
                </div>

                <label className="wallet-reason">
                    <span>Reason</span>
                    <textarea
                        rows={2}
                        value={reason}
                        onChange={event => setReason(event.target.value)}
                        placeholder="e.g. informed 2 days before / no-show without notice"
                        maxLength={300}
                    />
                </label>

                {current !== null && current !== undefined && (
                    <p className="wallet-dialog-note">
                        Currently: {Number(current) > 0 ? `${formatRupees(current)} refunded` : "no refund"}. Changing it adjusts the wallet by the difference.
                    </p>
                )}

                {error && <div className="wallet-dialog-error">⚠️ {error}</div>}

                <div className="wallet-dialog-actions">
                    <button
                        type="button"
                        className="admin-btn admin-btn-ghost admin-btn-sm"
                        onClick={onClose}
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="admin-btn admin-btn-primary admin-btn-sm"
                        disabled={saving}
                    >
                        {saving
                            ? "Saving…"
                            : amount > 0
                                ? `Refund ${formatRupees(amount)} to wallet`
                                : "Save: no refund"}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default RefundDialog;
