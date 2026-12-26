import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { forgetProviderToken, payloadOf } from "../src/apns.js";
import { forgetAccessToken, payloadOf as fcmPayloadOf } from "../src/fcm.js";
import { deleteDevice, forgetDevice, listDevices, putDevice } from "../src/devices.js";
import { CHANNELS, PUSH_KINDS, deliver, faceOf, gistOf, planPushes, plainText, pushContent, pushReady } from "../src/notify.js";
import { RELAY_OFF_MS, forgetRelay } from "../src/push-links.js";
import { ACCEPTED_ASKS_PER_DAY, ACCEPTED_FRESH_MS, forgetLink, linkAccepted, syncSeats } from "../src/link.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-20T09:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false };
const ALAN = { email: "alan@example.com", name: "Alan Turing", agent: false };
const ADAS_CLAUDE = { ...ADA, agent: true, via: "claude" };
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const SECRETS = { APNS_KEY: PEM, APNS_KEY_ID: "KEYID12345", APNS_TEAM_ID: "TEAM123456" };
const token = (n) => String(n).repeat(64).slice(0, 64);
const RSA = generateKeyPairSync("rsa", { modulusLength: 2048 });
const FCM = {
  FCM_KEY: RSA.privateKey.export({ type: "pkcs8", format: "pem" }),
  FCM_PROJECT_ID: "p99-example",
  FCM_CLIENT_EMAIL: "push@p99-example.iam.gserviceaccount.com",
};
const fcmToken = (n) => `f${n}Xy-_:APA91b${String(n).repeat(140)}`;
const DOOR = "https://door.example.org";
const LINK_KEY = "a-link-key-of-this-space-0123456789abcdef";

function relayStand(answer = null) {
  const calls = [];
  const env = {
    HANDLE: "acme",
    DOOR,
    PROFILES_LINK: "self",
    LINK_KEY,
    LINK: {
      fetch: async (request) => {
        const body = await request.json();
        calls.push({ method: request.method, url: request.url, auth: request.headers.get("authorization"), handle: request.headers.get("x-p99-link"), redirect: request.redirect, body });
        const made = answer ? await answer(body, calls.length) : null;
        return made ?? Response.json({ results: body.messages.map((m) => ({ id: m.id, gone: false })), v: 1 });
      },
    },
  };
  return { env, calls };
}

