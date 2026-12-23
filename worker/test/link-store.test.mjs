import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { ROUTES, STORE_PATH, handle } from "../src/profile-store.js";
import { LINK_PATH, PROOF_PATH, RESERVED_HANDLES, fold, linkOf } from "../src/link-store.js";
import { CAPS } from "../src/caps.js";
import { doorModule } from "./web-text.mjs";
import { d1 } from "./backup-kit.mjs";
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
  return { db, store, proofs, calls, post, reserve, prove, link, rows, seat, seats, gone };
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
  const again = await w.reserve("board.initech.com", "initech", { key: "second" });
  assert.equal(again.status, 201, "an unconfirmed reservation is replaced by the next one");
  assert.deepEqual(w.rows().map((r) => [r.handle, r.key_hash, r.state]), [["initech", sha("second"), "held"]]);
  assert.equal(w.calls.length, 0);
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

test("a host is asked for its proof at most six times an hour", async () => {
  const w = world();
  assert.equal((await w.reserve("board.initech.com", "initech")).status, 201);
  for (let n = 1; n <= CAPS.confirmsPerHostHour; n++) {
    assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" })).status, 409, `try ${n}`);
  }
  w.prove("board.initech.com", "initech");
  assert.equal((await w.post("/confirm", { handle: "initech", host: "board.initech.com" })).status, 429);
  assert.equal(w.calls.length, CAPS.confirmsPerHostHour);
  assert.equal(w.rows()[0].state, "held");
});
