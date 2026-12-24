import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { LINK_FRESH_MS, LINK_RETRY_MS, LINK_ROUTES, LINK_WIRE, NOT_LINKED, doorSigner, forgetLink, linkDaily, linkFreshen, linkMark, linkOn, linkNow, linkProof, linkSlot, seatList, sharedLink, syncSeats, withMails } from "../src/link.js";
import { LINK_PATH, LINK_VERSION, PROOF_PATH } from "../src/link-store.js";
import { STORE_PATH, handle as store } from "../src/profile-store.js";
import { CAPS } from "../src/caps.js";
import { DESKTOP_FIRST_CODE, Failure, boardLinks, cardLinks, directBoard } from "../src/kit.js";
import { doorOf, inviteLink, mailLink } from "../src/links.js";
import { companionMay, dropAvatar, forgetPull, freshen, hopEmail, hopTicket, keepSetUp, leave, profilesOn, pushAvatar, pushProfile, seatsOf, setUpInStore, storeCall } from "../src/profiles.js";
import { rights } from "../src/roles.js";
import { d1, migrated, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER } from "./store-keys.mjs";

const WORKER = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-12-23T09:00:00.000Z";
const T0 = Date.parse(NOW);
const DOOR = "https://door.example.org";
const HOST = "99.example.com";
const KEY = "a-link-key-of-this-space-0123456789abcdef";
const SECRET = "abcdefghjkmn";
const OWNER = "owner@example.com";
const ADA = "ada@example.com";
const GRACE = "grace@example.com";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const source = (path) => readFileSync(join(WORKER, path), "utf8");

function world({ answer = null } = {}) {
  const sdb = new DatabaseSync(":memory:");
  sdb.exec(source("profiles.sql"));
  sdb.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, linked_at) VALUES ('acme', ?, 'Acme', ?, ?, 'live', ?)").run(HOST, `https://${HOST}/_p99/`, sha(KEY), NOW);
  const storeEnv = { DB: d1(sdb), BUCKET: r2(), CODE_PEPPER: STORE_PEPPER, DOOR_HOST: "door.example.org", HOLDER: "main" };
  const calls = [];
  const stored = [];
  const db = migrated(WORKER);
  const env = {
    DB: d1(db),
    BUCKET: r2(),
    SPACE: "main",
    HANDLE: "acme",
    SPACE_NAME: "Acme Works",
    VERSION: "5.3.0",
    APP_HOST: HOST,
    DOOR,
    MANAGERS: OWNER,
    PROFILES_LINK: "self",
    LINK_KEY: KEY,
    CODE_PEPPER: "a test pepper",
    LINK: {
      fetch: async (request) => {
        const url = new URL(request.url);
        const text = await request.clone().text();
        calls.push({ method: request.method, url: request.url, path: url.pathname, handle: request.headers.get("x-p99-link"), redirect: request.redirect, auth: request.headers.get("authorization"), body: JSON.parse(text) });
        if (world.answer === "nothing") throw new Error("connection refused");
        if (typeof world.answer === "number") return Response.json({ error: "refused here" }, { status: world.answer });
        return store(request, storeEnv, NOW);
      },
    },
    PROFILES: {
      fetch: async (request) => {
        stored.push(request.url);
        return Response.json({ error: "unknown space or key" }, { status: 401 });
      },
    },
  };
  const world = {
    env,
    db,
    sdb,
    calls,
    stored,
    answer,
    member(email, name = "A Member", role = "editor") {
      db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, role) VALUES (?, 'x', ?, ?, ?, 'test', ?)").run(sha(email + name + Math.random()), name, email, NOW, role);
    },
    revoke(email) {
      db.prepare("UPDATE codes SET revoked_at = ? WHERE lower(email) = ?").run(NOW, email);
    },
    seats: () => sdb.prepare("SELECT email, state FROM link_seats WHERE handle = 'acme' ORDER BY email").all().map((r) => `${r.email} ${r.state}`),
    link: () => ({ ...sdb.prepare("SELECT name, version, seen_at FROM links WHERE handle = 'acme'").get() }),
  };
  forgetLink();
  forgetPull();
  return world;
}

