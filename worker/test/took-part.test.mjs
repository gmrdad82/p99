import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { boardCardOf, doneCut, freshRows, nameRows, placeRows } from "../src/one-board.js";
import { recountStatements } from "../src/tallies.js";
import { RENAME_PEOPLE_SQL, TOOK_PART_SQL, tookPart } from "../src/took-part.js";
import { answerTag } from "../src/etag.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILED = "2026-12-01T09:00:00.000Z";
const at = (n) => `2026-12-02T09:${String(n).padStart(2, "0")}:00.000Z`;
const [ADA, GRACE, ALAN] = ["ada@example.com", "grace@example.com", "alan@example.com"];

function addItem(db, id, { by = ADA, agent = 0, via = null } = {}) {
  db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name, reporter_agent, reporter_via,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, 't', '', '', '', '', ?, 'Ada', ?, ?, '{}', '{}', '[]', '', ?, ?, ?, ?)`).run(id, `u${id}`, by, agent, via, FILED, FILED, FILED, FILED);
}

let next = 0;
function act(db, id, email, agent = 0, via = null, kind = "label", internal = 0) {
  next += 1;
  db.prepare("INSERT INTO events (item_id, actor_email, actor_agent, actor_via, kind, detail_json, internal, at) VALUES (?, ?, ?, ?, ?, '{}', ?, ?)").run(id, email, agent, via, kind, internal, at(next % 60));
  return at(next % 60);
}

function say(db, id, email, agent = 0, via = null) {
  next += 1;
  db.prepare(`INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, author_agent, author_via, created_at)
    VALUES (?, ?, ?, 'x', 0, 'b', 0, ?, ?, ?)`).run(id, `c${next}`, email, agent, via, at(next % 60));
  return at(next % 60);
}

const rowOf = (db, id) => db.prepare("SELECT * FROM items WHERE id = ?").get(id);
const who = (db, id) => tookPart(rowOf(db, id)).map((p) => [p.email.split("@")[0], p.agent ? (p.via ?? "") : null]);
const last = (db, id) => {
  const e = db.prepare("SELECT actor_email AS email, actor_agent AS agent, actor_via AS via, at FROM events WHERE id = (SELECT max(id) FROM events WHERE item_id = ? AND actor_email IS NOT NULL AND kind <> 'mail')").get(id);
  const i = rowOf(db, id);
  return e ? { ...e } : { email: i.reporter_email, agent: i.reporter_agent, via: i.reporter_via, at: i.created_at };
};
const leads = (db, id) => {
  const [first] = tookPart(rowOf(db, id));
  assert.deepEqual({ email: first.email, agent: first.agent, via: first.via, at: first.at }, { ...last(db, id) }, "the first is the card's last");
};

test("each person and agent stands once on a card, newest first, and the first is the card's last", () => {
  const db = migrated(root);
  addItem(db, 1);
  assert.deepEqual(who(db, 1), [["ada", null]], "a filed card has its reporter");
  leads(db, 1);
  const steps = [
    [GRACE], [ADA, 1, "claude"], [ADA, 1, "astra"], [ADA], [ADA, 1, "claude-code"], [ADA, 1, "codex"], [GRACE, 0, null, "comment", 1],
  ];
  for (const step of steps) {
    act(db, 1, ...step);
    leads(db, 1);
  }
  assert.deepEqual(who(db, 1), [["grace", null], ["ada", "codex"], ["ada", "claude-code"], ["ada", null]]);
  act(db, 1, null, 0, null, "landed");
  act(db, 1, ALAN, 0, null, "mail");
  assert.equal(who(db, 1)[0][0], "grace", "a landing and a mail are nobody's part");
  const once = rowOf(db, 1).people;
  db.exec("UPDATE events SET internal = 0 WHERE item_id = 1");
  assert.equal(rowOf(db, 1).people, once);
});

test("the migration fills every card from its events, comments and reporter, as the trigger would have", () => {
  const db = migrated(root, "0055");
  addItem(db, 1);
  addItem(db, 2, { by: GRACE, agent: 1, via: "claude" });
  addItem(db, 3);
  addItem(db, 4);
  db.exec("UPDATE items SET open = 0, resolution = 'fixed', closed_at = '2026-12-02T00:00:00.000Z' WHERE id IN (2, 4)");
  act(db, 1, GRACE);
  act(db, 1, ADA, 1, null);
  act(db, 1, ADA, 1, "astra·cards");
  act(db, 1, GRACE, 1, "claude");
  say(db, 3, ALAN);
  const newer = say(db, 3, ALAN);
  say(db, 1, ALAN);
  say(db, 1, GRACE);
  const updated = db.prepare("SELECT id, updated_at, activity_at FROM items ORDER BY id").all().map((r) => ({ ...r }));
  const tag = db.prepare("SELECT n FROM changes WHERE what = 'cards'").get().n;
  for (const f of readdirSync(join(root, "migrations")).filter((f) => f >= "0055" && f < "0062").sort()) db.exec(readFileSync(join(root, "migrations", f), "utf8"));
  assert.deepEqual(who(db, 1), [["grace", "claude"], ["ada", "astra·cards"], ["ada", ""], ["grace", null], ["alan", null], ["ada", null]]);
  assert.deepEqual(who(db, 2), [["grace", "claude"]]);
  assert.deepEqual(who(db, 3), [["ada", null], ["alan", null]], "a comment an import brought without its event comes after the card's last");
  assert.equal(tookPart(rowOf(db, 3))[1].at, newer);
  assert.deepEqual(who(db, 4), [["ada", null]]);
  for (const id of [1, 2, 3, 4]) leads(db, id);
  assert.deepEqual(db.prepare("SELECT id, updated_at, activity_at FROM items ORDER BY id").all().map((r) => ({ ...r })), updated, "no card looks changed");
  assert.equal(db.prepare("SELECT n FROM changes WHERE what = 'cards'").get().n, tag + 1);
  db.exec("UPDATE items SET title = 'x' WHERE id = 1");
  assert.equal(db.prepare("SELECT n FROM changes WHERE what = 'cards'").get().n, tag + 2, "the change counter still follows a card");
  for (const step of [[ALAN], [ADA, 1, "claude"]]) act(db, 1, ...step);
  const kept = tookPart(rowOf(db, 1));
  db.exec(`UPDATE items SET people = ${TOOK_PART_SQL}`);
  assert.deepEqual(tookPart(rowOf(db, 1)), kept, "the trigger and a fresh count agree");
});

test("a new e-mail, an import and a restore keep a card's people right", async () => {
  const db = migrated(root);
  addItem(db, 1);
  act(db, 1, GRACE);
  act(db, 1, ALAN, 1, "claude");
  act(db, 1, GRACE, 1, "astra");
  db.exec("UPDATE events SET actor_email = 'grace.h@example.com' WHERE actor_email = 'grace@example.com'");
  db.prepare(RENAME_PEOPLE_SQL).run(GRACE, "grace.h@example.com");
  assert.deepEqual(who(db, 1), [["grace.h", "astra"], ["alan", "claude"], ["grace.h", null], ["ada", null]]);
  db.exec("UPDATE events SET actor_email = 'alan@example.com' WHERE actor_email = 'grace.h@example.com'");
  db.prepare(RENAME_PEOPLE_SQL).run("grace.h@example.com", ALAN);
  assert.deepEqual(who(db, 1), [["alan", "astra"], ["alan", "claude"], ["alan", null], ["ada", null]], "two addresses of one person are one");
  leads(db, 1);
  addItem(db, 2);
  say(db, 2, GRACE);
  const DB = d1(db);
  await DB.batch(recountStatements(DB, [2]));
  assert.deepEqual(who(db, 2), [["ada", null], ["grace", null]], "the finish recount folds the comments in");
  const kept = rowOf(db, 1).people;
  const events = db.prepare("SELECT * FROM events WHERE item_id = 1 ORDER BY id").all();
  db.exec("DELETE FROM events WHERE item_id = 1");
  const put = db.prepare("INSERT INTO events (id, item_id, actor_email, actor_agent, actor_via, kind, detail_json, internal, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const back = () => events.forEach((e) => put.run(e.id, e.item_id, e.actor_email, e.actor_agent, e.actor_via, e.kind, e.detail_json, e.internal, e.at));
  back();
  assert.equal(rowOf(db, 1).people, kept, "events put back under a kept card change nothing");
  db.exec("DELETE FROM events WHERE item_id = 1; UPDATE items SET people = NULL WHERE id = 1");
  back();
  assert.deepEqual(tookPart(rowOf(db, 1)), tookPart({ ...rowOf(db, 1), people: kept }), "a backup from before the list fills it");
});

test("John Doe takes no part, and an odd value never breaks a card", () => {
  const row = { created_at: FILED, reporter_email: "unknown@users.invalid", reporter_agent: 0, reporter_via: null };
  assert.deepEqual(tookPart({ ...row, people: null }), []);
  assert.deepEqual(tookPart({ ...row, people: "{" }), []);
  assert.deepEqual(tookPart({ ...row, people: JSON.stringify([[3, FILED, ADA, 0, null]]) }).map((p) => p.email), [ADA]);
});

test("a board's card carries its people with their names, pictures and times beside changed_by", async () => {
  const db = migrated(root);
  addItem(db, 1);
  const first = act(db, 1, GRACE);
  const second = act(db, 1, ADA, 1, "claude");
  const DB = d1(db);
  const c = { env: { DB }, now: at(59), url: new URL("https://p99.example.com/_p99/v1/board") };
  const { rows } = await freshRows(c, { all: true, host: null, projects: null }, { projects: [], hosts: [], source: null, statuses: [] }, doneCut(new URLSearchParams("done=5"), at(59)), null);
  const people = new Map([[ADA, { username: "ada", name: "Ada Lovelace", avatar: "avatars/1/abc" }], [GRACE, { username: "grace", name: "" }]]);
  const [card] = nameRows(placeRows(rows), people, new Map()).map(boardCardOf);
  assert.deepEqual(card.people, [
    { name: "Ada Lovelace", username: "ada", agent: true, via: "claude", avatar: "/_p99/api/avatars/ada?v=abc", at: second },
    { name: null, username: "grace", agent: false, via: null, avatar: null, at: first },
    { name: "Ada Lovelace", username: "ada", agent: false, via: null, avatar: "/_p99/api/avatars/ada?v=abc", at: FILED },
  ]);
  assert.equal(card.comments, 0, "a card nobody commented on says zero");
  const { avatar, at: when, ...lead } = card.people[0];
  assert.deepEqual([lead, when], [card.changed_by, card.changed_at]);
});

test("an answer kept before cards had people is never taken for one with them", async () => {
  const db = migrated(root);
  const c = { env: { DB: d1(db) }, now: FILED, url: new URL("https://p99.example.com/_p99/v1/board"), browser: false, keyId: "p99", actor: { email: ADA, name: "Ada" }, role: "owner" };
  const source = readFileSync(join(root, "src", "etag.js"), "utf8");
  assert.equal(source.split("|${SHAPE}`").length, 3, "the tag and the kept answer both name the shape");
  assert.match((await answerTag(c)).etag, /^"/);
});

