import { useState } from "react";

import { exportSheetsToExcel } from "../../utils/excel";

// "Download Excel" for admin sections that only export (sections
// that also import use ExcelToolbar).
//
// getSheets(): [{ name, columns, rows }] - called on click, so the
// file always has what's loaded right now. See utils/adminExports.js
function DownloadExcelButton({ getSheets, filename, disabled = false, label = "⬇ Download Excel" }) {

    const [busy, setBusy] = useState(false);

    const handleClick = async () => {
        setBusy(true);
        try {
            await exportSheetsToExcel(getSheets(), filename);
        }
        catch (error) {
            console.error("Excel download error:", error);
            window.alert("Unable to create the Excel file. Please check your internet connection and try again.");
        }
        finally {
            setBusy(false);
        }
    };

    return (
        <button
            type="button"
            className="admin-btn admin-btn-outline admin-btn-sm"
            onClick={handleClick}
            disabled={disabled || busy}
        >
            {busy ? "Preparing…" : label}
        </button>
    );

}

export default DownloadExcelButton;
