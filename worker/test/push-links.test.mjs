import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { useKit } from "../src/kit.js";
import { payloadOf } from "../src/apns.js";
import { payloadOf as fcmPayloadOf } from "../src/fcm.js";
import { putDevice } from "../src/devices.js";
import { planPushes } from "../src/notify.js";
import { LINK_S, RELAY_OFF_MS, faceLink, forgetRelay, markRead, pushLinkRoute, readToken, serveFace } from "../src/push-links.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-20T09:00:00.000Z";
const NOW = Date.parse(AT);
const ORIGIN = "https://acme.example.com";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false };
const ALAN = { email: "alan@example.com", name: "Alan Turing", agent: false };
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const APNS = { APNS_KEY: privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "KEYID12345", APNS_TEAM_ID: "TEAM123456" };
const RSA = generateKeyPairSync("rsa", { modulusLength: 2048 });
const FCM = { FCM_KEY: RSA.privateKey.export({ type: "pkcs8", format: "pem" }), FCM_PROJECT_ID: "p99-example", FCM_CLIENT_EMAIL: "push@p99-example.iam.gserviceaccount.com" };
const PEPPER = "a-test-pepper-that-is-long-enough-0123456789";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const GRACE_FACE = "avatars/2/0123456789abcdef";
const iosToken = (n) => String(n).repeat(64).slice(0, 64);
const fcmToken = (n) => `f${n}Xy-_:APA91b${String(n).repeat(140)}`;

useKit({ push: () => {} });

function bucket(objects) {
  const asked = [];
  return {
    asked,
    get: async (key) => {
      asked.push(key);
      return objects.has(key) ? { body: objects.get(key), httpMetadata: { contentType: "image/png" } } : null;
    },
  };
}

