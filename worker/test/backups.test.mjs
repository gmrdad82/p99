import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKUPS_KEPT, RESTORE_KEY, backupDue, backupStep, doomedDates, pageKey, restoreHolds } from "../src/backup.js";

import { SIGNED_BACKUP_ROUTES, SPACE_KEY_ONLY, WHOLE_OWNER, restoreStep } from "../src/restore.js";
import { AT, comment, deleteItem, fileItem, minutes, setup as bare } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

useKit({
  MAX_JSON_BYTES: 64 * 1024,
  fail: (status, message) => {
    throw new Failure(status, message);
  },
  json: (status, body) => ({ status, body }),
  readJson: async (c) => c.body,
  requireEmptyBody: () => {},
});
let forgotten = 0;
useKit({ forgetCodes: () => (forgotten += 1), forgetDirectory: () => {} });

function setup(at) {
  const made = bare(at);
  made.db.exec("PRAGMA foreign_keys = ON");
  return made;
}

const day = (date) => new Date(`${date}T03:00:00.000Z`);
const finished = (date) => ({ date, finished_at: `${date}T03:30:00.000Z` });
const partial = (date) => ({ date, finished_at: null });

async function backUp(env, db, at) {
  for (let tick = 0; tick < 80; tick++) {
    await backupStep(env, minutes(at, tick * 15));
    if (db.prepare("SELECT count(*) AS n FROM backup_runs WHERE finished_at IS NULL").get().n === 0) return;
  }
  throw new Error("the backup never finished");
}

async function restored(env, date, at = new Date("2026-11-01T12:00:00.000Z")) {
  for (let step = 0; step < 200; step++) {
    const done = await restoreStep(env, date, minutes(at, step));
    if (done.done) return done;
  }
  throw new Error("the restore never finished");
}

const datesHeld = (env) => [...new Set([...env.BUCKET.objects.keys()].map((k) => k.split("/")[1]))].sort();
const runDates = (db) => db.prepare("SELECT date FROM backup_runs ORDER BY date").all().map((r) => r.date);

const code = (db, hash, revoked = null) =>
  db
    .prepare(
      "INSERT INTO codes (hash, hint, name, email, manager, created_at, created_by, grant_json, revoked_at) VALUES (?, ?, 'Ada Lovelace', 'ada@example.com', 1, ?, 'P99', '{\"space\":true}', ?) RETURNING id",
    )
    .get(hash, hash, AT, revoked).id;

test("a backup runs once a day after 03:00 UTC: a second step that day starts nothing", async () => {
  const { db, env } = setup(root);
  fileItem(db, "one");
  await backUp(env, db, day("2026-11-02"));
  const pages = env.BUCKET.objects.size;
  for (const at of ["2026-11-02T09:00:00.000Z", "2026-11-02T23:45:00.000Z", "2026-11-03T02:45:00.000Z"]) await backupStep(env, new Date(at));
  assert.deepEqual(runDates(db), ["2026-11-02"]);
  assert.equal(env.BUCKET.objects.size, pages);
  await backUp(env, db, day("2026-11-03"));
  assert.deepEqual(runDates(db), ["2026-11-02", "2026-11-03"]);
});

test("a space that missed days catches up with one backup, then waits for the next day", async () => {
  const { db, env } = setup(root);
  await backUp(env, db, day("2026-11-02"));
  await backUp(env, db, new Date("2026-11-06T01:00:00.000Z"));
  assert.deepEqual(runDates(db), ["2026-11-02", "2026-11-06"]);
  for (let tick = 0; tick < 96; tick++) await backupStep(env, minutes(new Date("2026-11-06T01:30:00.000Z"), tick * 15));
  assert.deepEqual(runDates(db), ["2026-11-02", "2026-11-06"]);
  assert.equal(backupDue({ date: "2026-11-06" }, new Date("2026-11-07T03:00:00.000Z")), true);
});

const nov = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `2026-11-${String(from + i).padStart(2, "0")}`);

test("retention keeps exactly the newest 7 finished dates and never counts a partial one", () => {
  assert.equal(BACKUPS_KEPT, 7);
  const runs = nov(1, 9).map(finished);
  assert.deepEqual(doomedDates(runs), ["2026-11-02", "2026-11-01"]);
  assert.deepEqual(doomedDates(runs.slice(0, 7)), []);
  assert.deepEqual(doomedDates([...runs.slice(2), partial("2026-11-10")]), []);
  assert.deepEqual(doomedDates([partial("2026-11-10"), ...runs.slice(3)]), []);
});

