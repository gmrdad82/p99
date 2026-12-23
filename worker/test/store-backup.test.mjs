import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { STORE_BACKUP, STORE_TABLES, backupStep } from "../src/backup.js";

import { ONLY_HOLDER, handle, scheduled } from "../src/profile-store.js";
import { NO_STORE } from "../src/profiles.js";
import { SIGNED_BACKUP_ROUTES, SPACE_KEY_ONLY, WHOLE_OWNER } from "../src/restore.js";
import { d1, minutes, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sha = (text) => createHash("sha256").update(text).digest("hex");

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new Failure(status, message);
};
useKit({ MAX_JSON_BYTES: 64 * 1024, fail, json: (status, body) => ({ status, body }), readJson: async (c) => c.body, requireEmptyBody: () => {} });
useKit({ fail });

function store() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  for (const [slug, rank] of [["acme", 0], ["abbey", 1]]) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
  }
  return { db, env: { DB: d1(db), BUCKET: r2(), HOLDER: "acme", CODE_PEPPER: STORE_PEPPER, SIGN_KEY: signKeys().SIGN_KEY } };
}

function person(db, email, name, username, avatar = null) {
  db.prepare("INSERT INTO profiles (email, name, username, avatar, source_rank, updated_at) VALUES (?, ?, ?, ?, 0, '2026-11-01T00:00:00.000Z')").run(email, name, username, avatar);
  db.prepare("INSERT INTO seats (space, email) VALUES ('acme', ?)").run(email);
  db.prepare("INSERT INTO prefs (email, value, updated_at) VALUES (?, '{\"sort_spaces\":\"manual\"}', '2026-11-01T00:00:00.000Z')").run(email);
  db.prepare("INSERT INTO set_up (email, at) VALUES (?, '2026-11-01T00:00:00.000Z')").run(email);
}

const day = (date) => new Date(`${date}T03:00:00.000Z`);
const datesHeld = (env) => [...new Set([...env.BUCKET.objects.keys()].filter((k) => k.startsWith("backups/")).map((k) => k.split("/")[1]))].sort();
const runs = (db) => db.prepare("SELECT date, finished_at FROM backup_runs ORDER BY date").all();
const table = (db, name) => db.prepare(`SELECT rowid AS _rowid, * FROM ${name} ORDER BY rowid`).all().map((r) => ({ ...r }));

async function cron(env, at) {
  const waiting = [];
  scheduled({ cron: "*/15 * * * *", scheduledTime: at.getTime() }, env, { waitUntil: (p) => waiting.push(p) });
  assert.equal(waiting.length, 1);
  await Promise.all(waiting);
}

