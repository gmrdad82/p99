import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { ROUTES, STORE_PATH, handle, scheduled } from "../src/profile-store.js";
import { CALLER_RULE, CALLS_RULE, RESTORING_RULE, LINK_PATH, PROOF_PATH, RESERVED_HANDLES, SEATS_RULE, fold, linkOf } from "../src/link-store.js";
import { CAPS } from "../src/caps.js";
import { doorModule } from "./web-text.mjs";
import { d1, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { serve } = await doorModule();
const NOW = "2026-12-23T09:00:00.000Z";
const DOOR = "door.example.org";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const later = (minutes) => new Date(Date.parse(NOW) + minutes * 60000).toISOString();

function world() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  for (const [slug, handle, name, rank] of [["acme", "acme", "Acme Co", 0], ["abbey", "abbey-road", "Abbey", 1]]) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
    db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, ?)").run(handle, slug, name, `https://${slug}.example.com/_p99/`, NOW);
  }
  const proofs = new Map();
  const calls = [];
  const store = {
    DB: d1(db),
    BUCKET: r2(),
    CODE_PEPPER: STORE_PEPPER,
    DOOR_HOST: DOOR,
    HOLDER: "acme",
    PROOF: {
      fetch: async (request) => {
        const url = new URL(request.url);
        calls.push({ url: request.url, method: request.method, redirect: request.redirect });
        const said = proofs.get(url.hostname);
        if (said === undefined) throw new Error("connection refused");
        return typeof said === "function" ? said(request) : said === null ? new Response("not found", { status: 404 }) : Response.json(said);
      },
    },
    ASK: {
      fetch: async () => {
        throw new Error("no space is asked here");
      },
    },
  };
  let ips = 0;
  const post = (path, body, { ip = null, headers = {}, at = NOW, host = DOOR } = {}) =>
    handle(
      new Request(`https://${host}${LINK_PATH}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip ?? `198.51.100.${(ips += 1)}`, ...headers },
        body: JSON.stringify(body),
      }),
      store,
      at,
    );
  const reserve = (host, want, extra = {}, options = {}) => post("/reserve", { host, want, name: extra.name ?? `Space ${want}`, key_hash: sha(extra.key ?? `link-key-${host}`), v: 1, ...(extra.body ?? {}) }, options);
  const prove = (host, handle, key = `link-key-${host}`) => proofs.set(host, { handle, key_hash: sha(key) });
  const link = async (host, want, extra = {}) => {
    const held = await reserve(host, want, extra);
    assert.equal(held.status, 201, `reserve ${host}`);
    const { handle } = await held.json();
    prove(host, handle, extra.key);
    const live = await post("/confirm", { handle, host, v: 1 });
    assert.equal(live.status, 200, `confirm ${host}`);
    return handle;
  };
  const rows = () => db.prepare("SELECT handle, host, name, url, key_hash, state, held_until, linked_at, seen_at FROM links ORDER BY handle").all().map((r) => ({ ...r }));
  const seat = (handle, email, state = "accepted") => db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES (?, ?, ?, ?)").run(handle, email, state, NOW);
  const seats = (handle) => db.prepare("SELECT email, state FROM link_seats WHERE handle = ? ORDER BY email").all(handle).map((r) => ({ ...r }));
  const gone = () => db.prepare("SELECT handle, host FROM link_gone ORDER BY handle").all().map((r) => ({ ...r }));
  const sync = (handle, emails, { key = null, host = null, body = {}, ...options } = {}) =>
    post("/seats", { emails, v: 1, ...body }, { ...options, headers: { "x-p99-link": handle, authorization: `Bearer ${key ?? `link-key-${host ?? db.prepare("SELECT host FROM links WHERE handle = ?").get(handle)?.host}`}` } });
  const cron = async (at) => {
    const waiting = [];
    scheduled({ cron: "*/15 * * * *", scheduledTime: Date.parse(at) }, store, { waitUntil: (p) => waiting.push(p) });
    await Promise.all(waiting);
  };
  return { db, store, proofs, calls, post, reserve, prove, link, rows, seat, seats, gone, sync, cron };
}

test("a reservation confirmed by a matching proof lands one live row at the space's own address", async () => {
  const w = world();
  const held = await w.reserve("board.initech.com", "initech", { name: "Initech" });
  assert.equal(held.status, 201);
  const answer = await held.json();
  assert.deepEqual(answer, { handle: "initech", held_until: later(15), v: 1 });
  assert.equal(w.calls.length, 0, "a new address is reserved without any fetch");
  assert.deepEqual(w.rows().map((r) => [r.handle, r.host, r.state, r.linked_at]), [["initech", "board.initech.com", "held", null]]);
  w.prove("board.initech.com", "initech");
  const live = await w.post("/confirm", { handle: "initech", host: "board.initech.com", v: 1 });
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { handle: "initech", url: "https://board.initech.com/_p99/", state: "live", v: 1 });
  assert.deepEqual(w.rows(), [
    { handle: "initech", host: "board.initech.com", name: "Initech", url: "https://board.initech.com/_p99/", key_hash: sha("link-key-board.initech.com"), state: "live", held_until: null, linked_at: NOW, seen_at: NOW },
  ]);
  assert.deepEqual(w.calls, [{ url: `https://board.initech.com${PROOF_PATH}`, method: "GET", redirect: "manual" }]);
  const again = await w.post("/confirm", { handle: "initech", host: "board.initech.com" });
  assert.equal(again.status, 200, "a second confirm of a live link that still proves itself changes nothing");
  assert.equal(w.rows().length, 1);
});

test("a wrong hash, another handle, a 404, a redirect, an oversized answer or no answer lands no live row", async () => {
  const big = () => new Response(JSON.stringify({ handle: "initech", key_hash: sha("link-key-board.initech.com"), pad: "x".repeat(2000) }), { status: 200, headers: { "content-type": "application/json" } });
  const cases = {
    "a wrong hash": { handle: "initech", key_hash: sha("someone else's key") },
    "another handle": { handle: "initrode", key_hash: sha("link-key-board.initech.com") },
    "a 404": null,
    "no answer": undefined,
    "a redirect": () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example.com/_p99/link" } }),
    "an oversized answer": big,
    "a page that is not JSON": () => new Response("<html>", { status: 200 }),
    "a server error": () => new Response("{}", { status: 500 }),
  };
  for (const [name, said] of Object.entries(cases)) {
    const w = world();
    assert.equal((await w.reserve("board.initech.com", "initech")).status, 201, name);
    if (said !== undefined) w.proofs.set("board.initech.com", said);
    const answer = await w.post("/confirm", { handle: "initech", host: "board.initech.com" });
    assert.equal(answer.status, 409, name);
    assert.equal((await answer.json()).code, "not_yet", name);
    assert.equal(w.calls.length, 1, name);
    assert.deepEqual(w.rows().map((r) => r.state), ["held"], name);
  }
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  w.prove("board.initech.com", "initech");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "other.initech.com" })).status, 404, "the reservation belongs to its host");
  assert.equal((await w.post("/confirm", { handle: "initrode", host: "board.initech.com" })).status, 404);
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, { at: later(16) })).status, 404, "a hold lasts 15 minutes");
  assert.equal(w.calls.length, 0, "none of them fetched");
  assert.deepEqual(w.rows().map((r) => r.state), ["held"]);
});