async function noOutside(work) {
  const real = globalThis.fetch;
  const outside = [];
  globalThis.fetch = async (url) => {
    outside.push(String(url));
    return new Response("", { status: 500 });
  };
  try {
    await work();
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(outside, [], "nothing goes anywhere but the shared sign-in");
}

const tokensOf = (db) => db.prepare("SELECT token FROM devices ORDER BY id").all().map((r) => r.token);

useKit({ push: () => {} });

function world() {
  const db = migrated(root);
  const person = (who, username, grant) => {
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(who.email, username, AT, who.name);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, grant_json, role) VALUES (?, 'h', ?, ?, ?, 'test', ?, 'editor')").run(
      `hash-${username}`,
      who.name,
      who.email,
      AT,
      JSON.stringify(grant),
    );
  };
  person(ADA, "ada", { space: true });
  person(GRACE, "grace", { space: true });
  person(ALAN, "alan", { projects: [1] });
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Checkout', ?), (2, 'Mobile', ?)").run(AT, AT);
  const card = (id, reporter, project, assignee = null, body = "") =>
    db
      .prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
        reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id, assignee)
        VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, ?, ?, '', '', '', ?, '', '{}', '{}', '[]', '', ?, ?, ?, ?, ?, ?)`)
      .run(id, `u${id}`, `Card ${id} title`, body, reporter, AT, AT, AT, AT, project, assignee);
  card(1, ADA.email, 1);
  card(2, GRACE.email, 2);
  db.prepare("INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (10, 1, 'c10', ?, '', 0, 'hi', 0, ?)").run(ALAN.email, AT);
  return { db, DB: d1(db), card };
}

function context(DB, actor, env = SECRETS) {
  return { env: { DB, HANDLE: "acme", SPACE_NAME: "Acme Studio", ...env }, actor, now: AT, browser: false };
}

async function register(DB, actor, n, extra = {}) {
  const c = { ...context(DB, actor), request: new Request("http://x/", { method: "PUT", body: JSON.stringify({ platform: "ios", token: token(n), environment: "sandbox", bundle: "com.pitomd.p99", name: "iPhone", ...extra }) }) };
  c.bodyHash = null;
  return (await putDevice(c)).json();
}

async function devicesOf(DB, actor) {
  const c = { ...context(DB, actor), request: new Request("http://x/") };
  return (await listDevices(c)).json();
}

const said = (messages) => messages.map((m) => [m.device.token.slice(0, 1), m.body, m.title, m.link]).sort();

test("a device registers, refreshes its token, lists without its token and is removed", async () => {
  const { DB } = world();
  const first = await register(DB, ADA, 1);
  assert.equal(first.device.token_end, token(1).slice(-6));
  assert.equal(JSON.stringify(first).includes(token(1)), false);
  await register(DB, ADA, 2, { replaces: token(1) });
  const listed = await devicesOf(DB, ADA);
  assert.deepEqual(listed.devices.map((d) => d.token_end), [token(2).slice(-6)]);
  assert.deepEqual((await devicesOf(DB, GRACE)).devices, []);
  const id = listed.devices[0].id;
  await assert.rejects(deleteDevice({ ...context(DB, GRACE), request: new Request("http://x/", { method: "DELETE" }) }, String(id)), /no device/);
  const gone = await (await forgetDevice({ ...context(DB, ADA), request: new Request("http://x/", { method: "POST", body: JSON.stringify({ token: token(2) }) }) })).json();
  assert.equal(gone.removed, true);
  await assert.rejects(register(DB, ADA, 3, { platform: "windows" }), /platform must be ios or android/);
  await assert.rejects(register(DB, ADA, 3, { platform: "android", token: fcmToken(3), environment: "sandbox" }), /environment must be production/);
  await assert.rejects(register(DB, ADA, 3, { platform: "android", token: "short", environment: "production" }), /registration token Firebase/);
  await assert.rejects(register(DB, ADA, 3, { platform: "android", token: `${fcmToken(3)} ;`, environment: "production" }), /registration token Firebase/);
  const phone = await register(DB, ADA, 3, { platform: "android", token: fcmToken(3), environment: "production", name: "Pixel" });
  assert.deepEqual([phone.device.platform, phone.device.environment, phone.device.token_end], ["android", "production", fcmToken(3).slice(-6)]);
  await assert.rejects(register(DB, ADA, 3, { bundle: "com.example.other" }), /bundle must be com\.pitomd\.p99/);
  await assert.rejects(register(DB, ADA, 3, { environment: "staging" }), /environment must be sandbox or production/);
  await assert.rejects(register(DB, ADA, 3, { token: "not-hex" }), /device token in hex/);
});

test("a comment tells the card's people and the mentioned, never the one who wrote it", async () => {
  const { DB } = world();
  await register(DB, ADA, 1);
  await register(DB, GRACE, 2);
  await register(DB, ALAN, 3);
  const c = context(DB, GRACE);
  const told = await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 11, mentions: ["alan"], reply_to: null }]);
  assert.deepEqual(said(told), [
    ["1", "Grace commented", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
    ["3", "Grace mentioned you", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  assert.deepEqual(told.map((m) => m.subtitle), ["Acme Studio · Checkout", "Acme Studio · Checkout"]);
  const own = await planPushes(context(DB, ADAS_CLAUDE), [{ type: "comment", key: "BUG-1", internal: false, comment: 12, mentions: [], reply_to: "alan" }]);
  assert.deepEqual(said(own), [["3", "Ada ✻ replied to you", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"]]);
  assert.deepEqual(await planPushes(c, [{ type: "comment", key: "BUG-1", internal: true, comment: 13, mentions: ["alan"] }]), []);
});

test("a new card tells only the one it is for or mentions; a reaction tells the comment's author", async () => {
  const { DB, card } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  card(3, GRACE.email, 1, ALAN.email);
  card(4, GRACE.email, 1, null, "please look, @ada");
  card(5, GRACE.email, 1);
  const c = context(DB, GRACE);
  assert.deepEqual(said(await planPushes(c, [{ type: "item", key: "BUG-3" }, { type: "item", key: "BUG-4" }, { type: "item", key: "BUG-5" }])), [
    ["1", "Grace mentioned you in a new card: please look, @ada", "BUG-4 · Card 4 title", "p99://card/acme/BUG-4"],
    ["3", "Grace filed it for you", "BUG-3 · Card 3 title", "p99://card/acme/BUG-3"],
  ]);
  assert.deepEqual(said(await planPushes(c, [{ type: "reaction", key: "BUG-1", on: true, emoji: "👍", author: "alan", comment: 10 }])), [
    ["3", "Grace reacted 👍 to your comment: hi", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  assert.deepEqual(said(await planPushes(context(DB, { ...GRACE, agent: true, via: "codex" }), [{ type: "reaction", key: "BUG-1", on: true, emoji: "👍", author: "alan", comment: 10 }])), [
    ["3", "Grace ⬡ Codex reacted 👍 to your comment: hi", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  assert.deepEqual(await planPushes(c, [{ type: "reaction", key: "BUG-1", on: false, emoji: "👍", author: "alan" }]), []);
});

test("moves, edits and assignment reach the card's people; a card outside someone's projects never reaches them", async () => {
  const { DB, db } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  const c = context(DB, GRACE);
  assert.deepEqual(said(await planPushes(c, [{ type: "label", key: "BUG-1", to: "Done" }])), [
    ["1", "Grace moved it to Done", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
    ["3", "Grace moved it to Done", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  db.prepare("UPDATE items SET assignee = ?1 WHERE id = 2").run(ALAN.email);
  db.prepare("UPDATE items SET assignee = ?1 WHERE id = 1").run(ALAN.email);
  assert.deepEqual(said(await planPushes(c, [{ type: "change", key: "BUG-2", what: ["assignee"] }])), []);
  assert.deepEqual(said(await planPushes(c, [{ type: "change", key: "BUG-1", what: ["assignee", "title"] }])), [
    ["1", "Grace assigned it to Alan", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
    ["3", "Grace assigned it to you", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  db.prepare("UPDATE codes SET revoked_at = ?1 WHERE email = ?2").run(AT, ADA.email);
  assert.deepEqual(said(await planPushes(c, [{ type: "label", key: "BUG-1", to: "Done" }])).map((m) => m[0]), ["3"]);
});

test("a card P99 moved out of New by itself is not followed by the one whose agent wrote there", async () => {
  const { DB, db, card } = world();
  card(6, GRACE.email, 1);
  await register(DB, ALAN, 3);
  const add = db.prepare("INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at) VALUES (6, ?1, 'label', ?2, 1, ?3)");
  const told = async () => said(await planPushes(context(DB, GRACE), [{ type: "label", key: "BUG-6", to: "Done" }])).map((m) => m[0]);
  const before = await told();
  assert.equal(before.includes("3"), false);
  add.run(ALAN.email, JSON.stringify({ from: "New", to: "Planned", auto: true }), AT);
  assert.deepEqual(await told(), before);
  add.run(ALAN.email, JSON.stringify({ from: "Planned", to: "In progress" }), AT);
  assert.deepEqual(await told(), [...before, "3"]);
});

test("with no push key set nothing is read and nothing is sent", async () => {
  const { db } = world();
  let calls = 0;
  const seen = { push: () => calls++ };
  const DB = d1(db, { seen });
  assert.deepEqual(await planPushes(context(DB, GRACE, {}), [{ type: "comment", key: "BUG-1", mentions: ["ada"] }]), []);
  assert.equal(calls, 0);
});

test("a space linked with a profile store key and an unlinked space, both with no push key, plan nothing and call no one", async () => {
  forgetRelay();
  const { DB } = world();
  await register(DB, ADA, 1);
  const { env, calls } = relayStand();
  const events = [{ type: "comment", key: "BUG-1", mentions: ["ada"] }];
  const cases = [
    ["linked with a profile store key", { ...env, PROFILES_KEY: "a-store-key" }],
    ["linked the older way", { ...env, PROFILES_LINK: undefined, PROFILES_KEY: "a-store-key" }],
    ["unlinked", { ...env, PROFILES_LINK: undefined, LINK_KEY: undefined }],
    ["no shared sign-in", { ...env, DOOR: "none" }],
    ["no link key", { ...env, LINK_KEY: "" }],
  ];
  for (const [name, off] of cases) {
    assert.equal(pushReady(off, Date.parse(AT)), false, name);
    assert.deepEqual(await planPushes(context(DB, GRACE, off), events), [], name);
  }
  assert.equal(calls.length, 0);
  assert.equal(pushReady(env, Date.parse(AT)), true);
});

test("a self-linked space with no push key posts its banners to the shared sign-in; a device answered gone is deleted, a refused one stays", async () => {
  forgetRelay();
  const { DB, db } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  await register(DB, ALAN, 4, { platform: "android", token: fcmToken(4), environment: "production" });
  const ids = new Map(db.prepare("SELECT id, token FROM devices").all().map((r) => [r.token, r.id]));
  const { env, calls } = relayStand((body) =>
    Response.json({ results: body.messages.map((m) => (m.token === token(3) ? { id: m.id, gone: true } : m.token === fcmToken(4) ? { id: m.id, refused: true } : { id: m.id, gone: false })), v: 1 }),
  );
  const c = { ...context(DB, GRACE, { ...env, CODE_PEPPER: "a-test-pepper-that-is-long-enough-0123456789" }), url: new URL("https://acme.example.com/_p99/cards") };
  const told = await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 11, mentions: ["alan"], reply_to: null }]);
  assert.deepEqual(told.map((m) => m.device.token).sort(), [token(1), token(3), fcmToken(4)].sort());
  let outcomes;
  await noOutside(async () => {
    outcomes = await deliver(c.env, told, Date.parse(AT));
  });
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.deepEqual([call.method, call.url, call.auth, call.handle, call.redirect], ["POST", `${DOOR}/id/link/push`, `Bearer ${LINK_KEY}`, "acme", "manual"]);
  assert.equal(call.body.v, 1);
  assert.equal(call.body.messages.length, 3);
  const mine = call.body.messages.find((m) => m.token === token(3));
  assert.deepEqual(Object.keys(mine).sort(), ["agent", "badge", "body", "face", "id", "initials", "key", "kind", "person", "picture", "read", "read_url", "subtitle", "title", "token", "who"]);
  assert.deepEqual(
    [mine.id, mine.kind, mine.key, mine.title, mine.subtitle, mine.body, mine.who, mine.initials, mine.person, mine.picture, mine.read_url],
    [ids.get(token(3)), "mention", "BUG-1", "BUG-1 · Card 1 title", "Acme Studio · Checkout", "Grace mentioned you", "Grace", "GH", "grace", null, "https://acme.example.com/_p99/push/read"],
  );
  assert.match(mine.read, /^1\.\d{1,12}\.[A-Za-z0-9_-]{43}$/);
  assert.match(mine.face, /^#[0-9a-f]{6}$/);
  assert.deepEqual(
    outcomes.map((o) => [o.id, o.gone, o.status]).sort((a, b) => a[0] - b[0]),
    [
      [ids.get(token(1)), false, "relayed"],
      [ids.get(token(3)), true, "relayed"],
      [ids.get(fcmToken(4)), false, "refused"],
    ],
  );
  assert.deepEqual(tokensOf(db), [token(1), fcmToken(4)]);
});

test("a space with one platform's key sends that platform itself and only the other through the shared sign-in", async () => {
  forgetRelay();
  const { DB, db } = world();
  await register(DB, ADA, 1);
  await register(DB, ADA, 2, { platform: "android", token: fcmToken(2), environment: "production" });
  const { env, calls } = relayStand();
  const told = await planPushes(context(DB, GRACE, { ...env, ...SECRETS }), [{ type: "label", key: "BUG-1", to: "Done" }]);
  assert.equal(told.length, 2);
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    sent.push(String(url));
    return new Response("", { status: 200 });
  };
  forgetProviderToken();
  try {
    await deliver({ DB, HANDLE: "acme", ...env, ...SECRETS }, told, Date.parse(AT));
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(sent, [`https://api.sandbox.push.apple.com/3/device/${token(1)}`]);
  assert.deepEqual(calls.map((call) => call.body.messages.map((m) => m.token)), [[fcmToken(2)]]);
  assert.equal(tokensOf(db).length, 2);
});

