// ==========================================================
// BEATS INFINITY - CONNECTION PROBLEMS WITH THE BACKEND
// ==========================================================
//
// When the backend can't be reached (asleep, restarting after a
// deploy, or refused by the host), the browser throws a raw
// "Failed to fetch" / "Load failed". Every service calls fetch()
// directly, so it is handled here once for all of them:
//
//   - Admin and singer PIN logins try again a few times first.
//     Only logins: repeating a save could do it twice, and
//     repeating every request would add to the host's rate limit.
//   - Anything that still fails gets a message people can act on.
// ==========================================================

const RETRY_DELAYS_MS = [4000, 10000, 20000];

const LOGIN_PATHS = [
    "/api/v1/admin/login",
    "/api/v1/singers/login"
];

const OFFLINE_MESSAGE =
    "You seem to be offline. Please check your internet connection and try again.";

const UNREACHABLE_MESSAGE =
    "We can't reach the Beats Infinity server right now. Please wait a minute and try again.";

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isOffline = () => globalThis.navigator?.onLine === false;


export const createGuardedFetch = (
    originalFetch,
    apiBaseUrl,
    delays = RETRY_DELAYS_MS
) => async (input, init) => {

    const url = typeof input === "string" ? input : (input?.url || String(input));

    if (!url.startsWith(`${apiBaseUrl}/`)) {
        return originalFetch(input, init);
    }

    const retries = LOGIN_PATHS.includes(url.slice(apiBaseUrl.length))
        ? delays
        : [];

    for (let attempt = 0; ; attempt += 1) {

        try {
            return await originalFetch(input, init);
        }
        catch (error) {

            // Cancelled on purpose - not a connection problem
            if (error?.name === "AbortError") throw error;

            if (attempt >= retries.length || isOffline()) {
                throw new Error(
                    isOffline() ? OFFLINE_MESSAGE : UNREACHABLE_MESSAGE,
                    { cause: error }
                );
            }

            await wait(retries[attempt]);

        }

    }

};


export const installApiFetchGuard = (apiBaseUrl) => {
    window.fetch = createGuardedFetch(window.fetch.bind(window), apiBaseUrl);
};