test("a taken handle is granted with a number, and reserved words, own spaces and another host's retired handle are refused", async () => {
  const w = world();
  assert.equal(await w.link("board.initech.com", "initech"), "initech");
  const second = await w.reserve("initech.example.net", "initech", { name: "Initech two" });
  assert.equal(second.status, 201);
  assert.equal((await second.json()).handle, "initech-2", "want-2 when want is live");
  const third = await w.reserve("initech.example.org", "initech", { name: "Initech three" });
  assert.equal((await third.json()).handle, "initech-3", "a held handle is not granted twice");
  for (const want of ["main", "p99", "acme", "abbey", "abbey-road", "acm3", "admin", "id"]) {
    const refused = await w.reserve(`${want}.example.net`, want, { name: `Somebody's ${want} board` });
    assert.equal(refused.status, 409, want);
  }
  for (const want of ["", "Has Space", "-dash", "a".repeat(64), 7]) {
    assert.equal((await w.reserve("fine.example.net", want, { name: "Fine" })).status, 400, String(want));
  }
  w.proofs.set("board.initech.com", null);
  assert.equal((await w.post("/unlink", { handle: "initech" })).status, 200);
  assert.deepEqual(w.gone(), [{ handle: "initech", host: "board.initech.com" }]);
  const stranger = await w.reserve("stranger.example.net", "initech", { name: "Stranger" });
  assert.equal(stranger.status, 409, "a retired handle never goes to another host");
  assert.equal(w.rows().some((r) => r.host === "stranger.example.net"), false);
  assert.ok(RESERVED_HANDLES.includes("main") && RESERVED_HANDLES.includes("p99"));
  for (const handle of ["mcp", "connect"]) assert.equal((await w.reserve(`${handle}.example.net`, handle, { name: "Another" })).status, 409, `${handle} is an address of the shared board`);
});

test("a name that folds onto an own space's name or handle, or onto P99, is refused", async () => {
  const w = world();
  for (const name of ["Acme Co", "ACME-CO", "acme", "Acmé Co", "Аcme Co", "Abbey", "abbey road", "P99", "p 9 9", "", "x".repeat(65), 12]) {
    const refused = await w.reserve("fine.example.net", "fine", { body: { name } });
    assert.ok([400, 409].includes(refused.status), `${name}: ${refused.status}`);
  }
  for (const name of ["Ac\u200bme Co", "Ac\u00adme Co", "Acme\u2060Co", "Acme\u00b7Co", "Acme\u2014Co", "Acme Co\ufe0f", "Acme Co\u{e0020}", "P\u200b99", "\u200b", "\ufe0f", "---", "\u{1f600}"]) {
    const refused = await w.reserve("fine.example.net", "fine", { body: { name } });
    assert.ok([400, 409].includes(refused.status), `${JSON.stringify(name)}: ${refused.status}`);
  }
  assert.equal(w.rows().length, 0);
  assert.equal(fold("Аcme Co"), fold("acme co"), "a Cyrillic letter folds onto its Latin twin");
  const fine = await w.reserve("fine.example.net", "fine", { name: "  \u202eAcme\u200b Fan\u0000 \u00a0Club\u202c  " });
  assert.equal(fine.status, 201);
  assert.equal(w.rows()[0].name, "Acme Fan Club");
});

test("a bad address, a bad key hash, the 201st link and the 6th reserve from one address are refused before any fetch", async () => {
  const w = world();
  const bad = [
    "http://board.initech.com",
    "ftp://board.initech.com",
    "203.0.113.7",
    "https://203.0.113.7",
    "[2001:db8::1]",
    "board.initech.com:8443",
    "https://board.initech.com:8443",
    "https://board.initech.com/elsewhere",
    "user@board.initech.com",
    "localhost",
    "board.local",
    "board.internal",
    "initech",
    "",
    DOOR,
    `https://${DOOR}/`,
    "profiles.example.org",
    7,
  ];
  for (const host of bad) {
    const refused = await w.reserve(host, "initech", {}, { host: host === "profiles.example.org" ? host : DOOR });
    assert.equal(refused.status, 400, String(host));
  }
  assert.equal((await w.reserve("acme.example.com", "initech")).status, 409, "an own space's address is never self-linked");
  for (const key_hash of ["", "abc", sha("k").toUpperCase(), sha("k").slice(1), `${sha("k")}0`, 5, null]) {
    assert.equal((await w.reserve("board.initech.com", "initech", { body: { key_hash } })).status, 400, String(key_hash));
  }
  assert.equal((await w.reserve("board.initech.com", "initech", { body: { v: 2 } })).status, 400, "another body version is refused");
  assert.equal(w.rows().length, 0);

  for (let n = 1; n <= CAPS.reservesPerIpDay; n++) {
    assert.equal((await w.reserve(`s${n}.example.net`, `s${n}`, {}, { ip: "203.0.113.50" })).status, 201, `reserve ${n}`);
    w.prove(`s${n}.example.net`, `s${n}`);
    assert.equal((await w.post("/confirm", { handle: `s${n}`, host: `s${n}.example.net`, v: 1 }, { ip: "203.0.113.50" })).status, 200, `confirm ${n}`);
    w.calls.length = 0;
  }
  assert.equal((await w.reserve("s6.example.net", "s6", {}, { ip: "203.0.113.50" })).status, 429, "the 6th reserve of a day from one address");
  assert.equal((await w.reserve("s6.example.net", "s6", {}, { ip: "203.0.113.51" })).status, 201, "another address is not held back");
  assert.equal((await w.reserve("s7.example.net", "s7", {}, { ip: "203.0.113.50", at: later(24 * 60) })).status, 201, "the next day it may again");

  const full = world();
  const insert = full.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, 'live', ?, ?)");
  for (let n = 1; n <= CAPS.links; n++) insert.run(`full${n}`, `full${n}.example.net`, `Full ${n}`, `https://full${n}.example.net/_p99/`, sha(`k${n}`), NOW, NOW);
  const over = await full.reserve("board.initech.com", "initech");
  assert.equal(over.status, 429, "the 201st link");
  assert.equal(full.rows().length, CAPS.links);
  assert.equal(CAPS.links, 200);
  assert.equal(CAPS.reservesPerIpDay, 5);
  assert.equal(w.calls.length + full.calls.length, 0, "nothing was fetched");
});

test("a second caller reserving an address whose live link still proves itself gets 409 and changes nothing", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  w.seat("initech", "ada@example.com");
  w.seat("initech", "grace@example.com", "pending");
  const before = w.rows();
  const calls = w.calls.length;
  const taken = await w.reserve("board.initech.com", "mine", { key: "an attacker's key", name: "Mine" });
  assert.equal(taken.status, 409);
  assert.equal((await taken.json()).code, "already_linked");
  assert.equal(w.calls.length, calls + 1, "the store asked the space itself");
  assert.deepEqual(w.rows(), before);
  assert.deepEqual(w.seats("initech"), [{ email: "ada@example.com", state: "accepted" }, { email: "grace@example.com", state: "pending" }]);
  w.proofs.delete("board.initech.com");
  const silent = await w.reserve("board.initech.com", "mine", { key: "an attacker's key", name: "Mine" });
  assert.equal(silent.status, 409, "a space that is only out of reach keeps its link");
  assert.deepEqual(w.rows(), before);
  assert.equal(w.seats("initech").length, 2);
});

