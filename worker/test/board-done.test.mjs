import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import { doneCut, getOneBoard } from "../src/one-board.js";
import { d1 } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-12-05T09:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false, via: null };

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new Failure(status, message);
};
const KIND_PREFIXES = { bug: "BUG", feature: "FTR", task: "TSK" };
const keyOf = (kind, id) => `${KIND_PREFIXES[kind] || "BUG"}-${id}`;
useKit({ KIND_PREFIXES, clean: (v) => v, fail, json: (status, body) => ({ status, body }), keyOf, requireEmptyBody: () => {} });

const LANE = { new: "New", planned: "Planned", validating: "Validating", done: "Done" };
const day = (n) => new Date(Date.parse(NOW) - n * 864e5).toISOString();

function space(cards) {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  const dir = join(root, "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Shop', ?), (2, 'Docs', ?)").run(NOW, NOW);
  db.prepare("INSERT INTO people (email, username, created_at) VALUES (?, 'ada', ?)").run(ADA.email, NOW);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, mark)
    VALUES (?, ?, ?, (SELECT id FROM labels WHERE name = ?), ?, ?, '', '', '', '', ?, ?, '{}', '{}', '[]', '', ?, ?, ?, ?, ?, ?, ?, ?)`);
  cards.forEach((c, n) => {
    const done = c.lane === "done";
    const at = c.done ?? day(1);
    add.run(n + 1, `u${n + 1}`, c.kind ?? "task", LANE[c.lane], done ? 0 : 1, c.title ?? `Card ${n + 1}`, ADA.email, ADA.name, at, at, at, at, done ? at : null, done ? "fixed" : null, c.project ?? 1, c.mark ?? (done ? "check" : null));
  });
  db.exec("UPDATE items SET search_text = lower(title || ' ' || body)");
  const env = { DB: d1(db) };
  const dir2 = { hosts: new Map(), projects: new Map([[1, { id: 1, name: "Shop" }], [2, { id: 2, name: "Docs" }]]) };
  const read = async (path) => {
    const c = { env, actor: { ...ADA }, browser: false, scope: { all: true, host: null }, reach: { all: true, projects: null }, dir: dir2, url: new URL(`https://p99.example.com${path}`), now: NOW, pushes: [] };
    return (await getOneBoard(c)).body;
  };
  read.db = db;
  return read;
}

const many = (n, extra) => Array.from({ length: n }, (_, i) => ({ lane: "done", done: day(400 + i), ...extra(i) }));

test("without done the board answers every card as before and no done figures", async () => {
  const board = space([{ lane: "new" }, ...many(80, () => ({}))]);
  const got = await board("/board");
  assert.equal(got.cards.length, 81);
  assert.equal(got.done, undefined);
});

test("with done the board answers every open card, the most recent Done cards and the Done figures in groups", async () => {
  const board = space([
    { lane: "new" },
    { lane: "planned" },
    { lane: "validating", project: 2 },
    { lane: "done", done: day(3), title: "Last week" },
    ...many(80, (i) => ({ project: i % 4 === 0 ? 2 : 1, mark: i % 5 === 0 ? "cross" : "check" })),
  ]);
  const got = await board("/board?done=10");
  const open = got.cards.filter((c) => c.status !== "done");
  const done = got.cards.filter((c) => c.status === "done");
  assert.equal(open.length, 3, "every open card");
  assert.equal(done.length, 10, "the ten most recent Done cards");
  assert.equal(done.map((c) => c.done_at).sort().reverse()[0], day(3), "the newest first");
  assert.ok(done.every((c) => c.done_at >= day(408)), "and only the newest ten");
  assert.equal(got.done.count, 81, "the Done figure counts every Done card");
  assert.equal(got.done.q, "");
  const sum = (pick) => got.done.groups.filter(pick).reduce((n, g) => n + g.n, 0);
  assert.equal(sum((g) => g.project === "Docs"), 20);
  assert.equal(sum((g) => g.project === "Shop"), 61);
  assert.equal(sum((g) => g.mark === "cross"), 16);
  assert.equal(sum((g) => g.year === 2026), 1, "a group carries the year a card was done");
  assert.equal(sum((g) => g.year === 2025), 80);
});

