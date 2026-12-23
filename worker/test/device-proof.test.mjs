import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handle, scheduled } from "../src/profile-store.js";
import { NO_PROOF } from "../src/door-id.js";
import { CAPS } from "../src/caps.js";
import { forgetProviderToken } from "../src/apns.js";
import { forgetAccessToken } from "../src/fcm.js";
import { NO_KEYS, PUSH_PATH } from "../src/link-push.js";
import { STORE_BACKUP, STORE_LEFT_OUT, STORE_TABLES, backupStep } from "../src/backup.js";
import { d1, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const START = Date.parse("2026-12-23T09:00:00.000Z");
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const EC = generateKeyPairSync("ec", { namedCurve: "P-256" });
const RSA = generateKeyPairSync("rsa", { modulusLength: 2048 });
const APNS = { APNS_KEY: EC.privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "STOREKEY01", APNS_TEAM_ID: "STORETEAM1" };
const FCM = { FCM_KEY: RSA.privateKey.export({ type: "pkcs8", format: "pem" }), FCM_PROJECT_ID: "store-example", FCM_CLIENT_EMAIL: "push@store-example.iam.gserviceaccount.com" };
const sha = (value) => createHash("sha256").update(value).digest("hex");
const phone = (n) => sha(`phone ${n}`);
const pixel = (n) => `f${n}Xy-_:APA91b${String(n).repeat(140)}`.slice(0, 160);
const HOST = "board.globex.com";
const KEY = `link-key-${HOST}`;
const ADA = "ada@example.com";
const GRACE = "grace@example.com";
const MALLORY = "mallory@example.com";
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const BUSY = "this phone has been asked to prove itself as often as it may today; it goes on tomorrow";
const WAITING = (platform, environment) => ({ registered: false, proving: true, platform, environment });

function banner(id, token) {
  return { id, token, kind: "mention", key: "BUG-12", title: "BUG-12 · Checkout button does nothing", subtitle: "Globex · Checkout", body: "Grace mentioned you", who: "Grace", initials: "GH", badge: 1 };
}

function challengesOf(sent) {
  const bodies = sent.filter((s) => s.init && typeof s.init.body === "string" && s.init.body.startsWith("{")).map((s) => JSON.parse(s.init.body));
  return bodies.map((b) => (b.type === "prove" ? b.challenge : b.message?.data?.type === "prove" ? b.message.data.challenge : null)).filter(Boolean);
}

async function outside(work, answer = () => new Response("", { status: 200 })) {
  const sent = [];
  const logs = [];
  const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
  globalThis.fetch = async (url, init) => {
    const at = String(url);
    sent.push({ url: at, init });
    if (at === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "ya29.store", expires_in: 3599, token_type: "Bearer" }), { status: 200 });
    return answer(at, init);
  };
  console.error = (text) => logs.push(String(text));
  console.log = (text) => logs.push(String(text));
  forgetProviderToken();
  forgetAccessToken();
  try {
    return { answer: await work(), sent, logs };
  } finally {
    globalThis.fetch = real.fetch;
    console.error = real.error;
    console.log = real.log;
  }
}

