import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handle } from "../src/profile-store.js";
import { counted } from "../src/door-id.js";
import { CAPS } from "../src/caps.js";
import { forgetProviderToken } from "../src/apns.js";
import { forgetAccessToken } from "../src/fcm.js";
import { CHANNEL_OF, PUSH_KINDS, PUSH_TEXT, URGENT, deliver, pushContent } from "../src/notify.js";
import { forgetRelay } from "../src/push-links.js";
import { useKit } from "../src/kit.js";
import { DEVICE_CAP, NO_KEYS, PUSH_PATH, RELAY_BUNDLE, RELAY_KINDS, RELAY_QUIET, RELAY_TEXT, RELAY_URGENT, SPACE_CAP } from "../src/link-push.js";
import { d1, migrated, r2 } from "./backup-kit.mjs";
import { mentioned } from "./waiting.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const START = Date.parse("2026-12-23T09:00:00.000Z");
const HOUR = 60 * 60 * 1000;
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
const FACE = "/_p99/push/face/7/0123456789abcdef/1798000000/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const READ = "12.1798000000.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

function banner(id, token, extra = {}) {
  return {
    id,
    token,
    kind: "mention",
    key: "BUG-12",
    title: "BUG-12 · Checkout button does nothing",
    subtitle: "Globex · Checkout",
    body: "Grace mentioned you: the secret words of this banner",
    who: "Grace",
    initials: "GH",
    face: "#3366cc",
    person: "grace",
    picture: `https://${HOST}${FACE}`,
    read: READ,
    read_url: `https://${HOST}/_p99/push/read`,
    badge: 3,
    ...extra,
  };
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
    const response = await handle(new Request(`https://p99.example.com${path}`, { method, headers: all, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env, now());
    const text = await response.text();
    return { status: response.status, text, json: JSON.parse(text) };
  };
  const link = (handle, host, name) =>
    db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, 'live', '1.9.0', ?, ?)").run(handle, host, name, `https://${host}/_p99/`, sha(`link-key-${host}`), now(), now());
  const sync = async (handle, emails, host = HOST) => {
    const done = await call("POST", "/id/link/seats", { body: { emails, v: 1 }, token: `link-key-${host}`, headers: { "x-p99-link": handle } });
    assert.equal(done.status, 200, `sync ${handle}`);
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
  const register = async (session, token, platform = "ios", environment = platform === "ios" ? "sandbox" : "production") => {
    const { answer, sent } = await outside(() => call("PUT", "/id/api/device", { token: session, body: { platform, token, environment } }));
    if (answer.status === 200) return;
    assert.equal(answer.status, 202, answer.text);
    const done = await call("POST", "/id/api/device/prove", { token: session, body: { token, challenge: challengeOf(sent) } });
    assert.equal(done.status, 200, done.text);
  };
  const own = (session, token, platform = "ios", environment = platform === "ios" ? "sandbox" : "production") => {
    const email = db.prepare("SELECT email FROM door_sessions WHERE token_hash = ?").get(sha(`door:${session}`)).email;
    db.prepare("INSERT INTO door_devices (token_hash, email, platform, environment, at, slot, n, session) VALUES (?, ?, ?, ?, ?, 0, 0, ?)").run(sha(`door-device:${token}`), email, platform, environment, now(), sha(`door:${session}`));
  };
  const member = async (email, handle = "globex") => {
    const session = await signIn(email);
    const done = await call("POST", "/id/api/accept", { token: session, body: { handle } });
    assert.equal(done.status, 200, done.text);
    return session;
  };
  const push = (messages, { key = KEY, as = "globex", headers = null, body = null } = {}) =>
    call("POST", PUSH_PATH, { body: body ?? { messages, v: 1 }, token: key, headers: headers ?? { "x-p99-link": as } });
  const devices = () => db.prepare("SELECT token_hash, email, platform, environment FROM door_devices ORDER BY email, token_hash").all().map((r) => ({ ...r }));
  const everything = () =>
    JSON.stringify(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all()]),
    );
  link("globex", HOST, "Globex");
  return { db, env, call, link, sync, signIn, register, own, member, push, devices, everything, later: (ms) => (clock += ms), at: () => clock };
}