test("after each daily backup the space holds exactly the last 7, in D1 and R2", async () => {
  const { db, env } = setup(root);
  fileItem(db, "one");
  for (const date of nov(1, 9)) await backUp(env, db, day(date));
  assert.deepEqual(runDates(db), nov(3, 9));
  assert.deepEqual(datesHeld(env), nov(3, 9));
});

test("a backup that fails half-way deletes nothing, and the good ones stay until it finishes", async () => {
  const { db, env } = setup(root);
  fileItem(db, "one");
  for (const date of nov(1, 7)) await backUp(env, db, day(date));
  const put = env.BUCKET.put;
  env.BUCKET.put = async () => {
    throw new Error("bucket unavailable");
  };
  for (let tick = 0; tick < 4; tick++) await assert.rejects(backupStep(env, minutes(day("2026-11-08"), tick * 15)), /bucket unavailable/);
  assert.deepEqual(runDates(db), nov(1, 8));
  assert.deepEqual(datesHeld(env), nov(1, 7));
  env.BUCKET.put = put;
  await backUp(env, db, minutes(day("2026-11-08"), 60));
  assert.deepEqual(runDates(db), nov(2, 8));
  assert.deepEqual(datesHeld(env), nov(2, 8));
});

test("a restore under way holds the backups for a day after its last step", async () => {
  const now = day("2026-11-02");
  assert.equal(restoreHolds(null, now), false);
  assert.equal(restoreHolds({ at: minutes(now, -60).toISOString() }, now), true);
  assert.equal(restoreHolds({ at: minutes(now, -25 * 60).toISOString() }, now), false);
  const { db, env } = setup(root);
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)").run(RESTORE_KEY, JSON.stringify({ date: "2026-11-01", at: minutes(now, -60).toISOString() }), AT);
  await backupStep(env, now);
  assert.equal(env.BUCKET.objects.size, 0);
  await backUp(env, db, minutes(now, 24 * 60));
  assert.deepEqual(runDates(db), ["2026-11-03"]);
  assert.equal(
    env.BUCKET.objects.has(pageKey("2026-11-03", "settings", 1)) && JSON.parse(env.BUCKET.objects.get(pageKey("2026-11-03", "settings", 1)).text).rows.some((r) => r.key === RESTORE_KEY),
    false,
    "the restore's own record stays out of the backup",
  );
});