function world(keys = { ...APNS, ...FCM }) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const mails = [];
  const env = {
    DB: d1(db),
    BUCKET: r2(),
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: signKeys().SIGN_KEY,
    MAIL_FROM: "P99 <p99@example.com>",
    RESEND_API_KEY: "re_test",
    HOLDER: "acme",
    ...keys,
    PROOF: { fetch: async () => new Response("not found", { status: 404 }) },
    ASK: { fetch: async () => new Response(JSON.stringify({ member: false }), { headers: { "content-type": "application/json" } }) },
    RESEND: {
      fetch: async (request) => {
        mails.push(await request.json());
        return new Response("{}", { status: 200 });
      },
    },
  };
  db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run("acme", sha("key-acme"), 0);
  db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, ?)").run("acme", "acme", "Acme Co", "https://p99.acme.example.com/_p99/", "2026-12-04T00:00:00Z");
  let clock = START;
  const now = () => new Date(clock).toISOString();
  const call = async (method, path, { body, token, headers = {}, ip = "203.0.113.7" } = {}) => {
    const all = { "cf-connecting-ip": ip, ...headers };
    if (body !== undefined) all["content-type"] = "application/json";
    if (token) all.authorization = `Bearer ${token}`;
    const response = await handle(new Request(`https://p99.example.com${path}`, { method, headers: all, body: body === undefined ? undefined : JSON.stringify(body) }), env, now());
    const text = await response.text();
    return { status: response.status, text, json: JSON.parse(text) };
  };
  db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES ('globex', ?, 'Globex', ?, ?, 'live', '1.9.0', ?, ?)").run(HOST, `https://${HOST}/_p99/`, sha(KEY), now(), now());
  const sync = async (emails) => {
    const done = await call("POST", "/id/link/seats", { body: { emails, v: 1 }, token: KEY, headers: { "x-p99-link": "globex" } });
    assert.equal(done.status, 200, done.text);
  };
  let people = 0;
  const signIn = async (email) => {
    people += 1;
    const ip = `203.0.113.${people}`;
    const before = mails.length;
    await call("POST", "/id/api/code", { body: { email }, ip });
    assert.equal(mails.length, before + 1, `a code is mailed to ${email}`);
    const signed = await call("POST", "/id/api/check", { body: { email, code: /code is (\d{6})\./.exec(mails.at(-1).text)[1] }, ip });
    assert.equal(signed.status, 200, signed.text);
    return signed.json.token;
  };
  const member = async (email) => {
    const session = await signIn(email);
    assert.equal((await call("POST", "/id/api/accept", { token: session, body: { handle: "globex" } })).status, 200);
    return session;
  };
  const put = (session, token, extra = {}) => {
    const android = !/^[0-9a-f]{64}$/.test(token.trim());
    return outside(() => call("PUT", "/id/api/device", { token: session, body: { platform: android ? "android" : "ios", token, environment: android ? "production" : "sandbox", ...extra } }));
  };
  const prove = (session, token, challenge) => call("POST", "/id/api/device/prove", { token: session, body: { token, challenge } });
  const register = async (session, token, extra = {}) => {
    const asked = await put(session, token, extra);
    assert.equal(asked.answer.status, 202, asked.answer.text);
    const [challenge] = challengesOf(asked.sent);
    const done = await prove(session, token, challenge);
    assert.equal(done.status, 200, done.text);
    return challenge;
  };
  const push = (messages) => outside(() => call("POST", PUSH_PATH, { body: { messages, v: 1 }, token: KEY, headers: { "x-p99-link": "globex" } }));
  const devices = () => db.prepare("SELECT token_hash, email, platform, environment FROM door_devices ORDER BY email, token_hash").all().map((r) => ({ ...r }));
  const proofs = () => db.prepare("SELECT * FROM door_device_proofs ORDER BY at, email").all().map((r) => ({ ...r }));
  const everything = () =>
    JSON.stringify(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all()]),
    );
  return { db, env, call, sync, signIn, member, put, prove, register, push, devices, proofs, everything, later: (ms) => (clock += ms), at: () => clock };
}