function challengeOf(sent) {
  const bodies = sent.filter((s) => s.init && typeof s.init.body === "string" && s.init.body.startsWith("{")).map((s) => JSON.parse(s.init.body));
  const found = bodies.map((b) => (b.type === "prove" ? b.challenge : b.message?.data?.type === "prove" ? b.message.data.challenge : null)).filter(Boolean);
  assert.equal(found.length, 1, "one challenge is pushed");
  return found[0];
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

test("a registered phone of an accepted member gets the banner, signed with the store's own keys", async () => {
  const w = world();
  await w.sync("globex", [ADA, GRACE]);
  const ada = await w.member(ADA);
  const grace = await w.member(GRACE);
  await w.register(ada, phone(1));
  await w.register(grace, pixel(2), "android");
  const { answer, sent, logs } = await outside(() => w.push([banner(41, phone(1)), banner(42, pixel(2), { kind: "update", key: "TASK-7", title: "TASK-7 · Ship it", body: "Ada moved it to Done" })]));
  assert.equal(answer.status, 200, answer.text);
  assert.deepEqual(answer.json, { results: [{ id: 41, gone: false }, { id: 42, gone: false }], v: 1 });
  const apple = sent.find((s) => s.url.startsWith("https://api.sandbox.push.apple.com/"));
  assert.equal(apple.url, `https://api.sandbox.push.apple.com/3/device/${phone(1)}`);
  assert.equal(apple.init.headers["apns-topic"], "com.pitomd.p99");
  assert.equal(apple.init.headers["apns-collapse-id"], "globex/BUG-12");
  const [head, claims, signature] = apple.init.headers.authorization.replace(/^bearer /, "").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "ES256", kid: "STOREKEY01" });
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).iss, "STORETEAM1");
  assert.equal(verify("sha256", Buffer.from(`${head}.${claims}`), { key: EC.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")), true);
  assert.deepEqual(JSON.parse(apple.init.body), {
    aps: {
      alert: { title: "BUG-12 · Checkout button does nothing", subtitle: "Globex · Checkout", body: "Grace mentioned you: the secret words of this banner" },
      badge: 3,
      "thread-id": "globex/BUG-12",
      category: "p99.mention",
      "interruption-level": "time-sensitive",
      "mutable-content": 1,
    },
    link: "p99://card/globex/BUG-12",
    space: "globex",
    key: "BUG-12",
    kind: "mention",
    who: "Grace",
    initials: "GH",
    face: "#3366cc",
    person: "grace",
    picture: `https://${HOST}${FACE}`,
    picture_v: "0123456789abcdef",
    read: READ,
    read_url: `https://${HOST}/_p99/push/read`,
  });
  const grant = sent.find((s) => s.url === "https://oauth2.googleapis.com/token");
  const [ghead, gclaims, gsignature] = new URLSearchParams(grant.init.body).get("assertion").split(".");
  assert.equal(JSON.parse(Buffer.from(gclaims, "base64url")).iss, FCM.FCM_CLIENT_EMAIL);
  assert.equal(verify("sha256", Buffer.from(`${ghead}.${gclaims}`), RSA.publicKey, Buffer.from(gsignature, "base64url")), true);
  const google = sent.find((s) => s.url.startsWith("https://fcm.googleapis.com/"));
  assert.equal(google.url, "https://fcm.googleapis.com/v1/projects/store-example/messages:send");
  const data = JSON.parse(google.init.body).message;
  assert.equal(data.token, pixel(2));
  assert.deepEqual(
    { title: data.data.title, body: data.data.body, kind: data.data.kind, channel: data.data.channel, tag: data.data.tag, group: data.data.group, space_name: data.data.space_name, link: data.data.link },
    { title: "TASK-7 · Ship it", body: "Ada moved it to Done", kind: "update", channel: "cards", tag: "globex/TASK-7", group: "globex", space_name: "Globex", link: "p99://card/globex/TASK-7" },
  );
  assert.equal(sent.length, 3);
  assert.deepEqual(logs, ["relay: 2 asked, 2 sent, 0 gone, 0 refused"]);
});

test("a space with no push key plans a banner, the shared sign-in sends it with its own keys, and the space drops only the phone Apple says is gone", async () => {
  useKit({ push: () => {} });
  forgetRelay();
  const w = world();
  await w.sync("globex", [ADA, GRACE]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  await w.register(ada, phone(5));
  const db = migrated(root);
  const at = new Date(w.at()).toISOString();
  const seat = (email, username, name) => {
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(email, username, at, name);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, grant_json, role) VALUES (?, 'h', ?, ?, ?, 'test', '{\"space\":true}', 'editor')").run(`hash-${username}`, name, email, at);
  };
  seat(ADA, "ada", "Ada Lovelace");
  seat(GRACE, "grace", "Grace Hopper");
  seat("alan@example.com", "alan", "Alan Turing");
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Checkout', ?)").run(at);
  db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id)
    VALUES (12, 'u12', 'bug', (SELECT min(id) FROM labels), 1, 'Checkout button does nothing', '', '', '', '', ?, '', '{}', '{}', '[]', '', ?, ?, ?, ?, 1)`).run(ADA, at, at, at, at);
  const hold = (email, token) => db.prepare("INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?, 'ios', ?, 'production', 'com.pitomd.p99', 'Phone', ?, ?)").run(email, token, at, at);
  hold(ADA, phone(1));
  hold(ADA, phone(5));
  hold("alan@example.com", phone(3));
  const posted = [];
  const env = {
    DB: d1(db),
    HANDLE: "globex",
    SPACE_NAME: "A name the shared sign-in doesn't use",
    CODE_PEPPER: "a-test-pepper-that-is-long-enough-0123456789",
    DOOR: "https://p99.example.com",
    PROFILES_LINK: "self",
    LINK_KEY: KEY,
    LINK: {
      fetch: async (request) => {
        posted.push(new URL(request.url).pathname);
        return handle(request, w.env, new Date(w.at()).toISOString());
      },
    },
  };
  const c = { env, actor: { email: GRACE, name: "Grace Hopper", agent: false }, now: at, browser: false, url: new URL(`https://${HOST}/_p99/cards/BUG-12/comments`) };
  const told = await mentioned(c, db, [{ email: ADA }, { email: "alan@example.com" }], { id: 12, body: "can **you** look, @alan?" });
  assert.equal(told.length, 3);
  const { answer, sent, logs } = await outside(
    () => deliver(env, told.map((m) => ({ ...m, at: w.at() })), w.at()),
    (url) => (url.endsWith(phone(5)) ? new Response(JSON.stringify({ reason: "Unregistered" }), { status: 410 }) : new Response("", { status: 200 })),
  );
  assert.deepEqual(posted, [PUSH_PATH]);
  assert.deepEqual(sent.map((s) => s.url).sort(), [`https://api.sandbox.push.apple.com/3/device/${phone(1)}`, `https://api.sandbox.push.apple.com/3/device/${phone(5)}`].sort());
  const apple = sent.find((s) => s.url.endsWith(phone(1)));
  const body = JSON.parse(apple.init.body);
  assert.deepEqual(body.aps.alert, { title: "BUG-12 · Checkout button does nothing", subtitle: "A name the shared sign-in doesn't use · Checkout", body: "Grace mentioned you: can you look, @alan?" });
  assert.deepEqual([body.link, body.space, body.key, body.kind, body.who, body.initials, body.person, body.read_url], ["p99://card/globex/BUG-12", "globex", "BUG-12", "mention", "Grace", "GH", "grace", `https://${HOST}/_p99/push/read`]);
  assert.equal(body.at, w.at(), "the phone learns when the space said it");
  assert.match(body.read, /^12\.\d{1,12}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(JSON.parse(Buffer.from(apple.init.headers.authorization.replace(/^bearer /, "").split(".")[0], "base64url")).kid, "STOREKEY01");
  assert.deepEqual(answer.map((o) => [o.gone, o.status]).sort(), [[false, "refused"], [false, "relayed"], [true, "relayed"]]);
  assert.deepEqual(db.prepare("SELECT token FROM devices ORDER BY id").all().map((r) => r.token), [phone(1), phone(3)]);
  assert.deepEqual(w.devices().map((d) => d.token_hash), [sha(`door-device:${phone(1)}`)]);
  assert.equal(logs.includes("relay: 3 asked, 2 sent, 1 gone, 1 refused"), true, logs.join("\n"));
});

test("a banner is refused, with no outside fetch, for a phone that is not registered or whose owner hasn't accepted the space", async () => {
  const w = world();
  await w.sync("globex", [ADA, GRACE]);
  const refused = async (why, messages = [banner(1, phone(1))]) => {
    const { answer, sent } = await outside(() => w.push(messages));
    assert.equal(answer.status, 200, `${why}: ${answer.text}`);
    assert.deepEqual(answer.json, { results: messages.map((m) => ({ id: m.id, refused: true })), v: 1 }, why);
    assert.equal(sent.length, 0, why);
  };
  await refused("no phone is registered");
  const ada = await w.signIn(ADA);
  await w.register(ada, phone(1));
  await refused("the seat is pending");
  assert.equal((await w.call("POST", "/id/api/decline", { token: ada, body: { handle: "globex" } })).status, 200);
  await w.register(ada, phone(1));
  await refused("the seat is declined");

  const grace = await w.member(GRACE);
  await w.register(grace, phone(2));
  const first = await outside(() => w.push([banner(2, phone(2))]));
  assert.deepEqual(first.answer.json.results, [{ id: 2, gone: false }]);
  assert.equal(first.sent.length, 1);
  assert.equal((await w.call("POST", "/id/api/decline", { token: grace, body: { handle: "globex" } })).status, 200);
  assert.deepEqual(w.devices().map((d) => d.email), [ADA], "declining the last space removes the phone's registration");
  await w.register(grace, phone(2));
  await refused("the member declined", [banner(2, phone(2))]);

  const alan = "alan@example.com";
  await w.sync("globex", [ADA, GRACE, alan]);
  const session = await w.member(alan);
  await w.register(session, phone(3));
  assert.deepEqual((await outside(() => w.push([banner(3, phone(3))]))).answer.json.results, [{ id: 3, gone: false }]);
  await w.sync("globex", [ADA, GRACE]);
  assert.deepEqual(w.devices().map((d) => d.email), [ADA, GRACE], "a person the space took off its list keeps no registration");
  await refused("the space dropped the seat", [banner(3, phone(3))]);
  await w.sync("globex", [ADA, GRACE, alan]);
  await w.register(session, phone(3));
  await refused("a seat sent again is pending until its person accepts", [banner(3, phone(3))]);

  assert.equal((await w.call("POST", "/id/api/accept", { token: session, body: { handle: "globex" } })).status, 200);
  assert.deepEqual((await outside(() => w.push([banner(3, phone(3))]))).answer.json.results, [{ id: 3, gone: false }]);
  w.db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES ('globex', 'globex-own', 'Globex', 'https://p99.globex.example.com/_p99/', '2026-12-04T00:00:00Z')").run();
  await refused("an own space holds the handle, so no banner goes out under it", [banner(3, phone(3))]);
  w.db.prepare("DELETE FROM door_spaces WHERE handle = 'globex'").run();

  w.link("initech", "p99.initech.com", "Initech");
  await w.sync("initech", [alan], "p99.initech.com");
  const other = await outside(() => w.push([banner(3, phone(3))], { key: "link-key-p99.initech.com", as: "initech" }));
  assert.deepEqual(other.answer.json.results, [{ id: 3, refused: true }], "another space reaches no phone of someone who accepted only the first");
  assert.equal(other.sent.length, 0);
  await refused("a token of the wrong shape, an unknown kind and a key that is no card's", [banner(1, "x"), banner(2, phone(2), { kind: "broadcast" }), banner(3, phone(2), { key: "../etc" }), banner(4, phone(2), { key: "ZZZ-1" })]);
});

test("a space that knows a phone's token cannot reach it by registering it under a sign-in of its own", async () => {
  const w = world();
  const mallory = "mallory@example.com";
  await w.sync("globex", [ADA, mallory]);
  const own = await w.member(mallory);
  const asked = await outside(() => w.call("PUT", "/id/api/device", { token: own, body: { platform: "ios", token: phone(1), environment: "production" } }));
  assert.deepEqual([asked.answer.status, asked.answer.json], [202, { registered: false, proving: true, platform: "ios", environment: "production" }]);
  assert.deepEqual(w.devices(), [], "a registration nobody proved is no registration");
  const tried = await outside(() => w.push([banner(1, phone(1))]));
  assert.deepEqual(tried.answer.json.results, [{ id: 1, refused: true }]);
  assert.equal(tried.sent.length, 0, "nothing reaches a phone its registrant doesn't hold");
  const ada = await w.signIn(ADA);
  await w.register(ada, phone(1));
  assert.deepEqual(w.devices(), [{ token_hash: sha(`door-device:${phone(1)}`), email: ADA, platform: "ios", environment: "sandbox" }], "the owner registers her phone all the same");
  const after = await outside(() => w.push([banner(1, phone(1))]));
  assert.deepEqual(after.answer.json.results, [{ id: 1, refused: true }], "and the space she didn't accept still reaches nothing");
  assert.equal(after.sent.length, 0);
});

test("a banner goes out with the caller's own handle, the fixed bundle, the registered environment and its links on the linked host", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1), "ios", "sandbox");
  await w.register(ada, pixel(2), "android");
  const forged = {
    space: "acme",
    handle: "acme",
    spaceName: "Acme Co",
    space_name: "Acme Co",
    bundle: "com.example.other",
    environment: "production",
    platform: "android",
    link: "p99://card/acme/BUG-1",
    collapse: "acme/BUG-1",
    channel: "due",
    urgent: false,
    quiet: true,
    picture: `https://evil.example.net${FACE}`,
    read_url: "https://evil.example.net/_p99/push/read",
    title: `BUG-12 · ${"long ".repeat(40)}`,
    subtitle: `Acme\u0000 Co\n${"x".repeat(200)}`,
    body: `first line\r\n\r\nsecond\u202e line\n${"y".repeat(900)}`,
    who: "G".repeat(200),
    initials: "GRACE",
    agent: "siren",
    face: "red",
    person: "Grace Hopper <script>",
    badge: 123456,
    key: "bug-12",
    extra: { nested: true },
    sound: "siren.caf",
  };
  const { answer, sent } = await outside(() => w.push([banner(1, phone(1), forged), banner(2, pixel(2), forged)]));
  assert.deepEqual(answer.json.results, [{ id: 1, gone: false }, { id: 2, gone: false }]);
  const apple = sent.find((s) => s.url.includes("push.apple.com"));
  assert.equal(apple.url, `https://api.sandbox.push.apple.com/3/device/${phone(1)}`, "the environment is the one the phone registered");
  assert.equal(apple.init.headers["apns-topic"], RELAY_BUNDLE);
  assert.equal(apple.init.headers["apns-priority"], "10");
  assert.equal(apple.init.headers["apns-collapse-id"], "globex/BUG-12");
  const body = JSON.parse(apple.init.body);
  assert.deepEqual(Object.keys(body).sort(), ["aps", "face", "initials", "key", "kind", "link", "picture", "picture_v", "read", "read_url", "space", "who"]);
  assert.deepEqual(Object.keys(body.aps).sort(), ["alert", "badge", "category", "interruption-level", "mutable-content", "thread-id"]);
  assert.equal(body.space, "globex");
  assert.equal(body.link, "p99://card/globex/BUG-12");
  assert.equal(body.key, "BUG-12");
  assert.equal(body.aps["thread-id"], "globex/BUG-12");
  assert.equal(body.aps.category, "p99.mention");
  assert.equal(body.aps["interruption-level"], "time-sensitive");
  assert.equal(body.aps.badge, RELAY_TEXT.badge);
  assert.equal(body.picture, `https://${HOST}${FACE}`);
  assert.equal(body.read_url, `https://${HOST}/_p99/push/read`);
  assert.ok(Array.from(body.aps.alert.title).length <= RELAY_TEXT.title && body.aps.alert.title.endsWith("long…"), body.aps.alert.title);
  assert.equal(Array.from(body.aps.alert.subtitle).length, RELAY_TEXT.subtitle);
  assert.ok(body.aps.alert.subtitle.startsWith("Acme Co x"));
  assert.equal(Array.from(body.aps.alert.body).length, RELAY_TEXT.body);
  assert.ok(body.aps.alert.body.startsWith("first line\nsecond line\ny"));
  assert.equal(Array.from(body.who).length, RELAY_TEXT.who);
  assert.equal(body.initials, "GR");
  assert.equal(body.face, "#8a8f98");
  assert.equal(body.person, undefined);
  const google = JSON.parse(sent.find((s) => s.url.startsWith("https://fcm.googleapis.com/")).init.body).message;
  assert.equal(google.token, pixel(2));
  assert.deepEqual(Object.keys(google).sort(), ["android", "data", "token"]);
  assert.deepEqual(
    { channel: google.data.channel, group: google.data.group, space: google.data.space, space_name: google.data.space_name, tag: google.data.tag, link: google.data.link, picture: google.data.picture, read_url: google.data.read_url },
    { channel: "mentions", group: "globex", space: "globex", space_name: "Globex", tag: "globex/BUG-12", link: "p99://card/globex/BUG-12", picture: `https://${HOST}${FACE}`, read_url: `https://${HOST}/_p99/push/read` },
  );
  assert.equal(sent.some((s) => JSON.stringify(s).includes("evil.example.net") || JSON.stringify(s).includes("com.example.other") || JSON.stringify(s).includes("siren")), false);

  const odd = await outside(() =>
    w.push([
      banner(1, phone(1), { picture: `https://${HOST}/_p99/v1/issues`, read_url: `https://${HOST}/_p99/v1/codes`, read: READ }),
      banner(1, phone(1), { picture: `${FACE}?next=https://evil.example.net`, read: "not-a-token" }),
      banner(1, phone(1), { kind: "update", quiet: true }),
      banner(1, phone(1), { kind: RELAY_QUIET, title: "never shown", body: "never shown" }),
    ]),
  );
  const bodies = odd.sent.map((s) => JSON.parse(s.init.body));
  assert.equal(bodies.length, 4);
  for (const b of bodies.slice(0, 2)) assert.deepEqual([b.picture, b.picture_v, b.read, b.read_url], [undefined, undefined, undefined, undefined], "a link that isn't under /_p99/push/ of the linked host is dropped");
  assert.equal(bodies[2].aps.alert.title, "BUG-12 · Checkout button does nothing", "quiet goes only with the kind read");
  assert.deepEqual(bodies[3], { aps: { badge: 3, "content-available": 1 }, type: "read", tag: "globex/BUG-12", space: "globex", key: "BUG-12" });
  assert.equal(odd.sent[3].init.headers["apns-priority"], "5");
});