test("a restore puts back the backup's rows, never lowers a key and keeps sign-ins of codes it holds", async () => {
  const { db, env } = setup(root);
  const kept = fileItem(db, "kept");
  const target = fileItem(db, "target");
  const merged = fileItem(db, "merged");
  db.prepare("UPDATE items SET duplicate_of = ? WHERE id = ?").run(merged, target);
  comment(db, kept, "comment-kept");
  const ada = code(db, "ada");
  db.prepare("INSERT INTO app_sessions (token_hash, code_id, created_at, expires_at) VALUES ('s-ada', ?, ?, '2099-01-01T00:00:00.000Z')").run(ada, AT);
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('link_sent', 'a list sent before the backup', ?)").run(AT);
  await backUp(env, db, day("2026-11-01"));
  const later = fileItem(db, "filed after the backup");
  deleteItem(db, kept);
  const grace = code(db, "grace");
  db.prepare("INSERT INTO app_sessions (token_hash, code_id, created_at, expires_at) VALUES ('s-grace', ?, ?, '2099-01-01T00:00:00.000Z')").run(grace, AT);
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('other', 'after', ?)").run(AT);
  const before = forgotten;
  const done = await restored(env, "2026-11-01");
  assert.equal(done.done, true);
  assert.equal(done.rows.items, 3);
  assert.deepEqual(db.prepare("SELECT id FROM items ORDER BY id").all().map((r) => r.id), [kept, target, merged]);
  assert.equal(db.prepare("SELECT duplicate_of FROM items WHERE id = ?").get(target).duplicate_of, merged);
  assert.equal(db.prepare("SELECT count(*) AS n FROM comments WHERE item_id = ?").get(kept).n, 1);
  assert.deepEqual(db.prepare("SELECT id FROM codes ORDER BY id").all().map((r) => r.id), [ada]);
  assert.deepEqual(db.prepare("SELECT token_hash FROM app_sessions").all().map((r) => r.token_hash), ["s-ada"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM settings WHERE key IN ('other', 'link_sent', ?)").get(RESTORE_KEY).n, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.exec("INSERT INTO items_find (items_find) VALUES ('integrity-check')");
  assert.deepEqual(db.prepare("SELECT rowid AS id FROM items_find WHERE items_find MATCH 'kept'").all().map((r) => r.id), [kept]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM items_find WHERE items_find MATCH 'after the backup'").get().n, 0);
  assert.equal(db.prepare("SELECT sum(n) AS n FROM open_counts").get().n, db.prepare("SELECT count(*) AS n FROM items WHERE open = 1").get().n);
  assert.ok(fileItem(db, "after the restore") > later, "a key handed out after the backup is never handed out again");
  assert.ok(forgotten > before, "the Worker forgets its cached codes and hosts");
  await backupStep(env, day("2026-11-02"));
  assert.ok(runDates(db).includes("2026-11-02"), "backups run again once the restore is done");
});

test("a restore stopped half-way goes on from where it stopped, and holds the backups meanwhile", async () => {
  const { db, env } = setup(root);
  for (let i = 0; i < 1200; i++) fileItem(db, `bulk-${i}`);
  await backUp(env, db, day("2026-11-01"));
  const first = await restoreStep(env, "2026-11-01", new Date("2026-11-01T12:00:00.000Z"));
  assert.equal(first.done, false);
  await backupStep(env, day("2026-11-02"));
  assert.deepEqual(runDates(db), ["2026-11-01"]);
  const done = await restored(env, "2026-11-01", new Date("2026-11-01T13:00:00.000Z"));
  assert.equal(done.rows.items, 1200);
  assert.equal(db.prepare("SELECT count(*) AS n FROM items").get().n, 1200);
});

test("a restore refuses a date with no finished backup, and one whose pages are missing, before it changes anything", async () => {
  const { db, env } = setup(root);
  const id = fileItem(db, "one");
  await backUp(env, db, day("2026-11-01"));
  await assert.rejects(restoreStep(env, "2026-10-31"), (e) => e.status === 404 && /no finished backup of 2026-10-31/.test(e.message));
  db.prepare("INSERT INTO backup_runs (date, started_at) VALUES ('2026-11-02', '2026-11-02T03:00:00.000Z')").run();
  await assert.rejects(restoreStep(env, "2026-11-02"), (e) => e.status === 404);
  env.BUCKET.objects.delete(pageKey("2026-11-01", "items", 1));
  await assert.rejects(restoreStep(env, "2026-11-01"), (e) => e.status === 409 && /missing pages/.test(e.message));
  assert.deepEqual(db.prepare("SELECT id FROM items").all().map((r) => r.id), [id]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM settings WHERE key = ?").get(RESTORE_KEY).n, 0);
});

const route = (method, path) => SIGNED_BACKUP_ROUTES.find(([m, p]) => m === method && p.test(path))[2];
const asked = (env, rights, body) => ({ env, body, now: "2026-11-02T12:00:00.000Z", browser: true, keyId: null, manager: false, reach: { all: true }, ...rights });

test("only an Owner of the whole space sees the backups, and only the space's key restores", async () => {
  const { db, env } = setup(root);
  fileItem(db, "one");
  await backUp(env, db, day("2026-11-01"));
  const owner = { manager: true, reach: { all: true } };
  for (const rights of [{ manager: false }, { manager: true, reach: { all: false, projects: [1] } }]) {
    await assert.rejects(route("GET", "/backups")(asked(env, rights)), (e) => e.status === 403 && e.message === WHOLE_OWNER);
  }
  const seen = await route("GET", "/backups")(asked(env, owner));
  assert.equal("keep" in seen.body, false);
  assert.deepEqual(seen.body.backups.map((b) => [b.date, b.done, b.rows > 0, b.bytes > 0]), [["2026-11-01", true, true, true]]);
  assert.equal(seen.body.restoring, null);
  assert.equal(SIGNED_BACKUP_ROUTES.some(([m]) => m === "PATCH"), false);
  const restore = route("POST", "/backups/restore");
  await assert.rejects(restore(asked(env, owner, { date: "2026-11-01" })), (e) => e.status === 403 && e.message === SPACE_KEY_ONLY);
  await assert.rejects(restore(asked(env, { ...owner, browser: false, keyId: "p99" }, { date: "1 Nov" })), (e) => e.status === 400);
  const step = await restore(asked(env, { ...owner, browser: false, keyId: "p99" }, { date: "2026-11-01" }));
  assert.equal(step.body.restore.date, "2026-11-01");
});

test("a space of about 15 MB, like abbey's 3315 cards, finishes its daily backup within 2 hours of cron steps", async () => {
  const { db, env } = setup(root);
  const body = "x".repeat(120 * 1024);
  for (let i = 0; i < 125; i++) {
    const id = fileItem(db, `big-${i}`);
    db.prepare("UPDATE items SET body = ? WHERE id = ?").run(body, id);
  }
  let steps = 0;
  for (; steps < 40; steps++) {
    await backupStep(env, minutes(day("2026-11-02"), steps * 15));
    if (db.prepare("SELECT count(*) AS n FROM backup_runs WHERE finished_at IS NULL").get().n === 0) break;
  }
  const bytes = [...env.BUCKET.objects.values()].reduce((sum, o) => sum + o.size, 0);
  assert.ok(bytes > 15 * 1000 * 1000, `${bytes} bytes`);
  assert.ok(steps + 1 <= 8, `${steps + 1} steps of 15 minutes`);
});

test("a backup carries a card's reports and each person's blocks, and a restore brings them back", async () => {
  const { db, env } = setup(root);
  const flagged = fileItem(db, "flagged");
  const said = comment(db, flagged, "said");
  db.prepare("INSERT INTO reports (item_id, comment_id, by_email, reason, note, at) VALUES (?, ?, 'grace@example.com', 'spam', 'Twice.', ?)").run(flagged, said, AT);
  db.prepare("INSERT INTO reports (item_id, comment_id, by_email, reason, at, state) VALUES (?, NULL, 'alan@example.com', 'other', ?, 'dismissed')").run(flagged, AT);
  db.prepare("INSERT INTO blocks (email, blocked, at) VALUES ('ada@example.com', 'lena@example.com', ?)").run(AT);
  await backUp(env, db, day("2026-11-01"));
  db.exec("DELETE FROM reports; DELETE FROM blocks;");
  db.prepare("INSERT INTO blocks (email, blocked, at) VALUES ('grace@example.com', 'ada@example.com', ?)").run(AT);
  const done = await restored(env, "2026-11-01");
  assert.equal(done.done, true);
  assert.deepEqual(db.prepare("SELECT item_id, comment_id, by_email, reason, note, state FROM reports ORDER BY id").all().map((r) => ({ ...r })), [
    { item_id: flagged, comment_id: said, by_email: "grace@example.com", reason: "spam", note: "Twice.", state: "open" },
    { item_id: flagged, comment_id: null, by_email: "alan@example.com", reason: "other", note: "", state: "dismissed" },
  ]);
  assert.deepEqual(db.prepare("SELECT email, blocked FROM blocks").all().map((r) => ({ ...r })), [{ email: "ada@example.com", blocked: "lena@example.com" }]);
  deleteItem(db, flagged);
  assert.equal(db.prepare("SELECT count(*) AS n FROM reports").get().n, 0, "a card's reports go with it");
});

test("a backup carries the agent of each reaction, and a restore brings it back", async () => {
  const { db, env } = setup(root);
  const said = comment(db, fileItem(db, "reacted"), "said");
  const add = db.prepare("INSERT INTO reactions (comment_id, email, emoji, created_at, giver_agent, giver_via) VALUES (?, ?, '👍', ?, ?, ?)");
  add.run(said, "ada@example.com", AT, 1, "codex");
  add.run(said, "grace@example.com", AT, 0, null);
  const held = () => db.prepare("SELECT email, giver_agent, giver_via FROM reactions ORDER BY email").all().map((r) => Object.values(r));
  const before = held();
  await backUp(env, db, day("2026-11-01"));
  db.exec("DELETE FROM reactions");
  assert.equal((await restored(env, "2026-11-01")).done, true);
  assert.deepEqual(held(), before);
  assert.deepEqual(before, [["ada@example.com", 1, "codex"], ["grace@example.com", 0, null]]);
});