test("a phone is registered only after it sends back the challenge pushed to it, once, on the sign-in that asked", async () => {
  const w = world();
  await w.sync([ADA, GRACE]);
  assert.equal((await w.call("PUT", "/id/api/device", { body: { platform: "ios", token: phone(1), environment: "production" } })).status, 401);
  assert.equal((await w.call("PUT", "/id/api/device", { token: "x".repeat(43), body: { platform: "ios", token: phone(1), environment: "production" } })).status, 401);
  assert.equal((await w.call("POST", "/id/api/device/prove", { body: { token: phone(1), challenge: "c".repeat(43) } })).status, 401);
  assert.equal((await w.call("DELETE", "/id/api/device", { body: { token: phone(1) } })).status, 401);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  for (const [why, body, said] of [
    ["an unknown platform", { platform: "windows", token: phone(1), environment: "production" }, "platform must be ios or android"],
    ["a token that is no Apple token", { platform: "ios", token: "not-hex", environment: "production" }, "token must be the device token in hex"],
    ["a token that is no Firebase token", { platform: "android", token: "short", environment: "production" }, "token must be the registration token Firebase handed the app"],
    ["no token", { platform: "ios", environment: "production" }, "token must be the device token in hex"],
    ["an unknown environment", { platform: "ios", token: phone(1), environment: "staging" }, "environment must be sandbox or production"],
    ["a sandbox Android", { platform: "android", token: pixel(2), environment: "sandbox" }, "environment must be production"],
    ["another app", { platform: "ios", token: phone(1), environment: "production", bundle: "com.example.other" }, "bundle must be com.pitomd.p99"],
  ]) {
    const refused = await outside(() => w.call("PUT", "/id/api/device", { token: ada, body }));
    assert.deepEqual([refused.answer.status, refused.answer.json.error, refused.sent.length], [400, said, 0], why);
  }
  assert.deepEqual([w.devices(), w.proofs()], [[], []]);

  const asked = await w.put(ada, ` ${phone(1)} `, { bundle: "com.pitomd.p99", name: "Ada's iPhone" });
  assert.deepEqual([asked.answer.status, asked.answer.json], [202, WAITING("ios", "sandbox")]);
  assert.equal(asked.sent.length, 1, "one push, to the phone itself");
  const apple = asked.sent[0];
  assert.equal(apple.url, `https://api.sandbox.push.apple.com/3/device/${phone(1)}`);
  assert.equal(apple.init.headers["apns-push-type"], "background");
  assert.equal(apple.init.headers["apns-priority"], "5");
  assert.equal(apple.init.headers["apns-topic"], "com.pitomd.p99");
  assert.equal(apple.init.headers["apns-expiration"], String(Math.floor(w.at() / 1000) + CAPS.proofMinutes * 60));
  assert.equal("apns-collapse-id" in apple.init.headers, false);
  const shown = JSON.parse(apple.init.body);
  const challenge = shown.challenge;
  assert.match(challenge, CHALLENGE);
  assert.deepEqual(shown, { aps: { "content-available": 1 }, type: "prove", challenge }, "no alert, no sound, no badge");
  assert.deepEqual(w.devices(), [], "nothing is registered yet");
  const early = await w.push([banner(1, phone(1))]);
  assert.deepEqual([early.answer.json.results, early.sent.length], [[{ id: 1, refused: true }], 0], "an app that never proves gets no banner");

  for (const [why, session, token, given, status] of [
    ["a made-up challenge", ada, phone(1), "c".repeat(43), 403],
    ["the challenge on another person's sign-in", grace, phone(1), challenge, 403],
    ["the challenge for another token", ada, phone(3), challenge, 403],
    ["a challenge of the wrong shape", ada, phone(1), "short", 400],
    ["no token", ada, "", challenge, 400],
  ]) {
    const refused = await w.prove(session, token, given);
    assert.equal(refused.status, status, why);
    if (status === 403) assert.equal(refused.json.error, NO_PROOF, why);
  }
  assert.deepEqual(w.devices(), []);
  const done = await w.prove(ada, phone(1), challenge);
  assert.deepEqual([done.status, done.json], [200, { registered: true, platform: "ios", environment: "sandbox" }]);
  assert.deepEqual(w.devices(), [{ token_hash: sha(`door-device:${phone(1)}`), email: ADA, platform: "ios", environment: "sandbox" }]);
  assert.deepEqual(w.proofs(), []);
  assert.equal((await w.prove(ada, phone(1), challenge)).status, 403, "a challenge works once");
  const reached = await w.push([banner(1, phone(1))]);
  assert.deepEqual([reached.answer.json.results, reached.sent.length], [[{ id: 1, gone: false }], 1]);

  w.later(1000);
  const again = await outside(() => w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token: phone(1), environment: "production" } }));
  assert.deepEqual([again.answer.status, again.answer.json, again.sent.length], [200, { registered: true, platform: "ios", environment: "production" }, 0], "a phone its person already proved is refreshed with no push");
  assert.equal(w.devices()[0].environment, "production");
  const second = await w.signIn(ADA);
  const other = await outside(() => w.call("PUT", "/id/api/device", { token: second, body: { platform: "ios", token: phone(1), environment: "production" } }));
  assert.deepEqual([other.answer.status, other.sent.length], [200, 0], "another sign-in of the same person needs no new proof");

  const google = await w.put(grace, pixel(2));
  assert.deepEqual([google.answer.status, google.answer.json], [202, WAITING("android", "production")]);
  const sends = google.sent.filter((s) => s.url.startsWith("https://fcm.googleapis.com/"));
  assert.equal(sends.length, 1);
  const message = JSON.parse(sends[0].init.body).message;
  assert.match(message.data.challenge, CHALLENGE);
  assert.deepEqual(message, { token: pixel(2), data: { type: "prove", challenge: message.data.challenge }, android: { priority: "NORMAL", ttl: `${CAPS.proofMinutes * 60}s` } }, "a data-only message with no notification part");
  assert.deepEqual((await w.prove(grace, pixel(2), message.data.challenge)).json, { registered: true, platform: "android", environment: "production" });

  w.later(1000);
  const moved = await w.put(second, phone(4), { replaces: phone(1) });
  assert.equal(moved.answer.status, 202);
  assert.deepEqual(w.devices().map((d) => d.email), [ADA, GRACE], "the old token stays until the new one is proved");
  assert.equal((await w.prove(second, phone(4), challengesOf(moved.sent)[0])).status, 200);
  assert.deepEqual(w.devices().filter((d) => d.email === ADA).map((d) => d.token_hash), [sha(`door-device:${phone(4)}`)], "a new token takes the place of the one it replaces");

  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: phone(4) } })).json, { removed: false }, "nobody removes another person's phone");
  assert.equal((await w.call("DELETE", "/id/api/device", { token: grace, body: {} })).status, 400);
  const pending = await w.put(grace, phone(5));
  assert.equal(pending.answer.status, 202);
  assert.equal(w.proofs().length, 1);
  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: phone(5) } })).json, { removed: false });
  assert.deepEqual(w.proofs(), [], "removing a phone drops its waiting proof");
  assert.equal((await w.prove(grace, phone(5), challengesOf(pending.sent)[0])).status, 403);
  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: pixel(2) } })).json, { removed: true });
  w.later(2 * MINUTE);
  assert.equal((await w.put(grace, phone(5))).answer.status, 202);
  assert.equal((await w.call("POST", "/id/api/signout", { token: grace })).status, 200);
  assert.deepEqual(w.proofs(), [], "signing out drops the proofs that sign-in waited for");
});

