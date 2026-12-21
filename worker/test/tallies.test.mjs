import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commentTallyStatements, fileTallyStatement, recountStatements } from "../src/tallies.js";
import { answerTag, generation, unchanged } from "../src/etag.js";
import { PROJECT_ACTIVE, PROJECT_COUNTS } from "../src/spaces.js";
import { doneCut, freshRows, placeRows, snapRows } from "../src/one-board.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-05T09:00:00.000Z";

function migrateFrom(db, from) {
  const dir = join(root, "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql") && f >= from).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
}

function addItems(db, n) {
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, 't', '', '', '', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', ?, ?, ?, ?)`);
  for (let id = 1; id <= n; id++) add.run(id, `u${id}`, AT, AT, AT, AT);
}

function addComment(db, item, uid, internal, at) {
  db.prepare(`INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at)
    VALUES (?, ?, 'grace@example.com', 'Grace Hopper', 0, 'seen', ?, ?)`).run(item, uid, internal ? 1 : 0, at);
}

const fresh = (db) =>
  db.prepare(`SELECT id, comment_count, public_comment_count, attachment_count, public_attachment_count, activity_at, public_activity_at FROM items
    WHERE comment_count <> (SELECT count(*) FROM comments c WHERE c.item_id = items.id)
       OR public_comment_count <> (SELECT count(*) FROM comments c WHERE c.item_id = items.id AND c.internal = 0)`).all();

test("an import of N cards counts their comments with one statement per card, each touching that card alone", async () => {
  const db = migrated(root);
  addItems(db, 40);
  const imported = [31, 32, 33, 34, 35];
  const comments = imported.flatMap((item, at) => [
    { item, uid: `c${item}a`, internal: false, createdAt: `2026-12-0${(at % 4) + 6}T10:00:00.000Z` },
    { item, uid: `c${item}b`, internal: true, createdAt: "2026-12-10T10:00:00.000Z" },
  ]);
  for (const c of comments) addComment(db, c.item, c.uid, c.internal, c.createdAt);
  const seen = [];
  const DB = d1(db, { seen });
  const changed = (await DB.batch(commentTallyStatements(DB, comments))).map((r) => r.meta.changes);
  assert.equal(seen.length, imported.length, "one statement per imported card");
  assert.ok(seen.every((s) => /WHERE id = \?1\s*$/.test(s.sql)), "each names its card by id, never a scan or a list");
  assert.deepEqual(seen.map((s) => s.args[0]), imported);
  assert.deepEqual(changed, imported.map(() => 1), "each touches exactly its card");
  assert.deepEqual(fresh(db), [], "the counts match a fresh count");
  const row = db.prepare("SELECT activity_at, public_activity_at FROM items WHERE id = 31").get();
  assert.equal(row.activity_at, "2026-12-10T10:00:00.000Z");
  assert.equal(row.public_activity_at, "2026-12-06T10:00:00.000Z", "an internal note leaves the public activity alone");
  const untouched = db.prepare("SELECT count(*) AS n FROM items WHERE id <= 30 AND (comment_count <> 0 OR activity_at <> ?)").get(AT).n;
  assert.equal(untouched, 0);
});

test("the finish recount and a stored file touch only the cards they name", async () => {
  const db = migrated(root);
  addItems(db, 20);
  addComment(db, 3, "x1", false, AT);
  addComment(db, 3, "x2", true, AT);
  db.prepare("UPDATE items SET comment_count = 9 WHERE id IN (3, 4)").run();
  const seen = [];
  const DB = d1(db, { seen });
  const changed = (await DB.batch(recountStatements(DB, [3, 3, 4]))).map((r) => r.meta.changes);
  assert.deepEqual(changed, [1, 1]);
  assert.deepEqual(fresh(db), []);
  db.prepare(`INSERT INTO attachments (id, item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at, stored_token)
    VALUES (1, 5, 'f1', 0, 'file', 'a.txt', 'text/plain', 3, 'x', 'k', 'ada@example.com', '2026-12-07T00:00:00.000Z', ?, 'tok')`).run(AT);
  const file = { id: 1, internal: 0, created_at: "2026-12-07T00:00:00.000Z" };
  assert.equal((await DB.batch([fileTallyStatement(DB, 5, file, "other")]))[0].meta.changes, 0, "a file another try stored is not counted twice");
  assert.equal((await DB.batch([fileTallyStatement(DB, 5, file, "tok")]))[0].meta.changes, 1);
  assert.deepEqual({ ...db.prepare("SELECT attachment_count, public_attachment_count, activity_at FROM items WHERE id = 5").get() }, {
    attachment_count: 1,
    public_attachment_count: 1,
    activity_at: "2026-12-07T00:00:00.000Z",
  });
});