test("the relay hands on when the space said it, for a banner and for a removal, never a time ahead of the clock, and still sends what an older space sends", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  await w.register(ada, pixel(2), "android");
  const at = w.at() - 1000;
  const { sent } = await outside(() => w.push([banner(1, phone(1), { at }), banner(2, pixel(2), { at }), banner(3, pixel(2), { kind: RELAY_QUIET, at })]));
  const bodies = sent.filter((s) => !s.url.includes("oauth2")).map((s) => JSON.parse(s.init.body));
  assert.deepEqual(bodies.map((b) => b.at ?? b.message.data.at).map(String), [String(at), String(at), String(at)]);
  for (const odd of [String(at), -1, 1.5, w.at() + 2 * HOUR, null]) {
    const again = await outside(() => w.push([banner(1, phone(1), { at: odd })]));
    assert.equal("at" in JSON.parse(again.sent.at(-1).init.body), false, `${odd}`);
  }
  const older = await outside(() => w.push([banner(1, phone(1), { kind: "reaction", body: "Grace reacted 👍" })]));
  assert.deepEqual(older.answer.json.results, [{ id: 1, gone: false }]);
  const shown = JSON.parse(older.sent.at(-1).init.body);
  assert.deepEqual([shown.kind, shown.aps.alert.body, "at" in shown], ["reaction", "Grace reacted 👍", false]);
});