test("a second person who registers a token she knows gets nothing delivered, cannot prove it and cannot block the owner", async () => {
  const w = world();
  await w.sync([ADA, MALLORY]);
  const mallory = await w.member(MALLORY);
  const taken = await w.put(mallory, phone(1));
  assert.deepEqual([taken.answer.status, taken.answer.json], [202, WAITING("ios", "sandbox")]);
  const [hers] = challengesOf(taken.sent);
  assert.deepEqual(w.devices(), []);
  const tried = await w.push([banner(1, phone(1))]);
  assert.deepEqual([tried.answer.json.results, tried.sent.length], [[{ id: 1, refused: true }], 0], "her space reaches nothing");
  assert.equal((await w.prove(mallory, phone(1), "g".repeat(43))).status, 403, "she never sees the challenge, so she cannot prove");

  const ada = await w.signIn(ADA);
  assert.equal((await w.prove(ada, phone(1), hers)).status, 403, "the challenge she caused, sent back by the owner's app, registers nobody");
  assert.deepEqual(w.devices(), []);
  const owner = await w.put(ada, phone(1));
  assert.deepEqual([owner.answer.status, owner.answer.json], [202, WAITING("ios", "sandbox")], "her waiting registration does not block the owner");
  assert.equal(w.proofs().length, 2);
  assert.equal((await w.prove(ada, phone(1), challengesOf(owner.sent)[0])).status, 200);
  assert.deepEqual(w.devices(), [{ token_hash: sha(`door-device:${phone(1)}`), email: ADA, platform: "ios", environment: "sandbox" }]);
  assert.equal((await w.prove(mallory, phone(1), challengesOf(owner.sent)[0])).status, 403, "the owner's challenge is no use on another sign-in");

  w.later(2 * MINUTE);
  const later = await w.put(mallory, phone(1));
  assert.equal(later.answer.status, 202, "asking again never takes a proved phone");
  assert.deepEqual(w.devices().map((d) => d.email), [ADA]);
  const still = await w.push([banner(1, phone(1))]);
  assert.deepEqual([still.answer.json.results, still.sent.length], [[{ id: 1, refused: true }], 0], "the owner accepted no space of hers, so nothing is delivered");
});

test("a later proof of a token takes it from its older owner", async () => {
  const w = world();
  await w.sync([ADA, GRACE]);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  await w.register(ada, phone(1));
  assert.deepEqual(w.devices().map((d) => d.email), [ADA]);
  const asked = await w.put(grace, phone(1));
  assert.equal(asked.answer.status, 202, "no 409 while the older owner is signed in");
  assert.deepEqual(w.devices().map((d) => d.email), [ADA], "until the proof the phone stays hers");
  assert.equal((await w.prove(grace, phone(1), challengesOf(asked.sent)[0])).status, 200);
  assert.deepEqual(w.devices(), [{ token_hash: sha(`door-device:${phone(1)}`), email: GRACE, platform: "ios", environment: "sandbox" }]);
});

