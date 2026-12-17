// ==========================================================
// BEATS INFINITY - SUPER ADMIN: CHANGE THE PAYMENT QR
//
// Upload the new QR image and type the UPI ID and name it pays
// to. Both the QR singers scan and the GPay button on phones use
// them, so they always pay the same account. Every change is
// listed below with who made it and when.
// ==========================================================

import { useEffect, useState } from "react";

import {
    getPaymentQr,
    getPaymentQrHistory,
    readUpiFromQr,
    savePaymentQr
} from "../../services/paymentSettingsService";

import "./PaymentQrSettings.css";

const MAX_BYTES = 8 * 1024 * 1024;

const when = iso => new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit"
});

const sameUpi = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

function PaymentQrSettings() {

    const [current, setCurrent] = useState(null);
    const [history, setHistory] = useState([]);
    const [loadError, setLoadError] = useState("");

    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState("");
    const [scanned, setScanned] = useState(null);
    const [upiId, setUpiId] = useState("");
    const [upiName, setUpiName] = useState("");
    const [checked, setChecked] = useState(false);

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [reloads, setReloads] = useState(0);

    useEffect(() => {
        let alive = true;
        Promise.all([getPaymentQr(), getPaymentQrHistory()])
            .then(([qr, log]) => {
                if (!alive) return;
                setCurrent(qr);
                setHistory(log.history || []);
                setLoadError("");
            })
            .catch(requestError => {
                if (alive) setLoadError(requestError.message || "Unable to load the payment QR.");
            });
        return () => { alive = false; };
    }, [reloads]);

    useEffect(() => () => {
        if (preview) URL.revokeObjectURL(preview);
    }, [preview]);

    const resetForm = () => {
        setFile(null);
        setPreview("");
        setScanned(null);
        setUpiId("");
        setUpiName("");
        setChecked(false);
    };

    const pickFile = async event => {
        const picked = event.target.files?.[0];
        event.target.value = "";
        setError("");
        setSuccess("");

        if (!picked) return;

        if (!/^image\/(jpeg|png|webp)$/.test(picked.type)) {
            setError("Please choose a JPG, PNG or WebP image of the QR code.");
            return;
        }

        if (picked.size > MAX_BYTES) {
            setError("That image is over 8 MB - please choose a smaller one.");
            return;
        }

        setFile(picked);
        setPreview(URL.createObjectURL(picked));
        setChecked(false);

        // Where the browser can read QR codes, fill in the account for you
        const found = await readUpiFromQr(picked);
        setScanned(found);

        if (found?.upi_id) {
            setUpiId(found.upi_id);
            if (found.upi_name) setUpiName(found.upi_name);
        }
    };

    const mismatch = Boolean(scanned?.upi_id && upiId && !sameUpi(scanned.upi_id, upiId));

    const canSave = Boolean(
        file && upiId.trim() && upiName.trim() && checked && !mismatch && !scanned?.notUpi && !saving
    );

    const save = async event => {
        event.preventDefault();
        if (!canSave) return;

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const result = await savePaymentQr({ file, upi_id: upiId.trim(), upi_name: upiName.trim() });
            setSuccess(`${result.message} Singers now pay ${upiName.trim()} (${upiId.trim()}).`);
            resetForm();
            setReloads(count => count + 1);
        }
        catch (requestError) {
            setError(requestError.message || "Unable to save the payment QR.");
        }
        finally {
            setSaving(false);
        }
    };

    return (
        <div className="finance-section payqr">
            <h2>💳 Payment QR Code</h2>
            <p className="payqr-intro">
                The QR singers scan on the payment page. The GPay button on phones pays the same UPI ID, so change them together.
            </p>

            {loadError && <div className="finance-error">⚠️ {loadError}</div>}
            {current && !current.ready && (
                <div className="finance-error">
                    ⚠️ Run backend/migrations/2026-12-17_payment_qr.sql in Supabase before changing the QR.
                </div>
            )}

            <div className="payqr-grid">

                <div className="payqr-card">
                    <span className="payqr-label">Singers pay to now</span>
                    {current ? (
                        <>
                            <img className="payqr-image" src={current.qr_url} alt="Current payment QR code" />
                            <strong>{current.upi_name}</strong>
                            <span className="payqr-upi">{current.upi_id}</span>
                            <span className="payqr-note">
                                {current.custom && current.updated_at
                                    ? `Changed ${when(current.updated_at)}`
                                    : "Built-in QR (not changed here yet)"}
                            </span>
                        </>
                    ) : (
                        <span className="payqr-note">Loading...</span>
                    )}
                </div>

                <form className="payqr-card payqr-form" onSubmit={save}>
                    <span className="payqr-label">Change to a new QR</span>

                    {preview ? (
                        <img className="payqr-image" src={preview} alt="New payment QR code" />
                    ) : (
                        <div className="payqr-empty">No image chosen</div>
                    )}

                    <label className="admin-btn payqr-pick">
                        {file ? "Choose a different image" : "Choose QR image"}
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickFile} hidden />
                    </label>

                    {scanned?.upi_id && !mismatch && (
                        <div className="payqr-ok">✅ Read from the QR: {scanned.upi_id}</div>
                    )}
                    {scanned?.notUpi && (
                        <div className="finance-error">⚠️ This QR isn't a UPI payment QR. Please choose the UPI QR from your bank or GPay.</div>
                    )}

                    <div className="finance-expense-field">
                        <label>UPI ID this QR pays to</label>
                        <input
                            value={upiId}
                            onChange={event => { setUpiId(event.target.value); setChecked(false); }}
                            placeholder="name@okaxis"
                            autoComplete="off"
                            spellCheck="false"
                        />
                    </div>

                    <div className="finance-expense-field">
                        <label>Account holder's name</label>
                        <input
                            value={upiName}
                            onChange={event => setUpiName(event.target.value)}
                            placeholder="Name shown in GPay"
                            maxLength={60}
                        />
                    </div>

                    {mismatch && (
                        <div className="finance-error">
                            ⚠️ The QR pays to {scanned.upi_id}, but the UPI ID above is different. They must match.
                        </div>
                    )}

                    <label className="payqr-check">
                        <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
                        I've checked this QR and UPI ID pay to the right account
                    </label>

                    {error && <div className="finance-error">⚠️ {error}</div>}
                    {success && <div className="finance-error password-success">✅ {success}</div>}

                    <button type="submit" className="admin-btn admin-btn-primary" disabled={!canSave}>
                        {saving ? "Saving..." : "Save new QR"}
                    </button>
                </form>

            </div>

            {history.length > 0 && (
                <div className="payqr-history">
                    <h3>Change history</h3>
                    <ul>
                        {history.map(row => (
                            <li key={row.id}>
                                <span>{when(row.changed_at)}</span>
                                <strong>{row.changed_by_name || "Super Admin"}</strong>
                                <span>
                                    {row.old_upi_id ? `${row.old_upi_id} → ` : "Built-in → "}
                                    {row.new_upi_id} ({row.new_upi_name})
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );

}

export default PaymentQrSettings;
