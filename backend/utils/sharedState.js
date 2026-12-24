const { randomUUID } = require("crypto");
const { supabase } = require("../config/supabase");

// ==========================================================
// BEATS INFINITY - SHORT-LIVED SHARED STATE
// ==========================================================
//
// Quick Login challenges, wrong-try counters and "is typing".
// These used to live in the server's memory, which only works
// while every request reaches the same running copy. On Supabase
// Edge Functions two requests can reach different copies, so
// they are kept in public.server_state instead.
//
// Until that migration has been run, falls back to memory (fine
// on a single server such as Render or a local PC).
// Any other database error is thrown, so a limit is never
// silently skipped.
// ==========================================================

const TABLE = "server_state";
const CLEANUP_EVERY_MS = 10 * 60 * 1000;

const memory = new Map(); // JSON [scope, key, item] -> row

const isMissingTable = (error) =>
    ["42P01", "PGRST205"].includes(error?.code);

const memoryRows = (scope, key) => {

    const now = Date.now();

    for (const [id, row] of memory) {
        if (Date.parse(row.expires_at) <= now) memory.delete(id);
    }

    return [...memory.entries()].filter(
        ([, row]) => row.scope === scope && row.key === key
    );

};

// Runs the query; uses the memory version if the table isn't there
const run = async (query, inMemory) => {

    const { data, error } = await query;

    if (!error) return data;
    if (isMissingTable(error)) return inMemory();

    throw error;

};

let lastCleanup = 0;

const cleanup = async () => {

    if (Date.now() - lastCleanup < CLEANUP_EVERY_MS) return;
    lastCleanup = Date.now();

    const { error } = await supabase
        .from(TABLE)
        .delete()
        .lt("expires_at", new Date().toISOString());

    if (error && !isMissingTable(error)) {
        console.error("SHARED STATE CLEANUP:", error.message);
    }

};


// Save (or replace) one item for ttlMs
const putState = async (scope, key, item, value, ttlMs) => {

    const row = {
        scope,
        key: String(key),
        item: String(item),
        value,
        expires_at: new Date(Date.now() + ttlMs).toISOString()
    };

    await cleanup();

    await run(
        supabase.from(TABLE).upsert(row, { onConflict: "scope,key,item" }),
        () => { memory.set(JSON.stringify([row.scope, row.key, row.item]), row); }
    );

};

// All unexpired items under a key: [{ item, value }]
const listState = async (scope, key) => run(
    supabase
        .from(TABLE)
        .select("item,value")
        .eq("scope", scope)
        .eq("key", String(key))
        .gt("expires_at", new Date().toISOString()),
    () => memoryRows(scope, String(key))
        .map(([, row]) => ({ item: row.item, value: row.value }))
);

// Read and delete in one step, so it can only be used once
const takeState = async (scope, key) => {

    const rows = await run(
        supabase
            .from(TABLE)
            .delete()
            .eq("scope", scope)
            .eq("key", String(key))
            .select("value,expires_at"),
        () => memoryRows(scope, String(key)).map(([id, row]) => {
            memory.delete(id);
            return row;
        })
    );

    const row = (rows || [])[0];

    return row && Date.parse(row.expires_at) > Date.now() ? row.value : null;

};

const removeState = async (scope, key, item) => {

    let query = supabase
        .from(TABLE)
        .delete()
        .eq("scope", scope)
        .eq("key", String(key));

    if (item !== undefined) query = query.eq("item", String(item));

    await run(query, () => {
        for (const [id, row] of memoryRows(scope, String(key))) {
            if (item === undefined || row.item === String(item)) memory.delete(id);
        }
    });

};

const countTries = async (scope, key) =>
    (await listState(scope, key)).length;

// Records one try and returns how many there are, this one included
const addTry = async (scope, key, windowMs) => {

    await putState(scope, key, randomUUID(), true, windowMs);

    return countTries(scope, key);

};


module.exports = {
    putState,
    listState,
    takeState,
    removeState,
    countTries,
    addTry
};