test("the relay hands on the agent a banner names, and only one it knows", async () => {
  const w = world();
  await w.sync("globex", ["ada@example.com"]);
  const session = await w.member("ada@example.com");
  await w.register(session, phone(1));
  const agentOf = async (extra) => {
    const { sent } = await outside(() => w.push([banner(1, phone(1), extra)]));
    return JSON.parse(sent.find((s) => s.url.includes("push.apple.com")).init.body).agent;
  };
  assert.equal(await agentOf({ agent: "openai" }), "openai");
  assert.equal(await agentOf({ agent: "siren" }), undefined);
  assert.equal(await agentOf({}), undefined);
});

test("the relay knows the kinds, channels and lengths a space's banners have", () => {
  assert.deepEqual({ ...RELAY_KINDS }, { ...CHANNEL_OF, reaction: "cards" }, "a space from before the waiting rule still sends its reactions");
  assert.deepEqual(Object.keys(CHANNEL_OF).sort(), [...PUSH_KINDS].sort());
  assert.deepEqual([...RELAY_URGENT].sort(), [...URGENT].sort());
  assert.equal(PUSH_KINDS.includes(RELAY_QUIET), false);
  assert.equal(RELAY_TEXT.title, PUSH_TEXT.title);
  assert.equal(RELAY_TEXT.subtitle, 2 * PUSH_TEXT.place + " · ".length);
  assert.ok(RELAY_TEXT.who >= PUSH_TEXT.name);
  const long = pushContent({ what: "move", who: "W".repeat(64), key: ["IMPROVEMENT", 123456].join("-"), title: "t".repeat(300), space: "s".repeat(90), project: "p".repeat(90), gist: `${"g".repeat(400)}\n${"h".repeat(400)}`, today: "2026-12-23", lane: "l".repeat(90), to: "l".repeat(90) });
  assert.ok(Array.from(long.body).length <= RELAY_TEXT.body, `a body has up to ${Array.from(long.body).length} characters`);
  assert.ok(Array.from(long.subtitle).length <= RELAY_TEXT.subtitle);
  assert.ok(Array.from(long.title).length <= RELAY_TEXT.title);
});