test("a board's card says how many comments it holds from its own row, and a row that doesn't know says null, never zero", async () => {
  const db = migrated(root);
  addItem(db, 1);
  addItem(db, 2);
  for (const by of [GRACE, ALAN, GRACE]) say(db, 1, by);
  await d1(db).batch(recountStatements(d1(db), [1, 2]));
  const asked = [];
  const DB = d1(db);
  const heard = { ...DB, prepare: (sql) => { asked.push(sql); return DB.prepare(sql); }, batch: (list) => DB.batch(list) };
  const c = { env: { DB: heard }, now: at(59), url: new URL("https://p99.example.com/_p99/v1/board") };
  const view = [{ all: true, host: null, projects: null }, { projects: [], hosts: [], source: null, statuses: [] }, doneCut(new URLSearchParams("done=5"), at(59)), null];
  const { rows } = await freshRows(c, ...view);
  const board = asked.filter((sql) => /FROM items/.test(sql));
  assert.ok(board.length > 0 && board.every((sql) => !/\bcomments\b/.test(sql)), "the comments table is never read for a board");
  const cards = nameRows(placeRows(rows.map((r) => ({ ...r }))), new Map(), new Map()).map(boardCardOf);
  assert.deepEqual(Object.fromEntries(cards.map((card) => [card.key, card.comments])), { "BUG-1": 3, "BUG-2": 0 });
  const old = rows.map(({ comment_count, ...r }) => r);
  assert.deepEqual(nameRows(placeRows(old), new Map(), new Map()).map((r) => boardCardOf(r).comments), [null, null]);
});