test("a space with its own keys never calls the shared sign-in, self-linked or not", async () => {
  forgetRelay();
  const { DB } = world();
  await register(DB, ADA, 1);
  await register(DB, ADA, 2, { platform: "android", token: fcmToken(2), environment: "production" });
  const { env, calls } = relayStand();
  const keys = { ...env, ...SECRETS, ...FCM };
  const told = await planPushes(context(DB, GRACE, keys), [{ type: "label", key: "BUG-1", to: "Done" }]);
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes("oauth2") ? Response.json({ access_token: "ya29.1", expires_in: 3600 }) : new Response("{}", { status: 200 }));
  forgetProviderToken();
  forgetAccessToken();
  try {
    assert.equal((await deliver({ DB, HANDLE: "acme", ...keys }, told, Date.parse(AT))).length, 2);
  } finally {
    globalThis.fetch = real;
    forgetAccessToken();
  }
  assert.equal(calls.length, 0);
});

test("a 503 from the shared sign-in stops further calls for an hour and deletes no device; a phone over its hour does not", async () => {
  forgetRelay();
  const { DB, db } = world();
  for (let n = 0; n < 30; n += 1) db.prepare("INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?, 'ios', ?, 'production', 'com.pitomd.p99', '', ?, ?)").run(ADA.email, String(n).padStart(2, "0").repeat(32), AT, AT);
  const start = Date.parse(AT);
  const events = [{ type: "label", key: "BUG-1", to: "Done" }];
  let status = 503;
  const { env, calls } = relayStand((body) => {
    if (status === 200) return null;
    if (status === "device") return Response.json({ error: "these phones", code: "device_cap", results: body.messages.map((m) => ({ id: m.id, refused: true })), v: 1 }, { status: 429 });
    return Response.json(status === 429 ? { error: "over", code: "space_cap", results: body.messages.map((m) => ({ id: m.id, refused: true })), v: 1 } : { error: "the shared sign-in sends no banners" }, { status });
  });
  const at = (ms) => ({ ...context(DB, GRACE, env), now: new Date(ms).toISOString() });
  const told = await planPushes(at(start), events);
  assert.equal(told.length, 30);
  await noOutside(async () => {
    const outcomes = await deliver(at(start).env, told, start);
    assert.deepEqual([...new Set(outcomes.map((o) => o.status))].sort(), ["503", "off"]);
    assert.equal(outcomes.some((o) => o.gone), false);
  });
  assert.equal(calls.length, 1, "the second chunk of 25 is not posted");
  assert.equal(calls[0].body.messages.length, 25);
  assert.equal(tokensOf(db).length, 30);
  assert.equal(pushReady(env, start + RELAY_OFF_MS - 1), false);
  assert.deepEqual(await planPushes(at(start + RELAY_OFF_MS - 1), events), []);
  await deliver(at(start).env, told, start + RELAY_OFF_MS - 1);
  assert.equal(calls.length, 1);

  status = 200;
  const later = start + RELAY_OFF_MS;
  assert.equal(pushReady(env, later), true);
  const again = await planPushes(at(later), events);
  assert.equal(again.length, 30);
  await deliver(at(later).env, again, later);
  assert.deepEqual(calls.slice(1).map((call) => call.body.messages.length), [25, 5]);

  status = "device";
  await deliver(at(later).env, again, later + 1000);
  assert.equal(calls.length, 5, "a phone over its hour leaves the relay on for the next chunk");
  assert.equal(pushReady(env, later + 2000), true);

  for (const stop of [401, 404, 429]) {
    forgetRelay();
    status = stop;
    const before = calls.length;
    await deliver(at(later).env, again, later);
    assert.equal(calls.length, before + 1, String(stop));
    assert.equal(pushReady(env, later + 1000), false, String(stop));
  }
  forgetRelay();
  status = 500;
  const before = calls.length;
  await deliver(at(later).env, again, later);
  assert.equal(calls.length, before + 2, "an error that isn't a refusal skips its chunk only");
  assert.equal(pushReady(env, later + 1000), true);
  assert.equal(tokensOf(db).length, 30);
  forgetRelay();
});

test("a shared sign-in that doesn't answer loses that call only, and an answer naming a device that wasn't asked about deletes nothing; no key or token is logged", async () => {
  forgetRelay();
  const { DB, db } = world();
  for (let n = 0; n < 30; n += 1) db.prepare("INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?, 'ios', ?, 'production', 'com.pitomd.p99', '', ?, ?)").run(ADA.email, String(n).padStart(2, "0").repeat(32), AT, AT);
  await register(DB, ALAN, 3);
  const bystander = db.prepare("SELECT id FROM devices WHERE token = ?").get(token(3)).id;
  const start = Date.parse(AT);
  let mode = "throw";
  const { env, calls } = relayStand((body) => {
    if (mode === "throw") throw new Error(`couldn't reach the door with ${LINK_KEY}`);
    if (mode === "stranger") return Response.json({ results: [...body.messages.map((m) => ({ id: m.id, gone: false })), { id: bystander, gone: true }, null, "x"], v: 1 });
    return new Response("<html>", { status: 200 });
  });
  const c = context(DB, GRACE, env);
  const told = (await planPushes(c, [{ type: "label", key: "BUG-1", to: "Done" }])).filter((m) => m.device.id !== bystander);
  assert.equal(told.length, 30);
  const logged = [];
  const real = { error: console.error, warn: console.warn, log: console.log };
  for (const name of Object.keys(real)) console[name] = (...parts) => logged.push(parts.join(" "));
  try {
    await noOutside(async () => {
      const outcomes = await deliver(c.env, told, start);
      assert.deepEqual([...new Set(outcomes.map((o) => o.status))].sort(), ["error", "off"]);
      assert.equal(calls.length, 1, "the rest of the call is not posted");
      assert.equal(pushReady(env, start + 1000), true, "the next change asks again");

      mode = "stranger";
      const second = await deliver(c.env, told, start + 1000);
      assert.equal(calls.length, 3);
      assert.equal(second.every((o) => o.status === "relayed" && o.gone === false), true);

      mode = "page";
      const third = await deliver(c.env, told, start + 2000);
      assert.deepEqual([...new Set(third.map((o) => o.status))], ["200"]);
      assert.equal(pushReady(env, start + 3000), true);
    });
  } finally {
    Object.assign(console, real);
    forgetRelay();
  }
  assert.equal(tokensOf(db).length, 31);
  assert.equal(logged.length > 0, true);
  for (const line of logged) {
    assert.equal(line.includes(LINK_KEY), false, line);
    assert.equal(/[0-9a-f]{64}/.test(line), false, line);
  }
});