test("the 26th banner of a call, the 2,001st of a space's day, the 20,001st overall and the 61st to one phone in an hour are not sent and answer 429", async () => {
  const w = world();
  const people = ["a", "b", "c", "d"].map((n) => `${n}@example.com`);
  await w.sync("globex", people);
  const phones = [];
  for (const email of people) {
    const session = await w.member(email);
    for (let n = 0; n < CAPS.devicesPerPerson; n++) {
      phones.push(phone(`${email} ${n}`));
      w.own(session, phones.at(-1));
    }
  }
  assert.equal(phones.length, 40);
  const many = await outside(() => w.push(phones.slice(0, CAPS.bannersPerCall + 1).map((t, i) => banner(i, t))));
  assert.equal(many.answer.status, 429);
  assert.equal(many.sent.length, 0);

  const day = await outside(async () => {
    let sent = 0;
    for (let call = 0; call < CAPS.bannersPerSpaceDay / CAPS.bannersPerCall; call++) {
      const batch = Array.from({ length: CAPS.bannersPerCall }, (_, i) => banner(i, phones[(call * CAPS.bannersPerCall + i) % phones.length]));
      const done = await w.push(batch);
      assert.equal(done.status, 200, done.text);
      sent += done.json.results.filter((r) => r.gone === false).length;
    }
    return sent;
  });
  assert.equal(day.answer, CAPS.bannersPerSpaceDay);
  assert.equal(day.sent.length, CAPS.bannersPerSpaceDay);
  const over = await outside(() => w.push([banner(7, phones[0])]));
  assert.equal(over.answer.status, 429);
  assert.equal(over.answer.json.code, SPACE_CAP);
  assert.deepEqual(over.answer.json.results, [{ id: 7, refused: true }]);
  assert.equal(over.sent.length, 0, "the 2,001st banner of the day isn't sent");
  const tally = () => w.db.prepare("SELECT n FROM door_devices WHERE token_hash = ?").get(sha(`door-device:${phones[0]}`)).n;
  const before = tally();
  await outside(() => w.push([banner(7, phones[0]), banner(8, phones[0])]));
  assert.equal(tally(), before, "a space over its day takes nothing from a phone's hour");
  w.later(24 * HOUR);
  const next = await outside(() => w.push([banner(7, phones[0])]));
  assert.deepEqual(next.answer.json.results, [{ id: 7, gone: false }], "the next day goes on");

  const hourly = world();
  await hourly.sync("globex", [ADA]);
  const ada = await hourly.member(ADA);
  await hourly.register(ada, phone(1));
  await hourly.register(ada, phone(2));
  const hour = await outside(async () => {
    for (let n = 0; n < CAPS.bannersPerDeviceHour; n++) assert.deepEqual((await hourly.push([banner(1, phone(1))])).json.results, [{ id: 1, gone: false }]);
    return hourly.push([banner(1, phone(1))]);
  });
  assert.equal(hour.answer.status, 429);
  assert.equal(hour.answer.json.code, DEVICE_CAP);
  assert.deepEqual(hour.answer.json.results, [{ id: 1, refused: true }]);
  assert.equal(hour.sent.length, CAPS.bannersPerDeviceHour, "the 61st banner to one phone in an hour isn't sent");
  const mixed = await outside(() => hourly.push([banner(1, phone(1)), banner(2, phone(2))]));
  assert.equal(mixed.answer.status, 200);
  assert.deepEqual(mixed.answer.json.results, [{ id: 1, refused: true }, { id: 2, gone: false }], "another phone still gets its banner");
  hourly.later(HOUR);
  assert.deepEqual((await outside(() => hourly.push([banner(1, phone(1))]))).answer.json.results, [{ id: 1, gone: false }], "an hour later the phone is reached again");

  const whole = world();
  await whole.sync("globex", [ADA]);
  await whole.register(await whole.member(ADA), phone(1));
  await counted(whole.env, "link-pushes", Math.floor(whole.at() / (24 * HOUR)), CAPS.bannersPerDay - 1, whole.at());
  const last = await outside(() => whole.push([banner(1, phone(1))]));
  assert.deepEqual(last.answer.json.results, [{ id: 1, gone: false }], "the 20,000th banner of all spaces goes out");
  whole.later(HOUR);
  const full = await outside(() => whole.push([banner(1, phone(1))]));
  assert.equal(full.answer.status, 429);
  assert.equal(full.answer.json.code, SPACE_CAP);
  assert.equal(full.sent.length, 0, "the 20,001st doesn't");
});