test("every write moves the space's change counter, and an answer's tag follows it", async () => {
  const db = migrated(root);
  addItems(db, 2);
  const DB = d1(db);
  const c = { env: { DB }, now: AT, url: new URL("https://p99.example.com/_p99/v1/board?done=50"), browser: false, keyId: "p99", actor: { email: "ada@example.com", name: "Ada" }, role: "owner", scope: { all: true, host: null } };
  const first = await answerTag(c);
  assert.equal((await answerTag(c)).etag, first.etag, "nothing changed: the same tag");
  const asked = (tag) => new Request("https://p99.example.com/", { headers: { "if-none-match": tag } });
  assert.equal(unchanged(asked(first.etag), first.etag), true);
  assert.equal(unchanged(asked(`W/${first.etag}`), first.etag), true);
  for (const sql of [
    "UPDATE items SET title = 'x' WHERE id = 1",
    "INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (1, 'k', 'a@example.com', 'A', 0, 'b', 0, 'x')",
    "UPDATE people SET name = 'Ada' WHERE 0",
    "INSERT INTO people (email, username, created_at) VALUES ('grace@example.com', 'grace', 'x')",
    "DELETE FROM items WHERE id = 2",
  ]) {
    const before = await generation(DB);
    db.prepare(sql).run();
    const after = await generation(DB);
    if (sql.includes("WHERE 0")) assert.equal(after, before, "a write that changes nothing leaves it");
    else assert.notEqual(after, before, sql);
  }
  assert.notEqual((await answerTag(c)).etag, first.etag);
  const other = await answerTag({ ...c, actor: { email: "grace@example.com", name: "Grace" } });
  assert.notEqual(other.etag, (await answerTag(c)).etag, "another person never shares a tag");
  const reads = await generation(DB);
  db.prepare("INSERT INTO reads (actor_email, item_id, read_at) VALUES ('ada@example.com', 1, 'x')").run();
  const afterRead = await generation(DB);
  assert.equal(afterRead.split(".")[0], reads.split(".")[0], "opening a card leaves the cards counter alone");
  assert.notEqual(afterRead, reads);
});

