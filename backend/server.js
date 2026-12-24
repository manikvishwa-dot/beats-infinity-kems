require("dotenv").config();

// The API itself is in app.js, shared with the Supabase Edge
// Function (edge.js).
const app = require("./app");


// ==========================================================
// START SERVER
// ==========================================================

const PORT =
    process.env.PORT || 5000;


const startServer = () => {

    console.log(
        "========================================"
    );

    console.log(
        "🎵 Starting Beats Infinity Backend..."
    );

    console.log(
        "========================================"
    );

    console.log(
        "🔍 About to call app.listen()"
    );

    console.log(
        "🔍 PORT =",
        PORT
    );


    app.listen(

        PORT,

        () => {

            console.log(
                "========================================"
            );

            console.log(
                "🎵 Beats Infinity Backend Started"
            );

            console.log(
                `🚀 Server running at http://localhost:${PORT}`
            );

            console.log(
                "API Version : v1"
            );

            console.log(
                "========================================"
            );


            // ==================================================
            // AVAILABLE APIS
            // ==================================================

            console.log(
                "Available APIs:"
            );


            console.log(
                `➡️  http://localhost:${PORT}/`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/music`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/songs`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/song-search`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/song-requests`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/payments`
            );


            console.log(
                `➡️  http://localhost:${PORT}/api/v1/singers`
            );


            console.log(
                "========================================"
            );


            // ==================================================
            // PAYMENT ENDPOINTS
            // ==================================================

            console.log(
                "💳 Payment endpoints:"
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/payments`
            );


            console.log(
                `GET    http://localhost:${PORT}/api/v1/payments/my?singer_id=UUID`
            );


            console.log(
                `GET    http://localhost:${PORT}/api/v1/payments`
            );


            console.log(
                `PUT    http://localhost:${PORT}/api/v1/payments/:id/mark-paid`
            );


            console.log(
                `PUT    http://localhost:${PORT}/api/v1/payments/:id/reject`
            );


            console.log(
                "========================================"
            );


            // ==================================================
            // SINGER ENDPOINTS
            // ==================================================

            console.log(
                "🎤 Singer endpoints:"
            );


            console.log(
                `GET    http://localhost:${PORT}/api/v1/singers/check?mobile=XXXXXXXXXX`
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/singers/send-otp`
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/singers/verify-otp`
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/singers`
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/singers/login`
            );


            console.log(
                `POST   http://localhost:${PORT}/api/v1/singers/reset-pin`
            );


            console.log(
                `PUT    http://localhost:${PORT}/api/v1/singers/:id`
            );


            console.log(
                "========================================"
            );


            // ==================================================
            // SONG REQUEST DELETE ENDPOINT
            // ==================================================

            console.log(
                "🗑️ DELETE request endpoint:"
            );


            console.log(
                `DELETE http://localhost:${PORT}/api/v1/song-requests/:id`
            );


            console.log(
                "========================================"
            );

        }

    );

};


// ==========================================================
// RUN SERVER
// ==========================================================

startServer();