test("a dead token answers gone and its registration is deleted; a banner Apple refuses tells nothing of Apple's answer", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  await w.register(ada, phone(2));
  await w.register(ada, pixel(3), "android");
  assert.equal(w.devices().length, 3);
  const unregistered = { error: { code: 404, status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } };
  const { answer, logs } = await outside(
    () => w.push([banner(1, phone(1)), banner(2, phone(2)), banner(3, pixel(3))]),
    (url) => {
      if (url.includes(phone(1))) return new Response(JSON.stringify({ reason: "Unregistered" }), { status: 410 });
      if (url.includes(phone(2))) return new Response(JSON.stringify({ reason: "BadDeviceToken" }), { status: 400 });
      return new Response(JSON.stringify(unregistered), { status: 404 });
    },
  );
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.json, { results: [{ id: 1, gone: true }, { id: 2, gone: false }, { id: 3, gone: true }], v: 1 });
  assert.equal(/BadDeviceToken|Unregistered|UNREGISTERED|400|410|status/.test(answer.text), false);
  assert.deepEqual(w.devices().map((d) => d.platform), ["ios"]);
  assert.equal(logs.at(-1), "relay: 3 asked, 3 sent, 2 gone, 0 refused");
  assert.equal(logs.some((l) => l.includes(phone(1)) || l.includes(phone(2)) || l.includes(pixel(3)) || l.includes(ADA) || l.includes("secret words")), false, "no log line holds a token, an e-mail or a banner's words");
});