test("APNs gets a signed, silent, collapsed alert, and a dead token is removed", async () => {
  const { DB } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  const told = await planPushes(context(DB, GRACE), [{ type: "label", key: "BUG-1", to: "Done" }]);
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), init });
    const dead = String(url).includes(token(3));
    return new Response(dead ? JSON.stringify({ reason: "Unregistered" }) : "", { status: dead ? 410 : 200 });
  };
  forgetProviderToken();
  try {
    await deliver({ DB, ...SECRETS }, told, Date.parse(AT));
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(sent.length, 2);
  for (const { url, init } of sent) {
    assert.match(url, /^https:\/\/api\.sandbox\.push\.apple\.com\/3\/device\/[0-9a-f]{64}$/);
    assert.equal(init.headers["apns-topic"], "com.pitomd.p99");
    assert.equal(init.headers["apns-push-type"], "alert");
    assert.equal(init.headers["apns-collapse-id"], "acme/BUG-1");
    const body = JSON.parse(init.body);
    assert.deepEqual(Object.keys(body.aps).sort(), ["alert", "badge", "category", "interruption-level", "mutable-content", "thread-id"]);
    assert.equal(init.headers["apns-priority"], "10");
    assert.equal(body.link, "p99://card/acme/BUG-1");
    const [head, claims, signature] = init.headers.authorization.replace(/^bearer /, "").split(".");
    assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "ES256", kid: "KEYID12345" });
    assert.equal(JSON.parse(Buffer.from(claims, "base64url")).iss, "TEAM123456");
    assert.equal(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")), true);
  }
  assert.deepEqual((await devicesOf(DB, ALAN)).devices, []);
  assert.equal((await devicesOf(DB, ADA)).devices.length, 1);
  assert.deepEqual(payloadOf(told[0]).aps.sound, undefined);
  assert.equal(K.keyOf("bug", 1), "BUG-1");
});

test("an answer from Apple that the key is wrong for the environment or the topic is logged and keeps the device", async () => {
  const { DB } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 2, { environment: "production" });
  const told = await planPushes(context(DB, GRACE), [{ type: "label", key: "BUG-1", to: "Done" }]);
  assert.deepEqual(told.map((m) => m.device.environment).sort(), ["production", "sandbox"]);
  const real = { fetch: globalThis.fetch, error: console.error };
  const pushed = async (answer) => {
    const hosts = [];
    const logged = [];
    globalThis.fetch = async (url) => {
      hosts.push(new URL(String(url)).host);
      const [status, reason] = answer(String(url));
      return new Response(JSON.stringify({ reason }), { status });
    };
    console.error = (line) => logged.push(String(line));
    forgetProviderToken();
    try {
      await deliver({ DB, ...SECRETS }, told, Date.parse(AT));
    } finally {
      globalThis.fetch = real.fetch;
      console.error = real.error;
    }
    return { hosts: hosts.sort(), logged };
  };
  const kept = async () => [(await devicesOf(DB, ADA)).devices.length, (await devicesOf(DB, ALAN)).devices.length];
  for (const reason of ["BadEnvironmentKeyInToken", "BadEnvironmentKeyIdInToken", "TopicDisallowed", "InvalidProviderToken"]) {
    for (const status of [400, 403, 410]) {
      const { hosts, logged } = await pushed(() => [status, reason]);
      assert.deepEqual(hosts, ["api.push.apple.com", "api.sandbox.push.apple.com"]);
      assert.deepEqual(await kept(), [1, 1], `${status} ${reason}`);
      for (const environment of ["sandbox", "production"]) assert.equal(logged.filter((l) => l.startsWith(`Apple refused the push key for ${environment} and com.pitomd.p99: a set-up fault, so device `)).length, 1);
      assert.equal(logged.filter((l) => l.endsWith(` answered ${status} ${reason}`)).length, 2);
      assert.equal(logged.some((l) => /[0-9a-f]{64}/.test(l)), false);
    }
  }
  await pushed((url) => (url.includes(token(1)) ? [410, "Unregistered"] : [403, "ExpiredProviderToken"]));
  assert.deepEqual(await kept(), [0, 1]);
});

function fcmStub(answer) {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const at = String(url);
    sent.push({ url: at, init });
    if (at === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: `ya29.${sent.length}`, expires_in: 3599, token_type: "Bearer" }), { status: 200 });
    if (at.startsWith("https://fcm.googleapis.com/")) {
      const [status, body] = answer(JSON.parse(init.body).message.token);
      return new Response(JSON.stringify(body), { status });
    }
    return new Response(JSON.stringify({ reason: "Unregistered" }), { status: at.includes(token(3)) ? 410 : 200 });
  };
  return { sent, done: () => (globalThis.fetch = real) };
}

test("each device goes through its own platform's transport, and only when that transport has its key", async () => {
  const { DB } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 2, { platform: "android", token: fcmToken(2), environment: "production", name: "Pixel" });
  const event = [{ type: "label", key: "BUG-1", to: "Done" }];
  const both = await planPushes(context(DB, GRACE, { ...SECRETS, ...FCM }), event);
  assert.deepEqual(both.map((m) => m.device.platform).sort(), ["android", "ios"]);
  assert.deepEqual((await planPushes(context(DB, GRACE, FCM), event)).map((m) => m.device.platform), ["android"]);
  assert.deepEqual((await planPushes(context(DB, GRACE, SECRETS), event)).map((m) => m.device.platform), ["ios"]);
  const stub = fcmStub(() => [200, { name: "projects/p99-example/messages/1" }]);
  forgetProviderToken();
  forgetAccessToken();
  try {
    await deliver({ DB, ...SECRETS, ...FCM }, both, Date.parse(AT));
  } finally {
    stub.done();
  }
  const hosts = stub.sent.map((s) => new URL(s.url).host).sort();
  assert.deepEqual(hosts, ["api.sandbox.push.apple.com", "fcm.googleapis.com", "oauth2.googleapis.com"]);
});