test("a Cloudflare limit answers in plain words, and any other failure stays a bare internal error", async () => {
  const { limitMessage } = await import("../src/limits.js");
  const reads = limitMessage(new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit: SQLITE_ERROR (code 7500)"));
  assert.equal(reads, "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.");
  assert.equal(limitMessage(new Error("D1_ERROR: exceeded D1's free tier daily row write limit (code 7500)")), reads);
  assert.doesNotMatch(reads, /D1|free|P99 problem/);
  assert.equal(limitMessage(new Error("D1_ERROR: Exceeded maximum DB size")), "This space's database is full; delete old cards or upgrade the Cloudflare plan");
  assert.equal(limitMessage(new Error("D1_ERROR: UNIQUE constraint failed: items.client_uid: SQLITE_CONSTRAINT")), null);
  assert.equal(limitMessage(new TypeError("Cannot read properties of undefined (reading 'id')")), null);
  assert.equal(limitMessage(null), null);
});

test("a space's project summary counts from indexes and stored counts and matches a fresh count", () => {
  const db = migrated(root);
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Site', ?), (2, 'Shop', ?), (3, 'Empty', ?)").run(AT, AT, AT);
  addItems(db, 60);
  db.exec(`UPDATE items SET project_id = 1 + (id % 2), activity_at = '2026-12-' || printf('%02d', 1 + (id % 28)) || 'T09:00:00.000Z'`);
  db.exec("UPDATE items SET open = 0, resolution = 'fixed', closed_at = '2026-12-06T09:00:00.000Z' WHERE id % 3 = 0");
  db.exec("UPDATE items SET open = 0, resolution = 'fixed', closed_at = '2025-03-01T09:00:00.000Z' WHERE id % 7 = 0 AND open = 1");
  db.exec("UPDATE items SET project_id = 2 WHERE id = 9");
  db.exec("UPDATE items SET open = 0, resolution = 'fixed' WHERE id IN (5, 10, 11)");
  db.exec("UPDATE items SET open = 1, resolution = NULL, closed_at = NULL WHERE id = 6");
  db.exec("DELETE FROM items WHERE id = 12");
  const ids = JSON.stringify([1, 2, 3]);
  const stored = db.prepare(PROJECT_COUNTS).all(ids).map((r) => ({ ...r }));
  const fresh = db
    .prepare(`SELECT j.value AS id, (SELECT count(*) FROM items WHERE project_id = j.value AND open = 1) AS open,
      (SELECT count(*) FROM items WHERE project_id = j.value AND open = 0) AS closed,
      (SELECT max(activity_at) FROM items WHERE project_id = j.value) AS active FROM json_each(?) j`)
    .all(ids)
    .map((r) => ({ ...r }));
  assert.deepEqual(stored, fresh);
  assert.ok(stored.find((r) => r.id === 1).closed > 0 && stored.find((r) => r.id === 3).closed === 0);
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${PROJECT_COUNTS}`).all(ids).map((r) => r.detail);
  assert.ok(!plan.some((d) => /^SCAN (items|done_counts)\b/.test(d)), plan.join("\n"));
  assert.ok(plan.some((d) => d.includes("items_project_activity")), "the latest activity comes from its index");
});

test("the board's latest activity per project reads one index entry per project", () => {
  const db = migrated(root);
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Site', ?), (2, 'Shop', ?), (3, 'Empty', ?)").run(AT, AT, AT);
  addItems(db, 40);
  db.exec(`UPDATE items SET project_id = 1 + (id % 2), activity_at = '2026-11-' || printf('%02d', 1 + (id % 28)) || 'T09:00:00.000Z'`);
  const ids = JSON.stringify([1, 2, 3]);
  const got = db.prepare(PROJECT_ACTIVE).all(ids).map((r) => ({ ...r }));
  const fresh = db.prepare("SELECT j.value AS id, (SELECT activity_at FROM items WHERE project_id = j.value ORDER BY activity_at DESC LIMIT 1) AS active FROM json_each(?) j").all(ids).map((r) => ({ ...r }));
  assert.deepEqual(got, fresh);
  assert.equal(got.find((r) => r.id === 3).active, null);
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${PROJECT_ACTIVE}`).all(ids).map((r) => r.detail);
  assert.ok(!plan.some((d) => /^SCAN items\b/.test(d)), plan.join("\n"));
  assert.ok(plan.some((d) => d.includes("items_project_activity")), "the latest activity comes from its index");
});

const MINE = (a) => `(${a}.reporter_email = ?1 OR ${a}.id IN (SELECT duplicate_of FROM items WHERE reporter_email = ?1 AND duplicate_of IS NOT NULL))`;

