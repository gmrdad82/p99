import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { reachesItem } from "../src/grants.js";
import { REPORT_ROUTES, dismissReport, listBlocks, listReports, postReport, putBlock, deleteBlock } from "../src/reports.js";
import { deleteComment, deleteIssue } from "../src/deletes.js";
import { getWaiting } from "../src/needs-you.js";
import { noteStatements } from "../src/tallies.js";
import { d1, migrated, r2 } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-19T09:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false, via: null };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false, via: null };
const ALAN = { email: "alan@example.com", name: "Alan Turing", agent: false, via: null };
const LENA = { email: "lena@example.com", name: "Lena Brandt", agent: false, via: null };
const OWNER = { manager: true, edit: true, reach: { all: true, projects: null } };
const EDITOR = { manager: false, edit: true, reach: { all: true, projects: null } };
const VIEWER = { manager: false, edit: false, reach: { all: false, projects: [1] } };
const LIMIT = 20;

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const outside = (c, row) => !reachesItem(c.reach, row);

useKit({
  clean: (v) => v,
  fail: (status, message) => {
    throw new Failure(status, message);
  },
  json: (status, body) => ({ status, body }),
  keyOf: (kind, id) => `BUG-${id}`,
  readJson: async (c) => c.body ?? {},
  requireEmptyBody: () => {},
  outside,
  loadOwnItem: async (c, raw) => {
    const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?1").bind(K.parseKey(raw)).first();
    if (!row || outside(c, row)) K.fail(404, "no such card");
    return row;
  },
  loadItem: async (c, raw) => K.loadOwnItem(c, raw),
  push: (c, type, row, extra = {}) => c.pushes.push({ type, key: `BUG-${row.id}`, ...extra }),
  sendMail: (c, row, detail) => c.outbox.push({ item_id: row.id, detail }),
  usageQuery: (c, field) => (c.manager ? null : c.env.DB.prepare(`SELECT ${field} AS used FROM usage WHERE actor_email = ?1 AND day = ?2`).bind(c.actor.email, c.now.slice(0, 10))),
  checkUsage: (c, field, amount, row) => {
    if (!c.manager && (row ? row.used : 0) + amount > LIMIT) K.fail(429, `today's limit of ${field} is reached`);
  },
  usageStatement: (c, field, amount) =>
    c.env.DB.prepare(`INSERT INTO usage (actor_email, day, ${field}) VALUES (?1, ?2, ?3) ON CONFLICT (actor_email, day) DO UPDATE SET ${field} = ${field} + excluded.${field}`).bind(
      c.actor.email,
      c.now.slice(0, 10),
      amount,
    ),
});