test("with done every card done in the last 35 days comes too, however many", async () => {
  const board = space([{ lane: "new" }, ...Array.from({ length: 30 }, (_, i) => ({ lane: "done", done: day(1 + i) })), ...many(40, () => ({}))]);
  const got = await board("/board?done=5");
  assert.equal(got.cards.filter((c) => c.status === "done").length, 30);
  assert.equal(got.done.count, 70);
});

test("q finds Done cards on the server by key, title, project and kind, and the figures follow it", async () => {
  const board = space([
    { lane: "new", title: "Basket forgets the coupon" },
    { lane: "done", done: day(500), title: "Coupon box hides on phones" },
    { lane: "done", done: day(501), title: "Proofread the guide", project: 2 },
    { lane: "done", done: day(502), title: "Old bug", kind: "bug" },
    ...many(60, () => ({})),
  ]);
  const titles = async (q) => (await board(`/board?done=5&q=${encodeURIComponent(q)}`)).cards.filter((c) => c.status === "done").map((c) => c.title);
  assert.deepEqual(await titles("coupon"), ["Coupon box hides on phones"]);
  assert.deepEqual(await titles("docs"), ["Proofread the guide"]);
  assert.deepEqual(await titles("bug-4"), ["Old bug"]);
  assert.deepEqual(await titles("bug"), ["Old bug"]);
  assert.deepEqual(await titles("COUPON phones"), ["Coupon box hides on phones"]);
  const got = await board("/board?done=5&q=coupon");
  assert.equal(got.done.count, 1);
  assert.equal(got.done.q, "coupon");
  assert.equal(got.cards.filter((c) => c.status !== "done").length, 1, "open cards still all come; the board filters those itself");
});

test("done keeps the project filter in its figures", async () => {
  const board = space([{ lane: "new", project: 2 }, ...many(12, (i) => ({ project: i < 4 ? 2 : 1 }))]);
  const got = await board("/board?done=2&project=Docs");
  assert.deepEqual(got.cards.map((c) => c.project), ["Docs", "Docs", "Docs"]);
  assert.equal(got.done.count, 4);
  const both = await board("/board?done=2&project=Docs&project=Shop");
  assert.deepEqual([both.cards.filter((c) => c.status !== "done").length, both.done.count], [1, 12]);
});

test("done and q refuse what they can't read", () => {
  const params = (q) => new URLSearchParams(q);
  assert.equal(doneCut(params(""), NOW), null);
  assert.throws(() => doneCut(params("q=coupon"), NOW), /q goes with done/);
  assert.throws(() => doneCut(params("done=ten"), NOW), /done must be a whole number/);
  assert.throws(() => doneCut(params("done=-1"), NOW), /done must be a whole number/);
  assert.throws(() => doneCut(params(`done=5&q=${"x".repeat(201)}`), NOW), /q must be at most 200/);
  assert.deepEqual(doneCut(params("done=50&q=  Coupon  Box "), NOW), { n: 50, since: "2026-10-31T09:00:00.000Z", q: "Coupon  Box", words: ["coupon", "box"] });
});

test("with done the open cards come exactly as the whole board answers them, lane places, people and projects alike", async () => {
  const board = space([
    { lane: "new", project: 2 },
    { lane: "new" },
    { lane: "planned" },
    { lane: "new", project: 2 },
    { lane: "validating" },
    ...many(20, (i) => ({ project: i % 2 === 0 ? 2 : 1 })),
  ]);
  for (const filter of ["", "&project=Docs", "&project=Docs&project=Shop"]) {
    const whole = (await board(`/board?${filter.slice(1)}`)).cards.filter((c) => c.status !== "done");
    const cut = (await board(`/board?done=5${filter}`)).cards.filter((c) => c.status !== "done");
    assert.deepEqual(cut, whole, filter || "no filter");
  }
});

