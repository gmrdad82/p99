import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { OWN, handle } from "../src/profile-store.js";
import { companionMay, forgetPull, freshen, keepSetUp, leave, memberCheck, pushAvatar } from "../src/profiles.js";
import { DESKTOP_FIRST, DESKTOP_FIRST_CODE, companionOf } from "../src/kit.js";
import { migrated } from "./backup-kit.mjs";
import { peopleOf, peopleRoutes, signedPeopleRoutes } from "../src/people.js";
import { d1 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys, signedCheck } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-11-27T09:00:00.000Z";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new Failure(status, message);
};
const isUniqueViolation = (error) => /UNIQUE constraint failed/i.test(String(error && error.message));

const published = [];
useKit({ Failure, fail, forgetCodes: () => {}, isUniqueViolation, managersOf: () => [], peopleOf, peopleMoved: async (env) => published.push(env.SPACE) });
useKit({
  clean: (v) => v,
  forgetCodes: () => {},
  fail,
  json: (status, body) => ({ status, body }),
  managersOf: (env) => String(env.MANAGERS || "").split(",").filter(Boolean),
  isUniqueViolation,
  readJson: async (c) => c.body,
  requireEmptyBody: () => {},
  maxJson: 1 << 20,
});
const patchMe = peopleRoutes().find(([m]) => m === "PATCH")[2];
const getProfile = signedPeopleRoutes().find(([m, re]) => m === "GET" && re.test("/me/profile"))[2];

function bucket() {
  const files = new Map();
  return {
    files,
    async put(key, bytes, opts) {
      files.set(key, { bytes: new Uint8Array(bytes), type: opts?.httpMetadata?.contentType });
    },
    async get(key) {
      const f = files.get(key);
      if (!f) return null;
      return { body: f.bytes, httpMetadata: { contentType: f.type }, arrayBuffer: async () => f.bytes.slice().buffer };
    },
    async delete(key) {
      files.delete(key);
    },
  };
}

const sha = (text) => createHash("sha256").update(text).digest("hex");

const KEYS = signKeys();
const OTHER = signKeys();

