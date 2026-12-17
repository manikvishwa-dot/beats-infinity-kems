// ==========================================================
// BEATS INFINITY - ADMIN AUTH SERVICE
// ==========================================================

import { API_V1_URL } from "../config/api";

const API_BASE_URL =
    `${API_V1_URL}/admin`;

const STORAGE_KEY =
    "beatsInfinityAdmin";


// ==========================================================
// 30 MINUTES WITHOUT USE -> LOGGED OUT
//
// The server ends a session 30 minutes after its last request.
// Pages that refresh on their own (chat, badges) keep making
// requests, so the browser also watches for real use - taps,
// clicks, keys, scrolling - shared across tabs, and drops the
// login after 30 minutes with none.
// ==========================================================

const IDLE_MS =
    30 * 60 * 1000;

const ACTIVITY_KEY =
    "beatsInfinityAdminActiveAt";

let lastMarked = 0;

const markActive = () => {

    if (Date.now() - lastMarked < 15 * 1000) return;

    lastMarked = Date.now();

    try {
        localStorage.setItem(ACTIVITY_KEY, String(lastMarked));
    }
    catch {
        // private browsing - nothing to remember
    }

};

const lastActiveAt = () => {
    try {
        return Number(localStorage.getItem(ACTIVITY_KEY)) || 0;
    }
    catch {
        return 0;
    }
};

if (typeof window !== "undefined") {
    ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(type =>
        window.addEventListener(type, markActive, { passive: true, capture: true })
    );
}


const handleResponse = async (response) => {

    let data = {};

    try {

        data = await response.json();

    }
    catch {

        data = {};

    }


    if (!response.ok) {

        throw new Error(
            data?.message ||
            data?.error ||
            "Request failed."
        );

    }


    return data;

};


// ==========================================================
// LOGIN
//
// requireRole: "super_admin" when called from the Super Admin
// login page, so an "admin"-role account is rejected there.
// ==========================================================

const login = async (
    username,
    password,
    requireRole
) => {

    const response = await fetch(

        `${API_BASE_URL}/login`,

        {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                username,

                password,

                require_role:
                    requireRole ||
                    undefined

            })

        }

    );


    const data =
        await handleResponse(response);


    if (
        data.success &&
        data.token
    ) {

        lastMarked = 0;
        markActive();

        localStorage.setItem(

            STORAGE_KEY,

            JSON.stringify({

                admin:
                    data.admin,

                token:
                    data.token,

                expiresAt:
                    data.expires_at,

                // Ends after 30 minutes without use (see getSession)
                idleTimeout:
                    Boolean(data.idle_timeout)

            })

        );

    }


    return data;

};


// ==========================================================
// GET CURRENT SESSION
//
// Returns null if there is no session, or it has expired
// locally (the backend is still the source of truth for
// actual validity/expiry).
// ==========================================================

const getSession = () => {

    try {

        const raw =
            localStorage.getItem(
                STORAGE_KEY
            );


        if (!raw) {

            return null;

        }


        const session =
            JSON.parse(raw);


        if (!session?.token) {

            return null;

        }


        if (
            session.expiresAt &&
            new Date(session.expiresAt).getTime() <
            Date.now()
        ) {

            localStorage.removeItem(
                STORAGE_KEY
            );

            return null;

        }


        // 30 minutes with no taps, clicks or keys (in any tab) -> logged out
        if (session.idleTimeout) {

            const active =
                lastActiveAt();

            if (
                active &&
                Date.now() - active > IDLE_MS
            ) {

                localStorage.removeItem(
                    STORAGE_KEY
                );

                return null;

            }

        }


        return session;

    }

    catch {

        return null;

    }

};


// ==========================================================
// AUTH HEADER
//
// Spread into fetch() headers for admin-protected endpoints.
// ==========================================================

const getAuthHeader = () => {

    const session =
        getSession();


    return session?.token
        ? { Authorization: `Bearer ${session.token}` }
        : {};

};


// ==========================================================
// LOGOUT
// ==========================================================

const logout = async () => {

    const session =
        getSession();


    localStorage.removeItem(
        STORAGE_KEY
    );


    if (!session?.token) {

        return;

    }


    try {

        await fetch(

            `${API_BASE_URL}/logout`,

            {

                method: "POST",

                headers: {
                    Authorization: `Bearer ${session.token}`
                }

            }

        );

    }

    catch {

        // Best-effort only - local session is already cleared.

    }

};


// ==========================================================
// LIST ADMIN ACCOUNTS - SUPER ADMIN ONLY
// ==========================================================

const listAdminUsers = async () => {

    const response = await fetch(

        `${API_BASE_URL}/users`,

        {
            headers: {
                ...getAuthHeader()
            }
        }

    );


    return handleResponse(response);

};


// ==========================================================
// CHANGE ADMIN PASSWORD - SUPER ADMIN ONLY
// ==========================================================

const changeAdminPassword = async (
    accountId,
    newPassword,
    currentPassword
) => {

    const response = await fetch(

        `${API_BASE_URL}/users/${accountId}/password`,

        {

            method: "PUT",

            headers: {
                "Content-Type": "application/json",
                ...getAuthHeader()
            },

            body: JSON.stringify({
                new_password: newPassword,
                current_password: currentPassword || undefined
            })

        }

    );


    return handleResponse(response);

};


export {
    login,
    logout,
    getSession,
    getAuthHeader,
    listAdminUsers,
    changeAdminPassword
};