test("an address whose old link no longer proves itself relinks under its handle with no seats", async () => {
  for (const dead of [null, { handle: "initech", key_hash: sha("a new worker's key") }]) {
    const w = world();
    await w.link("board.initech.com", "initech");
    w.seat("initech", "ada@example.com");
    w.proofs.set("board.initech.com", dead);
    const held = await w.reserve("board.initech.com", "other-name", { key: "a new worker's key", name: "Initech again" });
    assert.equal(held.status, 201);
    assert.equal((await held.json()).handle, "initech", "the address keeps its handle");
    assert.deepEqual(w.seats("initech"), [], "the old link's seats are dropped");
    w.prove("board.initech.com", "initech", "a new worker's key");
    assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" })).status, 200);
    assert.deepEqual(w.rows().map((r) => [r.handle, r.host, r.state, r.key_hash, r.name]), [["initech", "board.initech.com", "live", sha("a new worker's key"), "Initech again"]]);
    assert.deepEqual(w.seats("initech"), []);
    assert.deepEqual(w.gone(), [], "a handle back in use is no longer retired");
  }
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech", { key: "first" })).status, 201);
  const again = await w.reserve("board.initech.com", "initech", { key: "second" }, { at: later(16) });
  assert.equal(again.status, 201, "an unconfirmed reservation that ran out is replaced by the next one");
  assert.deepEqual(w.rows().map((r) => [r.handle, r.key_hash, r.state]), [["initech", sha("second"), "held"]]);
  assert.equal(w.calls.length, 0);
});

test("a stranger who knows a host cannot displace its held reservation, extend it or reset it, and the owner's own key replaces it", async () => {
  const w = world();
  const owner = { ip: "203.0.113.10" };
  const stranger = { ip: "203.0.113.66" };
  assert.equal((await w.reserve("board.initech.com", "initech", { key: "owner", name: "Initech" }, owner)).status, 201);
  const before = w.rows();
  assert.equal(before[0].held_until, later(15));
  for (const at of [later(1), later(7), later(14)]) {
    const taken = await w.reserve("board.initech.com", "mine", { key: "stranger", name: "Mine" }, { ...stranger, at });
    assert.equal(taken.status, 409, at);
    const said = await taken.json();
    assert.equal(said.code, "being_linked");
    assert.equal(said.wait, Math.ceil((Date.parse(later(15)) - Date.parse(at)) / 1000), "the answer says how long the hold still lasts");
    assert.match(said.error, /^this address is being linked right now; try again in (a minute|\d+ minutes)$/);
    assert.deepEqual(w.rows(), before, "the held reservation is unchanged: same handle, same key, same end");
  }
  const mine = await w.reserve("board.initech.com", "initech", { key: "owner", name: "Initech" }, { ...owner, at: later(5) });
  assert.equal(mine.status, 201, "the caller with the key hash that reserved it replaces it");
  assert.deepEqual(await mine.json(), { handle: "initech", held_until: later(20), v: 1 });
  w.prove("board.initech.com", "initech", "owner");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com", v: 1 }, { ...owner, at: later(6) })).status, 200, "the owner confirms the reservation the stranger tried to take");
  assert.deepEqual(w.rows().map((r) => [r.handle, r.key_hash, r.state]), [["initech", sha("owner"), "live"]]);
  assert.equal(w.calls.length, 1, "only the owner's confirm read the space");
});

test("a caller whose reservations are never confirmed waits longer each time, whatever host it names, and holds no host for good", async () => {
  const w = world();
  const stranger = { ip: "203.0.113.66" };
  const at = (minutes) => ({ ...stranger, at: later(minutes) });
  assert.equal((await w.reserve("board.initech.com", "mine", { key: "s1" }, at(0))).status, 201, "the first is free");
  assert.equal((await w.reserve("board.initech.com", "mine", { key: "s2" }, at(16))).status, 201, "the second too, once the first ran out");
  assert.equal((await w.reserve("board.initech.com", "mine", { key: "s3" }, at(32))).status, 201, "the third comes when its 15-minute wait is over");
  const fourth = await w.reserve("board.initech.com", "mine", { key: "s4" }, at(48));
  assert.equal(fourth.status, 429, "the fourth waits 30 minutes after the third, past the end of the third's hold");
  const said = await fourth.json();
  assert.equal(said.code, "unfinished");
  assert.equal(said.wait, 14 * 60);
  assert.equal(said.error, "links started from this address were never finished; try again in 14 minutes");
  assert.equal((await w.reserve("other.initech.com", "other", { key: "s4" }, at(48))).status, 429, "the wait is the caller's, on every host");
  assert.deepEqual(w.rows(), [], "the host is held by no one while the stranger waits");
  const owner = await w.reserve("board.initech.com", "initech", { key: "owner" }, { ip: "203.0.113.10", at: later(48) });
  assert.equal(owner.status, 201, "the owner reserves it from an address no one held back");
  w.prove("board.initech.com", "initech", "owner");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com", v: 1 }, { ip: "203.0.113.10", at: later(49) })).status, 200);

  const lone = world();
  const waits = [];
  let minute = 0;
  let host = 0;
  for (const day of [0, 1, 2]) {
    minute = Math.max(minute, day * 24 * 60);
    for (let tries = 0; tries < CAPS.reservesPerIpDay; tries++) {
      const answer = await lone.reserve(`h${host}.example.net`, `h${host}`, {}, at(minute));
      if (answer.status === 201) {
        host += 1;
        continue;
      }
      const told = await answer.json();
      assert.equal(told.code, "unfinished");
      waits.push(told.wait / 60);
      minute += told.wait / 60;
    }
  }
  assert.deepEqual(waits, [15, 30, 60, 120, 480, 960], "each unconfirmed reservation doubles the caller's wait; the 240 minutes ran out overnight");
  assert.equal(CAPS.holdMs, 15 * 60 * 1000);
});

test("a confirmed reservation takes one off its caller's count, so an owner who finishes links the next space at once", async () => {
  const w = world();
  const owner = { ip: "203.0.113.10" };
  for (let n = 1; n <= 4; n++) {
    assert.equal((await w.reserve(`s${n}.example.net`, `s${n}`, {}, owner)).status, 201, `reserve ${n}`);
    w.prove(`s${n}.example.net`, `s${n}`);
    assert.equal((await w.post("/confirm", { handle: `s${n}`, host: `s${n}.example.net`, v: 1 }, owner)).status, 200, `confirm ${n}`);
  }
  assert.equal(w.rows().filter((r) => r.state === "live").length, 4);
});