test("FCM signs an RS256 grant for the messaging scope, keeps the access token until near its end, and sends the card's banner", async () => {
  const { DB } = world();
  await register(DB, ADA, 1, { platform: "android", token: fcmToken(1), environment: "production", name: "Pixel" });
  const told = await planPushes(context(DB, GRACE, FCM), [{ type: "label", key: "BUG-1", to: "Done" }]);
  assert.equal(told.length, 1);
  const stub = fcmStub(() => [200, { name: "projects/p99-example/messages/1" }]);
  forgetAccessToken();
  const at = Date.parse(AT);
  try {
    await deliver({ DB, ...FCM }, told, at);
    await deliver({ DB, ...FCM }, told, at + 50 * 60 * 1000);
    await deliver({ DB, ...FCM }, told, at + 56 * 60 * 1000);
  } finally {
    stub.done();
  }
  const grants = stub.sent.filter((s) => s.url === "https://oauth2.googleapis.com/token");
  const sends = stub.sent.filter((s) => s.url.startsWith("https://fcm.googleapis.com/"));
  assert.equal(grants.length, 2);
  assert.equal(sends.length, 3);
  const form = new URLSearchParams(grants[0].init.body);
  assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [head, claims, signature] = form.get("assertion").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "RS256", typ: "JWT" });
  const c = JSON.parse(Buffer.from(claims, "base64url"));
  assert.deepEqual(
    { iss: c.iss, scope: c.scope, aud: c.aud, life: c.exp - c.iat, iat: c.iat },
    { iss: FCM.FCM_CLIENT_EMAIL, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", life: 3600, iat: at / 1000 },
  );
  assert.equal(verify("sha256", Buffer.from(`${head}.${claims}`), RSA.publicKey, Buffer.from(signature, "base64url")), true);
  assert.equal(sends[0].url, "https://fcm.googleapis.com/v1/projects/p99-example/messages:send");
  assert.equal(sends[0].init.headers.authorization, "Bearer ya29.1");
  assert.equal(sends[1].init.headers.authorization, "Bearer ya29.1");
  assert.equal(sends[2].init.headers.authorization, "Bearer ya29.4");
  assert.deepEqual(JSON.parse(sends[0].init.body), {
    message: {
      token: fcmToken(1),
      data: {
        title: "BUG-1 · Card 1 title",
        subtitle: "Acme Studio · Checkout",
        body: "Grace moved it to Done",
        kind: "update",
        channel: "cards",
        tag: "acme/BUG-1",
        group: "acme",
        space_name: "Acme Studio",
        who: "Grace",
        initials: "GH",
        face: faceOf({ username: "grace" }).colour,
        link: "p99://card/acme/BUG-1",
        space: "acme",
        key: "BUG-1",
        badge: "0",
        person: "grace",
      },
      android: { priority: "HIGH", ttl: "86400s" },
    },
  });
  assert.equal(fcmPayloadOf(told[0]).message.notification, undefined, "a data message, so the app builds the banner even when it was closed");
});