function world(cards = 3) {
  const db = migrated(root);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id)
    VALUES (?, ?, 'bug', (SELECT id FROM labels WHERE role = 'inbox'), 1, ?, '', '', '', '', 'lena@example.com', 'Lena', '{}', '{}', '[]', '', ?, ?, ?, ?, ?)`);
  for (let id = 1; id <= cards; id++) add.run(id, `u${id}`, `Card ${id}`, AT, AT, AT, AT, id === 2 ? 2 : 1);
  for (const [p, u, role, grant] of [[ADA, "ada", "owner", '{"space":true}'], [GRACE, "grace", "editor", '{"space":true}'], [ALAN, "alan", "viewer", '{"projects":[1]}'], [LENA, "lena.b", "editor", '{"space":true}']]) {
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(p.email, u, AT, p.name);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, grant_json, role) VALUES (?, 'h', ?, ?, ?, 'test', ?, ?)").run(`hash-${u}`, p.name, p.email, AT, grant, role);
  }
  const comment = (id, item, who, body, extra = {}) =>
    db.prepare(`INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at, parent_id)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`).run(id, item, `c${id}`, who.email, who.name, body, extra.internal ? 1 : 0, AT, extra.parent ?? null);
  comment(101, 1, LENA, "Buy cheap watches at example.com now ".repeat(6));
  comment(102, 1, GRACE, "A reply to the spam.", { parent: 101 });
  comment(103, 1, ADA, "An Owner's internal note.", { internal: true });
  db.prepare(`INSERT INTO attachments (item_id, client_uid, comment_id, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at)
    VALUES (1, 'f1', 101, 0, 'file', 'a.png', 'image/png', 3, 'x', 'items/1/f1', 'lena@example.com', ?, ?)`).run(AT, AT);
  db.prepare("INSERT INTO reactions (comment_id, email, emoji, created_at) VALUES (101, 'grace@example.com', '👍', ?)").run(AT);
  db.prepare("INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at) VALUES (1, 'lena@example.com', 'comment', ?, 0, ?)").run(JSON.stringify({ comment_id: 101, internal: false }), AT);
  db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES ('ada@example.com', 1, 101, ?, 'mention')").run(AT);
  db.exec("UPDATE items SET comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id), public_comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id AND c.internal = 0), attachment_count = (SELECT count(*) FROM attachments a WHERE a.item_id = items.id)");
  const bucket = r2();
  bucket.objects.set("items/1/f1", { text: "png", size: 3, customMetadata: {} });
  return { db, DB: d1(db), bucket };
}

let tick = 0;
function context(w, actor, rights, extra = {}) {
  tick += 1;
  const now = new Date(Date.parse("2026-12-19T10:00:00.000Z") + tick * 1000).toISOString();
  return { env: { DB: w.DB, BUCKET: w.bucket, SPACE_NAME: "Juniper Goods" }, actor: { ...actor }, now, pushes: [], outbox: [], browser: true, ...rights, dir: { projects: new Map() }, url: new URL("https://p99.example.com/reports"), ...extra };
}

async function attempt(run) {
  try {
    return await run();
  } catch (error) {
    if (Number.isInteger(error && error.status)) return { status: error.status, body: { message: error.message } };
    throw error;
  }
}

const report = (w, actor, rights, key, body) => {
  const c = context(w, actor, rights, { body });
  return attempt(() => postReport(c, key)).then((r) => Object.assign(r, { c }));
};

test("Owners, Editors and Viewers flag a card or a comment they reach; the answer thanks them and names only them", async () => {
  const w = world();
  const byEditor = await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "spam", note: "" });
  assert.equal(byEditor.status, 201);
  assert.deepEqual(Object.keys(byEditor.body.report), ["id", "key", "title", "comment", "excerpt", "author", "reason", "note", "at", "state", "by"]);
  assert.equal(byEditor.body.report.key, "BUG-1");
  assert.equal(byEditor.body.report.comment, 101);
  assert.equal(Array.from(byEditor.body.report.excerpt).length, 140);
  assert.ok(byEditor.body.report.excerpt.endsWith("…"));
  assert.deepEqual(byEditor.body.report.author, { username: "lena.b", name: "Lena Brandt" });
  assert.deepEqual(byEditor.body.report.by, { username: "grace", name: "Grace Hopper" });
  assert.equal(byEditor.body.report.state, "open");
  assert.equal(byEditor.body.said, "Thanks. The Owners of Juniper Goods will look at it. Only they see that it came from you.");
  const byViewer = await report(w, ALAN, VIEWER, "BUG-1", { comment: null, reason: "abuse", note: "Rude title." });
  assert.equal(byViewer.status, 201);
  assert.equal(byViewer.body.report.excerpt, null);
  assert.deepEqual(byViewer.body.report.author, { username: "lena.b", name: "Lena Brandt" }, "a card's author is whoever filed it");
  const byOwner = await report(w, ADA, OWNER, "BUG-3", { reason: "other" });
  assert.equal(byOwner.status, 201);
  assert.equal((await report(w, ALAN, VIEWER, "BUG-2", { reason: "spam" })).status, 404, "a Viewer reaches only the cards in their reach");
  assert.equal((await report(w, ALAN, VIEWER, "BUG-1", { comment: 999, reason: "spam" })).status, 404);
  assert.equal((await report(w, GRACE, EDITOR, "BUG-3", { comment: 101, reason: "spam" })).status, 404, "a comment on another card");
  for (const body of [{ reason: "rude" }, { reason: "spam", note: "x".repeat(501) }, { reason: "spam", comment: "101" }, { reason: "spam", comment: 0 }]) {
    assert.equal((await report(w, GRACE, EDITOR, "BUG-1", body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(byEditor.c.outbox.map((o) => [o.item_id, o.detail]), [[1, { what: "report", comment: 101, reason: "spam" }]]);
  assert.deepEqual(byEditor.c.hooked.map((e) => [e.type, e.key, e.comment, e.reason]), [["report", "BUG-1", 101, "spam"]]);
  assert.deepEqual(byEditor.c.pushes, [], "nothing goes to the live boards, so no one learns who flagged it");
});

test("flagging the same thing again answers the open one, with no second row and no second notice", async () => {
  const w = world();
  const first = await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "spam" });
  const again = await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "abuse", note: "Again." });
  assert.equal(again.status, 200);
  assert.equal(again.body.report.id, first.body.report.id);
  assert.equal(again.body.report.reason, "spam");
  assert.deepEqual(again.c.outbox, []);
  assert.equal(again.c.hooked, undefined);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM reports").get().n, 1);
  const card = await report(w, GRACE, EDITOR, "BUG-1", { reason: "spam" });
  assert.equal(card.status, 201, "the card itself is another target");
  const other = await report(w, ALAN, VIEWER, "BUG-1", { comment: 101, reason: "spam" });
  assert.equal(other.status, 201, "another person flags the same comment");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM usage WHERE actor_email = 'grace@example.com'").get().n, 1);
});

test("a person flags at most 20 things a day; Owners are not counted", async () => {
  const w = world(25);
  for (let n = 1; n <= LIMIT; n++) assert.equal((await report(w, GRACE, EDITOR, `BUG-${n === 2 ? 25 : n}`, { reason: "spam" })).status, 201);
  const over = await report(w, GRACE, EDITOR, "BUG-21", { reason: "spam" });
  assert.equal(over.status, 429);
  assert.match(over.body.message, /^today's limit of reports is reached$/);
  assert.equal((await report(w, GRACE, EDITOR, "BUG-1", { reason: "spam" })).status, 200, "a repeat still answers");
  for (let n = 1; n <= LIMIT + 2; n++) assert.notEqual((await report(w, ADA, OWNER, `BUG-${n}`, { reason: "other" })).status, 429);
});

test("only Owners list and dismiss; open ones come newest first, all=1 adds the closed ones after them", async () => {
  const w = world();
  const a = await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "spam" });
  const b = await report(w, ALAN, VIEWER, "BUG-1", { reason: "abuse", note: "Rude." });
  const c = await report(w, GRACE, EDITOR, "BUG-2", { reason: "other" });
  for (const rights of [EDITOR, VIEWER]) {
    assert.equal((await attempt(() => listReports(context(w, GRACE, rights)))).status, 403);
    assert.equal((await attempt(() => dismissReport(context(w, GRACE, rights), String(a.body.report.id)))).status, 403);
  }
  const listed = await listReports(context(w, ADA, OWNER));
  assert.deepEqual(listed.body.reports.map((r) => r.id), [c.body.report.id, b.body.report.id, a.body.report.id]);
  assert.deepEqual(listed.body.reports[1].by, { username: "alan", name: "Alan Turing" });
  const narrow = await listReports(context(w, ADA, { ...OWNER, reach: { all: false, projects: [1] } }));
  assert.deepEqual(narrow.body.reports.map((r) => r.key), ["BUG-1", "BUG-1"], "an Owner of some projects sees the ones in reach");
  const dismissed = await dismissReport(context(w, ADA, OWNER), String(b.body.report.id));
  assert.equal(dismissed.body.report.state, "dismissed");
  assert.equal(w.db.prepare("SELECT closed_by FROM reports WHERE id = ?").get(b.body.report.id).closed_by, "ada@example.com");
  assert.equal((await dismissReport(context(w, ADA, OWNER), String(b.body.report.id))).body.report.state, "dismissed", "dismissing twice is fine");
  assert.equal((await attempt(() => dismissReport(context(w, ADA, OWNER), "999"))).status, 404);
  assert.deepEqual((await listReports(context(w, ADA, OWNER))).body.reports.map((r) => r.id), [c.body.report.id, a.body.report.id]);
  const every = await listReports(context(w, ADA, OWNER, { url: new URL("https://p99.example.com/reports?all=1") }));
  assert.deepEqual(every.body.reports.map((r) => [r.id, r.state]), [[c.body.report.id, "open"], [a.body.report.id, "open"], [b.body.report.id, "dismissed"]]);
});

test("an Owner deletes a comment: its files, reactions, event and mentions go, replies stay, tallies drop and its reports are removed", async () => {
  const w = world();
  const flagged = await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "spam" });
  await report(w, ALAN, VIEWER, "BUG-1", { comment: 101, reason: "abuse" });
  const dismissed = await report(w, ADA, OWNER, "BUG-1", { comment: 101, reason: "other" });
  await dismissReport(context(w, ADA, OWNER), String(dismissed.body.report.id));
  assert.equal((await attempt(() => deleteComment(context(w, GRACE, EDITOR), "BUG-1", "101"))).status, 403);
  assert.equal((await attempt(() => deleteComment(context(w, ADA, OWNER), "BUG-3", "101"))).status, 404, "the comment must be on that card");
  const c = context(w, ADA, OWNER);
  const done = await deleteComment(c, "BUG-1", "101");
  assert.deepEqual(done, { status: 200, body: { key: "BUG-1", comment: 101, files: 1, reports: 2 } });
  const q = (sql) => w.db.prepare(sql).all().map((r) => ({ ...r }));
  assert.deepEqual(q("SELECT id, parent_id FROM comments ORDER BY id"), [{ id: 102, parent_id: null }, { id: 103, parent_id: null }]);
  assert.deepEqual(q("SELECT comment_count, public_comment_count, attachment_count FROM items WHERE id = 1"), [{ comment_count: 2, public_comment_count: 1, attachment_count: 0 }]);
  assert.deepEqual(q("SELECT * FROM attachments"), []);
  assert.deepEqual(q("SELECT * FROM reactions"), []);
  assert.deepEqual(q("SELECT * FROM mentions"), []);
  assert.deepEqual(q("SELECT kind FROM events WHERE item_id = 1"), []);
  assert.equal(w.bucket.objects.has("items/1/f1"), false);
  assert.deepEqual(q("SELECT * FROM deletions"), []);
  assert.deepEqual(q("SELECT id, state FROM reports ORDER BY id").map((r) => r.state), ["removed", "removed", "dismissed"]);
  assert.equal(q(`SELECT closed_by FROM reports WHERE id = ${flagged.body.report.id}`)[0].closed_by, "ada@example.com");
  assert.deepEqual(c.pushes, [{ type: "change", key: "BUG-1", what: ["comment"], comment: 101, deleted: true }]);
  assert.equal((await attempt(() => deleteComment(context(w, ADA, OWNER), "BUG-1", "101"))).status, 404);
});

test("deleting a card drops its reports with it", async () => {
  const w = world();
  await report(w, GRACE, EDITOR, "BUG-1", { comment: 101, reason: "spam" });
  await report(w, GRACE, EDITOR, "BUG-2", { reason: "spam" });
  const c = context(w, ADA, OWNER, { request: { method: "DELETE" } });
  assert.equal((await deleteIssue(c, "BUG-1")).status, 200);
  assert.deepEqual(w.db.prepare("SELECT item_id FROM reports").all().map((r) => r.item_id), [2]);
});

test("blocks are a person's own: listed only to them, idempotent, never of yourself or of no one", async () => {
  const w = world();
  const put = (who, name) => attempt(() => putBlock(context(w, who, EDITOR), name));
  const first = await put(GRACE, "lena.b");
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body.blocked), ["username", "name", "at"]);
  assert.equal(first.body.blocked.name, "Lena Brandt");
  const again = await put(GRACE, "%40lena.b");
  assert.equal(again.body.blocked.at, first.body.blocked.at);
  assert.equal((await put(GRACE, "grace")).status, 400);
  assert.equal((await put(GRACE, "grace")).body.message, "you can't block yourself");
  assert.equal((await put(GRACE, "nobody")).status, 404);
  assert.deepEqual((await listBlocks(context(w, GRACE, EDITOR))).body, { blocked: [{ username: "lena.b", name: "Lena Brandt", at: first.body.blocked.at }] });
  assert.deepEqual((await listBlocks(context(w, ADA, OWNER))).body, { blocked: [] }, "no one else sees Grace's blocks, Owners included");
  assert.deepEqual((await listBlocks(context(w, LENA, EDITOR))).body, { blocked: [] });
  assert.deepEqual((await deleteBlock(context(w, GRACE, EDITOR), "lena.b")).body, { unblocked: "lena.b" });
  assert.deepEqual((await deleteBlock(context(w, GRACE, EDITOR), "lena.b")).body, { unblocked: "lena.b" });
  assert.deepEqual((await listBlocks(context(w, GRACE, EDITOR))).body, { blocked: [] });
});

test("mentions and replies by a blocked person never reach the blocker's waiting list, and blocking clears the ones there", async () => {
  const w = world();
  const keys = async (who) => (await getWaiting(context(w, who, EDITOR))).body.cards.map((c) => [c.key, c.reason]);
  assert.deepEqual(await keys(ADA), [["BUG-1", "mention"]]);
  await putBlock(context(w, ADA, OWNER), "lena.b");
  assert.deepEqual(await keys(ADA), [], "the mention Lena made is gone");
  const say = async (who, item, uid, body, parent = null) => {
    const c = context(w, who, EDITOR);
    await w.DB.batch(noteStatements(c, { id: item }, uid, { body, parent }));
  };
  await say(LENA, 3, "x1", "@ada look at this");
  await say(LENA, 2, "x2", "Answering you.", 103);
  await say(GRACE, 3, "x3", "@ada and from me too");
  assert.deepEqual(await keys(ADA), [["BUG-3", "mention"]], "Grace still reaches Ada; Lena doesn't");
  assert.deepEqual(w.db.prepare("SELECT email FROM mentions WHERE item_id = 2").all(), [], "Lena's reply to Ada's note waits for no one");
  await say(LENA, 2, "x4", "@grace over to you");
  assert.deepEqual(await keys(GRACE), [["BUG-2", "mention"]], "Ada's block hides nothing from Grace");
});

test("the routes are the contract's paths, after /v1 and /api alike", () => {
  const find = (method, path) => REPORT_ROUTES.find(([m, p]) => m === method && p.test(path))?.[2].name ?? null;
  assert.equal(find("POST", "/cards/BUG-12/report"), "postReport");
  assert.equal(find("DELETE", "/cards/BUG-12/comments/5"), "deleteComment");
  assert.equal(find("GET", "/reports"), "listReports");
  assert.equal(find("POST", "/reports/3/dismiss"), "dismissReport");
  assert.equal(find("GET", "/blocks"), "listBlocks");
  assert.equal(find("PUT", "/blocks/lena.b"), "putBlock");
  assert.equal(find("DELETE", "/blocks/lena.b"), "deleteBlock");
  const worker = readFileSync(join(root, "src", "worker.js"), "utf8");
  assert.match(worker, /const CARD_ROUTES = \[[^\]]*\.\.\.REPORT_ROUTES/);
  assert.match(worker, /reports: 20/);
});

test("0051 applies to a space made by every earlier migration and keeps what it holds", () => {
  const db = migrated(root, "0051");
  db.prepare("INSERT INTO usage (actor_email, day, issues, comments, bytes) VALUES ('grace@example.com', '2026-12-19', 3, 4, 5)").run();
  db.exec(readFileSync(join(root, "migrations", "0051_reports_blocks.sql"), "utf8"));
  assert.deepEqual({ ...db.prepare("SELECT * FROM usage").get() }, { actor_email: "grace@example.com", day: "2026-12-19", issues: 3, comments: 4, bytes: 5, reports: 0 });
  const plan = (sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail).join(" | ");
  assert.match(plan("SELECT id FROM reports WHERE state = 'open' ORDER BY id DESC LIMIT 200"), /USING (COVERING )?INDEX reports_state/);
  assert.match(plan("SELECT id FROM reports WHERE item_id = 1 AND comment_id IS NULL AND by_email = 'x' AND state = 'open'"), /USING INDEX reports_item/);
  assert.match(plan("SELECT email FROM blocks WHERE blocked = 'x'"), /USING (COVERING )?INDEX blocks_blocked/);
  assert.match(plan("SELECT blocked FROM blocks WHERE email = 'x'"), /USING (COVERING )?INDEX sqlite_autoindex_blocks_1|USING PRIMARY KEY/);
  assert.throws(() => db.prepare("INSERT INTO reports (item_id, by_email, reason, at) VALUES (1, 'x', 'rude', 'x')").run(), /CHECK/);
});