test("unlink needs a proof that is gone, retires the handle to its address, and only that address takes it back", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  w.seat("initech", "ada@example.com");
  const still = await w.post("/unlink", { handle: "initech", v: 1 });
  assert.equal(still.status, 409, "refused while the proof still matches");
  assert.equal((await still.json()).code, "still_linked");
  w.proofs.delete("board.initech.com");
  assert.equal((await w.post("/unlink", { handle: "initech" })).status, 503, "a space out of reach is not unlinked by a stranger");
  assert.equal(w.rows().length, 1);
  assert.equal(w.seats("initech").length, 1);
  w.proofs.set("board.initech.com", null);
  const done = await w.post("/unlink", { handle: "initech" });
  assert.equal(done.status, 200);
  assert.deepEqual(await done.json(), { unlinked: true, handle: "initech", v: 1 });
  assert.deepEqual(w.rows(), []);
  assert.deepEqual(w.seats("initech"), []);
  assert.deepEqual(w.gone(), [{ handle: "initech", host: "board.initech.com" }]);
  assert.equal((await w.post("/unlink", { handle: "initech" })).status, 404, "nothing is left to unlink");
  assert.equal((await w.reserve("thief.example.net", "initech", { name: "Thief" })).status, 409, "another address may not take it");
  assert.equal(await w.link("board.initech.com", "initech"), "initech", "the same address takes it back");
  assert.deepEqual(w.gone(), []);

  const other = world();
  await other.link("board.initech.com", "initech");
  other.proofs.set("board.initech.com", { handle: "initech", key_hash: sha("another key") });
  assert.equal((await other.post("/unlink", { handle: "initech" })).status, 200, "a space that states another key is unlinked");
  assert.equal((await other.reserve("pending.example.net", "pending")).status, 201);
  assert.equal((await other.post("/unlink", { handle: "pending" })).status, 404, "a reservation is nobody's to unlink");
  assert.equal(other.rows().length, 1);
});

test("the space that holds the profile store unlinks any handle with its own key, and no other space does", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  const calls = w.calls.length;
  const as = (slug, key) => ({ headers: { "x-p99-space": slug, authorization: `Bearer ${key}` } });
  assert.equal((await w.post("/unlink", { handle: "initech" }, as("abbey", "key-abbey"))).status, 403);
  assert.equal((await w.post("/unlink", { handle: "initech" }, as("acme", "key-abbey"))).status, 401);
  assert.equal((await w.post("/unlink", { handle: "initech" }, { headers: { authorization: "Bearer key-acme" } })).status, 401);
  assert.equal((await w.post("/unlink", { handle: "initech" }, as("initech", "link-key-board.initech.com"))).status, 401, "a self-linked key is no store key");
  assert.equal(w.rows().length, 1);
  assert.equal((await w.post("/unlink", { handle: "initech" }, as("acme", "key-acme"))).status, 200);
  assert.equal(w.calls.length, calls, "the holder's word needs no proof");
  assert.deepEqual(w.rows(), []);
  assert.deepEqual(w.gone(), [{ handle: "initech", host: "board.initech.com" }]);
});

test("a self-linked key and handle answer 401 on every profile-store route", async () => {
  const w = world();
  const handleName = await w.link("board.initech.com", "initech");
  const key = "link-key-board.initech.com";
  const routes = Object.keys(ROUTES);
  assert.ok(routes.length >= 13);
  const before = w.calls.length;
  for (const route of routes) {
    const [method, path] = route.split(" ");
    for (const prefix of ["", STORE_PATH]) {
      for (const headers of [
        { "x-p99-space": handleName, authorization: `Bearer ${key}` },
        { "x-p99-link": handleName, authorization: `Bearer ${key}` },
        { "x-p99-space": "acme", "x-p99-link": handleName, authorization: `Bearer ${key}` },
      ]) {
        const answer = await handle(
          new Request(`https://profiles.example.org${prefix}${path}`, {
            method,
            headers: { "content-type": "application/json", "x-p99-email": "ada@example.com", ...headers },
            body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify({ email: "ada@example.com", emails: ["ada@example.com"], date: "2026-12-01" }),
          }),
          w.store,
          NOW,
        );
        assert.equal(answer.status, 401, `${route} at ${prefix || "/"}`);
      }
    }
  }
  assert.equal(w.calls.length, before);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 0);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM seats").get().n, 0);
});

test("linkOf knows a live link by its handle and key, and nothing else", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  assert.equal((await w.reserve("held.example.net", "held", { key: "held-key" })).status, 201);
  const as = (handleName, key) => new Request("https://door.example.org/id/link/seats", { method: "POST", headers: { ...(handleName ? { "x-p99-link": handleName } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) } });
  const row = await linkOf(as("initech", "link-key-board.initech.com"), w.store);
  assert.equal(row.handle, "initech");
  assert.equal(row.host, "board.initech.com");
  assert.equal(row.url, "https://board.initech.com/_p99/");
  for (const [handleName, key] of [["initech", "wrong"], ["initech", ""], ["", "link-key-board.initech.com"], ["nobody", "link-key-board.initech.com"], ["held", "held-key"], ["acme", "key-acme"]]) {
    await assert.rejects(linkOf(as(handleName, key), w.store), (error) => error.status === 401, `${handleName} ${key}`);
  }
});

test("the link routes answer on the shared sign-in's own host, and only as POST", async () => {
  const w = world();
  const call = (method, path, body) => serve(new Request(`https://${DOOR}${path}`, { method, headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.200" }, body: body ? JSON.stringify(body) : undefined }), w.store, NOW);
  const held = await call("POST", "/id/link/reserve", { host: "board.initech.com", want: "initech", name: "Initech", key_hash: sha("k") });
  assert.equal(held.status, 201);
  assert.equal(held.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await call("GET", "/id/link/reserve")).status, 404);
  assert.equal((await call("POST", "/id/link/nothing", {})).status, 404);
  assert.equal((await call("POST", "/id/link/reserve", null)).status, 400);
  const more = await handle(new Request(`https://${DOOR}/id/link/confirm`, { method: "POST", body: "x".repeat(5000) }), w.store, NOW);
  assert.equal(more.status, 413);
});

test("a confirm that finds its reservation already taken live leaves that link's seats and changes nothing", async () => {
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  w.proofs.set("board.initech.com", () => {
    w.db.prepare("UPDATE links SET state = 'live', held_until = NULL, linked_at = ?, seen_at = ? WHERE handle = 'initech'").run(NOW, NOW);
    w.seat("initech", "ada@example.com");
    return Response.json({ handle: "initech", key_hash: sha("link-key-board.initech.com") });
  });
  const late = await w.post("/confirm", { handle: "initech", host: "board.initech.com" });
  assert.equal(late.status, 404);
  assert.deepEqual(w.seats("initech"), [{ email: "ada@example.com", state: "accepted" }]);
  assert.deepEqual(w.rows().map((r) => [r.handle, r.state]), [["initech", "live"]]);
});

test("a caller whose tries fail six times in an hour is refused with no fetch, and another caller's correct proof still passes", async () => {
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  const stranger = { ip: "203.0.113.7" };
  for (let n = 1; n <= CAPS.proofFailsPerIpHour; n++) {
    const early = await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, stranger);
    assert.equal(early.status, 409, `try ${n}`);
    assert.equal((await early.json()).code, "not_yet");
  }
  assert.equal(w.calls.length, CAPS.proofFailsPerIpHour);
  const shut = await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, stranger);
  assert.equal(shut.status, 429);
  assert.deepEqual(await shut.json(), { error: CALLER_RULE });
  assert.equal(w.calls.length, CAPS.proofFailsPerIpHour, "a refused caller costs the space no fetch");
  w.prove("board.initech.com", "initech");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, stranger)).status, 429, "the caller stays refused for the hour");
  const owner = await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, { ip: "198.51.100.200", at: later(1) });
  assert.equal(owner.status, 200, "the owner's own correct proof passes");
  assert.equal(w.rows()[0].state, "live");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, { ...stranger, at: later(61) })).status, 200, "the next hour starts a caller again");
});