test("an unproved registration expires by itself, and a token Apple calls dead is dropped without a word", async () => {
  const w = world();
  await w.sync([ADA, GRACE]);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  const asked = await w.put(ada, phone(1));
  const [challenge] = challengesOf(asked.sent);
  assert.equal(w.proofs().length, 1);
  assert.equal(Date.parse(w.proofs()[0].expires_at) - w.at(), CAPS.proofMinutes * MINUTE);
  w.later(CAPS.proofMinutes * MINUTE);
  const late = await w.prove(ada, phone(1), challenge);
  assert.deepEqual([late.status, late.json.error], [403, NO_PROOF]);
  assert.deepEqual(w.devices(), []);
  assert.equal(w.proofs().length, 1, "the row is still there, and counts for nothing");
  assert.equal((await w.put(grace, phone(2))).answer.status, 202);
  assert.deepEqual(w.proofs().map((p) => p.email), [GRACE], "the next registration sweeps what ran out");
  w.later(CAPS.proofMinutes * MINUTE);
  const waiting = [];
  scheduled({ cron: "*/15 * * * *", scheduledTime: w.at() }, w.env, { waitUntil: (p) => waiting.push(p) });
  await Promise.all(waiting);
  assert.deepEqual(w.proofs(), [], "the store's cron sweeps them too");

  const dead = await outside(() => w.call("PUT", "/id/api/device", { token: grace, body: { platform: "ios", token: phone(3), environment: "production" } }), () => new Response(JSON.stringify({ reason: "Unregistered" }), { status: 410 }));
  assert.deepEqual([dead.answer.status, dead.answer.json], [202, WAITING("ios", "production")], "the answer tells nothing of Apple's");
  assert.deepEqual(w.proofs(), []);
  assert.equal(dead.logs.some((l) => l.includes(phone(3)) || l.includes(GRACE)), false);
});

test("a person causes 4 challenges a day and 3 for one phone, asking again within a minute sends nothing, and device changes are counted an hour", async () => {
  const w = world();
  await w.sync([ADA]);
  const ada = await w.member(ADA);
  for (let n = 0; n < CAPS.proofsPerPersonDay; n++) {
    const asked = await w.put(ada, phone(n));
    assert.deepEqual([asked.answer.status, challengesOf(asked.sent).length], [202, 1], `challenge ${n + 1}`);
  }
  const same = await w.put(ada, phone(0));
  assert.deepEqual([same.answer.status, same.answer.json, same.sent.length], [202, WAITING("ios", "sandbox"), 0], "the same phone asked again within a minute gets no second push");
  const over = await w.put(ada, phone(9));
  assert.deepEqual([over.answer.status, over.answer.json.error, over.sent.length], [429, BUSY, 0]);
  assert.equal(w.proofs().length, CAPS.proofsPerPersonDay, "a refused challenge leaves no row");
  w.later(2 * MINUTE);
  const stale = await w.put(ada, phone(0));
  assert.deepEqual([stale.answer.status, stale.sent.length], [429, 0], "past the minute it would be a new challenge, and the day is used up");
  w.later(DAY);
  assert.equal((await w.put(ada, phone(9))).answer.status, 202, "the next day it goes on");

  const pair = world();
  await pair.sync([ADA]);
  const again = await pair.member(ADA);
  for (let n = 0; n < CAPS.proofsPerPairDay; n++) {
    pair.later(2 * MINUTE);
    const asked = await pair.put(again, phone("one"));
    assert.deepEqual([asked.answer.status, challengesOf(asked.sent).length], [202, 1], `challenge ${n + 1} of one phone`);
  }
  pair.later(2 * MINUTE);
  const fourth = await pair.put(again, phone("one"));
  assert.deepEqual([fourth.answer.status, fourth.answer.json.error, fourth.sent.length], [429, BUSY, 0], "the 4th challenge of one phone in a person's day is not pushed");
  const other = await pair.put(again, phone("two"));
  assert.deepEqual([other.answer.status, challengesOf(other.sent).length], [202, 1], "her other phone still has a challenge left that day");
  assert.equal(CAPS.proofsPerPairDay < CAPS.proofsPerPersonDay, true);

  const one = world();
  await one.sync([ADA]);
  const session = await one.member(ADA);
  await one.register(session, phone(1));
  const spent = 2;
  for (let n = spent; n < CAPS.deviceChangesPerHour; n++) assert.equal((await one.put(session, phone(1))).answer.status, 200);
  assert.equal((await one.put(session, phone(1))).answer.status, 429);
  assert.equal((await one.prove(session, phone(1), "c".repeat(43))).status, 429, "a proof is a device change too");
  one.later(HOUR);
  assert.equal((await one.put(session, phone(1))).answer.status, 200);
});

