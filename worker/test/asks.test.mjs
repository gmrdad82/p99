import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, handlingOf, useKit } from "../src/kit.js";
import { postAnswer, postAsk, postHandling } from "../src/needs-you.js";
import { waitingListStatement } from "../src/cards-read.js";
import { mentionedKeys } from "../src/one-board.js";
import { noteStatements } from "../src/tallies.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-07T09:00:00.000Z";
const LATER = "2026-12-07T10:00:00.000Z";
const LAST = "2026-12-07T11:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false };
const ADAS_CLAUDE = { email: "ada@example.com", name: "Ada Lovelace", agent: true, via: "claude" };

useKit({
  loadOwnItem: async (c, raw) => {
    const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?1").bind(K.parseKey(raw)).first();
    if (!row) K.fail(404, "no such card");
    return row;
  },
  leaveNew: async () => ({ statements: [], tell: () => {} }),
  push: (c, type, row, extra = {}) => c.pushes.push({ type, key: K.keyOf(row.kind, row.id), ...extra }),
});

function world() {
  const db = migrated(root);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, 't', '', '', '', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', ?, ?, ?, ?)`);
  for (let id = 1; id <= 2; id++) add.run(id, `u${id}`, AT, AT, AT, AT);
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(ADA.email, "ada", AT, ADA.name);
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(GRACE.email, "grace", AT, GRACE.name);
  return { db, DB: d1(db) };
}

function context(DB, actor, body = null, now = LATER) {
  const request = new Request("http://localhost/", body === null ? {} : { method: "POST", body: JSON.stringify(body) });
  return { env: { DB }, actor, now, request, pushes: [], browser: false, signed: false, manager: true, edit: true, scope: { all: true, host: null }, reach: { all: true, projects: null } };
}

async function answer(promise) {
  try {
    const response = await promise;
    return { status: response.status, body: await response.json() };
  } catch (error) {
    if (error instanceof K.Failure) return { status: error.status, body: { message: error.message } };
    throw error;
  }
}

const rows = (db, sql, ...args) => db.prepare(sql).all(...args).map((r) => ({ ...r }));

test("an ask waits on the person with its text, survives reading the card, and only the person's answer takes it off", async () => {
  const { db, DB } = world();
  const asked = await answer(postAsk(context(DB, ADAS_CLAUDE, { text: "Grace wants the export in CSV; I propose adding --csv" }), "BUG-1"));
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  assert.deepEqual(rows(db, "SELECT email, reason, ask FROM mentions"), [{ email: ADA.email, reason: "ask", ask: "Grace wants the export in CSV; I propose adding --csv" }]);
  const listed = await waitingListStatement(context(DB, ADA)).all();
  assert.deepEqual(listed.results.map((r) => [r.id, r.why]), [[1, "ask"]]);
  db.prepare("INSERT INTO reads (actor_email, item_id, read_at) VALUES (?, 1, ?)").run(ADA.email, LATER);
  assert.equal(rows(db, "SELECT reason FROM mentions").length, 1, "opening the card leaves the question waiting");
  const byAgent = await answer(postAnswer(context(DB, ADAS_CLAUDE, { go: true }), "BUG-1"));
  assert.equal(byAgent.status, 403, "the reader can't approve its own proposal");
  const went = await answer(postAnswer(context(DB, ADA, { go: true, note: "yes, CSV only" }), "BUG-1"));
  assert.deepEqual(went, { status: 200, body: { key: "BUG-1", go: true, note: "yes, CSV only", ask: "Grace wants the export in CSV; I propose adding --csv" } });
  assert.equal(rows(db, "SELECT * FROM mentions").length, 0);
  const events = rows(db, "SELECT kind, detail_json, actor_agent FROM events ORDER BY id");
  assert.deepEqual(events, [
    { kind: "ask", detail_json: "{}", actor_agent: 1 },
    { kind: "answer", detail_json: JSON.stringify({ go: true, note: "yes, CSV only" }), actor_agent: 0 },
  ], "the colleague sees that Ada was asked and answered, never what was proposed");
  const again = await answer(postAnswer(context(DB, ADA, { go: false }), "BUG-1"));
  assert.equal(again.status, 404);
});

test("the person's own comment on the card also answers the ask", async () => {
  const { db, DB } = world();
  await answer(postAsk(context(DB, ADAS_CLAUDE, { text: "Grace asks for a refund; I propose no" }), "BUG-2"));
  await DB.batch(noteStatements(context(DB, ADA), { id: 2, project_id: null }, "c1", { body: "No refunds, sorry" }));
  assert.equal(rows(db, "SELECT * FROM mentions").length, 0);
});

test("an agent shows working on it, then waiting on the person, until the next comment or move", () => {
  assert.deepEqual(handlingOf("handling", LATER, LATER, "ada"), { state: "working", at: LATER });
  assert.deepEqual(handlingOf("ask", LATER, LATER, "ada"), { state: "waiting", on: "ada", at: LATER });
  assert.equal(handlingOf("ask", LATER, LAST, "ada"), null, "a later comment clears it");
  assert.equal(handlingOf("label", LATER, LATER, "ada"), null, "a move is the last change and clears it");
});

test("handling takes only working, and writes one event that becomes the card's last change", async () => {
  const { db, DB } = world();
  const bad = await answer(postHandling(context(DB, ADAS_CLAUDE, { state: "busy" }), "BUG-1"));
  assert.equal(bad.status, 400);
  const ok = await answer(postHandling(context(DB, ADAS_CLAUDE, { state: "working" }), "BUG-1"));
  assert.deepEqual(ok, { status: 200, body: { key: "BUG-1", state: "working" } });
  assert.deepEqual(rows(db, "SELECT kind, actor_agent FROM events"), [{ kind: "handling", actor_agent: 1 }]);
  assert.equal(rows(db, "SELECT activity_at FROM items WHERE id = 1")[0].activity_at, LATER);
});

test("the board gives the person their ask's text with the mentioned keys, and a colleague neither", async () => {
  const { DB } = world();
  await answer(postAsk(context(DB, ADAS_CLAUDE, { text: "Grace wants CSV; I propose --csv" }), "BUG-1"));
  assert.deepEqual(await mentionedKeys(context(DB, ADA)), { keys: ["BUG-1"], asks: { "BUG-1": "Grace wants CSV; I propose --csv" }, waits: { "BUG-1": { reason: "ask", at: LATER } } });
  assert.deepEqual(await mentionedKeys(context(DB, GRACE)), { keys: [], asks: {}, waits: {} });
});

test("a card that is closed waits on nobody for its question, and an open one still does", async () => {
  const { db, DB } = world();
  await answer(postAsk(context(DB, ADAS_CLAUDE, { text: "May I build it?" }), "BUG-1"));
  await answer(postAsk(context(DB, ADAS_CLAUDE, { text: "And this one?" }), "BUG-2"));
  db.prepare("UPDATE items SET open = 0, resolution = 'fixed', closed_at = ? WHERE id = 1").run(LATER);
  assert.deepEqual(rows(db, "SELECT item_id FROM mentions WHERE reason = 'ask'"), [{ item_id: 2 }]);
  const { results } = await waitingListStatement(context(DB, ADA)).all();
  assert.deepEqual(results.map((row) => row.id), [2]);
});