function world() {
  const db = migrated(root);
  const person = (who, username, avatar = null) => {
    db.prepare("INSERT INTO people (email, username, created_at, name, avatar) VALUES (?, ?, ?, ?, ?)").run(who.email, username, AT, who.name, avatar);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, grant_json, role) VALUES (?, 'h', ?, ?, ?, 'test', ?, 'editor')").run(
      `hash-${username}`,
      who.name,
      who.email,
      AT,
      JSON.stringify(username === "alan" ? { projects: [2] } : { space: true }),
    );
  };
  person(ADA, "ada");
  person(GRACE, "grace", GRACE_FACE);
  person(ALAN, "alan");
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Checkout', ?), (2, 'Mobile', ?)").run(AT, AT);
  const card = (id, project) =>
    db
      .prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
        reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id)
        VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, ?, '', '', '', '', ?, '', '{}', '{}', '[]', '', ?, ?, ?, ?, ?)`)
      .run(id, `u${id}`, `Card ${id} title`, ADA.email, AT, AT, AT, AT, project);
  card(1, 1);
  card(2, 1);
  card(3, 1);
  const mention = (email, item) => db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, 0, ?, 'mention')").run(email, item, AT);
  mention(ADA.email, 1);
  mention(ADA.email, 2);
  mention(ALAN.email, 1);
  const DB = d1(db);
  const env = { DB, HANDLE: "acme", SPACE_NAME: "Acme Studio", CODE_PEPPER: PEPPER, BUCKET: bucket(new Map([[GRACE_FACE, PNG]])), ...APNS, ...FCM };
  return { db, DB, env };
}

async function register(env, actor, body) {
  const c = { env, actor, now: AT, request: new Request("http://x/", { method: "PUT", body: JSON.stringify({ environment: "production", bundle: "com.pitomd.p99", name: "Phone", ...body }) }), bodyHash: null };
  return (await (await putDevice(c)).json()).device;
}

const ios = (n) => ({ platform: "ios", token: iosToken(n), environment: "sandbox" });
const android = (n) => ({ platform: "android", token: fcmToken(n) });

function asking(body, method = "POST") {
  return new Request(`${ORIGIN}/_p99/push/read`, { method, body: method === "POST" ? JSON.stringify(body) : undefined });
}

async function refused(promise, status) {
  await assert.rejects(promise, (error) => error.status === status, `expected ${status}`);
}

test("a picture link is signed for one picture and a day, and the route checks only the signature", async () => {
  const { env } = world();
  const link = await faceLink(env, ORIGIN, GRACE_FACE, NOW);
  const until = Math.floor(NOW / 1000) + LINK_S;
  assert.match(link, new RegExp(`^${ORIGIN}/_p99/push/face/2/0123456789abcdef/${until}/[A-Za-z0-9_-]{43}$`));
  const path = new URL(link).pathname;
  const served = await serveFace(new Request(link), env, path, NOW);
  assert.equal(served.status, 200);
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), PNG);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.equal(served.headers.get("cache-control"), `private, max-age=${LINK_S}, immutable`);
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(env.BUCKET.asked, [GRACE_FACE]);
  assert.equal((await serveFace(new Request(link, { method: "HEAD" }), env, path, NOW)).status, 200);
  assert.equal((await serveFace(new Request(link), env, path, NOW + (LINK_S - 1) * 1000)).headers.get("cache-control"), "private, max-age=1, immutable");

  await refused(serveFace(new Request(link), env, path, NOW + (LINK_S + 1) * 1000), 404);
  const sig = path.split("/").at(-1);
  const flipped = `${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`;
  await refused(serveFace(new Request(link), env, path.replace(sig, flipped), NOW), 404);
  await refused(serveFace(new Request(link), env, path.replace("/2/", "/3/"), NOW), 404);
  await refused(serveFace(new Request(link), env, path.replace("0123456789abcdef", "fedcba9876543210"), NOW), 404);
  await refused(serveFace(new Request(link), env, path.replace(`/${until}/`, `/${until + 60}/`), NOW), 404);
  await refused(serveFace(new Request(link, { method: "POST" }), env, path, NOW), 404);
  await refused(serveFace(new Request(link), { ...env, CODE_PEPPER: `${PEPPER}-other` }, path, NOW), 404);
  assert.deepEqual(env.BUCKET.asked, [GRACE_FACE, GRACE_FACE, GRACE_FACE], "a refused link never reaches the bucket");

  const gone = await faceLink(env, ORIGIN, "avatars/2/aaaaaaaaaaaaaaaa", NOW);
  await refused(serveFace(new Request(gone), env, new URL(gone).pathname, NOW), 404);
  assert.equal(await faceLink(env, ORIGIN, null, NOW), null);
  assert.equal(await faceLink(env, ORIGIN, "avatars/2/../../x", NOW), null);
  assert.equal(await faceLink(env, null, GRACE_FACE, NOW), null);
});

test("a push carries the actor's signed picture, a read token for that person and card, and each person's waiting count", async () => {
  const { env } = world();
  await register(env, ADA, ios(1));
  await register(env, ADA, android(2));
  await register(env, ALAN, ios(3));
  const c = { env, actor: GRACE, now: AT, browser: false, url: new URL(`${ORIGIN}/_p99/v1/cards/BUG-1/comments`) };
  const told = await planPushes(c, [{ type: "comment", key: "BUG-1", comment: 40, mentions: ["ada", "alan"] }]);
  const byToken = new Map(told.map((m) => [m.device.token, m]));
  assert.equal(told.length, 2, "Alan's code does not reach project 1");
  const phone = byToken.get(iosToken(1));
  const tablet = byToken.get(fcmToken(2));
  assert.equal(phone.badge, 2);
  assert.equal(tablet.badge, 2);
  assert.equal(phone.person, "grace");
  assert.equal(phone.pictureVersion, "0123456789abcdef");
  assert.equal(phone.picture, await faceLink(env, ORIGIN, GRACE_FACE, NOW));
  assert.equal(phone.read, await readToken(env, ADA.email, 1, NOW));
  assert.equal(phone.read, tablet.read);
  assert.equal(phone.readUrl, `${ORIGIN}/_p99/push/read`);
  const apns = payloadOf(phone);
  assert.deepEqual([apns.aps.badge, apns.aps["mutable-content"], apns.picture, apns.read, apns.read_url, apns.person], [2, 1, phone.picture, phone.read, phone.readUrl, "grace"]);
  const fcm = fcmPayloadOf(tablet).message.data;
  assert.deepEqual([fcm.badge, fcm.picture, fcm.picture_v, fcm.read, fcm.read_url, fcm.person], ["2", phone.picture, "0123456789abcdef", phone.read, phone.readUrl, "grace"]);
  for (const m of told) {
    const text = JSON.stringify([payloadOf(m), fcmPayloadOf(m)]);
    assert.equal(text.includes(PEPPER), false);
    assert.equal(text.includes("ada@example.com"), false, "no e-mail address in a payload");
    assert.equal(text.includes("hash-"), false);
  }

  const plain = await planPushes({ env, actor: ADA, now: AT, browser: false, url: new URL(`${ORIGIN}/x`) }, [{ type: "comment", key: "BUG-3", comment: 41, mentions: ["grace"] }]);
  assert.deepEqual(plain, [], "Grace has no device");
  await register(env, GRACE, ios(4));
  const toGrace = await planPushes({ env, actor: ADA, now: AT, browser: false, url: new URL(`${ORIGIN}/x`) }, [{ type: "comment", key: "BUG-3", comment: 41, mentions: ["grace"] }]);
  assert.deepEqual(toGrace.map((m) => [m.picture, m.pictureVersion, m.badge, m.person]), [[null, null, 0, "ada"]], "Ada has no picture: the phone draws her initials");
  assert.equal("picture" in payloadOf(toGrace[0]), false);
  assert.equal("picture" in fcmPayloadOf(toGrace[0]).message.data, false);
});

test("Mark as read marks that one card read for that one person, refuses anything else, and clears it on their other devices", async () => {
  const { db, env } = world();
  const phone = await register(env, ADA, ios(1));
  await register(env, ADA, android(2));
  await register(env, ALAN, ios(3));
  await register(env, GRACE, android(4));
  const token = await readToken(env, ADA.email, 1, NOW);
  const waits = (email) => db.prepare("SELECT item_id FROM seen WHERE email = ? ORDER BY item_id").all(email).map((r) => r.item_id);
  const waiting = [];
  const ctx = { waitUntil: (p) => waiting.push(p) };

  await refused(markRead(asking({ key: "BUG-1", token, device: iosToken(1) }), env, ctx, NOW + (LINK_S + 1) * 1000), 410);
  const [item, until, mac] = token.split(".");
  const flipped = `${mac.slice(0, -1)}${mac.endsWith("A") ? "B" : "A"}`;
  await refused(markRead(asking({ key: "BUG-1", token: `${item}.${until}.${flipped}`, device: iosToken(1) }), env, ctx, NOW), 403);
  await refused(markRead(asking({ key: "BUG-1", token: `${item}.${Number(until) - 60}.${mac}`, device: iosToken(1) }), env, ctx, NOW), 403);
  await refused(markRead(asking({ key: "BUG-2", token: `2.${until}.${mac}`, device: iosToken(1) }), env, ctx, NOW), 403);
  await refused(markRead(asking({ key: "BUG-2", token, device: iosToken(1) }), env, ctx, NOW), 403, "wrong card");
  await refused(markRead(asking({ key: "BUG-1", token, device: iosToken(3) }), env, ctx, NOW), 403, "Alan's device: wrong person");
  await refused(markRead(asking({ key: "BUG-1", token, device: iosToken(9) }), env, ctx, NOW), 403, "no such device");
  await refused(markRead(asking({ key: "BUG-1", token: await readToken(env, ALAN.email, 1, NOW), device: iosToken(1) }), env, ctx, NOW), 403, "Alan's token on Ada's device");
  await refused(markRead(asking({ key: "BUG-1", token: await readToken(env, ALAN.email, 1, NOW), device: iosToken(3) }), env, ctx, NOW), 403, "Alan's code does not reach the card");
  await refused(markRead(asking({ key: "BUG-1", token }), env, ctx, NOW), 400);
  await refused(markRead(asking({ key: "nope", token, device: iosToken(1) }), env, ctx, NOW), 400);
  await refused(markRead(asking(null, "GET"), env, ctx, NOW), 404);
  assert.deepEqual(waits(ADA.email), []);
  assert.equal(waiting.length, 0);

  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), init });
    return String(url).includes("oauth2") ? Response.json({ access_token: "ya29.1", expires_in: 3600 }) : new Response("{}", { status: 200 });
  };
  try {
    const answer = await markRead(asking({ key: "BUG-1", token, device: iosToken(1) }), env, ctx, NOW + 1000);
    assert.equal(answer.status, 200);
    assert.deepEqual(await answer.json(), { key: "BUG-1", read: true, badge: 1, cleared: 1 });
    await Promise.all(waiting);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(waits(ADA.email), [1]);
  assert.deepEqual(waits(ALAN.email), []);
  const send = sent.find((s) => s.url.includes("fcm.googleapis.com"));
  assert.deepEqual(JSON.parse(send.init.body), {
    message: { token: fcmToken(2), data: { type: "read", tag: "acme/BUG-1", badge: "1", space: "acme", key: "BUG-1" }, android: { priority: "NORMAL", ttl: "86400s" } },
  });
  assert.equal(sent.filter((s) => s.url.includes("push.apple.com")).length, 0, "not back to the device that read it");

  const again = await markRead(asking({ key: "BUG-1", token, device: iosToken(1) }), env, null, NOW + 2000);
  assert.deepEqual(await again.json(), { key: "BUG-1", read: false, badge: 1, cleared: 1 });
  const notWaiting = await markRead(asking({ key: "BUG-3", token: await readToken(env, ADA.email, 3, NOW), device: fcmToken(2) }), env, null, NOW);
  assert.deepEqual(await notWaiting.json(), { key: "BUG-3", read: false, badge: 1, cleared: 1 });
  assert.deepEqual(waits(ADA.email), [1], "a card that does not wait for Ada is left as it was");
  assert.equal(phone.platform, "ios");
});

test("Mark as read on a self-linked space with no push key sends its quiet clears through the shared sign-in", async () => {
  forgetRelay();
  const w = world();
  const calls = [];
  let status = 200;
  const env = {
    ...w.env,
    ...Object.fromEntries(Object.keys({ ...APNS, ...FCM }).map((name) => [name, undefined])),
    DOOR: "https://door.example.org",
    PROFILES_LINK: "self",
    LINK_KEY: "a-link-key-of-this-space-0123456789abcdef",
    LINK: {
      fetch: async (request) => {
        const body = await request.json();
        calls.push({ url: request.url, handle: request.headers.get("x-p99-link"), body });
        if (status !== 200) return Response.json({ error: "the shared sign-in sends no banners" }, { status });
        return Response.json({ results: body.messages.map((m) => ({ id: m.id, gone: m.token === fcmToken(2) })), v: 1 });
      },
    },
  };
  await register(env, ADA, ios(1));
  const pixel = await register(env, ADA, android(2));
  const tablet = await register(env, ADA, ios(5));
  await register(env, GRACE, android(4));
  const waiting = [];
  const ctx = { waitUntil: (p) => waiting.push(p) };
  const real = globalThis.fetch;
  const outside = [];
  globalThis.fetch = async (url) => {
    outside.push(String(url));
    return new Response("", { status: 500 });
  };
  try {
    const answer = await markRead(asking({ key: "BUG-1", token: await readToken(env, ADA.email, 1, NOW), device: iosToken(1) }), env, ctx, NOW + 1000);
    assert.deepEqual(await answer.json(), { key: "BUG-1", read: true, badge: 1, cleared: 2 });
    await Promise.all(waiting);
    assert.equal(calls.length, 1);
    assert.deepEqual([calls[0].url, calls[0].handle, calls[0].body.v], ["https://door.example.org/id/link/push", "acme", 1]);
    assert.deepEqual(calls[0].body.messages, [
      { id: pixel.id, token: fcmToken(2), kind: "read", key: "BUG-1", badge: 1 },
      { id: tablet.id, token: iosToken(5), kind: "read", key: "BUG-1", badge: 1 },
    ]);
    assert.deepEqual(w.db.prepare("SELECT token FROM devices WHERE email = ? ORDER BY id").all(ADA.email).map((r) => r.token), [iosToken(1), iosToken(5)], "the phone the shared sign-in says is gone is removed");

    status = 503;
    const second = await markRead(asking({ key: "BUG-2", token: await readToken(env, ADA.email, 2, NOW), device: iosToken(1) }), env, ctx, NOW + 2000);
    assert.deepEqual(await second.json(), { key: "BUG-2", read: true, badge: 0, cleared: 1 });
    await Promise.all(waiting);
    assert.equal(calls.length, 2);
    const third = await markRead(asking({ key: "BUG-1", token: await readToken(env, ADA.email, 1, NOW), device: iosToken(1) }), env, ctx, NOW + 3000);
    assert.deepEqual(await third.json(), { key: "BUG-1", read: false, badge: 0, cleared: 0 }, "with the relay off for an hour no other device is told");
    status = 200;
    const fourth = await markRead(asking({ key: "BUG-1", token: await readToken(env, ADA.email, 1, NOW + RELAY_OFF_MS), device: iosToken(1) }), env, ctx, NOW + 2000 + RELAY_OFF_MS);
    assert.equal((await fourth.json()).cleared, 1);
    await Promise.all(waiting);
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = real;
    forgetRelay();
  }
  assert.deepEqual(outside, []);
});

test("the iOS read message only sets the badge and wakes the app; it never shows a banner", () => {
  const quiet = { device: { id: 1, platform: "ios", token: iosToken(1) }, quiet: true, kind: "read", key: "BUG-1", space: "acme", collapse: "acme/BUG-1", badge: 3 };
  assert.deepEqual(payloadOf(quiet), { aps: { badge: 3, "content-available": 1 }, type: "read", tag: "acme/BUG-1", space: "acme", key: "BUG-1" });
});

test("the push routes answer only their own paths", async () => {
  const { env } = world();
  assert.equal(pushLinkRoute(new Request(`${ORIGIN}/_p99/push/other`), env, null, "/_p99/push/other"), null);
  await refused(pushLinkRoute(new Request(`${ORIGIN}/_p99/push/face/x`), env, null, "/_p99/push/face/x"), 404);
});