function counted(db, email) {
  const fresh = db.prepare(`SELECT COALESCE(i.host, '') AS host, COALESCE(i.project_id, 0) AS project,
      sum(i.open) AS open,
      sum(i.activity_at > COALESCE(r.read_at, '')) AS unread,
      sum(EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND lower(cm.author_email) <> lower(?1) AND cm.created_at > COALESCE(r.read_at, ''))) AS replied
    FROM items i LEFT JOIN reads r ON r.actor_email = ?1 AND r.item_id = i.id WHERE ${MINE("i")} GROUP BY 1, 2`.replaceAll("?1", "?")).all(...Array(4).fill(email));
  const tally = db.prepare("SELECT host, project_id AS project, open_n AS open, unread_n AS unread, replied_n AS replied FROM follow_counts WHERE email = ? AND (open_n <> 0 OR unread_n <> 0 OR replied_n <> 0)").all(email);
  const norm = (rows) => rows.map((r) => ({ ...r })).filter((r) => r.open || r.unread || r.replied).sort((a, b) => (a.host + a.project < b.host + b.project ? -1 : 1));
  return { fresh: norm(fresh), tally: norm(tally) };
}

function sameCounts(db, said) {
  for (const email of ["ada@example.com", "grace@example.com"]) {
    const { fresh, tally } = counted(db, email);
    assert.deepEqual(tally, fresh, `${email} after ${said}`);
  }
}

test("a person's own, unread and replied counts come from a stored tally that matches a fresh count after every write", () => {
  const db = migrated(root);
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Site', ?), (2, 'Shop', ?)").run(AT, AT);
  addItems(db, 12);
  db.exec("UPDATE items SET project_id = 1 + (id % 2), host = CASE WHEN id % 3 = 0 THEN 'shop.example.com' ELSE 'example.com' END");
  db.exec("UPDATE items SET reporter_email = 'grace@example.com' WHERE id IN (10, 11, 12)");
  sameCounts(db, "filing");
  const steps = [
    ["Ada reads two cards", "INSERT INTO reads (actor_email, item_id, read_at) VALUES ('ada@example.com', 1, '2026-12-05T10:00:00.000Z'), ('ada@example.com', 2, '2026-12-05T10:00:00.000Z')"],
    ["Grace replies on one", "INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (1, 'r1', 'grace@example.com', 'Grace', 0, 'b', 0, '2026-12-05T11:00:00.000Z')"],
    ["the card moves on", "UPDATE items SET activity_at = '2026-12-05T11:00:00.000Z' WHERE id = 1"],
    ["Ada comments on her own", "INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (2, 'r2', 'ADA@example.com', 'Ada', 0, 'b', 0, '2026-12-05T12:00:00.000Z')"],
    ["Ada reads it again", "UPDATE reads SET read_at = '2026-12-05T12:30:00.000Z' WHERE actor_email = 'ada@example.com' AND item_id = 1"],
    ["a card closes", "UPDATE items SET open = 0, resolution = 'fixed', closed_at = '2026-12-05T13:00:00.000Z' WHERE id = 3"],
    ["it opens again", "UPDATE items SET open = 1, resolution = NULL, closed_at = NULL WHERE id = 3"],
    ["Grace's card is a duplicate of Ada's", "UPDATE items SET duplicate_of = 4 WHERE id = 10"],
    ["Ada's card moves project and host", "UPDATE items SET project_id = 2, host = 'shop.example.com' WHERE id = 4"],
    ["the duplicate is undone", "UPDATE items SET duplicate_of = NULL WHERE id = 10"],
    ["a card changes hands", "UPDATE items SET reporter_email = 'grace@example.com' WHERE id = 5"],
    ["Grace files a duplicate of her own", "UPDATE items SET duplicate_of = 11 WHERE id = 12"],
    ["a reply is deleted", "DELETE FROM comments WHERE client_uid = 'r1'"],
    ["a read is forgotten", "DELETE FROM reads WHERE actor_email = 'ada@example.com' AND item_id = 2"],
    ["a card is deleted", "DELETE FROM items WHERE id = 6"],
    ["the card a duplicate points at is deleted", "DELETE FROM items WHERE id = 11"],
  ];
  for (const [said, sql] of steps) {
    db.exec(sql);
    sameCounts(db, said);
  }
  assert.ok(counted(db, "ada@example.com").tally.some((r) => r.unread > 0), "the walk leaves something unread");
});

