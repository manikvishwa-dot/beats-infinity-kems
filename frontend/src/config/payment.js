// ==========================================================
// BEATS INFINITY - BUILT-IN PAYMENT QR
//
// Used until the Super Admin saves a new QR on the Super Admin
// page (it is then loaded from the server instead). The image is
// public/payment-qr.jpeg - this UPI ID and name are the account
// that QR pays to.
// ==========================================================

export const DEFAULT_PAYMENT_QR = {
    qr_url: "/payment-qr.jpeg",
    upi_id: "geethauday2385-1@okaxis",
    upi_name: "Geetha Uday"
};