test("a person keeps 10 proved phones, and a store with no push key registers none", async () => {
  const w = world();
  await w.sync([ADA]);
  const ada = await w.member(ADA);
  for (let n = 0; n < CAPS.devicesPerPerson + 2; n++) {
    if (n % CAPS.proofsPerPersonDay === 0) w.later(DAY);
    w.later(1000);
    await w.register(ada, phone(n));
  }
  assert.equal(w.devices().length, CAPS.devicesPerPerson, "the oldest go when a person proves an 11th");
  assert.equal(w.devices().some((d) => d.token_hash === sha(`door-device:${phone(0)}`)), false);

  const bare = world({});
  await bare.sync([ADA]);
  const session = await bare.member(ADA);
  const refused = await bare.put(session, phone(1));
  assert.deepEqual([refused.answer.status, refused.answer.json.error, refused.sent.length], [503, NO_KEYS, 0]);
  assert.deepEqual([bare.devices(), bare.proofs()], [[], []]);
  const apple = world(APNS);
  await apple.sync([ADA]);
  assert.equal((await apple.put(await apple.member(ADA), pixel(2))).answer.status, 503, "a platform the store holds no key for");
});

test("no table and no log line holds a raw token, a challenge or a sign-in while a proof waits and after it is given", async () => {
  const w = world();
  await w.sync([ADA]);
  const ada = await w.member(ADA);
  const first = await w.put(ada, phone(1));
  const second = await w.put(ada, pixel(2));
  const third = await w.put(ada, phone(4), { replaces: phone(3) });
  const challenges = [first, second, third].flatMap((one) => challengesOf(one.sent));
  assert.equal(challenges.length, 3);
  const secrets = [phone(1), pixel(2), phone(3), phone(4), ada, ...challenges, "ya29"];
  const clean = (when) => {
    const held = w.everything();
    for (const word of secrets) assert.equal(held.includes(word), false, `${when}: a table holds ${word}`);
  };
  clean("while the proofs wait");
  assert.deepEqual(Object.keys(w.proofs()[0]).sort(), ["at", "challenge", "email", "environment", "expires_at", "platform", "replaces", "session", "token_hash"]);
  for (const row of w.proofs()) {
    assert.match(row.token_hash, /^[0-9a-f]{64}$/);
    assert.match(row.challenge, /^[0-9a-f]{64}$/);
    assert.match(row.session, /^[0-9a-f]{64}$/);
    assert.match(row.replaces, /^([0-9a-f]{64})?$/);
  }
  assert.equal(new Set(w.proofs().map((p) => p.challenge)).size, 3);
  assert.equal((await w.prove(ada, phone(1), challenges[0])).status, 200);
  assert.equal((await w.prove(ada, pixel(2), challenges[1])).status, 200);
  clean("after the proofs");
  const logs = [first, second, third].flatMap((one) => one.logs).join("\n");
  for (const word of secrets) assert.equal(logs.includes(word), false, `a log line holds ${word}`);
});