test("FCM removes a device it says is unregistered, keeps one that failed otherwise, and sends nothing when Google refuses the key", async () => {
  const { DB } = world();
  await register(DB, ADA, 1, { platform: "android", token: fcmToken(1), environment: "production" });
  await register(DB, ALAN, 2, { platform: "android", token: fcmToken(2), environment: "production" });
  await register(DB, GRACE, 4, { platform: "android", token: fcmToken(4), environment: "production" });
  const told = await planPushes(context(DB, GRACE, FCM), [{ type: "label", key: "BUG-1", to: "Done" }]);
  assert.equal(told.length, 2);
  const unregistered = { error: { code: 404, status: "NOT_FOUND", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" }] } };
  const stub = fcmStub((t) => (t === fcmToken(2) ? [404, unregistered] : [503, { error: { code: 503, status: "UNAVAILABLE" } }]));
  forgetAccessToken();
  const errors = [];
  const realError = console.error;
  console.error = (line) => errors.push(String(line));
  let outcomes;
  try {
    outcomes = await deliver({ DB, ...FCM }, told, Date.parse(AT));
  } finally {
    stub.done();
    console.error = realError;
  }
  assert.deepEqual(outcomes.map((o) => [o.gone, o.status]).sort(), [[false, "503"], [true, "404"]]);
  assert.deepEqual((await devicesOf(DB, ALAN)).devices, []);
  assert.equal((await devicesOf(DB, ADA)).devices.length, 1);
  assert.equal(errors.length, 2);
  assert.equal(errors.some((e) => e.includes(fcmToken(1)) || e.includes(fcmToken(2)) || e.includes("ya29")), false);

  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  };
  forgetAccessToken();
  console.error = (line) => errors.push(String(line));
  try {
    assert.deepEqual(await deliver({ DB, ...FCM }, told, Date.parse(AT)), []);
  } finally {
    globalThis.fetch = real;
    console.error = realError;
  }
  assert.deepEqual(asked, ["https://oauth2.googleapis.com/token"]);
  assert.match(errors.at(-1), /the Firebase key couldn't sign in: Google answered 400 invalid_grant/);
});

test("with only an Android device and no Firebase key nothing is read or sent", async () => {
  const { db, DB: plain } = world();
  await register(plain, ADA, 1, { platform: "android", token: fcmToken(1), environment: "production" });
  let calls = 0;
  const DB = d1(db, { seen: { push: () => calls++ } });
  assert.deepEqual(await planPushes(context(DB, GRACE, {}), [{ type: "label", key: "BUG-1", to: "Done" }]), []);
  assert.equal(calls, 0);
  assert.deepEqual(await planPushes(context(DB, GRACE, SECRETS), [{ type: "label", key: "BUG-1", to: "Done" }]), []);
});

const base = { who: "Grace", key: "BUG-7", title: "Checkout button does nothing", space: "Acme Studio", project: "Checkout", today: "2026-12-20" };
const said1 = (ev) => pushContent({ ...base, ...ev });

test("every kind of push says the card, where it lives and who did what, in plain words", () => {
  const rows = [
    [{ what: "mention", gist: "**@ada** can you check the _totals_?\n\n- first\n- second" }, "mention", "mentions", true, "Grace mentioned you: @ada can you check the totals?\n• first\n• second"],
    [{ what: "mention-card", gist: "Steps: open [the cart](https://example.com/cart), press `Pay`" }, "mention", "mentions", true, "Grace mentioned you in a new card: Steps: open the cart, press Pay"],
    [{ what: "reply", gist: "> quoted\nSounds good, shipping tomorrow." }, "reply", "mentions", true, "Grace replied to you: Sounds good, shipping tomorrow."],
    [{ what: "filed", gist: "# Totals\nThe sum is off by one." }, "assigned", "assigned", true, "Grace filed it for you: Totals\nThe sum is off by one."],
    [{ what: "assigned" }, "assigned", "assigned", true, "Grace assigned it to you"],
    [{ what: "reaction", emoji: "🎉", gist: "Fixed in the last build" }, "reaction", "cards", false, "Grace reacted 🎉 to your comment: Fixed in the last build"],
    [{ what: "comment", gist: "Looks right on the phone ![screen](p99:1)" }, "update", "cards", false, "Grace commented: Looks right on the phone [screen]"],
    [{ what: "move", from: "In progress", to: "Validating" }, "update", "cards", false, "Grace moved it from In progress to Validating"],
    [{ what: "move", from: "Validating", to: "Done", done: "closed", resolution: "fixed", gist: "Shipped." }, "update", "cards", false, "Grace moved it from Validating to Done as fixed: Shipped."],
    [{ what: "move", to: "Done" }, "update", "cards", false, "Grace moved it to Done"],
    [{ what: "mark", mark: "check", gist: "Works on Android and iOS" }, "update", "cards", false, "Grace marked it ✅: Works on Android and iOS"],
    [{ what: "mark", mark: "cross", gist: "Still fails on iPad" }, "update", "cards", false, "Grace marked it ❌: Still fails on iPad"],
    [{ what: "mark", mark: null }, "update", "cards", false, "Grace cleared the mark"],
    [{ what: "reassigned", assignee: "Alan" }, "update", "cards", false, "Grace assigned it to Alan"],
    [{ what: "reassigned", assignee: null }, "update", "cards", false, "Grace unassigned it"],
    [{ what: "edit", field: "title" }, "update", "cards", false, "Grace renamed it"],
    [{ what: "edit", field: "body" }, "update", "cards", false, "Grace changed the details"],
    [{ what: "edit", field: "kind", kind: "improvement" }, "update", "cards", false, "Grace made it an improvement"],
    [{ what: "attach" }, "update", "cards", false, "Grace attached a file"],
    [{ what: "due", due: "2026-12-20" }, "due", "due", false, "Grace set it due today"],
    [{ what: "due", due: "2026-12-21" }, "due", "due", false, "Grace set it due tomorrow"],
    [{ what: "due", due: "2026-12-25" }, "due", "due", false, "Grace set it due Fri 25 Dec"],
    [{ what: "due", due: "2027-01-08" }, "due", "due", false, "Grace set it due Fri 8 Jan 2027"],
    [{ what: "due", due: null }, "due", "due", false, "Grace cleared the due day"],
  ];
  for (const [ev, kind, channel, urgent, body] of rows) {
    const got = said1(ev);
    assert.deepEqual(got, { kind, channel, urgent, title: "BUG-7 · Checkout button does nothing", subtitle: "Acme Studio · Checkout", body }, JSON.stringify(ev));
    assert.ok(PUSH_KINDS.includes(got.kind));
    assert.ok(Object.hasOwn(CHANNELS, got.channel));
  }
  assert.equal(pushContent({ ...base, what: "assigned", project: null }).subtitle, "Acme Studio");
  const long = pushContent({ ...base, what: "comment", title: "A very long card title that keeps going well past what a phone shows on one line of a banner", gist: "x ".repeat(400) });
  assert.equal(long.title, "BUG-7 · A very long card title that keeps going well past what a phone shows…");
  assert.ok(Array.from(long.body).length <= 300, long.body);
});

test("markdown becomes plain text, mentions stay readable and long comments keep their first lines", () => {
  assert.equal(plainText("## Heading\n\n**bold** and *it* and ~~gone~~ `code` @grace_hopper\n```\nlet x = 1;\n```\n1. one\n- [x] done"), "Heading\nbold and it and gone code @grace_hopper\nlet x = 1;\n1. one\n• done");
  assert.equal(plainText("see <https://example.com/a> and <b>tags</b>"), "see https://example.com/a and tags");
  assert.equal(plainText("> what was said\n> before\nMy answer"), "My answer");
  assert.equal(plainText("> only a quote"), "only a quote");
  assert.equal(gistOf("one\ntwo\nthree\nfour\nfive"), "one\ntwo\nthree\nfour …");
  assert.equal(gistOf("\u0007bell line"), "bell line");
  assert.equal(gistOf(""), "");
});

test("a person's face is their initials on their marble's colour", () => {
  assert.deepEqual(faceOf({ username: "grace", name: "Grace Hopper" }).initials, "GH");
  assert.deepEqual(faceOf({ username: "ada.lovelace", name: "" }).initials, "AL");
  assert.match(faceOf({ username: "ada" }).colour, /^#[0-9a-f]{6}$/);
  assert.equal(faceOf({ username: "ada" }).colour, faceOf({ username: "ADA" }).colour);
  assert.deepEqual(faceOf({ username: "johndoe" }), { initials: "?", colour: "#8a8f98" });
});

test("pushes carry the comment, the note or the card's words, never an internal comment's", async () => {
  const { DB, db, card } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  db.prepare("UPDATE items SET due = '2026-12-21', mark = 'check' WHERE id = 1").run();
  const note = (id, body, internal = 0) =>
    db.prepare("INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (?, 1, ?, ?, '', 0, ?, ?, ?)").run(id, `c${id}`, GRACE.email, body, internal, AT);
  note(20, "Can you **check** the totals, @alan?");
  note(21, "Works on _both_ phones.");
  note(22, "SECRET internal plan", 1);
  const c = context(DB, GRACE);
  assert.deepEqual(said(await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 20, mentions: ["alan"], reply_to: null }])), [
    ["1", "Grace commented: Can you check the totals, @alan?", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
    ["3", "Grace mentioned you: Can you check the totals, @alan?", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  const marked = await planPushes(c, [
    { type: "comment", key: "BUG-1", internal: false, comment: 21, mentions: [] },
    { type: "change", key: "BUG-1", what: ["mark"] },
  ]);
  assert.deepEqual([...new Set(marked.map((m) => m.body))], ["Grace marked it ✅: Works on both phones."]);
  const moved = await planPushes(c, [
    { type: "comment", key: "BUG-1", internal: true, comment: 22, mentions: [] },
    { type: "label", key: "BUG-1", from: "In progress", to: "Validating" },
  ]);
  assert.deepEqual([...new Set(moved.map((m) => m.body))], ["Grace moved it from In progress to Validating"]);
  const sneaky = await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 22, mentions: ["alan"] }]);
  assert.deepEqual([...new Set(sneaky.map((m) => m.body))].sort(), ["Grace commented", "Grace mentioned you"]);
  for (const m of [...marked, ...moved, ...sneaky]) assert.equal(JSON.stringify([fcmPayloadOf(m), payloadOf(m)]).includes("SECRET"), false);
  const due = await planPushes(c, [{ type: "change", key: "BUG-1", what: ["due"], due: "2026-12-21" }]);
  assert.deepEqual([...new Set(due.map((m) => [m.body, m.channel, m.kind].join("|")))], ["Grace set it due tomorrow|due|due"]);
  card(6, GRACE.email, 2, ADA.email, "Totals are off by one.\nSee the receipt.");
  const filed = await planPushes(c, [{ type: "item", key: "BUG-6" }]);
  assert.deepEqual(filed.map((m) => [m.body, m.subtitle, m.channel, m.urgent]), [["Grace filed it for you: Totals are off by one.\nSee the receipt.", "Acme Studio · Mobile", "assigned", true]]);
});

const sample = (overrides = {}) => ({
  device: { id: 1, platform: "ios", token: token(1), environment: "sandbox", bundle: "com.pitomd.p99" },
  ...pushContent({ ...base, what: "mention", gist: "Can you check the totals?" }),
  who: "Grace",
  initials: "GH",
  face: "#ef4539",
  link: "p99://card/acme/BUG-7",
  collapse: "acme/BUG-7",
  space: "acme",
  spaceName: "Acme Studio",
  key: "BUG-7",
  ...overrides,
});

const PICTURED = {
  person: "grace",
  picture: `https://acme.example.com/_p99/push/face/2/0123456789abcdef/1766307600/${"A".repeat(43)}`,
  pictureVersion: "0123456789abcdef",
  read: `7.1766307600.${"B".repeat(43)}`,
  readUrl: "https://acme.example.com/_p99/push/read",
};

test("the APNs payload has a title, a subtitle, a body, a thread per card, a category and an interruption level", () => {
  assert.deepEqual(payloadOf(sample()), {
    aps: {
      alert: { title: "BUG-7 · Checkout button does nothing", subtitle: "Acme Studio · Checkout", body: "Grace mentioned you: Can you check the totals?" },
      badge: 0,
      "thread-id": "acme/BUG-7",
      category: "p99.mention",
      "interruption-level": "time-sensitive",
      "mutable-content": 1,
    },
    link: "p99://card/acme/BUG-7",
    space: "acme",
    key: "BUG-7",
    kind: "mention",
    who: "Grace",
    initials: "GH",
    face: "#ef4539",
  });
  const moved = payloadOf(sample(pushContent({ ...base, what: "move", from: "New", to: "Planned" })));
  assert.deepEqual([moved.aps.category, moved.aps["interruption-level"], moved.aps.sound, moved.aps.badge], ["p99.update", "active", undefined, 0]);
  assert.deepEqual(payloadOf(sample({ badge: 4, ...PICTURED })), {
    aps: {
      alert: { title: "BUG-7 · Checkout button does nothing", subtitle: "Acme Studio · Checkout", body: "Grace mentioned you: Can you check the totals?" },
      badge: 4,
      "thread-id": "acme/BUG-7",
      category: "p99.mention",
      "interruption-level": "time-sensitive",
      "mutable-content": 1,
    },
    link: "p99://card/acme/BUG-7",
    space: "acme",
    key: "BUG-7",
    kind: "mention",
    who: "Grace",
    initials: "GH",
    face: "#ef4539",
    person: "grace",
    picture: PICTURED.picture,
    picture_v: "0123456789abcdef",
    read: PICTURED.read,
    read_url: "https://acme.example.com/_p99/push/read",
  });
});

test("the FCM payload is a high-priority data message the app turns into its banner", () => {
  assert.deepEqual(fcmPayloadOf(sample({ device: { id: 2, platform: "android", token: fcmToken(2) } })), {
    message: {
      token: fcmToken(2),
      data: {
        title: "BUG-7 · Checkout button does nothing",
        subtitle: "Acme Studio · Checkout",
        body: "Grace mentioned you: Can you check the totals?",
        kind: "mention",
        channel: "mentions",
        tag: "acme/BUG-7",
        group: "acme",
        space_name: "Acme Studio",
        who: "Grace",
        initials: "GH",
        face: "#ef4539",
        link: "p99://card/acme/BUG-7",
        space: "acme",
        key: "BUG-7",
        badge: "0",
      },
      android: { priority: "HIGH", ttl: "86400s" },
    },
  });
  assert.deepEqual(fcmPayloadOf(sample({ badge: 4, ...PICTURED })).message.data, {
    ...fcmPayloadOf(sample()).message.data,
    badge: "4",
    person: "grace",
    picture: PICTURED.picture,
    picture_v: "0123456789abcdef",
    read: PICTURED.read,
    read_url: "https://acme.example.com/_p99/push/read",
  });
  for (const value of Object.values(fcmPayloadOf(sample({ badge: 4, ...PICTURED })).message.data)) assert.equal(typeof value, "string");
  for (const value of Object.values(fcmPayloadOf(sample()).message.data)) assert.equal(typeof value, "string");
});

test("the longest push stays well inside the 4 KB that FCM and APNs allow", () => {
  const wide = "𝔚".repeat(600);
  const worst = sample({
    ...pushContent({ ...base, what: "reaction", emoji: "👩‍👩‍👧‍👦", who: `Ada ${wide}`, title: wide, space: wide, project: wide, gist: `${"\"\\\n".repeat(50)}${wide}` }),
    who: wide.slice(0, 64),
    spaceName: Array.from(wide).slice(0, 64).join(""),
    device: { id: 2, platform: "android", token: fcmToken(9).padEnd(1024, "x") },
    badge: 99999,
    person: "a".repeat(64),
    picture: `https://${"h".repeat(63)}.${"d".repeat(63)}.example.com/_p99/push/face/999999999999999/0123456789abcdef/1766307600/${"A".repeat(43)}`,
    pictureVersion: "0123456789abcdef",
    read: `999999999999999.1766307600.${"B".repeat(43)}`,
    readUrl: `https://${"h".repeat(63)}.${"d".repeat(63)}.example.com/_p99/push/read`,
  });
  const apns = new TextEncoder().encode(JSON.stringify(payloadOf(worst))).length;
  const fcmData = new TextEncoder().encode(JSON.stringify(fcmPayloadOf(worst).message.data)).length;
  assert.ok(apns <= 4096, `APNs ${apns} bytes`);
  assert.ok(fcmData <= 4096, `FCM data ${fcmData} bytes`);
});

test("the apps know every channel and category the Worker sends", async () => {
  const { readFile } = await import("node:fs/promises");
  const java = await readFile(join(root, "..", "ui", "android", "src", "com", "pitomd", "p99", "P99Push.java"), "utf8");
  for (const [id, name] of Object.entries(CHANNELS)) {
    assert.ok(java.includes(`"${id}"`), `P99Push.java lacks the channel ${id}`);
    assert.ok(java.includes(`"${name}"`), `P99Push.java lacks the channel name ${name}`);
  }
  for (const field of ["title", "subtitle", "body", "channel", "tag", "group", "space_name", "initials", "face", "link", "badge", "agent", "person", "picture", "picture_v", "read", "read_url"]) assert.ok(java.includes(`"${field}"`), `P99Push.java doesn't read ${field}`);
  const ios = await readFile(join(root, "..", "ui", "app", "push_ios.mm"), "utf8");
  for (const kind of PUSH_KINDS) assert.ok(ios.includes(`@"p99.${kind}"`), `push_ios.mm lacks the category p99.${kind}`);
  for (const field of ["read", "read_url", "key", "type", "tag"]) assert.ok(ios.includes(`@"${field}"`), `push_ios.mm doesn't read ${field}`);
  assert.ok(ios.includes(`@"p99.read"`) && ios.includes(`@"Mark as read"`), "push_ios.mm has no Mark as read action");
  const messaging = await readFile(join(root, "..", "ui", "android-push", "firebase", "src", "com", "pitomd", "p99", "P99Messaging.java"), "utf8");
  assert.ok(messaging.includes(`"read".equals(data.get("type"))`), "the Android messaging service does not clear a card read elsewhere");
  const service = await readFile(join(root, "..", "ui", "ios-notifications", "NotificationService.m"), "utf8");
  for (const field of ["picture", "picture_v", "person", "who", "agent", "initials", "face"]) assert.ok(service.includes(`@"${field}"`), `the iOS notification service doesn't read ${field}`);
});

test("a push names the agent that acted, so the phone can put its mark on the face, and a person's own action names none", async () => {
  const { DB } = world();
  await register(DB, ADA, 1);
  const by = async (actor) => {
    const [m] = await planPushes(context(DB, { ...GRACE, ...actor }), [{ type: "label", key: "BUG-1", from: "In progress", to: "Validating" }]);
    return [m.who, m.agent, payloadOf(m).agent, fcmPayloadOf(m).message.data.agent, m.body];
  };
  assert.deepEqual(await by({}), ["Grace", null, undefined, undefined, "Grace moved it from In progress to Validating"]);
  assert.deepEqual(await by({ agent: true }), ["Grace ✻", "claude", "claude", "claude", "Grace ✻ moved it from In progress to Validating"]);
});

test("the mark of every agent the Worker names ships with both apps", async () => {
  const { readFile } = await import("node:fs/promises");
  const { AGENTS } = await import("../src/agents.js");
  const read = (...path) => readFile(join(root, "..", ...path), "utf8");
  const [service, notice, java, cmake] = await Promise.all([read("ui", "ios-notifications", "NotificationService.m"), read("ui", "ios-notifications", "notifications.cmake"), read("ui", "android", "src", "com", "pitomd", "p99", "P99Push.java"), read("ui", "qml", "P99", "CMakeLists.txt")]);
  for (const { id, picture } of AGENTS) {
    assert.ok(service.includes(`@"${id}"`) && service.includes(`@"${picture.replace(".png", "")}"`), `the iOS notification service has no mark for ${id}`);
    assert.ok(notice.includes(`/${picture}`), `the iOS extension does not carry ${picture}`);
    assert.ok(java.includes(`"${id}".equals(agent) ? R.drawable.p99_agent_${id}`), `P99Push.java has no mark for ${id}`);
    assert.ok(cmake.includes(`/${picture} \${P99_ANDROID_DIR}/res/drawable-nodpi/p99_agent_${id}.png`), `the Android build does not carry ${picture}`);
  }
});

function doorStand(accepted, { silent = false } = {}) {
  const calls = [];
  const env = {
    HANDLE: "acme",
    SPACE_NAME: "Acme Studio",
    DOOR,
    PROFILES_LINK: "self",
    LINK_KEY,
    LINK: {
      fetch: async (request) => {
        const body = await request.json();
        const path = new URL(request.url).pathname;
        calls.push({ path, auth: request.headers.get("authorization"), handle: request.headers.get("x-p99-link"), body });
        if (path === "/id/link/seats") return Response.json({ seats: body.emails.length, name: "Acme Studio", v: 1, ...(silent ? {} : { accepted: accepted() }) });
        return Response.json({ results: body.messages.map((m) => ({ id: m.id, gone: false })), v: 1 });
      },
    },
  };
  return { env, calls };
}

const posted = (calls) => calls.filter((c) => c.path === "/id/link/push").map((c) => c.body.messages.map((m) => m.token));
const asks = (calls) => calls.filter((c) => c.path === "/id/link/seats").length;

test("a self-linked space with no push key posts only the phones of people the shared sign-in says accepted, and asks again when someone isn't among them", async () => {
  forgetRelay();
  forgetLink();
  const { DB, db } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  await register(DB, ALAN, 4, { platform: "android", token: fcmToken(4), environment: "production" });
  const ids = new Map(db.prepare("SELECT id, token FROM devices").all().map((r) => [r.token, r.id]));
  let accepted = [ADA.email, "stranger@elsewhere.example"];
  const { env, calls } = doorStand(() => accepted);
  const c = context(DB, GRACE, env);
  const start = Date.parse(AT);
  await noOutside(async () => {
    await syncSeats(c.env, { at: start });
    assert.equal(calls.length, 1);
    assert.deepEqual([calls[0].path, calls[0].auth, calls[0].handle], ["/id/link/seats", `Bearer ${LINK_KEY}`, "acme"], "the list of who accepted comes with the member-list call, signed with the link key");
    assert.deepEqual([...(await linkAccepted(c.env)).emails], [ADA.email], "only e-mails the space itself sent are kept");

    const told = await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 11, mentions: ["alan"], reply_to: null }]);
    assert.deepEqual(told.map((m) => m.device.token).sort(), [token(1), token(3), fcmToken(4)].sort());
    const first = await deliver(c.env, told, start + 1000);
    assert.equal(asks(calls), 2, "Alan isn't among them, so the space asks once more");
    assert.deepEqual(posted(calls), [[token(1)]], "Alan's two tokens never leave the space");
    assert.deepEqual(
      first.map((o) => [o.id, o.gone, o.status]).sort((a, b) => a[0] - b[0]),
      [
        [ids.get(token(1)), false, "relayed"],
        [ids.get(token(3)), false, "unaccepted"],
        [ids.get(fcmToken(4)), false, "unaccepted"],
      ],
    );
    assert.equal(tokensOf(db).length, 3, "a phone that was not posted stays registered with the space");
    for (const call of calls) assert.equal(JSON.stringify(call.body).includes(token(3)) || JSON.stringify(call.body).includes(fcmToken(4)), false);

    accepted = [ADA.email, ALAN.email];
    calls.length = 0;
    const second = await deliver(c.env, told, start + 2000);
    assert.equal(asks(calls), 1, "the next banner asks again");
    assert.deepEqual(posted(calls).map((list) => list.sort()), [[token(1), token(3), fcmToken(4)].sort()], "and Alan, who accepted since, gets his banner on both phones");
    assert.equal(second.every((o) => o.status === "relayed"), true);

    calls.length = 0;
    await deliver(c.env, told, start + 3000);
    assert.equal(asks(calls), 0, "with everyone accepted the space asks nothing more");
    assert.equal(posted(calls)[0].length, 3);
  });
  forgetRelay();
  forgetLink();
});

