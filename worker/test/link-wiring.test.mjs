import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { forgetProviderToken } from "../src/apns.js";
import { forgetLink } from "../src/link.js";
import { forgetRelay } from "../src/push-links.js";
import { d1, migrated, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";
import { webAsText } from "./web-text.mjs";

webAsText();
registerHooks({
  resolve(spec, context, next) {
    if (spec !== "cloudflare:workers") return next(spec, context);
    return { url: "data:text/javascript,export class DurableObject{constructor(state,env){this.ctx=state;this.env=env}}", shortCircuit: true };
  },
});
const { default: space } = await import("../src/worker.js");
const { default: door } = await import("../src/door.js");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOOR_HOST = "door.example.org";
const DOOR = `https://${DOOR_HOST}`;
const HOST = "board.globex.com";
const LINK_KEY = "a-link-key-of-this-space-0123456789abcdef";
const SPACE_KEY = "a-signing-key-of-this-space-0123456789abcdef";
const OWNER = "owner@example.com";
const ADA = "ada@example.com";
const GRACE = "grace@example.com";
const ALAN = "alan@example.com";
const EC = generateKeyPairSync("ec", { namedCurve: "P-256" });
const APNS = { APNS_KEY: EC.privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "STOREKEY01", APNS_TEAM_ID: "STORETEAM1" };
const sha = (value) => createHash("sha256").update(value).digest("hex");
const PHONE = sha("ada's phone");

function world() {
  const sdb = new DatabaseSync(":memory:");
  sdb.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const db = migrated(root);
  const waits = [];
  const ctx = { waitUntil: (job) => waits.push(Promise.resolve(job).catch(() => {})), passThroughOnException: () => {} };
  const crossed = [];
  const mails = [];
  const storeEnv = {
    DB: d1(sdb),
    BUCKET: r2(),
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: signKeys().SIGN_KEY,
    MAIL_FROM: "P99 <p99@example.com>",
    RESEND_API_KEY: "re_test",
    DOOR_HOST,
    HOLDER: "main",
    VERSION: "1.8.11",
    ...APNS,
    RESEND: {
      fetch: async (request) => {
        mails.push(await request.json());
        return new Response("{}", { status: 200 });
      },
    },
  };
  const spaceEnv = {
    DB: d1(db),
    BUCKET: r2(),
    SPACE: "main",
    HANDLE: "globex",
    SPACE_NAME: "Globex",
    VERSION: "1.8.11",
    APP_HOST: HOST,
    DOOR,
    MANAGERS: OWNER,
    PROFILES_LINK: "self",
    LINK_KEY,
    KEY_P99: SPACE_KEY,
    CODE_PEPPER: "a pepper of this space, long enough for tests",
  };
  const through = (to, worker, env) => ({
    fetch: async (request) => {
      const url = new URL(request.url);
      crossed.push({ to, method: request.method, path: url.pathname, host: url.hostname, link: request.headers.get("x-p99-link") });
      return worker.fetch(request, env, ctx);
    },
  });
  storeEnv.PROOF = through("space", space, spaceEnv);
  storeEnv.ASK = through("space", space, spaceEnv);
  spaceEnv.LINK = through("door", door, storeEnv);
  const settle = async () => {
    while (waits.length > 0) await Promise.all(waits.splice(0));
  };
  const read = async (response) => {
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, text, json, headers: response.headers };
  };
  let ips = 0;
  const atDoor = async (method, path, { body, token, headers = {}, ip = null } = {}) => {
    const all = { "cf-connecting-ip": ip ?? `203.0.113.${(ips += 1)}`, ...headers };
    if (body !== undefined) all["content-type"] = "application/json";
    if (token) all.authorization = `Bearer ${token}`;
    const answer = await read(await door.fetch(new Request(`${DOOR}${path}`, { method, headers: all, body: body === undefined ? undefined : JSON.stringify(body) }), storeEnv, ctx));
    await settle();
    return answer;
  };
  const signed = async (method, path, { body, actor = null, key = SPACE_KEY } = {}) => {
    const bytes = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    const hash = sha(bytes);
    const actorText = actor ? Buffer.from(JSON.stringify(actor)).toString("base64url") : "";
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", key).update(`v1\n${ts}\n${method}\n${path}\n${actorText}\n${hash}`).digest("hex");
    const headers = { "x-p99-version": "5.0.0", "x-p99-key-id": "p99", "x-p99-auth": `v1 ts=${ts},sig=${sig}`, "x-content-sha256": hash };
    if (actor) headers["x-p99-actor"] = actorText;
    if (bytes.length) headers["content-type"] = "application/json";
    const answer = await read(await space.fetch(new Request(`https://${HOST}${path}`, { method, headers, body: bytes.length ? bytes : undefined }), spaceEnv, ctx));
    await settle();
    return answer;
  };
  const plain = async (method, path, body) => {
    const answer = await read(await space.fetch(new Request(`https://${HOST}${path}`, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), spaceEnv, ctx));
    await settle();
    return answer;
  };
  const signIn = async (email) => {
    const ip = `198.51.100.${(ips += 1)}`;
    const before = mails.length;
    const asked = await atDoor("POST", "/id/api/code", { body: { email }, ip });
    assert.equal(asked.status, 202, asked.text);
    assert.equal(mails.length, before + 1, `a code is mailed to ${email}`);
    const done = await atDoor("POST", "/id/api/check", { body: { email, code: /code is (\d{6})\./.exec(mails.at(-1).text)[1] }, ip });
    assert.equal(done.status, 200, done.text);
    return done.json.token;
  };
  const seat = (email, username, name) => {
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(email, username, new Date().toISOString(), name);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, grant_json, role) VALUES (?, 'h', ?, ?, ?, 'test', ?, 'editor')").run(`hash-${username}`, name, email, new Date().toISOString(), JSON.stringify({ space: true }));
  };
  return { db, sdb, storeEnv, spaceEnv, crossed, mails, atDoor, signed, plain, signIn, seat, settle };
}