function world() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const spaces = new Map();
  const store = {
    DB: d1(db),
    BUCKET: bucket(),
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: KEYS.SIGN_KEY,
    up: true,
    ASK: {
      fetch: async (request) => {
        const env = spaces.get(new URL(request.url).hostname.split(".")[0]);
        if (!env || env.down) throw new Error("connection refused");
        return memberCheck(request, env);
      },
    },
  };
  const rank = { acme: 0, abbey: 1 };
  for (const slug of Object.keys(rank)) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank[slug]);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
  }
  const fetcher = {
    fetch: async (request) => {
      if (!store.up) throw new Error("connection refused");
      return handle(request, store, NOW);
    },
  };
  const space = (slug) => {
    const sdb = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    const dir = join(root, "migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) sdb.exec(readFileSync(join(dir, file), "utf8"));
    const env = { DB: d1(sdb), BUCKET: bucket(), SPACE: slug, PROFILES_KEY: `key-${slug}`, PROFILES_SIGN_PUBLIC: KEYS.PROFILES_SIGN_PUBLIC, PROFILES: fetcher };
    spaces.set(slug, env);
    return {
      env,
      db: sdb,
      member(name, email) {
        sdb.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by) VALUES (?, 'x', ?, ?, ?, 'test')").run(sha(email + slug + name), name, email, NOW);
      },
      async pull() {
        forgetPull();
        await freshen(env, NOW, 1);
      },
      revoke(email) {
        sdb.prepare("UPDATE codes SET revoked_at = ? WHERE lower(email) = ?").run(NOW, email);
      },
      name: (email) => sdb.prepare("SELECT name FROM codes WHERE lower(email) = ? ORDER BY id DESC").get(email)?.name,
      username: (email) => sdb.prepare("SELECT username FROM people WHERE email = ?").get(email)?.username,
      avatar: (email) => sdb.prepare("SELECT avatar FROM people WHERE email = ?").get(email)?.avatar ?? null,
      ask: (actor, body) => patchMe({ env, actor: { ...actor }, now: NOW, body }),
    };
  };
  const raw = (slug, key, path, body) =>
    handle(
      new Request(`https://profiles.example.com${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "x-p99-space": slug, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      store,
      NOW,
    );
  return { db, store, space, raw };
}

const ADA = { email: "ada@example.com", name: "Ada Lovelace" };

test("a member's profile is seeded from the higher space whatever order they come in, and a change in one space shows in the other", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada L.", ADA.email);
  await abbey.pull();
  await acme.pull();
  await abbey.pull();
  assert.equal(abbey.name(ADA.email), "Ada Lovelace", "Acme's profile wins the seed");
  assert.equal(abbey.username(ADA.email), "ada.lovelace");

  const changed = await abbey.ask(ADA, { name: "Countess Ada", username: "countess" });
  assert.equal(changed.status, 200);
  await acme.pull();
  assert.equal(acme.name(ADA.email), "Countess Ada");
  assert.equal(acme.username(ADA.email), "countess");
  await acme.pull();
  await abbey.pull();
  assert.equal(abbey.username(ADA.email), "countess", "an edited profile is never overwritten by a seed");

  await pushAvatar({ env: acme.env, actor: { ...ADA }, now: NOW }, "image/png", PNG);
  await abbey.pull();
  const key = abbey.avatar(ADA.email);
  assert.ok(key && key.endsWith(createHash("sha256").update(PNG).digest("hex").slice(0, 16)), String(key));
  assert.deepEqual([...abbey.env.BUCKET.files.get(key).bytes], [...PNG]);
});

test("a space reads no profile of an e-mail that isn't its member, and lists none", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Grace Hopper", "grace@example.com");
  await acme.pull();
  await abbey.pull();
  const read = await w.raw("acme", "key-acme", "/read", { emails: ["grace@example.com", ADA.email] });
  assert.deepEqual((await read.json()).profiles.map((p) => p.email), [ADA.email]);
  assert.equal((await w.raw("acme", "key-acme", "/set", { email: "grace@example.com", name: "X" })).status, 404);
  assert.equal((await w.raw("acme", "key-acme", "/avatar/read", { email: "grace@example.com" })).status, 404);
  assert.equal((await w.raw("acme", "key-acme", "/list", {})).status, 404);
  assert.equal(acme.username("grace@example.com"), undefined);
  for (const p of (await (await w.raw("abbey", "key-abbey", "/read", { emails: ["grace@example.com"] })).json()).profiles) {
    assert.deepEqual(Object.keys(p).sort(), ["avatar", "email", "name", "prefs", "username"], "no space names come back");
  }
});

test("one space's key can't act as another space", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  assert.equal((await w.raw("acme", "key-abbey", "/set", { email: ADA.email, name: "Mallory" })).status, 401);
  assert.equal((await w.raw("abbey", "key-abbey", "/set", { email: ADA.email, name: "Mallory" })).status, 404);
  assert.equal((await w.raw("acme", "", "/read", { emails: [ADA.email] })).status, 401);
  assert.equal(w.db.prepare("SELECT name FROM profiles").get().name, "Ada Lovelace");
});

test("when the store doesn't answer, pages keep the last copy and a change says so plainly", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  w.store.up = false;
  await acme.pull();
  assert.equal(acme.name(ADA.email), "Ada Lovelace");
  assert.equal(acme.username(ADA.email), "ada.lovelace");
  await assert.rejects(acme.ask(ADA, { name: "Nope" }), (e) => e.status === 503 && /doesn't answer/.test(e.message));
  assert.equal(acme.name(ADA.email), "Ada Lovelace", "nothing changed locally either");
});

test("a username belongs to one e-mail across every space", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Grace Hopper", "grace@example.com");
  await acme.pull();
  await abbey.pull();
  const grace = { email: "grace@example.com", name: "Grace Hopper" };
  await assert.rejects(abbey.ask(grace, { username: "ada.lovelace" }), (e) => e.status === 409 && e.message === "@ada.lovelace is taken, or too close to someone else's username");
  await assert.rejects(abbey.ask(grace, { username: "ada-lovelace" }), (e) => e.status === 409);
  assert.equal(abbey.username("grace@example.com"), "grace.hopper");
  assert.equal((await abbey.ask(grace, { username: "amazing.grace" })).status, 200);
});

const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const seats = (w) => w.db.prepare("SELECT space, email FROM seats ORDER BY space, email").all().map((r) => `${r.space}:${r.email}`);

test("a space key can't claim, read or fetch the picture of an e-mail its space hasn't proven is a member", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Grace Hopper", GRACE.email);
  await acme.pull();
  await abbey.pull();
  await pushAvatar({ env: abbey.env, actor: { ...GRACE }, now: NOW }, "image/png", PNG);

  const claimed = await w.raw("acme", "key-acme", "/claim", { email: GRACE.email, name: "Mallory", username: "mallory" });
  assert.equal(claimed.status, 404);
  assert.deepEqual(await claimed.json(), { error: "no such person" }, "no profile comes back");
  assert.deepEqual(seats(w), ["abbey:grace@example.com", "acme:ada@example.com"], "no seat was taken");
  assert.equal((await (await w.raw("acme", "key-acme", "/read", { emails: [GRACE.email] })).json()).profiles.length, 0);
  assert.equal((await w.raw("acme", "key-acme", "/avatar/read", { email: GRACE.email })).status, 404);
  assert.equal(w.db.prepare("SELECT name FROM profiles WHERE email = ?").get(GRACE.email).name, "Grace Hopper");

  acme.env.down = true;
  acme.member("Grace Hopper", GRACE.email);
  assert.equal((await w.raw("acme", "key-acme", "/claim", { email: GRACE.email })).status, 503, "no answer from the space seats nobody");
  assert.ok(!seats(w).includes("acme:grace@example.com"));
  acme.env.down = false;
  await acme.pull();
  assert.ok(seats(w).includes("acme:grace@example.com"), "once she is a member the space claims her");
  assert.equal(acme.name(GRACE.email), "Grace Hopper");
});

test("only a request the store signed for this space, just now, gets an answer from its member check", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  const at = "https://acme.example.com/_p99/profiles/member";
  const check = (request) => memberCheck(request, acme.env);
  const bearer = new Request(at, { method: "POST", headers: { authorization: "Bearer key-acme" }, body: JSON.stringify({ email: ADA.email, space: "acme" }) });
  assert.equal((await check(bearer)).status, 404, "a bearer key is no longer an answer");
  assert.equal((await check(signedCheck(OTHER, at, { email: ADA.email, space: "acme" }))).status, 404, "another key's signature");
  assert.equal((await check(signedCheck(KEYS, at, { email: ADA.email, space: "abbey" }))).status, 404, "signed for another space");
  assert.equal((await check(signedCheck(KEYS, at, { email: ADA.email, space: "acme" }, Math.floor(Date.now() / 1000) - 120))).status, 404, "signed two minutes ago");
  const tampered = signedCheck(KEYS, at, { email: GRACE.email, space: "acme" });
  const forged = new Request(at, { method: "POST", headers: tampered.headers, body: JSON.stringify({ email: ADA.email, space: "acme" }) });
  assert.equal((await check(forged)).status, 404, "a body changed after signing");
  assert.deepEqual(await (await check(signedCheck(KEYS, at, { email: ADA.email, space: "acme" }))).json(), { member: true });
  assert.deepEqual(await (await check(signedCheck(KEYS, at, { email: GRACE.email, space: "acme" }))).json(), { member: false });
});

test("a seat goes when its member is revoked, and the profile goes with the last seat", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada Lovelace", ADA.email);
  abbey.member("Grace Hopper", GRACE.email);
  await acme.pull();
  await abbey.pull();
  await pushAvatar({ env: abbey.env, actor: { ...GRACE }, now: NOW }, "image/png", PNG);
  assert.equal(w.store.BUCKET.files.size, 1);

  abbey.revoke(ADA.email);
  await leave(abbey.env, ADA.email);
  assert.deepEqual(seats(w), ["abbey:grace@example.com", "acme:ada@example.com"]);
  assert.equal((await (await w.raw("abbey", "key-abbey", "/read", { emails: [ADA.email] })).json()).profiles.length, 0);
  assert.equal((await w.raw("abbey", "key-abbey", "/avatar/read", { email: ADA.email })).status, 404);
  assert.equal((await w.raw("abbey", "key-abbey", "/set", { email: ADA.email, name: "Mallory" })).status, 404);
  assert.equal((await (await w.raw("acme", "key-acme", "/read", { emails: [ADA.email] })).json()).profiles.length, 1, "her other space still reads her");

  abbey.revoke(GRACE.email);
  await abbey.pull();
  assert.deepEqual(seats(w), ["acme:ada@example.com"], "a missed leave is caught at the next read");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles WHERE email = ?").get(GRACE.email).n, 0, "nothing is kept for an e-mail no space holds");
  assert.equal(w.store.BUCKET.files.size, 0);
});

test("p99 profile reads the name every space shares, whatever name the caller's config sends", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada L.", ADA.email);
  await acme.pull();
  await abbey.pull();
  const read = await getProfile({ env: abbey.env, actor: { email: ADA.email, name: "Ada from an old config" }, now: NOW });
  assert.equal(read.status, 200);
  assert.equal(read.body.name, "Ada Lovelace");
  assert.equal(read.body.username, "ada.lovelace");
});

test("a sort set on one space reaches the person's other spaces and a wrong one is refused", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada Lovelace", ADA.email);
  await acme.pull();
  await abbey.pull();
  const set = await acme.ask(ADA, { sort_spaces: "activity", space_order: ["abbey", "acme"] });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.deepEqual([set.body.sort_spaces, set.body.sort_projects, set.body.space_order], ["activity", "manual", ["abbey", "acme"]]);
  await abbey.pull();
  const there = JSON.parse(abbey.db.prepare("SELECT prefs FROM people WHERE email = ?").get(ADA.email).prefs);
  assert.deepEqual(there, { sort_spaces: "activity", sort_projects: "manual", space_order: ["abbey", "acme"], space_colours: {} });
  const next = await abbey.ask(ADA, { sort_projects: "activity" });
  assert.deepEqual([next.body.sort_spaces, next.body.sort_projects], ["activity", "activity"], "one sort changes and the other stays");
  const one = await acme.ask(ADA, { space_colours: { acme: 0, abbey: 2 } });
  assert.deepEqual(one.body.space_colours, { acme: 0, abbey: 2 });
  const two = await abbey.ask(ADA, { space_colours: { acme: 0, abbey: 0, "ada-lab": 2 } });
  const mine = two.body.space_colours;
  assert.deepEqual([mine.acme, mine.abbey], [0, 2], "two devices' clashing maps: the numbers stored first keep their spaces");
  assert.equal(new Set(Object.values(mine)).size, 3, `every space apart: ${JSON.stringify(mine)}`);
  await acme.pull();
  assert.deepEqual(JSON.parse(acme.db.prepare("SELECT prefs FROM people WHERE email = ?").get(ADA.email).prefs).space_colours, mine, "and the other space has the same");
  for (const body of [{ sort_spaces: "sideways" }, { space_order: ["Not A Slug"] }, { space_order: "acme" }, { space_colours: ["acme"] }, { space_colours: { "Not A Slug": 1 } }]) {
    await assert.rejects(acme.ask(ADA, body), (e) => e.status === 400, JSON.stringify(body));
  }
});

test("a rename reaches the person's other spaces at once, each tells its boards once, and the writing space hears nothing back", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada Lovelace", ADA.email);
  await acme.pull();
  await abbey.pull();
  published.length = 0;
  const changed = await abbey.ask(ADA, { name: "Countess Ada", username: "countess" });
  assert.equal(changed.status, 200);
  assert.equal(acme.name(ADA.email), "Countess Ada", "no pull needed");
  assert.equal(acme.username(ADA.email), "countess");
  assert.deepEqual(published, ["acme"]);

  published.length = 0;
  await OWN.write(w.store, ADA.email, { name: "Ada King" }, NOW);
  assert.deepEqual([acme.name(ADA.email), abbey.name(ADA.email)], ["Ada King", "Ada King"], "a rename from the shared board or p99 profile reaches every space");
  assert.deepEqual(published.sort(), ["abbey", "acme"]);
});

test("a change announced for someone who isn't a member pulls nothing", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  published.length = 0;
  const said = await memberCheck(signedCheck(KEYS, "https://acme.example.com/_p99/profiles/member", { email: "grace@example.com", changed: true, space: "acme" }), acme.env);
  assert.deepEqual(await said.json(), { member: false });
  assert.deepEqual(published, []);
});

const asking = (headers) => ({ method: "POST", url: "https://acme.example.com/_p99/app/session", headers: new Headers(headers) });
const ANDROID = { "x-p99-client": "android" };
const IOS = { "x-p99-client": "ios" };
const BROWSER = { "sec-fetch-mode": "cors", origin: "https://acme.example.com" };
const DESKTOP = { "x-p99-client": "desktop" };

async function refusal(run) {
  try {
    await run();
    return null;
  } catch (error) {
    return error;
  }
}

const setUpIn = (db, email) => db.prepare("SELECT count(*) AS n FROM set_up WHERE email = ?").get(email).n;

test("the client kind: the phone apps and any browser are companions, the desktop app, p99 and an older client are not", () => {
  assert.equal(companionOf(asking(ANDROID)), "android");
  assert.equal(companionOf(asking(IOS)), "ios");
  assert.equal(companionOf(asking(BROWSER)), "web");
  assert.equal(companionOf(asking({ "x-p99-client": "desktop", "sec-fetch-mode": "cors" })), "web", "a browser can't pass as the desktop");
  assert.equal(companionOf(asking({ "x-p99-client": "desktop", origin: "https://acme.example.com" })), "web");
  assert.equal(companionOf(asking({ "x-p99-client": "watch" })), "companion", "an unknown kind is a companion");
  assert.equal(companionOf(asking(DESKTOP)), null);
  assert.equal(companionOf(asking({})), null, "a client before 1.7 names no kind and counts as a desktop");
});

test("a companion's first join is refused with the desktop sentence; a desktop join sets the person up in every linked space", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  acme.member("Ada Lovelace", ADA.email);
  abbey.member("Ada Lovelace", ADA.email);
  await acme.pull();
  await abbey.pull();
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 1, "an invite gives the store a profile, but not a setup");
  for (const headers of [ANDROID, IOS, BROWSER]) {
    const said = await refusal(() => companionMay(asking(headers), acme.env, ADA.email, NOW));
    assert.deepEqual([said?.status, said?.code, said?.message], [403, DESKTOP_FIRST_CODE, DESKTOP_FIRST], JSON.stringify(headers));
  }
  assert.equal(await refusal(() => companionMay(asking(DESKTOP), acme.env, ADA.email, NOW)), null, "the desktop app and p99 join as before");
  assert.equal(await refusal(() => companionMay(asking({}), acme.env, ADA.email, NOW)), null);
  await keepSetUp(acme.env, ADA.email, NOW);
  assert.equal(setUpIn(acme.db, ADA.email), 1);
  assert.equal(setUpIn(w.db, ADA.email), 1, "the store hears of it");
  assert.equal(await refusal(() => companionMay(asking(ANDROID), acme.env, ADA.email, NOW)), null, "an existing person signs in from the phone");
  assert.equal(setUpIn(abbey.db, ADA.email), 0);
  assert.equal(await refusal(() => companionMay(asking(IOS), abbey.env, ADA.email, NOW)), null, "and joins another space from the phone, as the store knows her");
  assert.equal(setUpIn(abbey.db, ADA.email), 1, "which that space keeps");
});

test("a space's Owner from p99 setup counts as set up on the computer, and the store hears of it", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  const owned = { ...acme.env, MANAGERS: ADA.email };
  assert.equal(await refusal(() => companionMay(asking(IOS), owned, ADA.email, NOW)), null);
  assert.equal(setUpIn(acme.db, ADA.email), 1);
  assert.equal(setUpIn(w.db, ADA.email), 1, "so the phone's mailed sign-in opens too");
});

test("a companion's join waits for a store that doesn't answer, and a space with no store goes by its own record", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  w.store.up = false;
  const said = await refusal(() => companionMay(asking(ANDROID), acme.env, ADA.email, NOW));
  assert.equal(said?.status, 503, "a store that is down is not taken for a newcomer");
  const alone = { ...acme.env, PROFILES_KEY: undefined };
  assert.equal((await refusal(() => companionMay(asking(ANDROID), alone, ADA.email, NOW)))?.code, DESKTOP_FIRST_CODE);
  await keepSetUp(alone, ADA.email, NOW);
  assert.equal(await refusal(() => companionMay(asking(ANDROID), alone, ADA.email, NOW)), null);
});

test("the store answers /setup only for the asking space's own member, and marks only when asked", async () => {
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  const read = async (body) => {
    const r = await w.raw("acme", "key-acme", "/setup", body);
    return [r.status, await r.json()];
  };
  assert.deepEqual(await read({ email: ADA.email }), [200, { set_up: false }]);
  assert.deepEqual(await read({ email: ADA.email, mark: true }), [200, { set_up: true }]);
  assert.deepEqual(await read({ email: ADA.email }), [200, { set_up: true }]);
  assert.equal((await read({ email: "grace@example.com", mark: true }))[0], 404, "a space can't ask about, or set up, someone it doesn't hold");
  assert.equal((await w.raw("acme", "key-abbey", "/setup", { email: ADA.email })).status, 401);
});

test("the store's schema counts the profiles it holds when it first runs as set up, once, and a forgotten profile loses its setup", async () => {
  const db = new DatabaseSync(":memory:");
  const schema = readFileSync(join(root, "profiles.sql"), "utf8");
  db.exec(schema);
  db.exec("INSERT INTO profiles (email, name, username, updated_at) VALUES ('ada@example.com', 'Ada', 'ada', 'x')");
  db.exec(schema);
  assert.equal(db.prepare("SELECT count(*) AS n FROM set_up").get().n, 0, "a later deploy grandfathers no one");
  db.exec("DROP TABLE set_up; DELETE FROM settings WHERE key = 'set_up_since'");
  db.exec(schema);
  assert.deepEqual(db.prepare("SELECT email FROM set_up").all().map((r) => r.email), ["ada@example.com"], "the first deploy with the rule keeps everyone who was there");
  db.exec(schema);
  assert.equal(db.prepare("SELECT count(*) AS n FROM set_up").get().n, 1);
  const w = world();
  const acme = w.space("acme");
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  await keepSetUp(acme.env, ADA.email, NOW);
  acme.revoke(ADA.email);
  await acme.pull();
  assert.equal(setUpIn(w.db, ADA.email), 0, "with no seat left the store forgets the setup with the profile");
});

test("0052 counts every e-mail with a live code as set up, once, and no revoked one", () => {
  const db = migrated(root, "0052");
  const code = db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, revoked_at) VALUES (?, 'x', 'x', ?, ?, 'test', ?)");
  code.run("a", "Ada@Example.com", "2026-01-02", null);
  code.run("b", "ada@example.com", "2026-01-01", null);
  code.run("c", "grace@example.com", "2026-01-01", "2026-02-01");
  db.exec(readFileSync(join(root, "migrations", "0052_set_up.sql"), "utf8"));
  assert.deepEqual(db.prepare("SELECT email, at FROM set_up").all().map((r) => ({ ...r })), [{ email: "ada@example.com", at: "2026-01-01" }]);
});

test("a profile made by accepting a self-linked space is taken over by an own space's claim, and outlives an own space's full read", async () => {
  const w = world();
  const acme = w.space("acme");
  const abbey = w.space("abbey");
  const EVE = "eve@example.net";
  const BOB = "bob@example.net";
  w.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, linked_at, seen_at) VALUES ('globex', 'board.globex.net', 'Globex', 'https://board.globex.net/_p99/', ?, 'live', ?, ?)").run(sha("link-key"), NOW, NOW);
  const accept = async (email, token) => {
    w.db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES ('globex', ?, 'pending', ?)").run(email, NOW);
    w.db.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, '2027-06-01T00:00:00.000Z')").run(sha(`door:${token}`), email, NOW);
    const answer = await handle(new Request("https://profiles.example.com/id/api/accept", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ handle: "globex" }) }), w.store, NOW);
    assert.equal(answer.status, 200);
  };
  await accept(EVE, "e".repeat(43));
  await accept(BOB, "b".repeat(43));
  const row = (email) => ({ ...w.db.prepare("SELECT name, username, source_rank FROM profiles WHERE email = ?").get(email) });
  assert.deepEqual(row(EVE), { name: "", username: "eve", source_rank: 1000000 });
  assert.deepEqual(row(BOB), { name: "", username: "bob", source_rank: 1000000 });
  for (const path of ["/read", "/avatar/read", "/set", "/claim"]) {
    const answer = await w.raw("abbey", "key-abbey", path, path === "/read" ? { emails: [EVE] } : { email: EVE, name: "Mallory", username: "mallory" });
    assert.ok(path === "/read" ? (await answer.json()).profiles.length === 0 : answer.status === 404, `${path} gives an own space nothing of a person it doesn't seat`);
  }
  assert.deepEqual(row(EVE), { name: "", username: "eve", source_rank: 1000000 });

  acme.member("Eve Adams", EVE);
  abbey.member("Grace Hopper", GRACE.email);
  await acme.pull();
  await abbey.pull();
  assert.deepEqual(row(EVE), { name: "Eve Adams", username: "eve.adams", source_rank: 0 }, "the own space's name and username take over");
  assert.equal(acme.username(EVE), "eve.adams");

  abbey.revoke(GRACE.email);
  await abbey.pull();
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles WHERE email = ?").get(GRACE.email).n, 0, "the full read drops the profile no space holds");
  assert.deepEqual(row(BOB), { name: "", username: "bob", source_rank: 1000000 }, "and keeps the one whose only seat is an accepted self-linked space");
  acme.revoke(EVE);
  await leave(acme.env, EVE);
  assert.equal(row(EVE).name, "Eve Adams", "her accepted space keeps her profile when the own seat goes");
  w.db.prepare("UPDATE link_seats SET state = 'declined' WHERE email = ?").run(BOB);
  acme.member("Ada Lovelace", ADA.email);
  await acme.pull();
  acme.revoke(ADA.email);
  await leave(acme.env, ADA.email);
  assert.deepEqual(row(BOB), {}, "a declined seat keeps nothing");
});