async function refused(job) {
  try {
    await job();
  } catch (error) {
    assert.ok(error instanceof Failure, String(error && error.stack ? error.stack : error));
    return error;
  }
  assert.fail("nothing was refused");
}

async function quiet(job) {
  const warn = console.warn;
  const lines = [];
  console.warn = (line) => lines.push(String(line));
  try {
    await job();
  } finally {
    console.warn = warn;
  }
  return lines;
}

test("a space is self-linked only with PROFILES_LINK=self, a link key, a door address and no profile store key", () => {
  const on = { PROFILES_LINK: "self", LINK_KEY: KEY, DOOR };
  assert.equal(linkOn(on), true);
  assert.equal(linkOn({ ...on, DOOR: "http://127.0.0.1:8787" }), true);
  assert.equal(linkOn({ ...on, DOOR: "http://localhost:8787" }), true);
  for (const off of [{}, { ...on, DOOR: "http://door.example.org" }, { ...on, DOOR: "http://127.0.0.1.example.org" }, { ...on, PROFILES_LINK: "" }, { ...on, PROFILES_LINK: "token" }, { ...on, LINK_KEY: "" }, { ...on, LINK_KEY: undefined }, { ...on, DOOR: "" }, { ...on, DOOR: "none" }, { ...on, DOOR: undefined }, { ...on, PROFILES_KEY: "k" }]) {
    assert.equal(linkOn(off), false, JSON.stringify(off));
  }
  assert.equal(profilesOn({ ...on, PROFILES_URL: "https://door.example.org" }), false);
  assert.equal(LINK_WIRE, LINK_VERSION);
});

test("the one connector counts a space as linked with a store key and the board's key, or with its own link; its mark lasts a deploy", async () => {
  const self = { HANDLE: "acme", PROFILES_LINK: "self", LINK_KEY: KEY, DOOR };
  const byStore = { HANDLE: "acme", DOOR, PROFILES_KEY: "k", PROFILES_SIGN_PUBLIC: "p" };
  assert.deepEqual(sharedLink(self), { handle: "acme", door: DOOR, key: KEY });
  assert.deepEqual(sharedLink(byStore), { handle: "acme", door: DOOR, key: "k", publicKey: "p" });
  for (const off of [{}, { HANDLE: "acme", DOOR }, { ...self, LINK_KEY: "" }, { ...self, DOOR: "" }, { ...self, PROFILES_LINK: "" }, { ...self, HANDLE: "Bad Handle", SPACE: "" }, { ...byStore, PROFILES_SIGN_PUBLIC: "" }, { ...byStore, DOOR: undefined }]) assert.equal(sharedLink(off), null, JSON.stringify(off));
  assert.equal(await linkMark(sharedLink(self)), sha(KEY));
  assert.equal(await linkMark(sharedLink(byStore)), DOOR);
  assert.equal(await linkMark(sharedLink({ ...byStore, PROFILES_KEY: "the key of the next deploy" })), DOOR);
  assert.equal(await linkMark(null), "");
});

test("a self-linked space keeps the board's public half from its member list, takes a new one, and never a malformed or missing one", async () => {
  const w = world();
  let sign = "a".repeat(43);
  w.env.LINK = { fetch: async () => Response.json({ seats: 1, name: "Acme", v: 1, ...(sign === null ? {} : { sign }) }) };
  const kept = () => w.db.prepare("SELECT value FROM settings WHERE key = 'link_sign'").get()?.value ?? null;
  const learned = async (next) => {
    sign = next;
    await syncSeats(w.env);
    forgetLink();
    return [kept(), await doorSigner(w.env, sharedLink(w.env))];
  };
  assert.deepEqual(await learned(null), [null, null]);
  assert.deepEqual(await learned("a".repeat(43)), ["a".repeat(43), "a".repeat(43)]);
  for (const bad of [null, "", "short", `${"b".repeat(42)}!`, 7, { sign: "b" }]) assert.deepEqual(await learned(bad), ["a".repeat(43), "a".repeat(43)], JSON.stringify(bad));
  assert.deepEqual(await learned("b".repeat(43)), ["b".repeat(43), "b".repeat(43)]);
});

