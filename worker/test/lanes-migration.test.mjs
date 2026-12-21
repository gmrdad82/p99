import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { LANES, LANE_NAMES, WAITING_LANES } from "../src/cards.js";

const migrations = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const AT = "2026-11-20T09:00:00.000Z";
const files = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort();

function run(db, pick) {
  for (const f of files.filter(pick)) db.exec(readFileSync(join(migrations, f), "utf8"));
}

function before0024() {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  run(db, (f) => f < "0024");
  db.prepare(
    "INSERT INTO codes (hash, hint, name, email, created_at, created_by, role) VALUES ('h1', 'a', 'Ada Lovelace', 'Ada@Example.com', ?, 'setup', 'owner'), ('h2', 'b', 'Grace Hopper', 'grace@example.com', ?, 'ada@example.com', 'editor')",
  ).run(AT, AT);
  return db;
}

function lanes(db) {
  return db
    .prepare(`SELECT l.id, l.name FROM board_columns bc JOIN boards b ON b.id = bc.board_id JOIN labels l ON l.id = bc.label_id WHERE b.cards = 1 ORDER BY bc.position`)
    .all()
    .map((r) => ({ ...r }));
}

function card(db, id, label, assignee = null) {
  db.prepare(
    `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title,
       reporter_email, reporter_name, reporter_json, assignee, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
     VALUES (?, ?, 'task', ?, 1, ?, '', 'shop.example.com', 'https://shop.example.com/', '/', '', 'grace@example.com', 'Grace Hopper', '{}', ?, '{}', '[]', '', ?, ?, ?, ?)`,
  ).run(id, `uid-${id}`, label, `Card ${id}`, assignee, AT, AT, AT, AT);
}

function row(db, id) {
  return { ...db.prepare("SELECT label_id, mark, assignee FROM items WHERE id = ?").get(id) };
}

test("the six lanes are new, planned, in progress, validating, releasing and done, and only validating waits", () => {
  assert.deepEqual(LANES, ["new", "planned", "in-progress", "validating", "releasing", "done"]);
  assert.deepEqual(LANE_NAMES, ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]);
  assert.deepEqual(WAITING_LANES, ["validating"]);
});

test("on a copy of a space, 0024 moves Needs you to In progress or keeps it as Validating, Stuck to In progress with a cross, and leaves every other lane and assignee alone", () => {
  const db = before0024();
  const old = lanes(db);
  assert.deepEqual(old.map((l) => l.name), ["New", "Planned", "In progress", "Needs you", "Stuck", "Done"]);
  const [NEW, PLANNED, WORKING, NEEDS, STUCK, DONE] = old.map((l) => l.id);
  card(db, 1, NEW);
  card(db, 2, PLANNED, "grace@example.com");
  card(db, 3, WORKING);
  card(db, 4, NEEDS, "grace@example.com");
  card(db, 5, NEEDS);
  card(db, 6, STUCK, "ada@example.com");
  card(db, 7, DONE);
  db.prepare("INSERT INTO landings (item_id, host, sha, at) VALUES (5, 'shop.example.com', 'abc1234', ?)").run(AT);
  db.prepare("INSERT INTO board_positions (board_id, item_id, label_id, key) SELECT b.id, 4, ?, 'a0' FROM boards b WHERE b.cards = 1").run(NEEDS);

  run(db, (f) => f.startsWith("0024"));

  const now = lanes(db);
  assert.deepEqual(now.map((l) => l.name), ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]);
  assert.deepEqual(now.map((l) => l.id), old.map((l) => l.id), "the lanes keep their labels, renamed");
  assert.deepEqual(row(db, 4), { label_id: WORKING, mark: null, assignee: "grace@example.com" }, "Needs you waiting on a person goes to In progress");
  assert.deepEqual(row(db, 5), { label_id: NEEDS, mark: null, assignee: null }, "Needs you awaiting a test stays, now Validating");
  assert.deepEqual(row(db, 6), { label_id: WORKING, mark: "cross", assignee: "ada@example.com" }, "Stuck goes to In progress with a cross");
  for (const [id, label, assignee] of [[1, NEW, null], [2, PLANNED, "grace@example.com"], [3, WORKING, null], [7, DONE, null]]) {
    assert.deepEqual(row(db, id), { label_id: label, mark: null, assignee }, `card ${id} keeps its lane`);
  }
  assert.equal(db.prepare("SELECT count(*) AS n FROM board_positions WHERE item_id = 4").get().n, 0, "a moved card drops its old place");
  const events = db.prepare("SELECT item_id, kind, detail_json FROM events ORDER BY id").all().map((e) => [e.item_id, e.kind, JSON.parse(e.detail_json)]);
  assert.deepEqual(events, [
    [4, "label", { from: "Needs you", to: "In progress", migrated: 1, migration: "0024" }],
    [6, "label", { from: "Stuck", to: "In progress", migrated: 1, migration: "0024" }],
    [6, "mark", { from: null, to: "cross", migration: "0024" }],
  ]);
  assert.deepEqual(db.prepare("SELECT email FROM email_off").all().map((r) => r.email), ["ada@example.com"], "every Owner's Email me starts off; nobody else's");
});

test("0024 on a fresh space renames the two lanes and moves nothing", () => {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  run(db, () => true);
  assert.deepEqual(lanes(db).map((l) => l.name), ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM events").get().n, 0);
});