test("strangers who use up a host's readings never shut out a correct proof: the host is then read once every ten seconds for everyone", async () => {
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  const confirm = (options) => w.post("/confirm", { handle: "initech", host: "board.initech.com" }, options);
  const limits = () => w.db.prepare("SELECT count(*) AS rows, sum(n) AS n FROM door_limits").get();
  for (let n = 1; n <= CAPS.proofReadsPerHostHour * 3; n++) {
    const early = await confirm({ ip: `203.0.113.${n}` });
    assert.equal(early.status, 409, `stranger ${n}`);
    const said = await early.json();
    assert.equal(said.code, "not_yet");
    assert.equal(said.wait, n > CAPS.proofReadsPerHostHour ? CAPS.proofPaceMs / 1000 : undefined, `stranger ${n}`);
  }
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour, "past its readings of the hour the host is read once in a ten-second window");
  w.prove("board.initech.com", "initech");
  const owner = { ip: "198.51.100.200" };
  const before = { ...limits() };
  for (let n = 1; n <= CAPS.proofFailsPerIpHour * 2; n++) {
    const soon = await confirm(owner);
    assert.equal(soon.status, 409, "inside the window the last reading answers");
    assert.deepEqual(await soon.json(), { error: "the space doesn't prove its link yet; try again in a moment", code: "not_yet", wait: CAPS.proofPaceMs / 1000 });
  }
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour);
  assert.deepEqual({ ...limits() }, before, "an answer from the last reading is counted against no one and writes nothing");
  const half = new Date(Date.parse(NOW) + CAPS.proofPaceMs / 2 + 1).toISOString();
  assert.equal((await (await confirm({ ...owner, at: half })).json()).wait, CAPS.proofPaceMs / 2000, "the answer says how long the reading stands");
  const at = new Date(Date.parse(NOW) + CAPS.proofPaceMs).toISOString();
  const passed = await confirm({ ...owner, at });
  assert.equal(passed.status, 200, "the next window reads the space again and the correct proof passes, however often it was refused before");
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour + 1);
  assert.equal(w.rows()[0].state, "live");
  const others = await Promise.all([1, 2, 3].map((n) => confirm({ ip: `198.51.100.${210 + n}`, at })));
  assert.deepEqual(others.map((r) => r.status), [200, 200, 200], "a reading that proves the link answers everyone in its window");
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour + 1);
});

test("a caller who keeps confirming a linked space costs it six readings an hour, then one every ten seconds, and is never told more than the truth", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  const bot = { ip: "203.0.113.7" };
  const confirm = (at) => w.post("/confirm", { handle: "initech", host: "board.initech.com" }, { ...bot, at });
  for (let n = 1; n <= 40; n++) assert.equal((await confirm(NOW)).status, 200, `try ${n}`);
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour, "a reading that proves is counted for the host as well");
  for (let window = 1; window <= 3; window++) {
    const at = new Date(Date.parse(NOW) + window * CAPS.proofPaceMs).toISOString();
    for (let n = 1; n <= 20; n++) assert.equal((await confirm(at)).status, 200);
    assert.equal(w.calls.length, CAPS.proofReadsPerHostHour + window);
  }
  w.proofs.set("board.initech.com", null);
  const at = new Date(Date.parse(NOW) + 3 * CAPS.proofPaceMs + 1000).toISOString();
  const stale = await w.post("/unlink", { handle: "initech", v: 1 }, { ip: "198.51.100.200", at });
  assert.equal(stale.status, 409, "the reading of this window still stands");
  assert.deepEqual(await stale.json(), { error: "the space still proves its link; remove its link key first", code: "still_linked", wait: CAPS.proofPaceMs / 1000 - 1 });
  assert.deepEqual(w.rows().map((r) => r.state), ["live"]);
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, { ...bot, at: later(60) })).status, 409, "the next hour reads at once");
});

test("strangers who keep asking to unlink a linked space never shut out its owner's own unlink", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  w.seat("initech", "ada@example.com");
  const unlink = (options) => w.post("/unlink", { handle: "initech", v: 1 }, options);
  const stranger = { ip: "203.0.113.7" };
  for (let n = 1; n <= CAPS.proofFailsPerIpHour * 2; n++) {
    const still = await unlink(stranger);
    assert.equal(still.status, 409, `try ${n}`);
    assert.equal((await still.json()).code, "still_linked");
  }
  for (let n = 1; n <= CAPS.proofReadsPerHostHour; n++) assert.equal((await unlink({ ip: `203.0.113.${100 + n}` })).status, 409);
  assert.equal(w.calls.length, CAPS.proofReadsPerHostHour, "the link's own reading and five more, then the last one answers");
  assert.deepEqual(w.rows().map((r) => r.state), ["live"], "no stranger unlinked it");
  assert.equal(w.seats("initech").length, 1);
  w.proofs.set("board.initech.com", null);
  const owner = { ip: "198.51.100.200" };
  for (let n = 1; n <= CAPS.proofFailsPerIpHour * 2; n++) {
    const soon = await unlink(owner);
    assert.equal(soon.status, 409, "inside the window the last reading answers");
    assert.equal((await soon.json()).wait, CAPS.proofPaceMs / 1000);
  }
  const at = new Date(Date.parse(NOW) + CAPS.proofPaceMs).toISOString();
  const done = await unlink({ ...owner, at });
  assert.equal(done.status, 200, "the owner removed the link key, and the unlink passes in the next window");
  assert.deepEqual(w.rows(), []);
  assert.deepEqual(w.gone(), [{ handle: "initech", host: "board.initech.com" }]);
});

test("a space that does not answer is asked again only in the next window, and the caller is told to wait for it", async () => {
  const w = world();
  await w.link("board.initech.com", "initech");
  w.proofs.delete("board.initech.com");
  const unlink = (options) => w.post("/unlink", { handle: "initech", v: 1 }, options);
  for (let n = 1; n < CAPS.proofReadsPerHostHour; n++) {
    const quiet = await unlink({ ip: `203.0.113.${n}` });
    assert.equal(quiet.status, 503);
    assert.deepEqual(await quiet.json(), { error: "the space doesn't answer; its listing lapses by itself", code: "not_yet" });
  }
  w.proofs.set("board.initech.com", null);
  const kept = await unlink({ ip: "198.51.100.200" });
  assert.equal(kept.status, 503);
  assert.equal((await kept.json()).wait, CAPS.proofPaceMs / 1000);
  assert.equal((await unlink({ ip: "198.51.100.200", at: new Date(Date.parse(NOW) + CAPS.proofPaceMs).toISOString() })).status, 200);
});