test("the proof answers the handle and the sha256 of the link key, and 404 once the key is gone", async () => {
  const { env } = world();
  const ask = (given, method = "GET") => linkProof(new Request(`https://${HOST}${PROOF_PATH}`, { method }), given);
  const proof = await ask(env);
  assert.equal(proof.status, 200);
  const text = await proof.text();
  assert.deepEqual(JSON.parse(text), { handle: "acme", key_hash: sha(KEY) });
  assert.ok(text.length < CAPS.proofBytes && !text.includes(KEY));
  assert.deepEqual(await (await ask({ ...env, HANDLE: "" })).json(), { handle: "main", key_hash: sha(KEY) });
  for (const [name, given] of [
    ["no key", { ...env, LINK_KEY: undefined }],
    ["an empty key", { ...env, LINK_KEY: "" }],
    ["no mark", { ...env, PROFILES_LINK: undefined }],
    ["no door", { ...env, DOOR: "" }],
    ["a profile store key", { ...env, PROFILES_KEY: "k" }],
    ["no handle", { ...env, HANDLE: "Bad Handle", SPACE: "" }],
  ]) {
    assert.equal((await ask(given)).status, 404, name);
  }
  assert.equal((await ask(env, "POST")).status, 404);
  assert.ok(source("src/worker.js").includes('if (path === "/_p99/link") return linkProof(request, env);'));
});