test("a challenge Apple or Firebase does not take registers nothing, and a space cannot push a challenge of its own through the shared sign-in", async () => {
  const w = world();
  await w.sync([ADA]);
  const ada = await w.member(ADA);
  const failed = await outside(() => w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token: phone(1), environment: "production" } }), () => new Response(JSON.stringify({ reason: "InternalServerError" }), { status: 500 }));
  assert.deepEqual([failed.answer.status, failed.answer.json], [202, WAITING("ios", "production")], "the answer is the same whatever Apple said");
  assert.deepEqual([w.devices(), w.proofs().length], [[], 1], "nothing is registered, and the wait runs out by itself");
  assert.equal(failed.logs.some((l) => l.includes(phone(1)) || l.includes(ADA) || challengesOf(failed.sent).some((c) => l.includes(c))), false);
  const down = await outside(() => w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token: phone(2), environment: "production" } }), () => {
    throw new TypeError("network down");
  });
  assert.deepEqual([down.answer.status, w.devices()], [202, []], "a push that never left is no error and no registration");
  const dead = await outside(() => w.call("PUT", "/id/api/device", { token: ada, body: { platform: "android", token: pixel(3), environment: "production" } }), () => new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 }));
  assert.deepEqual([dead.answer.status, dead.answer.json], [202, WAITING("android", "production")]);
  assert.equal(w.proofs().length, 2, "a token Firebase calls dead leaves no waiting proof");
  assert.equal(dead.logs.some((l) => l.includes(pixel(3))), false);

  w.later(DAY);
  await w.register(ada, phone(4));
  const made = "m".repeat(43);
  const forged = await w.push([{ ...banner(1, phone(4)), kind: "prove", challenge: made }, { id: 2, token: phone(4), kind: "prove", key: "BUG-12", challenge: made, badge: 1 }]);
  assert.deepEqual([forged.answer.json.results, forged.sent.length], [[{ id: 1, refused: true }, { id: 2, refused: true }], 0], "prove is no kind a space may send");
  const dressed = await w.push([{ ...banner(1, phone(4)), type: "prove", challenge: made }, { id: 2, token: phone(4), kind: "read", key: "BUG-12", badge: 0, type: "prove", challenge: made }]);
  assert.deepEqual(dressed.answer.json.results, [{ id: 1, gone: false }, { id: 2, gone: false }]);
  assert.equal(dressed.sent.length, 2);
  for (const one of dressed.sent) {
    const body = JSON.parse(one.init.body);
    assert.notEqual(body.type, "prove");
    assert.equal(one.init.body.includes(made), false, "a banner carries no challenge a space wrote");
    assert.notEqual(one.init.headers["apns-push-type"], "background");
  }
});

test("people who know a phone's token and ask for its challenge all day spend only their own share: the owner's phone still registers that day", async () => {
  const w = world();
  const others = ["a", "b", "c", "d", "e", "f"].map((n) => `${n}@gmail.com`);
  await w.sync([ADA, ...others]);
  let pushed = 0;
  for (const email of others) {
    const session = await w.member(email);
    for (let n = 0; n < CAPS.proofsPerPersonDay + 2; n++) {
      w.later(2 * MINUTE);
      const asked = await w.put(session, phone("target"));
      pushed += challengesOf(asked.sent).length;
      assert.equal(asked.answer.status, n < CAPS.proofsPerPairDay ? 202 : 429, `${email} try ${n + 1}`);
    }
    w.later(2 * MINUTE);
    assert.equal((await w.put(session, phone(`own ${email}`))).answer.status, 202, "one challenge of the day is left for a phone of their own");
  }
  assert.equal(pushed, others.length * CAPS.proofsPerPairDay, "each of them caused 3 challenges for that phone and no more");
  assert.deepEqual(w.devices(), [], "none of them registered it");
  const ada = await w.member(ADA);
  w.later(2 * MINUTE);
  const asked = await w.put(ada, phone("target"));
  assert.deepEqual([asked.answer.status, challengesOf(asked.sent).length], [202, 1], "the owner is still pushed a challenge the same day");
  const proved = await w.prove(ada, phone("target"), challengesOf(asked.sent)[0]);
  assert.deepEqual([proved.status, proved.json.registered], [200, true]);
  assert.deepEqual(w.devices().map((d) => d.email), [ADA], "and her phone is registered under her e-mail alone");
});

test("a store restore brings the phones back registered and proven: a banner reaches them and the app's next launch pushes no challenge", async () => {
  const w = world();
  await w.sync([ADA, GRACE]);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  await w.register(ada, phone(1));
  w.later(1000);
  await w.register(grace, pixel(2));
  const before = w.db.prepare("SELECT * FROM door_devices ORDER BY token_hash").all().map((r) => ({ ...r }));
  assert.equal(before.length, 2);
  await backupStep(w.env, new Date(w.at()), STORE_BACKUP);
  assert.equal(JSON.parse(w.env.BUCKET.objects.get(`backups/${new Date(w.at()).toISOString().slice(0, 10)}/door_devices-0001.json`).text).rows.length, 2, "the backup holds both phones");

  w.later(HOUR);
  w.db.prepare("DELETE FROM door_devices").run();
  const lost = await w.push([banner(1, phone(1))]);
  assert.deepEqual(lost.answer.json.results, [{ id: 1, refused: true }], "with the phones gone nothing is delivered");
  const restored = await w.call("POST", "/backups/restore", { body: { date: new Date(START).toISOString().slice(0, 10) }, token: "key-acme", headers: { "x-p99-space": "acme" } });
  assert.equal(restored.status, 200, restored.text);
  assert.equal(restored.json.restore.done, true);
  assert.equal(restored.json.restore.rows.door_devices, 2);
  assert.deepEqual(w.db.prepare("SELECT * FROM door_devices ORDER BY token_hash").all().map((r) => ({ ...r })), before, "both phones are back as they were, under the sign-ins that proved them");

  const sent = await w.push([banner(1, phone(1)), banner(2, pixel(2))]);
  assert.equal(sent.answer.status, 200, sent.answer.text);
  assert.deepEqual(sent.answer.json.results, [{ id: 1, gone: false }, { id: 2, gone: false }], "a banner reaches both phones after the restore");
  const again = await w.put(ada, phone(1));
  assert.deepEqual([again.answer.status, again.answer.json, challengesOf(again.sent).length], [200, { registered: true, platform: "ios", environment: "sandbox" }, 0], "the app's next launch finds the phone proven and is pushed no challenge");
});