test("a caller's failed tries on one space count against that caller on every space, and a host's against that host alone", async () => {
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  assert.equal((await w.reserve("board.globex.com", "globex")).status, 201);
  const stranger = { ip: "203.0.113.7" };
  for (let n = 1; n <= CAPS.proofFailsPerIpHour; n++) assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" }, stranger)).status, 409);
  assert.equal((await w.post("/confirm", { handle: "globex", host: "board.globex.com" }, stranger)).status, 429);
  w.prove("board.globex.com", "globex");
  const calls = w.calls.length;
  assert.equal((await w.post("/confirm", { handle: "globex", host: "board.globex.com" })).status, 200, "another space's host is read at once");
  assert.equal(w.calls.length, calls + 1);
  assert.equal((await w.post("/confirm", { handle: "nobody", host: "board.initech.com" }, { ip: "203.0.113.9" })).status, 404, "a try for no reservation reads nothing and counts for no one");
  const rows = w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n;
  assert.equal((await w.post("/confirm", { handle: "nobody", host: "board.initech.com" }, { ip: "203.0.113.9" })).status, 404);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n, rows);
});

test("a space's member list lands as pending seats, and a later list drops who left and keeps what a person answered", async () => {
  const w = world();
  const handle = await w.link("board.initech.com", "initech", { name: "Initech" });
  const first = await w.sync(handle, ["ada@example.com", " Grace@Example.com ", "linus@example.com", "ada@example.com"], { body: { name: "Initech", version: "5.1.0" }, at: later(5) });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { seats: 3, name: "Initech", accepted: [], v: 1 });
  assert.deepEqual(w.seats(handle), [
    { email: "ada@example.com", state: "pending" },
    { email: "grace@example.com", state: "pending" },
    { email: "linus@example.com", state: "pending" },
  ]);
  assert.deepEqual({ ...w.db.prepare("SELECT version, seen_at FROM links WHERE handle = ?").get(handle) }, { version: "5.1.0", seen_at: later(5) });
  w.db.prepare("UPDATE link_seats SET state = 'accepted' WHERE handle = ? AND email = 'ada@example.com'").run(handle);
  w.db.prepare("UPDATE link_seats SET state = 'declined' WHERE handle = ? AND email = 'grace@example.com'").run(handle);
  const second = await w.sync(handle, ["ada@example.com", "grace@example.com", "tim@example.com"], { body: { name: "  Initech\u200b  Boards ", version: "5.1.1" }, at: later(70) });
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { seats: 3, name: "Initech Boards", accepted: ["ada@example.com"], v: 1 }, "the space is told which of the e-mails it sent accepted, and not who declined");
  assert.deepEqual(w.seats(handle), [
    { email: "ada@example.com", state: "accepted" },
    { email: "grace@example.com", state: "declined" },
    { email: "tim@example.com", state: "pending" },
  ]);
  assert.deepEqual({ ...w.db.prepare("SELECT name, version, seen_at FROM links WHERE handle = ?").get(handle) }, { name: "Initech Boards", version: "5.1.1", seen_at: later(70) });
  const close = await w.sync(handle, ["ada@example.com"], { body: { name: "Acme Co" }, at: later(80) });
  assert.equal(close.status, 200);
  assert.deepEqual(await close.json(), { seats: 1, name: "Initech Boards", accepted: ["ada@example.com"], v: 1 }, "a name too close to an own space's is not taken, and the list still lands");
  assert.deepEqual(
    w.seats(handle),
    [
      { email: "ada@example.com", state: "accepted" },
      { email: "grace@example.com", state: "declined" },
    ],
    "a person who declined stays declined when the space takes them off its list",
  );
  assert.deepEqual({ ...w.db.prepare("SELECT name, version FROM links WHERE handle = ?").get(handle) }, { name: "Initech Boards", version: "5.1.1" });
  const other = await w.link("x.example.net", "initrode");
  assert.equal((await w.sync(other, ["ada@example.com"])).status, 200);
  assert.deepEqual(w.seats(other), [{ email: "ada@example.com", state: "pending" }], "a seat in one space says nothing in another");
  assert.equal((await w.sync(handle, [], { at: later(90) })).status, 200);
  assert.deepEqual(w.seats(handle), [{ email: "grace@example.com", state: "declined" }]);
  assert.equal((await w.sync(handle, ["grace@example.com", "ada@example.com"], { at: later(95) })).status, 200);
  assert.deepEqual(
    w.seats(handle),
    [
      { email: "ada@example.com", state: "pending" },
      { email: "grace@example.com", state: "declined" },
    ],
    "taking a person off the list and putting them back does not invite them again once they declined",
  );
  assert.equal(w.seats(other).length, 1);
  assert.equal(w.calls.length, 2, "only the two confirms fetched anything");
});

test("more than 200 e-mails answer 413 and change nothing, and an answer names only the accepted e-mails the space itself sent", async () => {
  const w = world();
  const handle = await w.link("board.initech.com", "initech", { name: "Initech" });
  assert.equal((await w.sync(handle, ["ada@example.com", "grace@example.com"], { body: { version: "5.1.0" }, at: later(1) })).status, 200);
  w.db.prepare("UPDATE link_seats SET state = 'accepted' WHERE email = 'ada@example.com'").run();
  const before = { seats: w.seats(handle), rows: w.rows() };
  const many = Array.from({ length: CAPS.seats + 1 }, (_, i) => `person${i}@example.com`);
  const refused = await w.sync(handle, many, { body: { name: "Renamed", version: "9.9.9" }, at: later(2) });
  assert.equal(refused.status, 413);
  const text = await refused.text();
  assert.deepEqual(JSON.parse(text), { error: SEATS_RULE });
  const full = await w.sync(handle, many.slice(1), { at: later(3) });
  assert.equal(full.status, 200);
  const fullText = await full.text();
  assert.deepEqual(JSON.parse(fullText), { seats: CAPS.seats, name: "Initech", accepted: [], v: 1 }, "ada accepted, but this list did not send her, so she is not named");
  assert.equal(w.seats(handle).length, CAPS.seats);
  const back = await w.sync(handle, ["ada@example.com", "grace@example.com"], { at: later(4) });
  const backText = await back.text();
  assert.deepEqual(JSON.parse(backText), { seats: 2, name: "Initech", accepted: [], v: 1 }, "a seat sent again after it left the list is pending again");
  const bad = [
    [{ emails: "ada@example.com" }, 400],
    [{ emails: ["ada@example.com", "not an address"] }, 400],
    [{ emails: ["ada@example.com", 7] }, 400],
    [{ emails: ["ada@example.com"], name: "" }, 400],
    [{ emails: ["ada@example.com"], version: "5 1" }, 400],
    [{ emails: ["ada@example.com"], version: 5 }, 400],
    [{ emails: ["ada@example.com"], v: 2 }, 400],
    [{ emails: ["ada@example.com"], pad: "x".repeat(70000) }, 413],
  ];
  const texts = [text, fullText, backText];
  w.db.prepare("DELETE FROM link_seats").run();
  for (const [email, state] of [["ada@example.com", "accepted"], ["grace@example.com", "pending"]]) w.seat(handle, email, state);
  const held = { seats: w.seats(handle), rows: w.rows().map((r) => ({ ...r, seen_at: null })) };
  for (const [body, status] of bad) {
    const answer = await w.sync(handle, body.emails, { body, at: later(5) });
    assert.equal(answer.status, status, JSON.stringify(body).slice(0, 80));
    texts.push(await answer.text());
    assert.deepEqual(w.seats(handle), held.seats);
    assert.deepEqual(w.rows().map((r) => ({ ...r, seen_at: null })), held.rows);
  }
  for (const said of texts) assert.doesNotMatch(said, /@|example\.com|ada|grace|person|pending|declined/);
  assert.deepEqual(before.rows.map((r) => r.name), ["Initech"]);
  assert.equal(before.seats.length, 2);
});

