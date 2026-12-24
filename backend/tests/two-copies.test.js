// Two copies of the backend sharing one (fake) database: every step
// of Quick Login and every wrong-try limit must work across copies.
// Run with: npm test
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const DB = {};
let missing = new Set();
const cmp = { eq: (a, b) => a === b, gt: (a, b) => a > b, lt: (a, b) => a < b };

const from = table => {
    const filters = []; let op = "select", payload, single = false;
    const q = {
        select() { return q; },
        insert(p) { op = "insert"; payload = p; return q; },
        upsert(p) { op = "upsert"; payload = p; return q; },
        update(p) { op = "update"; payload = p; return q; },
        delete() { op = "delete"; return q; },
        order: () => q, limit: () => q,
        maybeSingle() { single = true; return q; },
        single() { single = true; return q; },
        then(ok, bad) {
            return Promise.resolve().then(() => {
                if (missing.has(table)) return { data: null, error: { code: "PGRST205", message: "missing" } };
                const rows = DB[table] ||= [];
                const hit = r => filters.every(([f, c, v]) => cmp[f](r[c], v));
                let out = rows.filter(hit);
                if (op === "delete") DB[table] = rows.filter(r => !hit(r));
                if (op === "update") out.forEach(r => Object.assign(r, payload));
                if (op === "insert") { out = [{ id: crypto.randomUUID(), ...payload }]; rows.push(...out); }
                if (op === "upsert") {
                    DB[table] = rows.filter(r => !(r.scope === payload.scope && r.key === payload.key && r.item === payload.item));
                    DB[table].push({ ...payload }); out = [payload];
                }
                return { data: structuredClone(single ? out[0] || null : out), error: null };
            }).then(ok, bad);
        }
    };
    for (const f of Object.keys(cmp)) q[f] = (c, v) => { filters.push([f, c, v]); return q; };
    return q;
};

const root = path.join(__dirname, "..");
const copy = () => {
    for (const id of Object.keys(require.cache)) {
        if (id.startsWith(root) && !id.includes("node_modules")) delete require.cache[id];
    }
    const config = require.resolve("../config/supabase");
    require.cache[config] = { id: config, filename: config, loaded: true, exports: { supabase: { from } } };
    return {
        passkey: require("../controllers/v1/passkeyController"),
        brain: require("../controllers/v1/brainController"),
        singer: require("../controllers/v1/singerController"),
        state: require("../utils/sharedState")
    };
};

const ORIGIN = "https://beatsinfinity.online";
const call = async (handler, body, extra = {}) => {
    const out = { status: 200 };
    const res = { status(s) { out.status = s; return res; }, json(b) { out.body = b; return res; } };
    await handler({ body, params: {}, query: {}, headers: { "x-forwarded-for": "1.2.3.4" }, get: () => ORIGIN, ...extra }, res);
    return out;
};

