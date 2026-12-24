// ==========================================================
// BEATS INFINITY - SUPABASE EDGE FUNCTION ENTRY
// ==========================================================
//
// Same API as server.js. Supabase puts the function's name in
// front of every path (/backend/api/v1/...), so the app is
// mounted there. Built by scripts/build-edge.mjs.
// ==========================================================

const express = require("express");
const app = require("./app");

const FUNCTION_NAME = "backend";

const edge = express();

edge.disable("x-powered-by");
edge.use(`/${FUNCTION_NAME}`, app);

edge.listen(Number(process.env.EDGE_LOCAL_PORT) || 8000);
