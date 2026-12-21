import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { forgetProviderToken, payloadOf } from "../src/apns.js";
import { forgetAccessToken, payloadOf as fcmPayloadOf } from "../src/fcm.js";
import { deleteDevice, forgetDevice, listDevices, putDevice } from "../src/devices.js";
import { deliver, planPushes } from "../src/notify.js";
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
  return { env: { DB, HANDLE: "acme", ...env }, actor, now: AT, browser: false };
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

const said = (messages) => messages.map((m) => [m.device.token.slice(0, 1), m.title, m.body, m.link]).sort();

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
    ["1", "Grace mentioned you in a new card", "BUG-4 · Card 4 title", "p99://card/acme/BUG-4"],
    ["3", "Grace filed a card for you", "BUG-3 · Card 3 title", "p99://card/acme/BUG-3"],
  ]);
  assert.deepEqual(said(await planPushes(c, [{ type: "reaction", key: "BUG-1", on: true, emoji: "👍", author: "alan" }])), [
    ["3", "Grace reacted 👍 to your comment", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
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
    ["1", "Grace reassigned a card", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
    ["3", "Grace assigned you a card", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  db.prepare("UPDATE codes SET revoked_at = ?1 WHERE email = ?2").run(AT, ADA.email);
  assert.deepEqual(said(await planPushes(c, [{ type: "label", key: "BUG-1", to: "Done" }])).map((m) => m[0]), ["3"]);
});

test("with no push key set nothing is read and nothing is sent", async () => {
  const { db } = world();
  let calls = 0;
  const seen = { push: () => calls++ };
  const DB = d1(db, { seen });
  assert.deepEqual(await planPushes(context(DB, GRACE, {}), [{ type: "comment", key: "BUG-1", mentions: ["ada"] }]), []);
  assert.equal(calls, 0);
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
    assert.deepEqual(Object.keys(body.aps).sort(), ["alert", "thread-id"]);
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
      notification: { title: "Grace moved it to Done", body: "BUG-1 · Card 1 title" },
      data: { link: "p99://card/acme/BUG-1", space: "acme", key: "BUG-1" },
      android: { priority: "HIGH", ttl: "86400s", notification: { channel_id: "cards", tag: "acme/BUG-1", click_action: "com.pitomd.p99.OPEN_CARD" } },
    },
  });
  assert.deepEqual(fcmPayloadOf(told[0]).message.notification, { title: "Grace moved it to Done", body: "BUG-1 · Card 1 title" });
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
  assert.match(errors.at(-1), /the Firebase key could not sign in: Google answered 400 invalid_grant/);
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

test("a flag tells only the Owners' devices, and no one hears from a person they blocked", async () => {
  const { db, DB } = world();
  db.prepare("UPDATE codes SET role = 'owner' WHERE email = ?").run(ADA.email);
  await register(DB, ADA, 1);
  await register(DB, GRACE, 2);
  await register(DB, ALAN, 3);
  const flagged = await planPushes(context(DB, ALAN), [{ type: "report", key: "BUG-1", comment: 10, reason: "spam" }, { type: "report", key: "BUG-2", comment: null, reason: "abuse" }]);
  assert.deepEqual(said(flagged), [
    ["1", "Alan flagged a card", "BUG-2 · Card 2 title", "p99://card/acme/BUG-2"],
    ["1", "Alan flagged a comment", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"],
  ]);
  const managed = await planPushes({ ...context(DB, ALAN), env: { DB, HANDLE: "acme", MANAGERS: GRACE.email, ...SECRETS } }, [{ type: "report", key: "BUG-1", comment: null, reason: "other" }]);
  assert.deepEqual(said(managed).map((m) => m[0]), ["1", "2"], "the deploy's managers are Owners too");
  db.prepare("INSERT INTO blocks (email, blocked, at) VALUES (?, ?, ?)").run(ADA.email, ALAN.email, AT);
  assert.deepEqual(await planPushes(context(DB, ALAN), [{ type: "report", key: "BUG-1", comment: 10, reason: "spam" }]), []);
  const comment = await planPushes(context(DB, ALAN), [{ type: "comment", key: "BUG-1", internal: false, comment: 11, mentions: ["ada", "grace"], reply_to: null }]);
  assert.deepEqual(said(comment), [["2", "Alan mentioned you", "BUG-1 · Card 1 title", "p99://card/acme/BUG-1"]], "Ada blocked Alan; Grace did not");
});