test("a wrong key, an unknown handle, another space's key and a link not yet confirmed answer 401", async () => {
  const w = world();
  const handle = await w.link("board.initech.com", "initech");
  const other = await w.link("x.example.net", "initrode");
  assert.equal((await w.reserve("held.example.net", "heldspace")).status, 201);
  w.seat(handle, "ada@example.com");
  const before = { seats: w.seats(handle), rows: w.rows(), limits: w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n };
  const tries = [
    ["a wrong key", { "x-p99-link": handle, authorization: "Bearer not-the-key" }],
    ["the key's hash", { "x-p99-link": handle, authorization: `Bearer ${sha("link-key-board.initech.com")}` }],
    ["no key", { "x-p99-link": handle }],
    ["no handle", { authorization: "Bearer link-key-board.initech.com" }],
    ["an unknown handle", { "x-p99-link": "nobody", authorization: "Bearer link-key-board.initech.com" }],
    ["another space's key", { "x-p99-link": handle, authorization: "Bearer link-key-x.example.net" }],
    ["another space's handle", { "x-p99-link": other, authorization: "Bearer link-key-board.initech.com" }],
    ["a held link", { "x-p99-link": "heldspace", authorization: "Bearer link-key-held.example.net" }],
    ["an own space's key", { "x-p99-space": "acme", "x-p99-link": "acme", authorization: "Bearer key-acme" }],
    ["an own space's key on a link", { "x-p99-space": "acme", "x-p99-link": handle, authorization: "Bearer key-acme" }],
  ];
  for (const [name, headers] of tries) {
    const answer = await w.post("/seats", { emails: ["mallory@example.com"], name: "Mallory", v: 1 }, { headers });
    assert.equal(answer.status, 401, name);
    assert.deepEqual(await answer.json(), { error: "unknown space or key" }, name);
  }
  assert.deepEqual(w.seats(handle), before.seats);
  assert.deepEqual(w.seats("heldspace"), []);
  assert.deepEqual(w.rows(), before.rows);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n, before.limits, "a refused caller counts against no space");
  for (const method of ["GET", "PUT", "DELETE"]) {
    const answer = await handle_(w, method, "/seats", { "x-p99-link": handle, authorization: "Bearer link-key-board.initech.com" });
    assert.equal(answer.status, 404, method);
  }
});

function handle_(w, method, path, headers) {
  return handle(new Request(`https://${DOOR}${LINK_PATH}${path}`, { method, headers }), w.store, NOW);
}

function storeRead(w, at) {
  return handle(
    new Request(`https://${DOOR}${STORE_PATH}/read`, { method: "POST", headers: { "content-type": "application/json", "x-p99-space": "acme", authorization: "Bearer key-acme" }, body: JSON.stringify({ emails: [] }) }),
    w.store,
    at,
  );
}

test("a self-linked space is answered 500 times a day and then 429, and an own space's calls are never counted", async () => {
  const w = world();
  const handle = await w.link("board.initech.com", "initech");
  const other = await w.link("x.example.net", "initrode");
  const midnight = "2026-12-23T00:00:00.000Z";
  const at = (ms) => new Date(Date.parse(midnight) + ms).toISOString();
  for (let n = 1; n <= CAPS.callsPerSpaceDay; n++) {
    const answer = n % 100 === 0 ? await w.sync(handle, ["ada@example.com"], { at: at(n * 1000) }) : await w.sync(handle, "bad", { at: at(n * 1000) });
    assert.equal(answer.status, n % 100 === 0 ? 200 : 400, `call ${n}`);
  }
  const late = at(23 * 3600000);
  const over = await w.sync(handle, ["ada@example.com", "grace@example.com"], { at: late });
  assert.equal(over.status, 429);
  assert.deepEqual(await over.json(), { error: CALLS_RULE });
  assert.deepEqual(w.seats(handle), [{ email: "ada@example.com", state: "pending" }], "a refused call changes nothing");
  assert.equal(w.db.prepare("SELECT seen_at FROM links WHERE handle = ?").get(handle).seen_at, at(CAPS.callsPerSpaceDay * 1000));
  assert.equal((await w.sync(other, ["ada@example.com"], { at: late })).status, 200, "each space has its own count");
  const limits = w.db.prepare("SELECT count(*) AS n, sum(n) AS calls FROM door_limits").get();
  for (let n = 0; n < 5; n++) {
    const own = await storeRead(w, late);
    assert.equal(own.status, 200);
  }
  assert.deepEqual({ ...w.db.prepare("SELECT count(*) AS n, sum(n) AS calls FROM door_limits").get() }, { ...limits }, "an own space's call writes no count");
  assert.equal((await w.sync(handle, ["ada@example.com"], { key: "wrong", at: late })).status, 401, "a wrong key is refused before it is counted");
  const next = await w.sync(handle, ["ada@example.com", "grace@example.com"], { at: at(24 * 3600000 + 1000) });
  assert.equal(next.status, 200, "the count starts again the next day");
  assert.equal(w.seats(handle).length, 2);
});

test("the store's cron removes a link silent for 31 days with its seats and retires its handle, and drops a hold that ran out", async () => {
  const w = world();
  const quiet = await w.link("board.initech.com", "initech");
  const fresh = await w.link("x.example.net", "initrode");
  const never = await w.link("never.example.net", "neverland");
  const days = (n) => new Date(Date.parse(NOW) + n * 86400000).toISOString();
  w.seat(quiet, "ada@example.com");
  w.seat(quiet, "grace@example.com", "pending");
  w.seat(fresh, "ada@example.com");
  w.db.prepare("UPDATE links SET seen_at = NULL WHERE handle = ?").run(never);
  assert.equal((await w.sync(fresh, ["ada@example.com"], { at: days(29) })).status, 200);
  assert.equal((await w.reserve("held.example.net", "heldspace", {}, { at: days(29) })).status, 201);
  await w.cron(new Date(Date.parse(days(29)) + 10 * 60000).toISOString());
  assert.deepEqual(w.rows().map((r) => r.handle), ["heldspace", "initech", "initrode", "neverland"], "29 days of silence and a running hold stay");
  assert.deepEqual(w.gone(), []);
  w.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, held_until) VALUES ('latespace', 'late.example.net', 'Late', 'https://late.example.net/_p99/', ?, 'held', ?)").run(sha("k"), new Date(Date.parse(days(31)) + 10 * 60000).toISOString());
  await w.cron(days(31));
  assert.deepEqual(w.rows().map((r) => [r.handle, r.state]), [["initrode", "live"], ["latespace", "held"]]);
  assert.deepEqual(w.seats(quiet), []);
  assert.deepEqual(w.seats(fresh), [{ email: "ada@example.com", state: "accepted" }], "silent for 2 days, it stays with its seats");
  assert.deepEqual(w.gone(), [
    { handle: "initech", host: "board.initech.com" },
    { handle: "neverland", host: "never.example.net" },
  ]);
  assert.equal(w.calls.length, 3, "the sweep asks no space for anything");
  assert.equal((await w.sync(quiet, ["ada@example.com"], { host: "board.initech.com", at: days(31) })).status, 401, "a lapsed link's key opens nothing");
  const stranger = await w.reserve("elsewhere.example.net", "initech", {}, { at: days(31) });
  assert.equal(stranger.status, 409, "a lapsed handle is never another address's");
  const back = await w.reserve("board.initech.com", "comeback", {}, { at: days(31) });
  assert.equal((await back.json()).handle, "initech", "its own address takes it back");
  await w.cron(days(32));
  assert.deepEqual(w.rows().map((r) => r.handle), ["initrode"], "a hold that ran out is not retired, only dropped");
  assert.equal(w.gone().length, 2);
});