test("a space's existing cards are counted when the tally first arrives", () => {
  const db = migrated(root, "0036");
  addItems(db, 8);
  db.exec("UPDATE items SET reporter_email = 'grace@example.com', duplicate_of = 2 WHERE id = 8");
  db.exec("INSERT INTO reads (actor_email, item_id, read_at) VALUES ('ada@example.com', 1, '2026-12-06T00:00:00.000Z'), ('grace@example.com', 2, '2026-12-01T00:00:00.000Z')");
  db.exec("INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (2, 'q', 'ada@example.com', 'Ada', 0, 'b', 0, '2026-12-02T00:00:00.000Z')");
  migrateFrom(db, "0036");
  sameCounts(db, "the migration");
  assert.equal(db.prepare("SELECT replied_n FROM follow_counts WHERE email = 'grace@example.com'").get().replied_n, 1);
});

test("a restore that writes a duplicate before the card it points at still counts it for the duplicate's filer", () => {
  const db = migrated(root);
  db.exec("PRAGMA foreign_keys = OFF");
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, duplicate_of)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, 't', '', '', '', '', ?, 'x', '{}', '{}', '[]', '', ?, ?, ?, ?, ?)`);
  add.run(1, "u1", "grace@example.com", AT, AT, AT, AT, 2);
  add.run(2, "u2", "ada@example.com", AT, AT, AT, AT, null);
  sameCounts(db, "the restore");
  assert.equal(db.prepare("SELECT open_n FROM follow_counts WHERE email = 'grace@example.com'").get().open_n, 2);
});

function fakeCache() {
  const kept = new Map();
  return {
    kept,
    match: async (req) => (kept.has(req.url) ? new Response(kept.get(req.url)) : undefined),
    put: async (req, res) => kept.set(req.url, await res.text()),
  };
}

function boardSpace() {
  const db = migrated(root);
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Site', ?), (2, 'Shop', ?)").run(AT, AT);
  const lanes = db.prepare("SELECT bc.label_id AS id FROM board_columns bc ORDER BY bc.position").all().map((r) => r.id);
  const done = lanes[lanes.length - 1];
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, host, mark)
    VALUES (?, ?, 'bug', ?, ?, 't', '', '', '/', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', ?, ?, ?, ?, ?, ?, ?, 'example.com', ?)`);
  const pos = db.prepare("INSERT INTO board_positions (board_id, item_id, label_id, key) VALUES (1, ?, ?, ?)");
  for (let id = 1; id <= 40; id++) {
    const open = id <= 24;
    const label = open ? lanes[id % 5] : done;
    const closed = open ? null : `2026-${id % 2 ? "11" : "06"}-${String(1 + (id % 27)).padStart(2, "0")}T09:00:00.000Z`;
    add.run(id, `u${id}`, label, open ? 1 : 0, AT, AT, AT, AT, closed, open ? null : "fixed", 1 + (id % 2), open ? null : id % 3 ? "check" : "cross");
    if (open) pos.run(id, label, `k${String(id).padStart(3, "0")}`);
  }
  db.exec("INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at) SELECT id, 'ada@example.com', 0, 'created', '{}', 0, created_at FROM items");
  return { db, lanes, done };
}