test("since answers every open card and only the Done cards changed or added after the cursor, with a new cursor", async () => {
  const board = space([{ lane: "new" }, { lane: "planned" }, ...many(30, () => ({}))]);
  const whole = await board("/board");
  assert.equal(whole.cards.length, 32);
  assert.match(whole.cursor, /^\d{4}-.+Z\|32\|0$/);
  const quiet = await board(`/board?since=${encodeURIComponent(whole.cursor)}`);
  assert.deepEqual(quiet.cards.map((c) => c.key), ["TSK-1", "TSK-2"], "nothing Done changed: only the open cards");
  board.db.prepare("UPDATE items SET title = 'Renamed', updated_at = ? WHERE id = 10").run("2026-12-05T10:00:00.000Z");
  board.db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, mark)
    SELECT 33, 'u33', kind, label_id, 0, 'Imported long ago', body, page_url, page_path, page_title, reporter_email, reporter_name, reporter_json, context_json,
      marks_json, search_text, activity_at, public_activity_at, '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', '2020-01-02T00:00:00.000Z', 'fixed', 1, 'check' FROM items WHERE id = 10`).run();
  const next = await board(`/board?since=${encodeURIComponent(whole.cursor)}`);
  assert.deepEqual(next.cards.map((c) => [c.key, c.title]), [["TSK-1", "Card 1"], ["TSK-2", "Card 2"], ["TSK-33", "Imported long ago"], ["TSK-10", "Renamed"]]);
  assert.equal(next.cards[2].created_at, "2020-01-01T00:00:00.000Z");
  assert.equal(next.cursor, "2026-12-05T10:00:00.000Z|33|0");
  assert.equal(next.done, undefined);
  board.db.prepare("UPDATE items SET title = 'Late write', updated_at = ? WHERE id = 11").run("2026-12-05T09:59:30.000Z");
  const late = await board(`/board?since=${encodeURIComponent(next.cursor)}`);
  assert.deepEqual(late.cards.map((c) => c.key), ["TSK-1", "TSK-2", "TSK-11", "TSK-10"], "a write stamped just before the cursor still comes");
});

test("since with done answers only the cards changed after the cursor, the ones that left the view, the Done figures and a new cursor", async () => {
  const board = space([{ lane: "new" }, { lane: "planned" }, { lane: "validating", project: 2 }, ...many(30, (i) => ({ project: i % 3 === 0 ? 2 : 1 }))]);
  board.db.prepare("UPDATE items SET updated_at = '2026-11-01T00:00:00.000Z'").run();
  board.db.prepare("UPDATE items SET updated_at = '2026-11-02T00:00:00.000Z' WHERE id = 5").run();
  const whole = await board("/board?done=5&project=Shop");
  assert.equal(whole.cursor, "2026-11-02T00:00:00.000Z|33|0");
  const quiet = await board(`/board?done=5&project=Shop&since=${encodeURIComponent(whole.cursor)}`);
  assert.deepEqual(quiet.cards.map((c) => c.key), ["TSK-5"], "nothing changed: only the newest write, inside the cursor's minute, comes again");
  assert.deepEqual(quiet.gone, []);
  assert.deepEqual(quiet.done, whole.done, "the Done figures come every time");
  assert.equal(quiet.cursor, whole.cursor);
  board.db.prepare("UPDATE items SET title = 'Renamed', updated_at = ? WHERE id = 1").run("2026-12-05T10:00:00.000Z");
  board.db.prepare("UPDATE items SET project_id = 2, updated_at = ? WHERE id = 2").run("2026-12-05T10:00:00.000Z");
  board.db.prepare("UPDATE items SET mark = 'cross', updated_at = ? WHERE id = 6").run("2026-12-05T10:00:00.000Z");
  const next = await board(`/board?done=5&project=Shop&since=${encodeURIComponent(whole.cursor)}`);
  assert.deepEqual(next.cards.map((c) => [c.key, c.title, c.mark]).sort(), [["TSK-1", "Renamed", null], ["TSK-5", "Card 5", "check"], ["TSK-6", "Card 6", "cross"]]);
  assert.deepEqual(next.gone, ["TSK-2"], "a card moved out of the filter is named so the board drops it");
  assert.equal(next.cursor, "2026-12-05T10:00:00.000Z|33|0");
  assert.equal(next.done.count, whole.done.count);
  assert.equal(next.done.groups.find((g) => g.mark === "cross").n, 1);
});

test("the stored Done figures stay exact through closes, reopens, marks, moves, deletes and imports", async () => {
  const board = space([{ lane: "new" }, { lane: "planned", project: 2 }, ...many(40, (i) => ({ project: i % 4 === 0 ? 2 : 1, mark: i % 5 === 0 ? "cross" : "check" }))]);
  const db = board.db;
  const fresh = () =>
    db.prepare(`SELECT (SELECT name FROM projects p WHERE p.id = i.project_id) AS project, i.mark, CAST(substr(i.closed_at, 1, 4) AS INTEGER) AS year, count(*) AS n
      FROM items i WHERE i.open = 0 AND i.closed_at IS NOT NULL GROUP BY 1, 2, 3`).all().map((g) => ({ ...g }));
  const tidy = (groups) => groups.map((g) => `${g.project}|${g.mark}|${g.year}|${g.n}`).sort();
  const writes = [
    "UPDATE items SET open = 0, resolution = 'fixed', closed_at = '2026-12-04T00:00:00.000Z', mark = 'check', label_id = (SELECT id FROM labels WHERE name = 'Done') WHERE id = 1",
    "UPDATE items SET open = 1, resolution = NULL, closed_at = NULL, mark = NULL, label_id = (SELECT id FROM labels WHERE name = 'New') WHERE id = 5",
    "UPDATE items SET mark = 'cross' WHERE id = 6",
    "UPDATE items SET mark = NULL WHERE id = 7",
    "UPDATE items SET project_id = 2 WHERE id = 8",
    "UPDATE items SET project_id = NULL, host = 'shop.example.com' WHERE id = 9",
    "UPDATE items SET closed_at = '2024-02-02T00:00:00.000Z' WHERE id = 10",
    "UPDATE items SET title = 'Only the title' WHERE id = 11",
    "DELETE FROM items WHERE id = 12",
    `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name, reporter_json, context_json,
      marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, mark)
      SELECT 900 + id, 'imported-' || id, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name, reporter_json, context_json,
      marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, '2023-05-05T00:00:00.000Z', resolution, 2, 'check' FROM items WHERE open = 0 AND id < 30`,
    "UPDATE items SET open = 0, resolution = 'abandoned', closed_at = '2026-12-05T00:00:00.000Z', label_id = (SELECT id FROM labels WHERE name = 'Done') WHERE id = 5",
  ];
  for (const sql of writes) {
    db.prepare(sql).run();
    const got = (await board("/board?done=5")).done;
    const want = fresh();
    assert.deepEqual(tidy(got.groups), tidy(want), sql.slice(0, 60));
    assert.equal(got.count, want.reduce((n, g) => n + g.n, 0));
  }
});

test("a card deleted after the cursor comes back in deleted, once, and the cursor carries the deletion's seq", async () => {
  for (const q of ["", "done=5&"]) {
    const board = space([{ lane: "new" }, { lane: "planned" }, ...many(30, () => ({}))]);
    const whole = await board(`/board?${q}`.replace(/[?&]$/, ""));
    assert.match(whole.cursor, /\|32\|0$/, q);
    assert.equal(whole.deleted, undefined, "a whole board names no deletions");
    board.db.prepare("DELETE FROM items WHERE id IN (2, 12)").run();
    const next = await board(`/board?${q}since=${encodeURIComponent(whole.cursor)}`);
    assert.deepEqual(next.deleted, [2, 12], `${q}the deleted cards are named`);
    assert.ok(!next.cards.some((c) => c.key === "TSK-2" || c.key === "TSK-12"));
    assert.match(next.cursor, /\|32\|2$/, `${q}the cursor moves past the deletions`);
    const after = await board(`/board?${q}since=${encodeURIComponent(next.cursor)}`);
    assert.deepEqual(after.deleted, [], `${q}a deletion is named once`);
    const old = await board(`/board?${q}since=${encodeURIComponent(whole.cursor.replace(/\|0$/, ""))}`);
    assert.deepEqual(old.deleted, [2, 12], `${q}a cursor from before the seq names every deletion`);
    const plan = board.db.prepare("EXPLAIN QUERY PLAN SELECT seq, item_id FROM gone_items WHERE seq > ? ORDER BY seq").all(0).map((r) => r.detail).join(" ");
    assert.match(plan, /SEARCH gone_items USING INTEGER PRIMARY KEY \(rowid>\?\)/, "it reads only the rows after the cursor");
  }
});

test("since refuses what isn't a cursor", async () => {
  const board = space([{ lane: "new" }]);
  for (const bad of ["yesterday", "2026-12-05|x", "|"]) await assert.rejects(board(`/board?since=${encodeURIComponent(bad)}`), /since must be the cursor/);
  assert.equal((await board(`/board?since=${encodeURIComponent("|0")}`)).cards.length, 1, "an empty space's cursor reads back");
});