test("no link route writes while the store is being restored from a backup", async () => {
  const w = world();
  const handle = await w.link("board.initech.com", "initech");
  w.seat(handle, "ada@example.com");
  assert.equal((await w.reserve("held.example.net", "heldspace")).status, 201);
  const before = { rows: w.rows(), seats: w.seats(handle), gone: w.gone(), limits: w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n, calls: w.calls.length };
  w.db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('restore', ?, ?)").run(JSON.stringify({ date: "2026-12-20", at: later(1) }), later(1));
  const tries = [
    w.sync(handle, ["grace@example.com"], { at: later(2) }),
    w.reserve("new.example.net", "newcomer", {}, { at: later(2) }),
    w.post("/confirm", { host: "held.example.net", handle: "heldspace", v: 1 }, { at: later(2) }),
    w.post("/unlink", { handle, v: 1 }, { at: later(2) }),
  ];
  for (const one of tries) {
    const answer = await one;
    assert.equal(answer.status, 503);
    assert.deepEqual(await answer.json(), { error: RESTORING_RULE });
  }
  assert.deepEqual(w.rows(), before.rows);
  assert.deepEqual(w.seats(handle), before.seats);
  assert.deepEqual(w.gone(), before.gone);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_limits").get().n, before.limits);
  assert.equal(w.calls.length, before.calls, "no space is asked for its proof meanwhile");
  w.db.prepare("DELETE FROM settings WHERE key = 'restore'").run();
  assert.equal((await w.sync(handle, ["grace@example.com"], { at: later(3) })).status, 200);
  assert.deepEqual(w.seats(handle), [{ email: "grace@example.com", state: "pending" }]);
});

test("a link that lapses takes the profile of a person whose only seat was that space, and no one else's", async () => {
  const w = world();
  const gone = await w.link("board.initech.com", "initech");
  w.seat(gone, "eve@example.net");
  w.seat(gone, "ada@example.com");
  const profile = w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?, '', ?, ?, ?)");
  profile.run("eve@example.net", "eve", 1000000, NOW);
  profile.run("ada@example.com", "ada", 0, NOW);
  w.db.prepare("INSERT INTO seats (space, email) VALUES ('acme', 'ada@example.com')").run();
  w.db.prepare("INSERT INTO set_up (email, at) VALUES ('eve@example.net', ?)").run(NOW);
  await w.cron(later(29 * 24 * 60));
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 2, "nothing goes while the link is live");
  await w.cron(later(31 * 24 * 60));
  assert.deepEqual(w.db.prepare("SELECT email FROM profiles").all().map((r) => r.email), ["ada@example.com"]);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM set_up").get().n, 0);
});

test("the member-list answer names the accepted e-mails of that space among the ones it sent, and never another space's people or a pending or declined seat", async () => {
  const w = world();
  const initech = await w.link("board.initech.com", "initech", { name: "Initech" });
  const hooli = await w.link("board.hooli.net", "hooli", { name: "Hooli" });
  const people = ["ada@example.com", "grace@example.com", "linus@example.com", "tim@example.com"];
  assert.equal((await w.sync(initech, people, { at: later(1) })).status, 200);
  assert.equal((await w.sync(hooli, ["ada@example.com", "eve@example.net"], { at: later(1) })).status, 200);
  const set = (handle, email, state) => w.db.prepare("UPDATE link_seats SET state = ? WHERE handle = ? AND email = ?").run(state, handle, email);
  set(initech, "ada@example.com", "accepted");
  set(initech, "linus@example.com", "accepted");
  set(initech, "grace@example.com", "declined");
  set(hooli, "eve@example.net", "accepted");
  const mine = await (await w.sync(initech, people, { at: later(2) })).json();
  assert.deepEqual(mine, { seats: 4, name: "Initech", accepted: ["ada@example.com", "linus@example.com"], v: 1 });
  const theirs = await (await w.sync(hooli, ["ada@example.com", "eve@example.net"], { at: later(2) })).json();
  assert.deepEqual(theirs.accepted, ["eve@example.net"], "ada accepted Initech, not Hooli, and Hooli is not told she accepted anything");
  const fewer = await (await w.sync(initech, ["ada@example.com", "tim@example.com"], { at: later(3) })).json();
  assert.deepEqual(fewer.accepted, ["ada@example.com"], "an e-mail the space no longer sends is not named");
  const asked = await (await w.sync(hooli, ["ada@example.com", "eve@example.net", "linus@example.com"], { at: later(4) })).json();
  assert.deepEqual(asked.accepted, ["eve@example.net"], "naming someone else's member tells a space nothing about them");
  assert.equal((await w.sync(initech, people, { key: "not the link key", at: later(5) })).status, 401, "only the link key reads it");
});

test("the connector's rows of a space end with its link, and those of a member with their seat", async () => {
  const w = world();
  const joined = (id, email, handle) => {
    w.db.prepare("INSERT OR IGNORE INTO connections (id, tag, email, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until) VALUES (?, ?, ?, 'claude', '', '', '', '', '', ?, ?)").run(id, `tag-${id}`, email, NOW, later(1000));
    w.db.prepare("INSERT INTO connection_spaces (handle, ref, connection_id, link, added_at) VALUES (?, ?, ?, 'x', ?)").run(handle, `ref-${id}`, id, NOW);
  };
  const ended = () => w.db.prepare("SELECT handle, connection_id AS id, ended_by AS by FROM connection_spaces ORDER BY connection_id, handle").all().map((r) => [r.id, r.handle, r.by]);
  await w.link("board.initech.com", "initech");
  await w.link("board.globex.com", "globex");
  await w.sync("initech", ["ada@example.com", "grace@example.com"]);
  joined(1, "ada@example.com", "initech");
  joined(1, "ada@example.com", "globex");
  joined(2, "grace@example.com", "initech");
  await w.sync("initech", ["ada@example.com"]);
  assert.deepEqual(ended(), [[1, "globex", null], [1, "initech", null], [2, "initech", "removed"]]);
  w.proofs.set("board.initech.com", null);
  assert.equal((await w.post("/unlink", { handle: "initech", v: 1 })).status, 200);
  assert.deepEqual(ended(), [[1, "globex", null], [1, "initech", "unlinked"], [2, "initech", "removed"]]);
});
