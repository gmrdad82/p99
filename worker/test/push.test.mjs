import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { forgetProviderToken, payloadOf } from "../src/apns.js";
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
  await assert.rejects(register(DB, ADA, 3, { platform: "android" }), /platform must be ios/);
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