async function outside(work) {
  const sent = [];
  const logs = [];
  const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url instanceof Request ? url.url : url), init });
    return new Response("", { status: 200 });
  };
  console.error = (text) => logs.push(String(text));
  console.log = (text) => logs.push(String(text));
  forgetProviderToken();
  forgetRelay();
  forgetLink();
  try {
    return { answer: await work(sent), sent, logs };
  } finally {
    globalThis.fetch = real.fetch;
    console.error = real.error;
    console.log = real.log;
  }
}

test("a space Worker and the shared sign-in, wired to each other through their own fetch: link, list, accept, decline, device and relay", async () => {
  const w = world();
  w.seat(ADA, "ada", "Ada Lovelace");
  w.seat(GRACE, "grace", "Grace Hopper");
  w.seat(ALAN, "alan", "Alan Turing");
  w.db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Checkout', ?)").run(new Date().toISOString());

  const { logs } = await outside(async (sent) => {
    const toApple = () => sent.filter((x) => x.url.startsWith("https://api.sandbox.push.apple.com/") || x.url.startsWith("https://api.push.apple.com/"));
    const proving = (x) => JSON.parse(x.init.body).type === "prove";
    const apple = () => toApple().filter((x) => !proving(x));
    const challenges = () => toApple().filter(proving);
    const proof = await w.plain("GET", "/_p99/link");
    assert.equal(proof.status, 200, proof.text);
    assert.deepEqual(proof.json, { handle: "globex", key_hash: sha(LINK_KEY) });

    const held = await w.atDoor("POST", "/id/link/reserve", { body: { host: HOST, want: "globex", name: "Globex", key_hash: sha(LINK_KEY), v: 1 } });
    assert.equal(held.status, 201, held.text);
    assert.equal(held.json.handle, "globex");
    assert.equal(w.sdb.prepare("SELECT state FROM links WHERE handle = 'globex'").get().state, "held");
    assert.deepEqual(w.crossed, [], "a reservation asks the space nothing");

    const wrong = await w.atDoor("POST", "/id/link/confirm", { body: { handle: "globex", host: "other.globex.com", v: 1 } });
    assert.equal(wrong.status, 404, wrong.text);

    const live = await w.atDoor("POST", "/id/link/confirm", { body: { handle: "globex", host: HOST, v: 1 } });
    assert.equal(live.status, 200, live.text);
    assert.deepEqual(w.crossed, [{ to: "space", method: "GET", path: "/_p99/link", host: HOST, link: null }], "the shared sign-in read the proof from the space's own Worker");
    assert.equal(w.sdb.prepare("SELECT state FROM links WHERE handle = 'globex'").get().state, "live");

    w.crossed.length = 0;
    const synced = await w.signed("POST", "/_p99/v1/link/sync");
    assert.equal(synced.status, 200, synced.text);
    const seats = w.crossed.filter((c) => c.to === "door" && c.path === "/id/link/seats");
    assert.ok(seats.length >= 1, "the space sent its people to the shared sign-in");
    assert.equal(seats[0].link, "globex");
    assert.deepEqual(w.sdb.prepare("SELECT email FROM link_seats WHERE handle = 'globex' ORDER BY email").all().map((r) => r.email), [ADA, ALAN, GRACE, OWNER]);

    const ada = await w.signIn(ADA);
    const grace = await w.signIn(GRACE);
    const first = await w.atDoor("GET", "/id/api/spaces", { token: ada });
    assert.equal(first.status, 200, first.text);
    assert.deepEqual(first.json, { email: ADA, spaces: [], invites: [{ handle: "globex", name: "Globex", url: `https://${HOST}/_p99/` }] });

    const early = await w.atDoor("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token: PHONE, environment: "sandbox" } });
    assert.equal(early.status, 202, early.text);
    assert.deepEqual(early.json, { registered: false, proving: true, platform: "ios", environment: "sandbox" });
    assert.equal(challenges().length, 1, "the shared sign-in pushes one challenge to the phone");
    assert.equal(challenges()[0].url, `https://api.sandbox.push.apple.com/3/device/${PHONE}`);
    assert.equal(challenges()[0].init.headers["apns-push-type"], "background");
    const proved = await w.atDoor("POST", "/id/api/device/prove", { token: ada, body: { token: PHONE, challenge: JSON.parse(challenges()[0].init.body).challenge } });
    assert.equal(proved.status, 200, proved.text);
    assert.deepEqual(proved.json, { registered: true, platform: "ios", environment: "sandbox" });
    const mine = await w.signed("PUT", "/_p99/v1/devices", { actor: { email: ADA, name: "Ada Lovelace" }, body: { platform: "ios", token: PHONE, environment: "sandbox", bundle: "com.pitomd.p99", name: "Ada's phone" } });
    assert.equal(mine.status, 200, mine.text);
    assert.equal(mine.json.device.platform, "ios");
    const held2 = await w.signed("GET", "/_p99/v1/devices", { actor: { email: ADA, name: "Ada Lovelace" } });
    assert.deepEqual(held2.json.devices.map((d) => d.name), ["Ada's phone"]);
    assert.deepEqual((await w.signed("GET", "/_p99/v1/devices", { actor: { email: GRACE, name: "Grace Hopper" } })).json.devices, []);

    const file = async (title) => {
      const actor = { email: GRACE, name: "Grace Hopper" };
      const card = await w.signed("POST", "/_p99/v1/cards", { actor, body: { client_uid: randomUUID(), kind: "bug", project: "Checkout", title, body: "" } });
      const said = await w.signed("POST", `/_p99/v1/issues/${card.json.card.key}/comments`, { actor, body: { client_uid: randomUUID(), body: "@ada please look at this" } });
      assert.equal(said.status, 201, said.text);
      return card;
    };
    w.crossed.length = 0;
    const before = await file("Sent before Ada accepted");
    assert.equal(before.status, 201, before.text);
    assert.deepEqual(w.crossed.map((c) => [c.to, c.method, c.path, c.link]), [["door", "POST", "/id/link/seats", "globex"]], "Ada hasn't accepted, so the space asks who accepted and posts her phone's token nowhere");
    assert.deepEqual(apple(), [], "a person who hasn't accepted the space gets no banner through the shared sign-in");

    const accepted = await w.atDoor("POST", "/id/api/accept", { token: ada, body: { handle: "globex" } });
    assert.equal(accepted.status, 200, accepted.text);
    assert.deepEqual(accepted.json, { accepted: true, space: { handle: "globex", slug: "globex", name: "Globex", url: `https://${HOST}/_p99/`, linked: true, version: "1.8.11" } });
    const declined = await w.atDoor("POST", "/id/api/decline", { token: grace, body: { handle: "globex" } });
    assert.equal(declined.status, 200, declined.text);
    assert.deepEqual(declined.json, { declined: true, handle: "globex" });
    assert.deepEqual((await w.atDoor("GET", "/id/api/spaces", { token: ada })).json, { email: ADA, spaces: [accepted.json.space], invites: [] });
    assert.deepEqual((await w.atDoor("GET", "/id/api/spaces", { token: grace })).json, { email: GRACE, spaces: [], invites: [], declined: [{ handle: "globex", name: "Globex", url: `https://${HOST}/_p99/` }] });
    assert.equal((await w.atDoor("GET", "/id/api/spaces")).status, 401, "the list is for a signed-in person");
    assert.equal((await w.atDoor("POST", "/id/api/accept", { token: grace, body: { handle: "nowhere" } })).status >= 400, true);

    const device = await w.atDoor("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token: PHONE, environment: "sandbox" } });
    assert.equal(device.status, 200, device.text);
    assert.deepEqual(device.json, { registered: true, platform: "ios", environment: "sandbox" });
    assert.equal(challenges().length, 1, "a phone that proved itself is asked no second time");
    assert.equal((await w.atDoor("PUT", "/id/api/device", { body: { platform: "ios", token: PHONE, environment: "sandbox" } })).status, 401);

    w.crossed.length = 0;
    const card = await file("Checkout button does nothing");
    assert.equal(card.status, 201, card.text);
    const key = card.json.card.key;
    assert.deepEqual(
      w.crossed.map((c) => [c.to, c.method, c.path, c.host, c.link]),
      [
        ["door", "POST", "/id/link/seats", DOOR_HOST, "globex"],
        ["door", "POST", "/id/link/push", DOOR_HOST, "globex"],
      ],
      "the space learns that Ada accepted from its member-list call, then posts her phone's banner",
    );
    const banners = apple();
    assert.equal(banners.length, 1, "one banner reached Apple, signed by the shared sign-in");
    assert.equal(banners[0].url, `https://api.sandbox.push.apple.com/3/device/${PHONE}`);
    assert.equal(banners[0].init.headers["apns-collapse-id"], `globex/${key}`);
    const [head] = banners[0].init.headers.authorization.replace(/^bearer /, "").split(".");
    assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "ES256", kid: "STOREKEY01" });
    const banner = JSON.parse(banners[0].init.body);
    assert.equal(banner.aps.alert.title, `${key} · Checkout button does nothing`);
    assert.equal(banner.aps.alert.subtitle, "Globex · Checkout");
    assert.equal(banner.space, "globex");
    assert.equal(banner.link, `p99://card/globex/${key}`);
    assert.equal(banner.read_url, `https://${HOST}/_p99/push/read`);

    const read = await w.plain("POST", "/_p99/push/read", { key, token: banner.read, device: PHONE });
    assert.equal(read.status, 200, read.text);
    assert.deepEqual(read.json, { key, read: true, badge: 1, cleared: 0 });
    assert.equal((await w.plain("POST", "/_p99/push/read", { key, token: banner.read, device: sha("another phone") })).status, 403);
    assert.equal((await w.plain("GET", "/_p99/push/nothing")).status, 404);

    const gone = await w.atDoor("DELETE", "/id/api/device", { token: ada, body: { token: PHONE } });
    assert.equal(gone.status, 200, gone.text);
    sent.length = 0;
    assert.equal((await file("After the phone left the shared sign-in")).status, 201);
    assert.deepEqual(apple(), [], "a phone the shared sign-in no longer holds gets nothing");

    w.crossed.length = 0;
    const still = await w.atDoor("POST", "/id/link/unlink", { body: { handle: "globex", v: 1 } });
    assert.equal(still.status, 409, still.text);
    assert.deepEqual(w.crossed.map((c) => [c.to, c.path]), [["space", "/_p99/link"]], "an unlink reads the proof from the space's own Worker");
    delete w.spaceEnv.LINK_KEY;
    assert.equal((await w.plain("GET", "/_p99/link")).status, 404, "a space with no link key proves nothing");
    const left = await w.atDoor("POST", "/id/link/unlink", { body: { handle: "globex", v: 1 } });
    assert.equal(left.status, 200, left.text);
    assert.deepEqual(left.json, { unlinked: true, handle: "globex", v: 1 });
    assert.equal(w.sdb.prepare("SELECT count(*) AS n FROM links").get().n, 0);
    assert.deepEqual((await w.atDoor("GET", "/id/api/spaces", { token: ada })).json, { email: ADA, spaces: [], invites: [] });
  });
  assert.deepEqual(logs.filter((l) => !/^relay: /.test(l)), [], "nothing failed on the way");
});