// --- a software fingerprint reader ---
const sha = d => crypto.createHash("sha256").update(d).digest();
const b64 = d => Buffer.from(d).toString("base64url");
const head = (major, n) => n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]);
const cbor = v => {
    if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
    if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
    if (typeof v === "string") return Buffer.concat([head(3, v.length), Buffer.from(v)]);
    return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
};
const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const credId = crypto.randomBytes(16);
const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }));
const authData = (flags, counter, rest = Buffer.alloc(0)) => {
    const count = Buffer.alloc(4); count.writeUInt32BE(counter);
    return Buffer.concat([sha("beatsinfinity.online"), Buffer.from([flags]), count, rest]);
};
const wrap = response => ({ id: b64(credId), rawId: b64(credId), type: "public-key", clientExtensionResults: {}, response });
const attest = challenge => {
    const jwk = publicKey.export({ format: "jwk" });
    const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
    const data = authData(0x45, 0, Buffer.concat([Buffer.alloc(16), Buffer.from([0, credId.length]), credId, cose]));
    return wrap({ clientDataJSON: b64(client("webauthn.create", challenge)), transports: ["internal"],
        attestationObject: b64(cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", data]]))) });
};
const sign = (challenge, counter) => {
    const c = client("webauthn.get", challenge), a = authData(0x05, counter);
    return wrap({ clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign("sha256", Buffer.concat([a, sha(c)]), privateKey)) });
};

const reset = (...gone) => {
    for (const k of Object.keys(DB)) delete DB[k];
    missing = new Set(gone);
    DB.singers = [{ id: "s1", mobile_number: "9000000001", singer_name: "Test", date_of_birth: "2000-01-01", pin_hash: bcrypt.hashSync("1234", 4) }];
};

test("Quick Login works when each step reaches a different copy", async () => {
    reset();
    const a = copy(), b = copy();
    const mobile = "9000000001";
    const reg = await call(a.passkey.getRegistrationOptions, { mobile, pin: "1234" });
    assert.equal(reg.status, 200);
    const response = attest(reg.body.options.challenge);
    assert.equal((await call(b.passkey.verifyRegistration, { mobile, response })).status, 200);
    assert.equal((await call(a.passkey.verifyRegistration, { mobile, response })).status, 400, "setup challenge works once");

    const login = await call(a.passkey.getLoginOptions, {});
    const signed = sign(login.body.options.challenge, 1);
    const done = await call(b.passkey.verifyLogin, { response: signed });
    assert.equal(done.status, 200);
    assert.equal(done.body.singer.id, "s1");
    assert.equal(done.body.singer.pin_hash, undefined);
    assert.equal((await call(a.passkey.verifyLogin, { response: signed })).status, 401, "a login can't be replayed");
    assert.equal((await call(a.passkey.verifyLogin, { response: sign(b64("made-up"), 2) })).status, 401);

    const old = await call(a.passkey.getLoginOptions, {});
    DB.server_state.forEach(r => { r.expires_at = new Date(Date.now() - 1000).toISOString(); });
    assert.equal((await call(b.passkey.verifyLogin, { response: sign(old.body.options.challenge, 3) })).status, 401, "expired");
});

test("wrong PIN limit is shared: 5 tries, then blocked even with the right PIN", async () => {
    reset();
    const copies = [copy(), copy()];
    const dob = { date_of_birth: "1990-05-05" };
    const go = (i, pin) => call(copies[i % 2].singer.confirmDob, { ...dob, pin }, { params: { id: "s1" } });
    for (let i = 0; i < 5; i++) assert.equal((await go(i, "9999")).status, 403);
    assert.equal((await go(5, "1234")).status, 429);
});

test("Mr.Brain takes 5 questions per address across copies", async () => {
    reset();
    const copies = [copy(), copy()];
    const ask = i => call(copies[i % 2].brain.askTeam, { question: "Hello there", name: "Test", mobile: "9000000001" });
    for (let i = 0; i < 5; i++) assert.equal((await ask(i)).status, 201);
    assert.equal((await ask(5)).status, 429);
});

test("shared state: typing items, and memory fallback before the migration", async () => {
    for (const gone of [[], ["server_state"]]) {
        reset(...gone);
        const { state } = copy();
        await state.putState("chat-typing", "lobby", "singer:1", "Asha", 7000);
        await state.putState("chat-typing", "lobby", "singer:2", "Ravi", 7000);
        await state.removeState("chat-typing", "lobby", "singer:1");
        assert.deepEqual((await state.listState("chat-typing", "lobby")).map(r => [r.item, r.value]), [["singer:2", "Ravi"]]);
        await state.putState("x", "k", "", "v", 5000);
        assert.equal(await state.takeState("x", "k"), "v");
        assert.equal(await state.takeState("x", "k"), null);
        assert.equal(await state.addTry("t", "k", 5000), 1);
        assert.equal(await state.addTry("t", "k", 5000), 2);
    }
});