test("an answer from Apple that the store's key is wrong keeps the phone registered and tells the space it is not gone", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  for (const [status, reason] of [[403, "BadEnvironmentKeyInToken"], [403, "BadEnvironmentKeyIdInToken"], [400, "TopicDisallowed"], [403, "InvalidProviderToken"]]) {
    const { answer, sent } = await outside(
      () => w.push([banner(1, phone(1))]),
      () => new Response(JSON.stringify({ reason }), { status }),
    );
    assert.equal(sent.length, 1);
    assert.deepEqual(answer.json.results, [{ id: 1, gone: false }], reason);
    assert.equal(w.devices().length, 1, reason);
  }
});

test("an own space's key, a wrong link key and a held link answer 401, and a store with no push key answers 503", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  await w.register(await w.member(ADA), phone(1));
  const refused = await outside(async () => [
    await w.push([banner(1, phone(1))], { key: "key-acme", headers: { "x-p99-space": "acme" } }),
    await w.push([banner(1, phone(1))], { key: "key-acme", headers: { "x-p99-space": "acme", "x-p99-link": "acme" } }),
    await w.push([banner(1, phone(1))], { key: "key-acme" }),
    await w.push([banner(1, phone(1))], { key: "another-key" }),
    await w.push([banner(1, phone(1))], { key: KEY, as: "initech" }),
    await w.call("POST", PUSH_PATH, { body: { messages: [banner(1, phone(1))] } }),
  ]);
  assert.deepEqual(refused.answer.map((r) => r.status), [401, 401, 401, 401, 401, 401]);
  assert.equal(refused.sent.length, 0);
  w.db.prepare("UPDATE links SET state = 'held', held_until = ? WHERE handle = 'globex'").run(new Date(w.at() + HOUR).toISOString());
  assert.equal((await outside(() => w.push([banner(1, phone(1))]))).answer.status, 401);
  w.db.prepare("UPDATE links SET state = 'live', held_until = NULL WHERE handle = 'globex'").run();
  assert.equal((await w.call("GET", PUSH_PATH, { token: KEY, headers: { "x-p99-link": "globex" } })).status, 404);
  for (const body of ["[]", JSON.stringify({ messages: [] }), JSON.stringify({ messages: "all" }), JSON.stringify({ messages: [banner(1, phone(1))], v: 2 }), JSON.stringify({ messages: [{ ...banner(1, phone(1)), id: "1" }] }), JSON.stringify({ messages: [null] })]) {
    const bad = await outside(() => w.push(null, { body }));
    assert.equal(bad.answer.status, 400, body);
    assert.equal(bad.sent.length, 0, body);
  }
  const big = await outside(() => w.push([banner(1, phone(1), { body: "z".repeat(CAPS.bannerBytes) })]));
  assert.equal(big.answer.status, 413);
  assert.equal(big.sent.length, 0);

  const bare = world({});
  await bare.sync("globex", [ADA]);
  const unkeyed = await bare.call("PUT", "/id/api/device", { token: await bare.member(ADA), body: { platform: "ios", token: phone(1), environment: "sandbox" } });
  assert.deepEqual([unkeyed.status, unkeyed.json.error], [503, NO_KEYS], "a store with no push key can push no challenge, so it registers no phone");
  assert.deepEqual(bare.devices(), []);
  const none = await outside(() => bare.push([banner(1, phone(1))]));
  assert.equal(none.answer.status, 503);
  assert.equal(none.answer.json.error, NO_KEYS);
  const apple = world(APNS);
  await apple.sync("globex", [ADA]);
  const ada = await apple.member(ADA);
  await apple.register(ada, phone(1));
  apple.own(ada, pixel(2), "android");
  const half = await outside(() => apple.push([banner(1, phone(1)), banner(2, pixel(2))]));
  assert.deepEqual(half.answer.json.results, [{ id: 1, gone: false }, { id: 2, refused: true }], "a platform the store holds no key for is refused");
  assert.equal(half.sent.length, 1);
});