test("every table of the store is in its backup or is named as left out, with the reason", () => {
  const sql = readFileSync(join(root, "profiles.sql"), "utf8");
  const dropped = [...sql.matchAll(/^DROP TABLE IF EXISTS (\w+);/gm)].map((m) => m[1]);
  const tables = [...sql.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+) /gm)].map((m) => m[1]).filter((name) => !dropped.includes(name));
  const backed = STORE_TABLES.map((t) => t.name);
  assert.deepEqual(backed, ["profiles", "seats", "prefs", "set_up", "links", "link_seats", "link_gone", "door_devices"]);
  assert.deepEqual(Object.keys(STORE_LEFT_OUT).sort(), tables.filter((name) => !backed.includes(name)).sort(), "a table is backed up or left out on purpose, never forgotten");
  for (const name of ["door_device_proofs", "door_limits", "door_codes", "door_sessions"]) assert.equal(typeof STORE_LEFT_OUT[name], "string", name);
  const docs = readFileSync(join(root, "..", "docs", "api.md"), "utf8");
  for (const name of [...backed, ...Object.keys(STORE_LEFT_OUT)]) assert.ok(docs.includes(`\`${name}\``), `docs/api.md names ${name}`);
});

test("a sign-in in its last 7 days is renewed for 30 more and its phone goes on getting banners; one that ran out is not renewed", async () => {
  const w = world();
  await w.sync([ADA, GRACE]);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  await w.register(ada, phone(1));
  await w.register(grace, phone(2));
  const first = new Date(START + 30 * DAY).toISOString();
  const renew = (token) => w.call("POST", "/id/api/renew", { token, body: {} });
  const expiry = (email) => w.db.prepare("SELECT expires_at FROM door_sessions WHERE email = ?").get(email).expires_at;
  assert.equal(expiry(ADA), first);

  w.later(10 * DAY);
  const early = await renew(ada);
  assert.deepEqual([early.status, early.json], [200, { renewed: false, expires_at: first }], "with more than 7 days left nothing changes");
  assert.equal(expiry(ADA), first);

  w.later(14 * DAY);
  const due = await renew(ada);
  const second = new Date(START + 24 * DAY + 30 * DAY).toISOString();
  assert.deepEqual([due.status, due.json], [200, { renewed: true, expires_at: second }], "in its last 7 days it is renewed for 30 days from now");
  assert.equal(expiry(ADA), second);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_sessions WHERE email = ?").get(ADA).n, 1, "the same sign-in, so the phone stays registered under it");
  assert.deepEqual((await renew(ada)).json, { renewed: false, expires_at: second }, "asking again does nothing");
  assert.equal((await renew("x".repeat(43))).status, 401);
  assert.equal((await w.call("POST", "/id/api/renew", { body: {} })).status, 401);

  w.later(10 * DAY);
  w.db.prepare("UPDATE links SET seen_at = ? WHERE handle = 'globex'").run(new Date(w.at()).toISOString());
  const sent = await w.push([banner(1, phone(1)), banner(2, phone(2))]);
  assert.equal(sent.answer.status, 200, sent.answer.text);
  assert.deepEqual(sent.answer.json.results, [{ id: 1, gone: false }, { id: 2, refused: true }], "day 34: the renewed sign-in's phone gets its banner, and the one never renewed gets none");
  const late = await renew(grace);
  assert.deepEqual([late.status, late.json], [401, { error: "sign in again" }], "a sign-in that ran out is not renewed");
  assert.equal((await w.call("GET", "/id/api/spaces", { token: ada })).status, 200);
});
