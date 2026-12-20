import React, {
    useCallback,
    useEffect,
    useMemo,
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

import {
    createPayment,
    getMyPayment
} from "../services/paymentService";
import { logout } from "../services/singerService";
import { getPaymentQr } from "../services/paymentSettingsService";

import "./SingerPayment.css";

const PAYMENT_AMOUNT = 700;

// The QR image and the UPI account the GPay button pays come from
// the server together (the Super Admin can change them), so the
// QR and the button always pay the same account.

const IS_IOS = typeof navigator !== "undefined" &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const IS_ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

// The note shown with the payment in GPay - helps Admin match it
const paymentNote = () => {
    try {
        const singer = JSON.parse(localStorage.getItem("beatsInfinitySinger") || "null");
        const name = String(singer?.name || singer?.singer_name || "").trim().slice(0, 24);
        const mobile = String(singer?.mobile || "").replace(/\D/g, "").slice(-4);
        return ["Beats Infinity", name, mobile].filter(Boolean).join(" ");
    }
    catch {
        return "Beats Infinity";
    }
};

// Opens GPay with the UPI ID, name, amount and note filled in
const upiQuery = (amount, account) => new URLSearchParams({
    pa: account.upi_id,
    pn: account.upi_name,
    am: String(amount),
    cu: "INR",
    tn: paymentNote()
}).toString().replace(/\+/g, "%20").replace(/%40/g, "@");

const gpayLink = (amount, account) => (IS_IOS
    ? `gpay://upi/pay?${upiQuery(amount, account)}`
    : `intent://pay?${upiQuery(amount, account)}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`);

const anyUpiLink = (amount, account) => `upi://pay?${upiQuery(amount, account)}`;
// 6 songs in all: duets + male duets + the optional solo
const SONG_COUNT = 6;

// Selection items are tagged kind "duet", "male_duet" or "solo" by
// My Songs. Older saved selections have no kind - treat those as duets.
const duetsOf = (selection) =>
    (selection?.songs || []).filter(song => song.kind !== "solo" && song.kind !== "male_duet");

const maleDuetsOf = (selection) =>
    (selection?.songs || []).filter(song => song.kind === "male_duet");

const soloOf = (selection) =>
    (selection?.songs || []).find(song => song.kind === "solo") || null;

const hasFullSelection = (selection) =>
    Array.isArray(selection?.songs) && selection.songs.length === SONG_COUNT;

// "5 duets + 1 solo", "4 duets + 2 male duets" - the real counts
const selectionLabel = (selection) => {
    const duets = duetsOf(selection).length;
    const maleDuets = maleDuetsOf(selection).length;
    return [
        duets ? `${duets} duet${duets === 1 ? "" : "s"}` : "",
        maleDuets ? `${maleDuets} male duet${maleDuets === 1 ? "" : "s"}` : "",
        soloOf(selection) ? "1 solo" : ""
    ].filter(Boolean).join(" + ") || `${SONG_COUNT} songs`;
};
// While a payment is Pending, check for "Paid" every 15 seconds -
// only while the page is on screen (a tab left open in the
// background doesn't keep calling the server), and once more as
// soon as it comes back on screen.
const POLL_INTERVAL = 15000;
const PENDING_SELECTION_KEY =
    "beatsInfinityPendingSongSelection";

const getSingerId = () => {
    const directKeys = [
        "singer_id",
        "singerId",
        "singerID",
        "loggedInSingerId",
        "currentSingerId",
        "beatsInfinitySingerId"
    ];

    for (const key of directKeys) {
        const value = localStorage.getItem(key);

        if (value) {
            return String(value);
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

    for (const key of objectKeys) {
        try {
            const raw = localStorage.getItem(key);

            if (!raw) {
                continue;
            }

            const parsed = JSON.parse(raw);

            const id =
                parsed?.id ||
                parsed?.singer_id ||
                parsed?.singerId;

            if (id) {
                return String(id);
            }
        }
        catch {
            // Ignore malformed localStorage values.
        }
    }

    return null;
};

const readPendingSelection = () => {
    try {
        const raw = sessionStorage.getItem(
            PENDING_SELECTION_KEY
        );

        if (!raw) {
            return null;
        }

        return JSON.parse(raw);
    }
    catch {
        return null;
    }
};

const SingerPayment = () => {
    const navigate = useNavigate();

    const [selection, setSelection] = useState(null);
    const [payment, setPayment] = useState(null);
    const [pastDues, setPastDues] = useState([]);
    // Refunds from an earlier event go toward this fee
    const [walletBalance, setWalletBalance] = useState(0);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [confirmationDialogOpen, setConfirmationDialogOpen] =
        useState(false);

    // null while loading - never show an old QR in the meantime
    const [payQr, setPayQr] = useState(null);
    const [payQrError, setPayQrError] = useState(false);
    const [payQrTry, setPayQrTry] = useState(0);

    useEffect(() => {
        let alive = true;
        getPaymentQr()
            .then(qr => alive && setPayQr(qr))
            .catch(requestError => {
                console.error("Payment QR error:", requestError);
                if (alive) setPayQrError(true);
            });
        return () => { alive = false; };
    }, [payQrTry]);

    const retryPayQr = () => {
        setPayQrError(false);
        setPayQrTry(count => count + 1);
    };

    const singerId = useMemo(
        () => getSingerId(),
        []
    );

    const loadPaymentStatus = useCallback(
        async (showLoading = false) => {
            if (!singerId) {
                setError(
                    "Unable to identify the logged-in singer. Please log in again."
                );
                setLoading(false);
                return;
            }

            try {
                if (showLoading) {
                    setLoading(true);
                }

                const result = await getMyPayment(
                    singerId
                );

                if (result.success) {
                    setPayment(
                        result.payment || null
                    );

                    setPastDues(
                        Array.isArray(result.past_dues)
                            ? result.past_dues
                            : []
                    );

                    setWalletBalance(
                        Number(result.wallet_balance || 0)
                    );
                }
            }
            catch (requestError) {
                console.error(
                    "Payment status error:",
                    requestError
                );

                if (showLoading) {
                    setError(
                        requestError.message ||
                        "Unable to load payment status."
                    );
                }
            }
            finally {
                if (showLoading) {
                    setLoading(false);
                }
            }
        },
        [singerId]
    );

    useEffect(() => {
        const pendingSelection =
            readPendingSelection();

        if (!pendingSelection) {
            setError(
                `Your selected songs could not be found. Please return to My Songs and select your ${SONG_COUNT} songs again.`
            );
            setLoading(false);
            return;
        }

        if (!hasFullSelection(pendingSelection)) {
            setError(
                `Exactly ${SONG_COUNT} songs are required. Please return to My Songs.`
            );
            setLoading(false);
            return;
        }

        setSelection(pendingSelection);
        loadPaymentStatus(true);
    }, [loadPaymentStatus]);

    useEffect(() => {
        if (!singerId) {
            return undefined;
        }

        if (payment?.status === "Paid") {
            return undefined;
        }

        const timer = setInterval(
            () => {
                if (!document.hidden) loadPaymentStatus(false);
            },
            POLL_INTERVAL
        );

        const onVisible = () => {
            if (!document.hidden) loadPaymentStatus(false);
        };

        document.addEventListener("visibilitychange", onVisible);

        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [
        singerId,
        payment?.status,
        loadPaymentStatus
    ]);

    useEffect(() => {
        if (payment?.status !== "Paid") {
            return undefined;
        }

        sessionStorage.removeItem(
            PENDING_SELECTION_KEY
        );

        const timer = setTimeout(
            () => {
                navigate(
                    "/singer-dashboard",
                    {
                        replace: true
                    }
                );
            },
            2500
        );

        return () => {
            clearTimeout(timer);
        };
    }, [payment?.status, navigate]);

    const handlePaidClick = async () => {
        if (!singerId) {
            setError(
                "Unable to identify the logged-in singer. Please log in again."
            );
            return;
        }

        if (!selection) {
            setError(
                "Selected songs are unavailable."
            );
            return;
        }

        if (!hasFullSelection(selection)) {
            setError(
                `Exactly ${SONG_COUNT} songs are required.`
            );
            return;
        }

        if (payment?.status === "Pending") {
            setConfirmationDialogOpen(true);
            return;
        }

        setSubmitting(true);
        setError("");
        setSuccess("");

        try {
            const songIdOf = song => String(
                song.databaseSongId ||
                song.songId
            );

            const songIds = duetsOf(selection).map(songIdOf);

            const solo = soloOf(selection);

            const preferredIds = duetsOf(selection)
                .filter(song => song.preferred)
                .map(songIdOf)
                .slice(0, 2);

            const result = await createPayment(
                singerId,
                songIds,
                solo ? songIdOf(solo) : null,
                preferredIds,
                maleDuetsOf(selection).map(songIdOf)
            );

            setPayment(
                result.payment || null
            );

            // Fully paid from the wallet - confirmed straight away,
            // the Paid card + redirect take over
            if (result.payment?.status !== "Paid") {
                setConfirmationDialogOpen(true);
            }
        }
        catch (requestError) {
            console.error(
                "Payment notification error:",
                requestError
            );

            setError(
                requestError.message ||
                "Unable to record your payment notification. Please try again."
            );
        }
        finally {
            setSubmitting(false);
        }
    };

    const handleConfirmationDialogClose = () => {
        setConfirmationDialogOpen(false);
        setSuccess(
            "Your payment notification has been received."
        );
    };

    const handleBack = () => {
        navigate(
            "/singer-dashboard"
        );
    };

    const handleLogout = () => {
        logout();
        navigate("/login");
    };

    // What is left to pay after the wallet. Before the payment
    // exists this is a preview; afterwards it is what was applied.
    const fee = payment ? Number(payment.amount ?? PAYMENT_AMOUNT) : PAYMENT_AMOUNT;
    const walletPart = payment
        ? Number(payment.wallet_amount || 0)
        : Math.min(walletBalance, PAYMENT_AMOUNT);
    const amountDue = Math.max(0, fee - walletPart);
    const fullyCovered = walletPart > 0 && amountDue === 0;

    if (loading) {
        return (
            <main className="singer-payment-page">
                <div className="payment-loading-card">
                    <div className="payment-spinner">
                        ⏳
                    </div>
                    <h2>
                        Loading Payment...
                    </h2>
                    <p>
                        Please wait while we check your payment status.
                    </p>
                </div>
            </main>
        );
    }

    return (
        <main className="singer-payment-page">
            <div className="payment-background-note note-one">
                ♪
            </div>
            <div className="payment-background-note note-two">
                ♫
            </div>

            <section className="payment-card">
                <div className="payment-header">
                    <button
                        type="button"
                        className="payment-back-button"
                        onClick={handleBack}
                    >
                        ←
                    </button>

                    <div className="payment-header-title">
                        <div className="payment-brand-mark">
                            ∞
                        </div>

                        <div>
                            <div className="payment-brand-name">
                                BEATS ∞ INFINITY
                            </div>
                            <div className="payment-brand-tagline">
                                Unleash the Harmony in You
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="payment-logout-button"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>
                </div>

                <div className="payment-content">
                    <div className="payment-title-block">
                        <span className="payment-icon">
                            🎵
                        </span>

                        <h1>
                            Complete Your Payment
                        </h1>

                        <p>
                            Your song selection ({selectionLabel(selection)}) is ready.
                        </p>
                    </div>

                    {pastDues.length > 0 && (
                        <div className="payment-past-due" role="alert">
                            <strong>
                                ⚠️ You have a pending due from a past event
                            </strong>

                            <ul>
                                {pastDues.map(due => (
                                    <li key={due.id}>
                                        ₹{due.amount} for <b>{due.event_name}</b>
                                        {due.created_at && (
                                            <> (since {new Date(due.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })})</>
                                        )}
                                    </li>
                                ))}
                            </ul>

                            <p>
                                It hasn't been confirmed by our Admin team yet. You can still continue with this event - please contact the Beats Infinity team to settle it.
                            </p>
                        </div>
                    )}

                    <div className="payment-summary">
                        <div>
                            <strong>
                                {selectionLabel(selection)} selected
                            </strong>
                            <span>
                                Your final song selection is ready for submission.
                            </span>
                        </div>

                        <div className="payment-amount-block">
                            <span>
                                Amount Payable
                            </span>
                            <strong>
                                ₹{amountDue}
                            </strong>
                            <small>
                                {walletPart > 0
                                    ? `₹${fee} fee − ₹${walletPart} from your wallet`
                                    : "One Time Registration Fee"}
                            </small>
                        </div>
                    </div>

                    <div className="payment-divider" />

                    {fullyCovered ? (
                    <div className="important-box">
                        <div className="important-icon">
                            👛
                        </div>

                        <div>
                            <strong>
                                Covered by your wallet
                            </strong>

                            <p>
                                Your refund from an earlier event pays for this one - no payment needed. Just confirm your songs below.
                            </p>
                        </div>
                    </div>
                    ) : (
                    <>
                    <div className="qr-section">
                        <h2>
                            Scan &amp; Pay
                        </h2>

                        <p>
                            Scan the QR code below using any UPI app
                        </p>

                        <div className="qr-frame">
                            {payQr ? (
                                <img
                                    src={payQr.qr_url}
                                    alt="UPI payment QR code"
                                    className="payment-qr"
                                />
                            ) : payQrError ? (
                                <div className="payment-qr-wait">
                                    Couldn't load the QR code.
                                    <button type="button" onClick={retryPayQr}>Try again</button>
                                </div>
                            ) : (
                                <div className="payment-qr-wait">Loading QR code...</div>
                            )}
                        </div>

                        {payQr && (
                            <p className="payment-qr-to">Pays to <strong>{payQr.upi_name}</strong></p>
                        )}

                        {payQr && (IS_IOS || IS_ANDROID) && amountDue > 0 && (
                            <div className="upi-apps">
                                <span className="upi-or">or pay on this phone</span>
                                <a className="gpay-button" href={gpayLink(amountDue, payQr)}>
                                    <span className="gpay-mark" aria-hidden="true">G</span>
                                    Pay ₹{amountDue} with GPay
                                </a>
                                {IS_ANDROID && (
                                    <a className="upi-other" href={anyUpiLink(amountDue, payQr)}>
                                        Other UPI app (PhonePe, Paytm…)
                                    </a>
                                )}
                                <small>
                                    Opens the app with the amount filled in. After paying, come back here and tap <b>I HAVE MADE THE PAYMENT</b>.
                                </small>
                            </div>
                        )}
                    </div>

                    <div className="important-box">
                        <div className="important-icon">
                            🛡️
                        </div>

                        <div>
                            <strong>
                                After Payment
                            </strong>

                            <p>
                                Complete the payment using the QR code{(IS_IOS || IS_ANDROID) ? " or the GPay button" : ""} above.
                            </p>

                            <p>
                                Then click <strong>I HAVE MADE THE PAYMENT</strong>.
                            </p>

                            <p>
                                Your payment will show as <strong>Pending</strong> until Admin verifies it.
                            </p>
                        </div>
                    </div>
                    </>
                    )}

                    {error && (
                        <div className="payment-message payment-error">
                            ⚠️ {error}
                        </div>
                    )}

                    {success && (
                        <div className="payment-message payment-success">
                            ✅ {success}
                        </div>
                    )}

                    {payment?.status === "Pending" && (
                        <div className="payment-status-card pending">
                            <span className="status-badge">
                                PENDING
                            </span>
                            <strong>
                                Payment Verification Pending
                            </strong>
                            <p>
                                Your payment notification has been received. Please do not make another payment. Our Admin team is verifying your payment.
                            </p>
                        </div>
                    )}

                    {payment?.status === "Paid" && (
                        <div className="payment-status-card paid">
                            <span className="status-badge">
                                PAID
                            </span>
                            <strong>
                                Payment Confirmed
                            </strong>
                            <p>
                                Your payment has been verified and your duet songs have been submitted for pairing.
                            </p>
                        </div>
                    )}

                    {payment?.status !== "Paid" && (
                        <button
                            type="button"
                            className="paid-button"
                            onClick={handlePaidClick}
                            disabled={
                                submitting ||
                                payment?.status === "Pending"
                            }
                        >
                            <span className="paid-button-icon">
                                ✓
                            </span>

                            <span>
                                <strong>
                                    {submitting
                                        ? "RECORDING PAYMENT..."
                                        : payment?.status === "Pending"
                                            ? "PAYMENT NOTIFICATION RECEIVED"
                                            : fullyCovered
                                                ? "CONFIRM MY SONGS"
                                                : "I HAVE MADE THE PAYMENT"}
                                </strong>

                                <small>
                                    {payment?.status === "Pending"
                                        ? "Awaiting Admin verification"
                                        : fullyCovered
                                            ? "Paid from your wallet"
                                            : "Click after completing the payment"}
                                </small>
                            </span>
                        </button>
                    )}

                    {payment?.status === "Paid" && (
                        <div className="redirect-note">
                            Returning to My Songs...
                        </div>
                    )}

                    <div className="payment-help">
                        Need help? Contact Beats Infinity Support
                    </div>

                    {hasFullSelection(selection) && (
                        <details className="selected-song-details">
                            <summary>
                                View selected songs
                            </summary>

                            <ol>
                                {selection.songs.map(
                                    (item, index) => (
                                        <li
                                            key={`${item.songId}-${index}`}
                                        >
                                            {item.title ||
                                                item.song?.title ||
                                                "Selected Song"}
                                            {item.movie ? ` (${item.movie})` : ""}
                                            {item.kind === "solo" ? " - Solo" : ""}
                                            {item.kind === "male_duet" ? " - Male duet" : ""}
                                            {item.preferred ? " ★ Preferred" : ""}
                                        </li>
                                    )
                                )}
                            </ol>
                        </details>
                    )}
                </div>
            </section>

            <Dialog
                open={confirmationDialogOpen}
                onClose={handleConfirmationDialogClose}
                fullWidth
                maxWidth="sm"
            >
                <DialogTitle>
                    Beats Infinity Says
                </DialogTitle>

                <DialogContent>
                    <div
                        style={{
                            paddingTop: "8px",
                            textAlign: "center"
                        }}
                    >
                        <div
                            style={{
                                fontSize: "42px",
                                marginBottom: "12px"
                            }}
                        >
                            🎵
                        </div>

                        <p
                            style={{
                                fontSize: "18px",
                                fontWeight: 700,
                                margin: "0 0 12px"
                            }}
                        >
                            Your Song selection is submitted and Payment is being verified by the Admin
                        </p>

                        <p
                            style={{
                                margin: 0
                            }}
                        >
                            You will receive a communication soon.
                        </p>
                    </div>
                </DialogContent>

                <DialogActions
                    style={{
                        justifyContent: "center",
                        padding: "8px 24px 20px"
                    }}
                >
                    <Button
                        variant="contained"
                        onClick={handleConfirmationDialogClose}
                    >
                        OK
                    </Button>
                </DialogActions>
            </Dialog>
        </main>
    );
};

export default SingerPayment;