test("no table holds a token or a banner's words after a registration and a send", async () => {
  const w = world();
  await w.sync("globex", [ADA]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  await w.register(ada, pixel(2), "android");
  const { answer } = await outside(() => w.push([banner(1, phone(1)), banner(2, pixel(2)), banner(3, phone(9))]));
  assert.deepEqual(answer.json.results, [{ id: 1, gone: false }, { id: 2, gone: false }, { id: 3, refused: true }]);
  const held = w.everything();
  for (const word of [phone(1), pixel(2), phone(9), "secret words", "Checkout button", "BUG-12", FACE, READ, "ya29"]) assert.equal(held.includes(word), false, `a table holds ${word}`);
  assert.deepEqual(w.devices().map((d) => [d.email, d.platform, d.environment, /^[0-9a-f]{64}$/.test(d.token_hash)]).sort((a, b) => (a[1] < b[1] ? -1 : 1)), [[ADA, "android", "production", true], [ADA, "ios", "sandbox", true]]);
  assert.deepEqual(Object.keys(w.db.prepare("SELECT * FROM door_devices LIMIT 1").get()).sort(), ["at", "email", "environment", "n", "platform", "session", "slot", "token_hash"]);
});

test("a phone is reached only while the sign-in that registered it stands: signing out removes its registration and a sign-in that ran out gets no banner", async () => {
  const w = world();
  await w.sync("globex", [ADA, GRACE]);
  const ada = await w.member(ADA);
  await w.register(ada, phone(1));
  const grace = await w.member(GRACE);
  await w.register(grace, phone(2));
  const both = [banner(1, phone(1)), banner(2, phone(2))];
  const first = await outside(() => w.push(both));
  assert.deepEqual(first.answer.json.results, [{ id: 1, gone: false }, { id: 2, gone: false }]);

  assert.equal((await w.call("POST", "/id/api/signout", { token: ada })).status, 200);
  assert.deepEqual(w.devices().map((d) => d.email), [GRACE], "signing out at the shared sign-in removes the phone it registered");
  const after = await outside(() => w.push(both));
  assert.deepEqual(after.answer.json.results, [{ id: 1, refused: true }, { id: 2, gone: false }]);
  assert.equal(after.sent.length, 1);

  w.later(31 * 24 * HOUR);
  await w.sync("globex", [ADA, GRACE]);
  assert.deepEqual(w.devices().map((d) => d.email), [GRACE], "the row stays, but its sign-in has run out");
  const lapsed = await outside(() => w.push(both));
  assert.deepEqual(lapsed.answer.json.results, [{ id: 1, refused: true }, { id: 2, refused: true }]);
  assert.equal(lapsed.sent.length, 0);

  const again = await w.signIn(GRACE);
  await w.register(again, phone(2));
  const back = await outside(() => w.push([banner(2, phone(2))]));
  assert.deepEqual(back.answer.json.results, [{ id: 2, gone: false }], "signing in again registers the phone anew");
});