test("a self-linked space invites on its own address with the Join a space wording, and a token-linked space's mail is unchanged", async () => {
  const { env } = world();
  const own = `https://${HOST}`;
  assert.equal(directBoard(env), own);
  assert.equal(doorOf(env), null);
  assert.equal(inviteLink(env, SECRET), `https://${HOST}/#p99=${SECRET}`);
  assert.deepEqual(boardLinks(env), { url: `${own}/`, app_url: "p99://board?space=acme" });
  assert.deepEqual(cardLinks(env, "BUG-12"), { url: `${own}/BUG-12`, app_url: "p99://card/acme/BUG-12" });
  const unlinked = { ...env, PROFILES_LINK: undefined, LINK_KEY: undefined };
  assert.equal(inviteLink(unlinked, SECRET), inviteLink(env, SECRET));
  const token = { ...unlinked, PROFILES_KEY: "k" };
  assert.equal(inviteLink(token, SECRET), `${DOOR}/acme#p99=${SECRET}`);
  assert.deepEqual(cardLinks(token, "BUG-12"), { url: `${DOOR}/acme/BUG-12`, app_url: "p99://card/acme/BUG-12" });

  const real = globalThis.fetch;
  const mails = [];
  globalThis.fetch = async (url, init) => (mails.push(JSON.parse(init.body)), { ok: true, status: 200 });
  const mailed = async (given) => {
    const c = { env: { ...given, RESEND_API_KEY: "test" }, dir: { mail: { provider: "resend", sender: "P99 <p99@example.com>" } }, actor: { email: OWNER, name: "Olive Owner" } };
    assert.deepEqual(await mailLink(c, { id: 5, email: GRACE, name: "Grace Hopper", totp_secret: null }, SECRET), { mail: "sent" });
    return mails.pop();
  };
  try {
    const mine = await mailed(env);
    assert.match(mine.text, /In the P99 app on your computer, choose Join a space and type this code with the space's address, 99\.example\.com\./);
    assert.ok(mine.text.includes(`Open the space on the web: https://${HOST}/\n`), mine.text);
    assert.ok(mine.text.includes(SECRET) && mine.subject === "Your P99 access for Acme Works");
    assert.equal(/door\.example\.org|pitomd/.test(mine.text + mine.html), false, mine.text);
    const plain = await mailed(unlinked);
    assert.deepEqual({ text: mine.text, html: mine.html, subject: mine.subject }, { text: plain.text, html: plain.html, subject: plain.subject });
    const theirs = await mailed(token);
    assert.match(theirs.text, /Type this code in the P99 app on your computer\./);
    assert.ok(theirs.text.includes(`Open the space on the web: ${DOOR}/acme\n`), theirs.text);
    assert.equal(/Join a space|99\.example\.com/.test(theirs.text + theirs.html), false, theirs.text);
  } finally {
    globalThis.fetch = real;
  }
});

test("the member list is the managers and the unrevoked codes, once each, within the seat cap", async () => {
  const w = world();
  w.member(ADA);
  w.member("Ada@Example.com", "Ada again");
  w.member(GRACE);
  w.member("gone@example.com");
  w.revoke("gone@example.com");
  w.member("claude@agents.invalid");
  w.member("not an address");
  assert.deepEqual(await seatList(w.env), [OWNER, ADA, GRACE]);
  for (let n = 0; n < CAPS.seats + 5; n++) w.member(`m${n}@example.com`);
  const capped = await seatList(w.env);
  assert.equal(capped.length, CAPS.seats);
  assert.deepEqual(capped.slice(0, 4), [OWNER, ADA, GRACE, "m0@example.com"]);
});

test("a member invited or revoked makes the next freshen post the new list once, and an unchanged list posts nothing more in that isolate", async () => {
  const w = world();
  w.member(ADA);
  await linkFreshen(w.env, T0);
  assert.equal(w.calls.length, 1);
  const first = w.calls[0];
  assert.deepEqual({ method: first.method, url: first.url, handle: first.handle, auth: first.auth, redirect: first.redirect }, { method: "POST", url: `${DOOR}${LINK_PATH}/seats`, handle: "acme", auth: `Bearer ${KEY}`, redirect: "manual" });
  assert.deepEqual(first.body, { emails: [OWNER, ADA], name: "Acme Works", version: "5.3.0", v: LINK_VERSION });
  assert.deepEqual(w.seats(), [`${ADA} pending`, `${OWNER} pending`]);
  assert.deepEqual(w.link(), { name: "Acme Works", version: "5.3.0", seen_at: NOW });

  await linkFreshen(w.env, T0 + LINK_FRESH_MS + 1);
  await linkFreshen(w.env, T0 + 10 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 1, "an unchanged list is not sent again");

  w.member(GRACE);
  await linkFreshen(w.env, T0 + 10 * LINK_FRESH_MS + 5);
  assert.equal(w.calls.length, 1, "the list is looked at once a minute at most");
  await linkFreshen(w.env, T0 + 11 * LINK_FRESH_MS + 5);
  assert.equal(w.calls.length, 2);
  assert.deepEqual(w.calls[1].body.emails, [OWNER, ADA, GRACE]);
  await linkFreshen(w.env, T0 + 13 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 2);

  w.revoke(ADA);
  await linkFreshen(w.env, T0 + 13 * LINK_FRESH_MS + 5, true);
  assert.equal(w.calls.length, 3, "a request that changes a code looks at once");
  assert.deepEqual(w.calls[2].body.emails, [OWNER, GRACE]);
  assert.deepEqual(w.seats(), [`${GRACE} pending`, `${OWNER} pending`]);
  await linkFreshen(w.env, T0 + 13 * LINK_FRESH_MS + 6, true);
  await linkFreshen(w.env, T0 + 20 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 3);

  forgetLink();
  await linkFreshen(w.env, T0 + 21 * LINK_FRESH_MS);
  await linkFreshen(w.env, T0 + 23 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 3, "a new isolate sends nothing when the space already sent this list");

  forgetLink();
  const newer = { ...w.env, VERSION: "5.3.1" };
  await linkFreshen(newer, T0 + 25 * LINK_FRESH_MS);
  await linkFreshen(newer, T0 + 27 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 4, "a new version is sent once");
  assert.equal(w.link().version, "5.3.1");
  forgetLink();
  await linkFreshen({ ...newer, SPACE_NAME: "Acme Tools" }, T0 + 29 * LINK_FRESH_MS);
  assert.equal(w.calls.length, 5, "a new name is sent once");
  forgetLink();
  await quiet(() => linkFreshen({ ...newer, SPACE_NAME: "Acme Tools", LINK_KEY: `${KEY}-next` }, T0 + 31 * LINK_FRESH_MS));
  assert.equal(w.calls.length, 6, "a new link key sends the list again");

  const fresh = world();
  fresh.member(ADA);
  await linkFreshen(fresh.env, T0);
  assert.equal(fresh.calls.length, 1);
  assert.equal(fresh.db.prepare("SELECT count(*) AS n FROM settings WHERE key = 'link_sent'").get().n, 1);
  assert.equal(/example\.com|acme/i.test(fresh.db.prepare("SELECT value FROM settings WHERE key = 'link_sent'").get().value), false);
  fresh.db.prepare("DELETE FROM settings WHERE key = 'link_sent'").run();
  await linkFreshen(fresh.env, T0 + 2 * LINK_FRESH_MS);
  assert.equal(fresh.calls.length, 1, "the isolate that sent the list knows it did");
  forgetLink();
  await linkFreshen(fresh.env, T0 + 4 * LINK_FRESH_MS);
  assert.equal(fresh.calls.length, 2, "after a restore, which drops the mark, the list is sent again");
  assert.ok(source("src/backup.js").includes(`only: "key NOT IN ('restore', 'link_sent', 'link_accepted')"`));

  const run = source("src/worker.js");
  assert.ok(run.includes('c.ctx.waitUntil(linkFreshen(c.env, Date.now(), c.request.method !== "GET" && /\\/codes(\\/|$)/.test(c.url.pathname)));'));
});

test("the cron sends the list once a day, in the quarter hour the handle falls in", async () => {
  const w = world();
  w.member(ADA);
  const slot = linkSlot("acme");
  assert.ok(Number.isInteger(slot) && slot >= 0 && slot < 96);
  const day = Date.parse("2026-12-24T00:00:00.000Z");
  let sent = 0;
  for (let n = 0; n < 96; n++) {
    const ran = await linkDaily(w.env, day + n * 15 * 60 * 1000 + 2000);
    assert.equal(ran, n === slot, `slot ${n}`);
    sent += ran ? 1 : 0;
  }
  assert.equal(sent, 1);
  assert.equal(w.calls.length, 1);
  assert.deepEqual(w.calls[0].body.emails, [OWNER, ADA]);
  const at = day + slot * 15 * 60 * 1000;
  assert.equal(await linkDaily({ ...w.env, LINK_KEY: undefined }, at), false);
  assert.equal(await linkDaily({ ...w.env, PROFILES_LINK: undefined }, at), false);
  assert.equal(w.calls.length, 1);
  w.answer = 503;
  let ran = true;
  const lines = await quiet(async () => (ran = await linkDaily(w.env, at)));
  assert.equal(ran, false);
  assert.equal(lines.length, 1);
  assert.ok(source("src/worker.js").includes("linkDaily(env, event.scheduledTime)"));
});

test("the sync route refuses an editor and a viewer, and syncs for an owner and for the space key", async () => {
  const w = world();
  w.member(ADA);
  const [method, pattern, sync] = LINK_ROUTES[0];
  assert.equal(method, "POST");
  assert.ok(pattern.test("/link/sync") && !pattern.test("/link/sync/x") && !pattern.test("/link"));
  for (const role of ["editor", "viewer"]) {
    const error = await refused(() => sync({ env: w.env, browser: true, signed: false, bodyHash: null, ...rights(role) }));
    assert.equal(error.status, 403, role);
    assert.equal(error.message, "only an Owner may do this");
  }
  assert.equal(w.calls.length, 0);
  const owner = await sync({ env: w.env, browser: true, signed: false, bodyHash: null, ...rights("owner") });
  assert.equal(owner.status, 200);
  assert.deepEqual(await owner.json(), { handle: "acme", seats: 2 });
  assert.equal(w.calls.length, 1);
  const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const keyed = await sync({ env: w.env, browser: false, signed: true, bodyHash: empty, actor: null, ...rights(null) });
  assert.deepEqual(await keyed.json(), { handle: "acme", seats: 2 });
  assert.equal(w.calls.length, 2, "the route sends the list each time it is asked");
  assert.equal((await refused(() => sync({ env: w.env, browser: false, signed: true, bodyHash: sha("{}"), actor: null, ...rights(null) }))).status, 401);
  await linkFreshen(w.env, T0);
  assert.equal(w.calls.length, 2, "the list the route sent is not sent again");

  const unlinked = await refused(() => sync({ env: { ...w.env, LINK_KEY: undefined }, browser: true, signed: false, bodyHash: null, ...rights("owner") }));
  assert.equal(unlinked.status, 404);
  assert.equal(unlinked.message, NOT_LINKED);

  const run = source("src/worker.js");
  const browser = run.slice(run.indexOf("const BROWSER_ROUTES = ["), run.indexOf("function withOptions("));
  const signed = run.slice(run.indexOf("const SIGNED_ROUTES = ["), run.indexOf("useKit({"));
  assert.ok(browser.includes("  ...LINK_ROUTES,\n"));
  assert.ok(signed.includes("  ...withOptions(LINK_ROUTES, { actor: false }),\n"));
});

test("an invite on a self-linked space sends the list at once, and its answer says so when the shared sign-in has no sign-in mails left for the space today", async () => {
  forgetLink();
  const w = world();
  w.member(ADA);
  const minted = () => Response.json({ code: { id: 7, email: GRACE }, mail: "sent" }, { status: 201, headers: { "x-kept": "yes" } });
  const calm = await withMails(w.env, minted(), T0);
  assert.equal(calm.status, 201);
  assert.deepEqual(await calm.json(), { code: { id: 7, email: GRACE }, mail: "sent" }, "on a calm day the answer is as it was");
  assert.equal(w.calls.length, 1, "the list went to the shared sign-in before the answer");
  assert.equal(w.calls[0].path, "/id/link/seats");
  await linkFreshen(w.env, T0 + 1, true);
  assert.equal(w.calls.length, 1, "and is not sent a second time for the same invite");

  let asked = 0;
  const env = { ...w.env, LINK: { fetch: async () => { asked += 1; return Response.json({ seats: 2, name: "Acme", v: 1, sign_in_mails: "spent" }); } } };
  assert.deepEqual(await linkNow(env, T0 + 2), { handle: "acme", seats: 2, sign_in_mails: "spent" });
  const told = await withMails(env, minted(), T0 + 3);
  assert.equal(told.status, 201);
  assert.equal(told.headers.get("x-kept"), "yes");
  assert.deepEqual(await told.json(), { code: { id: 7, email: GRACE }, mail: "sent", sign_in_mails: "spent" });
  const refused = await withMails(env, Response.json({ error: "no" }, { status: 409 }), T0 + 4);
  assert.deepEqual([refused.status, await refused.json()], [409, { error: "no" }], "a refused invite is left alone");
  assert.equal(asked, 2, "and sends the shared sign-in nothing");

  forgetLink();
  let down = 0;
  const dark = { ...w.env, LINK: { fetch: async () => { down += 1; throw new Error("connection refused"); } } };
  const first = await withMails(dark, minted(), T0 + 5);
  assert.deepEqual([first.status, await first.json()], [201, { code: { id: 7, email: GRACE }, mail: "sent" }], "a shared sign-in that doesn't answer never fails the invite");
  await withMails(dark, minted(), T0 + 6);
  assert.equal(down, 1, "and is not asked again for a quarter of an hour");
  await withMails(dark, minted(), T0 + 6 + LINK_RETRY_MS);
  assert.equal(down, 2);
  forgetLink();
  assert.equal(await linkNow({ ...w.env, LINK_KEY: undefined }, T0), null, "an unlinked space asks nothing");

  const run = source("src/worker.js");
  assert.ok(run.includes('if (c.request.method === "POST" && /\\/codes$/.test(c.url.pathname) && response.ok && linkOn(c.env)) response = await withMails(c.env, response);'), "the invite routes go through it");
});

test("a shared sign-in that answers 401, 429 or nothing leaves the space as an unlinked one: a log line, no 503, and the phone rule stays local", async () => {
  for (const answer of [401, 429, "nothing"]) {
    const w = world({ answer });
    w.member(ADA);
    const lines = await quiet(() => linkFreshen(w.env, T0));
    assert.equal(w.calls.length, 1, String(answer));
    assert.equal(lines.length, 1, String(answer));
    assert.match(lines[0], /^link: the shared sign-in keeps the last member list \(/);
    assert.equal(lines[0].includes(KEY), false);
    assert.deepEqual(await quiet(() => linkFreshen(w.env, T0 + 5 * LINK_FRESH_MS, true)), []);
    assert.equal(w.calls.length, 1, "a failed sync waits before it tries again");
    await quiet(() => linkFreshen(w.env, T0 + LINK_RETRY_MS + 1));
    assert.equal(w.calls.length, 2);

    const error = await refused(() => syncSeats(w.env));
    assert.equal(error.status, answer === 401 ? 409 : answer === 429 ? 429 : 503, String(answer));
    assert.equal(error.message.includes(KEY), false);

    assert.equal(profilesOn(w.env), false);
    const phone = () => new Request(`https://${HOST}/_p99/app/verify`, { method: "POST", headers: { "x-p99-client": "ios" } });
    const desk = () => new Request(`https://${HOST}/_p99/app/verify`, { method: "POST" });
    const plain = { ...w.env, PROFILES_LINK: undefined, LINK_KEY: undefined, LINK: undefined };
    for (const env of [w.env, plain]) {
      const stopped = await refused(() => companionMay(phone(), env, GRACE, NOW));
      assert.deepEqual([stopped.status, stopped.code], [403, DESKTOP_FIRST_CODE]);
      assert.equal(await companionMay(desk(), env, GRACE, NOW), undefined);
    }
    assert.equal(await companionMay(phone(), w.env, OWNER, NOW), undefined);
    await keepSetUp(w.env, GRACE, NOW);
    assert.equal(await companionMay(phone(), w.env, GRACE, NOW), undefined);
    assert.deepEqual(w.stored, []);
    assert.equal(w.calls.length, 3);
  }
});

test("a self-linked space calls no /id/store route: no profile pull, claim, set, picture, seats, set-up mark or hand-off", async () => {
  const w = world();
  w.member(ADA, "Ada Lovelace");
  const real = globalThis.fetch;
  const outside = [];
  globalThis.fetch = async (input) => {
    outside.push(typeof input === "string" ? input : input.url);
    throw new Error("no network in tests");
  };
  const env = { ...w.env, PROFILES_URL: DOOR };
  const c = { env, actor: { email: ADA, name: "Ada Lovelace" }, now: NOW };
  try {
    await freshen(env, NOW, 1);
    assert.equal(await pushProfile(c, { name: "Ada" }), null);
    assert.equal(await pushAvatar(c, "image/png", new Uint8Array(4)), null);
    assert.equal(await dropAvatar(c), null);
    assert.deepEqual(await seatsOf(env, ADA), []);
    assert.equal(await setUpInStore(env, ADA), false);
    assert.equal(await setUpInStore(env, ADA, true), false);
    await keepSetUp(env, ADA, NOW);
    assert.equal(await hopTicket(env, ADA, "Ada Lovelace", "there"), null);
    assert.equal(await hopEmail(env, "ticket", "here"), null);
    await leave(env, ADA);
    assert.equal((await refused(() => storeCall(env, "GET", "/backups"))).status, 404);
    await linkFreshen(env, T0);
    await syncSeats(env);
    await linkDaily(env, Date.parse("2026-12-24T00:00:00.000Z") + linkSlot("acme") * 15 * 60 * 1000);
    await LINK_ROUTES[0][2]({ env, browser: true, signed: false, bodyHash: null, ...rights("owner") });
    await linkProof(new Request(`https://${HOST}${PROOF_PATH}`), env);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(w.stored, []);
  assert.deepEqual(outside, []);
  assert.equal(w.calls.length, 4);
  for (const call of w.calls) assert.equal(call.path, `${LINK_PATH}/seats`);
  const text = source("src/link.js");
  assert.equal(text.includes(STORE_PATH) || text.includes("PROFILES_URL") || text.includes("env.PROFILES."), false);
  assert.deepEqual([...text.matchAll(/\/id\/[a-z/]+/g)].map((m) => m[0]), ["/id/link/seats", "/id/link/push"]);
});

test("the space answers nothing about a person to the shared sign-in: the list it sends holds e-mails, its name and its version only", async () => {
  const w = world();
  w.member(ADA, "Ada Lovelace", "owner");
  await syncSeats(w.env);
  assert.deepEqual(Object.keys(w.calls[0].body).sort(), ["emails", "name", "v", "version"]);
  assert.equal(/Lovelace|"ada"|owner"/.test(JSON.stringify(w.calls[0].body.emails.filter((e) => e !== OWNER))), false);
  const odd = { ...w.env, SPACE_NAME: "  ", VERSION: "not a version!" };
  await syncSeats(odd);
  assert.deepEqual(Object.keys(w.calls[1].body).sort(), ["emails", "v"]);
  assert.deepEqual(w.link(), { name: "Acme Works", version: "5.3.0", seen_at: NOW });
});