test("a space that asked who accepted 200 times in a day asks once in 15 minutes after that, and a shared sign-in that doesn't say who accepted is posted every phone as before", async () => {
  forgetRelay();
  forgetLink();
  const { DB, db } = world();
  await register(DB, ADA, 1);
  await register(DB, ALAN, 3);
  const { env, calls } = doorStand(() => [ADA.email]);
  const c = context(DB, GRACE, env);
  const start = Date.parse(AT);
  await noOutside(async () => {
    await syncSeats(c.env, { at: start });
    const told = await planPushes(c, [{ type: "comment", key: "BUG-1", internal: false, comment: 11, mentions: ["alan"], reply_to: null }]);
    assert.equal(told.length, 2);
    calls.length = 0;
    for (let n = 1; n <= ACCEPTED_ASKS_PER_DAY + 5; n++) await deliver(c.env, told, start + n * 1000);
    assert.equal(asks(calls), ACCEPTED_ASKS_PER_DAY, "200 asks in a day");
    assert.equal(posted(calls).every((list) => list.length === 1 && list[0] === token(1)), true);
    const last = start + (ACCEPTED_ASKS_PER_DAY + 5) * 1000;
    calls.length = 0;
    await deliver(c.env, told, last + ACCEPTED_FRESH_MS - 10000);
    assert.equal(asks(calls), 0);
    await deliver(c.env, told, last + ACCEPTED_FRESH_MS);
    assert.equal(asks(calls), 1, "then once in 15 minutes");
    await deliver(c.env, told, last + ACCEPTED_FRESH_MS + 1000);
    assert.equal(asks(calls), 1);
    await deliver(c.env, told, start + 24 * 60 * 60 * 1000);
    assert.equal(asks(calls), 2, "and the next day it asks freely again");

    const old = doorStand(() => [], { silent: true });
    const before = context(DB, GRACE, old.env);
    await syncSeats(before.env, { at: start + 1000 });
    assert.equal(await linkAccepted(before.env), null, "an answer that doesn't say who accepted leaves nothing kept");
    assert.equal(db.prepare("SELECT count(*) AS n FROM settings WHERE key = 'link_accepted'").get().n, 0);
    old.calls.length = 0;
    const outcomes = await deliver(before.env, told, start + 2000);
    assert.deepEqual(posted(old.calls).map((list) => list.sort()), [[token(1), token(3)].sort()], "every phone is posted, and the shared sign-in refuses the ones that didn't accept");
    assert.equal(asks(old.calls), 0);
    assert.equal(outcomes.every((o) => o.status === "relayed"), true);
  });
  forgetRelay();
  forgetLink();
});
