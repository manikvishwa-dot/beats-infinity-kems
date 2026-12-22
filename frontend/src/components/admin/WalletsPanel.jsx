import { useEffect, useState } from "react";

import { getWallets } from "../../services/walletService";
import DownloadExcelButton from "./DownloadExcelButton";
import { walletSheets } from "../../utils/adminExports";

import "./Wallet.css";

// ==========================================================
// SINGER WALLETS (admins)
//
// Every singer with a wallet: balance and full history
// (refunds, money used toward a payment, money given back).
// ==========================================================

const formatRupees = value =>
    `₹${Number(value || 0).toLocaleString("en-IN")}`;

const formatDate = value => {
    try {
        return new Date(value).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }
    catch {
        return value;
    }
};

const KIND_LABEL = {
    Refund: "Refund",
    Applied: "Used",
    Released: "Returned"
};

const WalletsPanel = ({ refreshKey }) => {

    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [openId, setOpenId] = useState(null);

    useEffect(() => {
        let alive = true;

        getWallets()
            .then(result => {
                if (alive) {
                    setData(result);
                    setError("");
                }
            })
            .catch(requestError => {
                if (alive) setError(requestError.message || "Unable to load wallets.");
            });

        return () => {
            alive = false;
        };
    }, [refreshKey]);

    const wallets = data?.wallets || [];
    const withBalance = wallets.filter(wallet => wallet.balance > 0);

    return (
        <details className="wallets-panel">
            <summary>
                👛 Singer wallets
                <span className="wallets-panel-count">
                    {withBalance.length} with balance · {formatRupees(data?.total_balance || 0)}
                </span>
            </summary>

            {error && <div className="wallet-dialog-error">⚠️ {error}</div>}

            {!error && wallets.length === 0 && (
                <p className="wallets-empty">
                    No wallet activity yet. Refunds you give to Dropped out / No-show singers appear here.
                </p>
            )}

            {wallets.length > 0 && (
                <div style={{ padding: "10px 14px" }}>
                    <DownloadExcelButton getSheets={() => walletSheets(wallets)} filename="singer-wallets" />
                </div>
            )}

            {wallets.length > 0 && (
                <ul className="wallets-list">
                    {wallets.map(wallet => (
                        <li key={wallet.singer_id}>
                            <button
                                type="button"
                                className="wallets-row"
                                onClick={() => setOpenId(openId === wallet.singer_id ? null : wallet.singer_id)}
                                aria-expanded={openId === wallet.singer_id}
                            >
                                <span className="wallets-name">
                                    {wallet.singer_name}
                                    <em>{wallet.mobile_number || ""}</em>
                                </span>
                                <strong className={wallet.balance > 0 ? "wallets-balance" : "wallets-balance zero"}>
                                    {formatRupees(wallet.balance)}
                                </strong>
                            </button>

                            {openId === wallet.singer_id && (
                                <table className="wallets-history">
                                    <tbody>
                                        {wallet.transactions.map(txn => (
                                            <tr key={txn.id}>
                                                <td>{formatDate(txn.created_at)}</td>
                                                <td>{KIND_LABEL[txn.kind] || txn.kind}</td>
                                                <td className={txn.amount > 0 ? "plus" : "minus"}>
                                                    {txn.amount > 0 ? "+" : "−"}{formatRupees(Math.abs(txn.amount))}
                                                </td>
                                                <td>
                                                    {txn.event_name || "—"}
                                                    {txn.reason ? ` · ${txn.reason}` : ""}
                                                    {txn.created_by ? ` (${txn.created_by})` : ""}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </details>
    );
};

export default WalletsPanel;