const call = (env, method, path, slug, body) =>
  handle(
    new Request(`https://profiles.example.com${path}`, {
      method,
      headers: { authorization: `Bearer key-${slug}`, "x-p99-space": slug, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
    "2026-11-10T12:00:00.000Z",
  );

test("the store backs up its profiles, seats and preferences once a day after 03:00 UTC into its own R2, keeping the last 14", async () => {
  const { db, env } = store();
  person(db, "ada@example.com", "Ada Lovelace", "ada");
  await cron(env, new Date("2026-11-01T02:00:00.000Z"));
  assert.deepEqual(runs(db).map((r) => r.date), ["2026-11-01"]);
  assert.ok(runs(db)[0].finished_at, "a small store finishes in one step");
  for (const at of ["2026-11-01T09:00:00.000Z", "2026-11-02T02:45:00.000Z"]) await backupStep(env, new Date(at), STORE_BACKUP);
  assert.deepEqual(runs(db).map((r) => r.date), ["2026-11-01"]);
  assert.equal(STORE_BACKUP.kept, 14);
  const dates = Array.from({ length: 32 }, (_, i) => new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10));
  for (const date of dates) await backupStep(env, day(date), STORE_BACKUP);
  const last14 = dates.slice(-14);
  assert.equal(last14[0], "2026-11-20");
  assert.equal(last14[13], "2026-12-03");
  assert.deepEqual(runs(db).map((r) => r.date), last14);
  assert.deepEqual(datesHeld(env), last14);
  const pages = [...env.BUCKET.objects.keys()].filter((k) => k.startsWith("backups/2026-12-03/")).sort();
  assert.deepEqual(pages, STORE_TABLES.map((t) => `backups/2026-12-03/${t.name}-0001.json`).sort());
  assert.equal(JSON.parse(env.BUCKET.objects.get("backups/2026-12-03/profiles-0001.json").text).rows[0].username, "ada");
});

test("the holder lists the store's backups and restores one in steps: people come back with their rowids, links and sessions stay", async () => {
  const { db, env } = store();
  person(db, "ada@example.com", "Ada Lovelace", "ada", "avatars/1/aaaa");
  person(db, "grace@example.com", "Grace Hopper", "grace");
  db.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES ('t1', 'ada@example.com', 'x', 'y')").run();
  await backupStep(env, day("2026-11-04"), STORE_BACKUP);
  const before = Object.fromEntries(STORE_TABLES.map((t) => [t.name, table(db, t.name)]));
  db.prepare("DELETE FROM profiles WHERE email = 'ada@example.com'").run();
  db.prepare("DELETE FROM seats WHERE email = 'ada@example.com'").run();
  db.prepare("UPDATE profiles SET username = 'gracie' WHERE email = 'grace@example.com'").run();
  db.prepare("INSERT INTO profiles (email, name, username, updated_at) VALUES ('mallory@example.com', 'M', 'mallory', 'z')").run();
  db.prepare("UPDATE spaces SET key_hash = 'rotated' WHERE slug = 'abbey'").run();

  const listed = await call(env, "GET", "/backups", "acme");
  assert.equal(listed.status, 200);
  const view = await listed.json();
  assert.deepEqual(view.backups.map((b) => [b.date, b.done, b.rows]), [["2026-11-04", true, 8]]);
  assert.equal(view.restoring, null);

  const missing = await call(env, "POST", "/backups/restore", "acme", { date: "2026-11-01" });
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).error, /p99 backups --store lists them/);
  assert.equal((await call(env, "POST", "/backups/restore", "acme", { date: "4 Nov" })).status, 400);

  const done = await call(env, "POST", "/backups/restore", "acme", { date: "2026-11-04" });
  assert.equal(done.status, 200);
  const { restore } = await done.json();
  assert.deepEqual(restore, { date: "2026-11-04", done: true, table: 8, tables: 8, rows: { profiles: 2, seats: 2, prefs: 2, set_up: 2, links: 0, link_seats: 0, link_gone: 0, door_devices: 0 } });
  for (const t of STORE_TABLES) assert.deepEqual(table(db, t.name), before[t.name], t.name);
  assert.equal(db.prepare("SELECT key_hash FROM spaces WHERE slug = 'abbey'").get().key_hash, "rotated");
  assert.equal(db.prepare("SELECT count(*) AS n FROM door_sessions").get().n, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM settings WHERE key <> 'set_up_since'").get().n, 0);
});

test("only the space that holds the store reaches its backups, and no space without HOLDER set", async () => {
  const { db, env } = store();
  person(db, "ada@example.com", "Ada Lovelace", "ada");
  await backupStep(env, day("2026-11-04"), STORE_BACKUP);
  for (const [method, path, body] of [["GET", "/backups"], ["POST", "/backups/restore", { date: "2026-11-04" }]]) {
    const refused = await call(env, method, path, "abbey", body);
    assert.equal(refused.status, 403);
    assert.equal((await refused.json()).error, ONLY_HOLDER);
  }
  delete env.HOLDER;
  assert.equal((await call(env, "GET", "/backups", "acme")).status, 403);
  assert.equal(table(db, "profiles").length, 1);
});

test("a space relays an Owner's store backup calls to the store with its own key, and only the space key restores", async () => {
  const { db, env: storeEnv } = store();
  person(db, "ada@example.com", "Ada Lovelace", "ada");
  await backupStep(storeEnv, day("2026-11-04"), STORE_BACKUP);
  const sent = [];
  const env = {
    SPACE: "acme",
    PROFILES_KEY: "key-acme",
    PROFILES_URL: "https://profiles.example.com",
    PROFILES: { fetch: async (request) => (sent.push(`${request.method} ${new URL(request.url).pathname}`), handle(request, storeEnv, "2026-11-10T12:00:00.000Z")) },
  };
  const route = (method, path) => SIGNED_BACKUP_ROUTES.find(([m, p]) => m === method && p.test(path))[2];
  const owner = { env, now: "2026-11-10T12:00:00.000Z", manager: true, reach: { all: true }, browser: false, keyId: "p99" };
  await assert.rejects(route("GET", "/backups/store")({ ...owner, manager: false }), (e) => e.status === 403 && e.message === WHOLE_OWNER);
  const seen = await route("GET", "/backups/store")(owner);
  assert.deepEqual(seen.body.backups.map((b) => b.date), ["2026-11-04"]);
  const restore = route("POST", "/backups/store/restore");
  await assert.rejects(restore({ ...owner, browser: true, keyId: null, body: { date: "2026-11-04" } }), (e) => e.status === 403 && e.message === SPACE_KEY_ONLY);
  const step = await restore({ ...owner, body: { date: "2026-11-04" } });
  assert.equal(step.body.restore.done, true);
  assert.deepEqual(sent, ["GET /id/store/backups", "POST /id/store/backups/restore"]);
  await assert.rejects(route("GET", "/backups/store")({ ...owner, env: { SPACE: "acme" } }), (e) => e.status === 404 && e.message === NO_STORE);
  const abbey = { ...env, SPACE: "abbey", PROFILES_KEY: "key-abbey" };
  await assert.rejects(route("GET", "/backups/store")({ ...owner, env: abbey }), (e) => e.status === 403 && e.message === ONLY_HOLDER);
});

test("a store of thousands of people backs up every row across paged files", async () => {
  const { db, env } = store();
  for (let i = 0; i < 2500; i++) person(db, `p${i}@example.com`, `Person ${i} ${"x".repeat(80)}`, `p${i}`);
  let ticks = 0;
  for (; ticks < 20 && !runs(db)[0]?.finished_at; ticks++) await backupStep(env, minutes(day("2026-11-04"), ticks * 15), STORE_BACKUP);
  assert.ok(runs(db)[0].finished_at);
  const rows = JSON.parse(db.prepare("SELECT rows_json FROM backup_runs").get().rows_json);
  assert.deepEqual(rows, { profiles: 2500, seats: 2500, prefs: 2500, set_up: 2500, links: 0, link_seats: 0, link_gone: 0, door_devices: 0 });
  assert.ok(env.BUCKET.objects.has("backups/2026-11-04/profiles-0002.json"));
});

function linkRow(db, handle, host, seen, state = "live") {
  db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, held_until, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, '5.1.0', ?, ?, ?)").run(
    handle,
    host,
    `Space ${handle}`,
    `https://${host}/_p99/`,
    sha(`link-key-${host}`),
    state,
    state === "held" ? seen : null,
    state === "held" ? null : "2026-09-01T00:00:00.000Z",
    state === "held" ? null : seen,
  );
}
const linkSeat = (db, handle, email, state) => db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES (?, ?, ?, '2026-11-01T00:00:00.000Z')").run(handle, email, state);
const retired = (db, handle, host) => db.prepare("INSERT INTO link_gone (handle, host, at) VALUES (?, ?, '2026-11-01T00:00:00.000Z')").run(handle, host);
const plain = (rows) => rows.map(({ _rowid, ...rest }) => rest);