test("a Worker that holds another key, or none, is never confirmed, and its routes answer nothing to an unsigned caller", async () => {
  const w = world();
  await outside(async () => {
    const held = await w.atDoor("POST", "/id/link/reserve", { body: { host: HOST, want: "globex", name: "Globex", key_hash: sha("another key, not the Worker's"), v: 1 } });
    assert.equal(held.status, 201, held.text);
    const refused = await w.atDoor("POST", "/id/link/confirm", { body: { handle: "globex", host: HOST, v: 1 } });
    assert.notEqual(refused.status, 200, refused.text);
    assert.deepEqual(w.crossed.map((c) => [c.to, c.path]), [["space", "/_p99/link"]]);
    assert.equal(w.sdb.prepare("SELECT state FROM links WHERE handle = 'globex'").get().state, "held");
    assert.equal((await w.plain("POST", "/_p99/v1/link/sync")).status, 401);
    assert.equal((await w.plain("PUT", "/_p99/v1/devices", { platform: "ios", token: PHONE, environment: "sandbox", bundle: "com.pitomd.p99" })).status, 401);
    assert.equal((await w.signed("POST", "/_p99/v1/link/sync", { key: "not the space's key" })).status, 401);
    assert.equal((await w.plain("POST", "/_p99/link")).status, 404);
    const unlinked = await w.signed("POST", "/_p99/v1/link/sync");
    assert.notEqual(unlinked.status, 200, "a held handle takes no people: " + unlinked.text);
    assert.equal(w.sdb.prepare("SELECT count(*) AS n FROM link_seats").get().n, 0);
  });
});