test("a board read from its snapshot and the cards changed since is the board read fresh, through moves, closes and deletes", async () => {
  const { db, lanes, done } = boardSpace();
  const cache = fakeCache();
  globalThis.caches = { default: cache };
  try {
    let now = "2026-12-06T10:00:00.000Z";
    const later = (ms) => (now = new Date(Date.parse(now) + ms).toISOString());
    const pending = [];
    const seen = [];
    const DB = d1(db, { seen });
    const warm = [];
    const c = () => ({ env: { DB }, now, url: new URL("https://p99.example.com/_p99/v1/board"), ctx: { waitUntil: (p) => pending.push(p) }, dir: { projects: new Map([[1, { name: "Site" }], [2, { name: "Shop" }]]) } });
    const v = { all: true, host: null, projects: null };
    const views = [
      [{ projects: [], hosts: [], source: null, statuses: [] }, doneCut(new URLSearchParams("done=5"), now)],
      [{ projects: ["Shop"], hosts: [], source: null, statuses: [] }, doneCut(new URLSearchParams("done=5"), now)],
      [{ projects: [], hosts: [], source: null, statuses: [] }, null],
    ];
    const placed = (rows) => placeRows(rows.map((r) => ({ ...r }))).sort((a, b) => a.id - b.id);
    const check = async (said) => {
      for (const [filter, cut] of views) {
        seen.length = 0;
        const snap = await snapRows(c(), v, filter, cut);
        warm.push([said, seen.some((q) => q.sql.includes("FROM gone_items WHERE seq >")) && !seen.some((q) => /LIMIT max\(/.test(q.sql))]);
        await Promise.all(pending.splice(0));
        const fresh = await freshRows(c(), v, filter, cut, null);
        assert.deepEqual(placed(snap.rows), placed(fresh.rows), `cards ${said} (${JSON.stringify(filter.projects)}, ${cut ? "cut" : "all"})`);
        if (cut) assert.deepEqual(snap.groups.map((g) => ({ ...g, year: String(g.year) })), fresh.groups.map((g) => ({ ...g, year: String(g.year) })), `Done's counts ${said}`);
        assert.deepEqual(snap.cursor, fresh.cursor);
      }
    };
    await check("on the first read");
    assert.equal(cache.kept.size, views.length, "each view keeps its snapshot");
    const step = async (said, ...sql) => {
      later(120000);
      for (const q of sql) db.prepare(q.replaceAll("$NOW", now)).run();
      await check(said);
    };
    await step("after a move", `UPDATE items SET label_id = ${lanes[2]}, updated_at = '$NOW' WHERE id = 3`, `UPDATE board_positions SET label_id = ${lanes[2]}, key = 'a000' WHERE item_id = 3`);
    await step("after a reorder that rewrites its neighbours' keys", `UPDATE items SET updated_at = '$NOW' WHERE id = 7`, "UPDATE board_positions SET key = 'z' || key WHERE label_id = (SELECT label_id FROM items WHERE id = 7)");
    await step("after a card closes", `UPDATE items SET open = 0, label_id = ${done}, resolution = 'fixed', closed_at = '$NOW', mark = 'check', updated_at = '$NOW' WHERE id = 4`, "DELETE FROM board_positions WHERE item_id = 4");
    await step("after someone else changes a card", "INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at) VALUES (5, 'grace@example.com', 1, 'assignee', '{}', 0, '$NOW')", "UPDATE items SET assignee = 'grace@example.com' WHERE id = 5");
    await step("after a card is deleted", "DELETE FROM board_positions WHERE item_id = 6", "DELETE FROM events WHERE item_id = 6", "DELETE FROM items WHERE id = 6");
    await step("after a done card is deleted", "DELETE FROM items WHERE id = 30");
    await step("after an old done card opens again", `UPDATE items SET open = 1, label_id = ${lanes[0]}, resolution = NULL, closed_at = NULL, mark = NULL, updated_at = '$NOW' WHERE id = 26`);
    await step("after a card moves project", `UPDATE items SET project_id = 2, updated_at = '$NOW' WHERE id = 9`);
    await step("after a new card", `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name, reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id, host)
      VALUES (41, 'u41', 'task', ${lanes[0]}, 1, 'n', '', '', '/', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', '$NOW', '$NOW', '$NOW', '$NOW', 2, 'example.com')`);
    await step("after nothing changed");
    const cold = warm.filter(([said, w]) => !w).map(([said]) => said);
    assert.deepEqual([...new Set(cold)], ["on the first read"], "after the first read every board comes from its snapshot and what changed");
  } finally {
    delete globalThis.caches;
  }
});
