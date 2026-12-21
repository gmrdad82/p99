import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K } from "../src/kit.js";
import { DUE_RULE, DUE_TURN_SQL, addDays, dayIn, dueAsked, dueTurn, isOverdue, zoneOf } from "../src/due.js";
import { fieldStatements } from "../src/patch.js";
import { dueListSql, waitingCountStatement, waitingListStatement } from "../src/cards-read.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-01T09:00:00.000Z";
const MADRID = "Europe/Madrid";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false };

function world(cards = 4) {
  const db = migrated(root);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, ?, '', '', '', '', ?, '', '{}', '{}', '[]', '', ?, ?, ?, ?)`);
  for (let id = 1; id <= cards; id++) add.run(id, `u${id}`, `card ${id}`, id % 2 ? ADA.email : GRACE.email, AT, AT, AT, AT);
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, 'ada', ?, ?), (?, 'grace', ?, ?)").run(ADA.email, AT, ADA.name, GRACE.email, AT, GRACE.name);
  return { db, DB: d1(db) };
}

function context(DB, actor, now, zone = MADRID) {
  return { env: { DB, TIME_ZONE: zone }, actor, now, pushes: [], browser: false, manager: true, edit: true, scope: { all: true, host: null }, reach: { all: true, projects: null } };
}

const due = (db, id, day, assignee = null) => db.prepare("UPDATE items SET due = ?2, assignee = ?3 WHERE id = ?1").run(id, day, assignee);

async function waiting(DB, actor, now) {
  const c = context(DB, actor, now);
  const [listed, counted] = await DB.batch([waitingListStatement(c), waitingCountStatement(c)]);
  return { cards: listed.results.map((r) => [r.id, r.why]).sort((a, b) => a[0] - b[0]), count: counted.results[0].n };
}

test("a day, today, tomorrow and a weekday are read in the space's zone; anything else is refused", () => {
  assert.equal(dueAsked("2026-12-24", "2026-12-07"), "2026-12-24");
  assert.equal(dueAsked(" Tomorrow ", "2026-12-31"), "2027-01-01");
  assert.equal(dueAsked("today", "2026-12-07"), "2026-12-07");
  assert.equal(dueAsked("none", "2026-12-07"), null);
  assert.equal(dueAsked(null, "2026-12-07"), null);
  assert.equal(dueAsked("fri", "2026-12-07"), "2026-12-11", "Monday's fri is this week's Friday");
  assert.equal(dueAsked("friday", "2026-12-11"), "2026-12-11", "on a Friday, fri is that day");
  assert.equal(dueAsked("mon", "2026-12-11"), "2026-12-14");
  for (const bad of ["2026-02-30", "2026-12-24T10:00", "24/12/2026", "next week", "1999-12-31", "", 20261224]) {
    assert.throws(() => dueAsked(bad, "2026-12-07"), (e) => e instanceof K.Failure && e.status === 400 && e.message === DUE_RULE, String(bad));
  }
});

test("both edges of the day: Madrid's midnight is 23:00 UTC in winter and 22:00 in summer, and an unknown zone is UTC", () => {
  assert.equal(dayIn(MADRID, "2026-12-23T22:59:59.999Z"), "2026-12-23");
  assert.equal(dayIn(MADRID, "2026-12-23T23:00:00.000Z"), "2026-12-24");
  assert.equal(dayIn(MADRID, "2026-07-01T21:59:59.999Z"), "2026-07-01");
  assert.equal(dayIn(MADRID, "2026-07-01T22:00:00.000Z"), "2026-07-02");
  assert.equal(dayIn("Pacific/Auckland", "2026-12-23T10:59:59.999Z"), "2026-12-23");
  assert.equal(dayIn("Pacific/Auckland", "2026-12-23T11:00:00.000Z"), "2026-12-24");
  assert.equal(zoneOf({ TIME_ZONE: "Mars/Olympus" }), "UTC");
  assert.equal(zoneOf({}), "UTC");
  assert.equal(zoneOf({ TIME_ZONE: MADRID }), MADRID);
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(isOverdue("2026-12-23", "2026-12-24"), true);
  assert.equal(isOverdue("2026-12-23", "2026-12-24", false), false, "a card in Done is never overdue");
  assert.equal(isOverdue("2026-12-24", "2026-12-24"), false);
});

test("the card waits on its assignee from the day before, at the space's midnight, not a minute early", async () => {
  const { db, DB } = world();
  due(db, 2, "2026-12-25", ADA.email);
  const before = await waiting(DB, ADA, "2026-12-23T22:59:59.000Z");
  assert.deepEqual(before, { cards: [], count: 0 }, "on the 23rd in Madrid the 25th is two days off");
  const after = await waiting(DB, ADA, "2026-12-23T23:00:00.000Z");
  assert.deepEqual(after, { cards: [[2, "due"]], count: 1 }, "the 24th in Madrid: the day before");
  assert.deepEqual(await waiting(DB, GRACE, "2026-12-23T23:00:00.000Z"), { cards: [], count: 0 }, "Grace filed it but Ada is assigned");
  const utc = context(DB, ADA, "2026-12-23T23:00:00.000Z", "UTC");
  assert.equal((await waitingListStatement(utc).all()).results.length, 0, "in UTC it is still the 23rd");
});

test("with nobody assigned it waits on its filer, and stays past its date until Done or the date is cleared", async () => {
  const { db, DB } = world();
  due(db, 3, "2026-12-24");
  const late = "2026-12-27T12:00:00.000Z";
  assert.deepEqual(await waiting(DB, ADA, late), { cards: [[3, "due"]], count: 1 }, "overdue still waits");
  db.prepare("UPDATE items SET open = 0, resolution = 'fixed' WHERE id = 3").run();
  assert.deepEqual(await waiting(DB, ADA, late), { cards: [], count: 0 }, "Done ends it");
  db.prepare("UPDATE items SET open = 1, resolution = NULL WHERE id = 3").run();
  due(db, 3, null);
  assert.deepEqual(await waiting(DB, ADA, late), { cards: [], count: 0 }, "clearing the date ends it");
});

test("a mention on a due card shows once, as the mention", async () => {
  const { db, DB } = world();
  due(db, 1, "2026-12-24");
  db.prepare("INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (9, 1, 'c9', ?, '', 0, '@ada', 0, ?)").run(GRACE.email, AT);
  db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, 1, 9, ?, 'mention')").run(ADA.email, AT);
  assert.deepEqual(await waiting(DB, ADA, "2026-12-24T08:00:00.000Z"), { cards: [[1, "mention"]], count: 1 });
});

test("setting and clearing the date writes a due event and moves the card's update time", async () => {
  const { db, DB } = world();
  const at = { actor: ADA.email, now: "2026-12-07T10:00:00.000Z", agent: 0, via: null };
  const row = db.prepare("SELECT * FROM items WHERE id = 1").get();
  const set = fieldStatements(DB, at, row, { due: "2026-12-24" });
  await DB.batch(set.statements);
  assert.deepEqual({ ...db.prepare("SELECT due, updated_at FROM items WHERE id = 1").get() }, { due: "2026-12-24", updated_at: at.now });
  await DB.batch(fieldStatements(DB, at, { ...row, due: "2026-12-24" }, { due: null }).statements);
  assert.equal(db.prepare("SELECT due FROM items WHERE id = 1").get().due, null);
  assert.deepEqual(db.prepare("SELECT kind, detail_json FROM events ORDER BY id").all().map((e) => [e.kind, JSON.parse(e.detail_json)]), [
    ["due", { from: null, to: "2026-12-24" }],
    ["due", { from: "2026-12-24", to: null }],
  ]);
});

test("the due turn tells only in the first quarter hour of the space's day, for the cards due that day and the next", async () => {
  const { db, DB } = world();
  due(db, 1, "2026-12-24", GRACE.email);
  due(db, 2, "2026-12-25");
  due(db, 3, "2026-12-26");
  due(db, 4, "2026-12-23");
  const env = { DB, TIME_ZONE: MADRID };
  const midnight = Date.parse("2026-12-23T23:00:00.000Z");
  const told = await dueTurn(env, midnight);
  assert.deepEqual(told.map((e) => [e.type, e.key, e.due, e.today, e.to]), [
    ["due", "BUG-1", "2026-12-24", true, "grace"],
    ["due", "BUG-2", "2026-12-25", false, "grace"],
  ]);
  assert.deepEqual(await dueTurn(env, midnight + 15 * 60000), [], "the next run says nothing more");
  assert.deepEqual(await dueTurn(env, midnight - 60000), []);
  assert.equal((await dueTurn({ DB }, Date.parse("2026-12-24T00:00:00.000Z"))).length, 2, "with no zone the turn is UTC's midnight");
});

test("on a 3,300-card space Waiting, the due list and the due turn read through the due indexes, never a scan of the cards", () => {
  const { db, DB } = world(3300);
  for (let id = 1; id <= 3300; id += 50) due(db, id, addDays("2026-12-01", id % 40), id % 3 ? ADA.email : null);
  const c = context(DB, ADA, "2026-12-10T09:00:00.000Z");
  const plans = [waitingListStatement(c), waitingCountStatement(c)].map((s) => db.prepare(`EXPLAIN QUERY PLAN ${s.sql}`).all(...s.args).map((r) => r.detail));
  for (const plan of plans) {
    assert.ok(plan.some((d) => /USING INDEX items_due_for /.test(d)), plan.join("\n"));
  }
  const listed = db.prepare(`EXPLAIN QUERY PLAN ${dueListSql(() => "1", [], "50")}`).all().map((r) => r.detail);
  assert.ok(listed.some((d) => /^SEARCH i USING INDEX items_due \(open=\? AND due>\?\)/.test(d)), listed.join("\n"));
  assert.ok(listed.every((d) => !/^SCAN i\b/.test(d)), listed.join("\n"));
  const turn = db.prepare(`EXPLAIN QUERY PLAN ${DUE_TURN_SQL}`).all("2026-12-10", "2026-12-11").map((r) => r.detail);
  assert.ok(turn.some((d) => /^SEARCH i USING INDEX items_due \(open=\? AND due=\?\)/.test(d)), turn.join("\n"));
  assert.ok(turn.every((d) => !/^SCAN i\b/.test(d)), turn.join("\n"));
});