test("a store restore brings the self-linked spaces back with their seats, drops a seat whose link is gone and keeps every retired handle", async () => {
  const { db, env } = store();
  person(db, "ada@example.com", "Ada Lovelace", "ada");
  linkRow(db, "initech", "board.initech.com", "2026-11-03T22:00:00.000Z");
  linkRow(db, "initrode", "x.example.net", "2026-09-20T00:00:00.000Z");
  linkSeat(db, "initech", "ada@example.com", "accepted");
  linkSeat(db, "initech", "grace@example.com", "pending");
  linkSeat(db, "initrode", "ada@example.com", "accepted");
  linkRow(db, "sleeper", "sleeper.example.net", "2026-09-20T00:00:00.000Z");
  linkSeat(db, "sleeper", "ada@example.com", "declined");
  linkRow(db, "comeback", "back.example.net", "2026-11-04T00:00:00.000Z", "held");
  retired(db, "comeback", "back.example.net");
  linkSeat(db, "ghost", "ada@example.com", "accepted");
  retired(db, "oldtimer", "old.example.net");
  await backupStep(env, day("2026-11-04"), STORE_BACKUP);
  const before = Object.fromEntries(["links", "link_seats", "link_gone"].map((name) => [name, plain(table(db, name))]));

  db.prepare("DELETE FROM link_seats WHERE handle = 'initech' AND email = 'grace@example.com'").run();
  db.prepare("UPDATE link_seats SET state = 'pending'").run();
  db.prepare("DELETE FROM links WHERE handle = 'initrode'").run();
  db.prepare("DELETE FROM link_seats WHERE handle = 'initrode'").run();
  db.prepare("DELETE FROM link_gone").run();
  retired(db, "initrode", "x.example.net");
  retired(db, "sincegone", "since.example.net");
  linkRow(db, "newcomer", "new.example.net", "2026-11-09T00:00:00.000Z");
  linkSeat(db, "newcomer", "ada@example.com", "accepted");
  db.prepare("UPDATE links SET name = 'Renamed since', key_hash = 'rotated' WHERE handle = 'initech'").run();

  const done = await call(env, "POST", "/backups/restore", "acme", { date: "2026-11-04" });
  assert.equal(done.status, 200);
  const { restore } = await done.json();
  assert.deepEqual(restore, { date: "2026-11-04", done: true, table: 8, tables: 8, rows: { profiles: 1, seats: 1, prefs: 1, set_up: 1, links: 4, link_seats: 5, link_gone: 2, door_devices: 0 } });
  const grace = "2026-10-12T12:00:00.000Z";
  assert.deepEqual(
    plain(table(db, "links")),
    before.links.filter((r) => r.handle !== "initrode").map((r) => (r.handle === "sleeper" ? { ...r, seen_at: grace } : r)),
    "a space unlinked since the backup stays unlinked, and one long silent in the backup gets a day before it lapses",
  );
  assert.deepEqual(plain(table(db, "link_seats")), before.link_seats.filter((r) => r.handle !== "ghost" && r.handle !== "initrode"));
  assert.deepEqual(
    db.prepare("SELECT handle, host FROM link_gone ORDER BY handle").all().map((r) => ({ ...r })),
    [
      { handle: "comeback", host: "back.example.net" },
      { handle: "initrode", host: "x.example.net" },
      { handle: "oldtimer", host: "old.example.net" },
      { handle: "sincegone", host: "since.example.net" },
    ],
  );
  await cron(env, new Date("2026-11-10T12:15:00.000Z"));
  assert.deepEqual(db.prepare("SELECT handle FROM links ORDER BY handle").all().map((r) => r.handle), ["initech", "sleeper"]);
  await cron(env, new Date("2026-11-11T12:15:00.000Z"));
  assert.deepEqual(db.prepare("SELECT handle FROM links ORDER BY handle").all().map((r) => r.handle), ["initech"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM link_seats WHERE handle IN ('initrode', 'sleeper')").get().n, 0);
});

test("the cron sweeps no link while a store restore is under way", async () => {
  const { db, env } = store();
  linkRow(db, "initech", "board.initech.com", "2026-09-20T00:00:00.000Z");
  linkRow(db, "heldspace", "held.example.net", "2026-11-01T00:00:00.000Z", "held");
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('restore', ?, 'x')").run(JSON.stringify({ date: "2026-11-04", at: "2026-11-10T12:00:00.000Z" }));
  await cron(env, new Date("2026-11-10T12:15:00.000Z"));
  assert.equal(db.prepare("SELECT count(*) AS n FROM links").get().n, 2);
  assert.equal(runs(db).length, 0);
  db.prepare("DELETE FROM settings WHERE key = 'restore'").run();
  await cron(env, new Date("2026-11-10T12:30:00.000Z"));
  assert.equal(db.prepare("SELECT count(*) AS n FROM links").get().n, 0);
  assert.deepEqual(db.prepare("SELECT handle, host FROM link_gone").all().map((r) => ({ ...r })), [{ handle: "initech", host: "board.initech.com" }]);
});
