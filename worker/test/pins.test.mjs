import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { deleteDismiss, deletePin, getWaiting, postAsk, postDismiss, putPin } from "../src/needs-you.js";
import { getOneBoard } from "../src/one-board.js";
import { noteStatements } from "../src/tallies.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-07T09:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false, via: null };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false, via: null };

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

useKit({
  clean: (v) => v,
  fail: (status, message) => {
    throw new Failure(status, message);
  },
  json: (status, body) => ({ status, body }),
  keyOf: (kind, id) => `BUG-${id}`,
  readJson: async (c) => c.body ?? {},
  requireEmptyBody: () => {},
  loadOwnItem: async (c, raw) => {
    const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?1").bind(K.parseKey(raw)).first();
    if (!row) K.fail(404, "no such card");
    return row;
  },
  leaveNew: async () => ({ statements: [], tell: () => {} }),
  push: (c, type, row, extra = {}) => c.pushes.push({ type, key: `BUG-${row.id}`, ...extra }),
  eventStatement: (c, id, email, kind, detail) => c.env.DB.prepare("INSERT INTO events (item_id, actor_email, kind, detail_json, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, email, kind, JSON.stringify(detail), c.now),
});

function world(cards = 6) {
  const db = migrated(root);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT id FROM labels WHERE role = 'inbox'), 1, ?, '', '', '', '', 'grace@example.com', 'Grace', '{}', '{}', '[]', '', ?, ?, ?, ?)`);
  for (let id = 1; id <= cards; id++) add.run(id, `u${id}`, `Card ${id}`, AT, AT, AT, AT);
  for (const p of [ADA, GRACE]) db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(p.email, p.email.split("@")[0], AT, p.name);
  return { db, DB: d1(db) };
}

let tick = 0;
function context(DB, actor, extra = {}) {
  tick += 1;
  const now = new Date(Date.parse("2026-12-07T10:00:00.000Z") + tick * 1000).toISOString();
  return { env: { DB }, actor: { ...actor }, now, pushes: [], outbox: [], browser: false, manager: true, edit: true, reach: { all: true, projects: null }, dir: { projects: new Map() }, url: new URL("https://p99.example.com/cards/waiting"), keyId: "p99", ...extra };
}

const waiting = async (DB, actor = ADA) => (await getWaiting(context(DB, actor))).body;
const keys = (body) => body.cards.map((c) => c.key);
const mention = (db, email, item, reason = "mention") => db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, 0, ?, ?)").run(email, item, AT, reason);

test("a pin puts any card at the top of my Waiting, in the order pinned, and unpin takes it off", async () => {
  const { db, DB } = world();
  mention(db, ADA.email, 1);
  assert.deepEqual(keys(await waiting(DB)), ["BUG-1"]);
  const first = await putPin(context(DB, ADA), "BUG-4");
  assert.equal(first.status, 200);
  assert.equal(first.body.pinned, true);
  const second = await putPin(context(DB, ADA), "BUG-2");
  const again = await putPin(context(DB, ADA), "BUG-4");
  assert.equal(again.body.pinned_at, first.body.pinned_at, "a second pin keeps the first time");
  const body = await waiting(DB);
  assert.deepEqual(keys(body), ["BUG-4", "BUG-2", "BUG-1"]);
  assert.equal(body.count, 3, "the badge counts pinned cards");
  assert.deepEqual(body.cards.slice(0, 2).map((c) => [c.pinned, c.pinned_at, c.reason]), [[true, first.body.pinned_at, "pinned"], [true, second.body.pinned_at, "pinned"]]);
  assert.equal(body.cards[2].pinned, undefined, "an unpinned card carries no pinned field");
  const off = await deletePin(context(DB, ADA), "BUG-4");
  assert.deepEqual(off.body, { key: "BUG-4", pinned: false, unpinned: true });
  assert.deepEqual((await deletePin(context(DB, ADA), "BUG-4")).body, { key: "BUG-4", pinned: false, unpinned: false });
  const after = await waiting(DB);
  assert.deepEqual(keys(after), ["BUG-2", "BUG-1"]);
  assert.equal(after.count, 2);
});

test("a pinned card that also waits shows once, keeps its reason and is counted once; it stays when the reason goes", async () => {
  const { db, DB } = world();
  mention(db, ADA.email, 3);
  await putPin(context(DB, ADA), "BUG-3");
  const body = await waiting(DB);
  assert.deepEqual(body.cards.map((c) => [c.key, c.reason, c.pinned]), [["BUG-3", "mention", true]]);
  assert.equal(body.count, 1);
  db.prepare("DELETE FROM mentions").run();
  const left = await waiting(DB);
  assert.deepEqual(left.cards.map((c) => [c.key, c.reason, c.pinned]), [["BUG-3", "pinned", true]]);
  assert.equal(left.count, 1);
});

test("pin wins over dismiss: a dismissed card that is pinned shows as pinned, and unpinning leaves it dismissed", async () => {
  const { db, DB } = world();
  mention(db, ADA.email, 1);
  await putPin(context(DB, ADA), "BUG-1");
  assert.equal((await postDismiss(context(DB, ADA), "BUG-1")).body.dismissed, true);
  const body = await waiting(DB);
  assert.deepEqual(body.cards.map((c) => [c.key, c.reason, c.pinned]), [["BUG-1", "pinned", true]]);
  assert.equal(body.count, 1);
  await deletePin(context(DB, ADA), "BUG-1");
  const after = await waiting(DB);
  assert.deepEqual(keys(after), []);
  assert.equal(after.count, 0);
});

test("seen can be taken back, and a new mention brings a dismissed card back on its own", async () => {
  const { db, DB } = world();
  mention(db, ADA.email, 1, "reply");
  assert.deepEqual((await postDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: true, reason: "reply" });
  assert.deepEqual(keys(await waiting(DB)), []);
  assert.deepEqual((await deleteDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: false, restored: true, reason: "reply" });
  assert.deepEqual(keys(await waiting(DB)), ["BUG-1"]);
  assert.deepEqual((await deleteDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: false, restored: false, reason: null });
  await postDismiss(context(DB, ADA), "BUG-1");
  db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, role, grant_json) VALUES ('h1', 'a', ?, ?, ?, 'setup', 'editor', '{\"space\":true}')").run(ADA.name, ADA.email, AT);
  await DB.batch(noteStatements(context(DB, GRACE), { id: 1 }, "c-m", { body: "@ada look" }));
  const back = await waiting(DB);
  assert.deepEqual(keys(back), ["BUG-1"], "a new mention clears the old dismissal");
});

test("an ask on a dismissed card brings it back", async () => {
  const { db, DB } = world();
  mention(db, ADA.email, 2);
  await postDismiss(context(DB, ADA), "BUG-2");
  await postAsk(context(DB, { ...ADA, agent: true, via: "claude" }, { body: { text: "CSV?" } }), "BUG-2");
  assert.deepEqual((await waiting(DB)).cards.map((c) => [c.key, c.reason]), [["BUG-2", "ask"]]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM mentions WHERE dismissed_at IS NOT NULL").get().n, 0);
});

test("pins are private: nobody else sees them, and a pin writes no event, push or mail", async () => {
  const { db, DB } = world();
  const c = context(DB, ADA);
  await putPin(c, "BUG-5");
  await deletePin(context(DB, ADA), "BUG-5");
  await putPin(context(DB, ADA), "BUG-5");
  assert.deepEqual(c.pushes, []);
  assert.deepEqual(c.outbox, []);
  assert.equal(db.prepare("SELECT count(*) AS n FROM events").get().n, 0);
  const grace = await waiting(DB, GRACE);
  assert.deepEqual(keys(grace), []);
  assert.equal(grace.count, 0);
  const board = (await getOneBoard(context(DB, GRACE, { url: new URL("https://p99.example.com/board") }))).body;
  assert.deepEqual(board.pins, {});
  const mine = (await getOneBoard(context(DB, ADA, { url: new URL("https://p99.example.com/board") }))).body;
  assert.deepEqual(Object.keys(mine.pins), ["BUG-5"]);
  assert.deepEqual(Object.keys((await waiting(DB, ADA)).cards[0]).includes("pinned"), true);
});

test("a deleted card takes its pins with it", async () => {
  const { db, DB } = world();
  await putPin(context(DB, ADA), "BUG-6");
  db.prepare("DELETE FROM items WHERE id = 6").run();
  assert.equal(db.prepare("SELECT count(*) AS n FROM pins").get().n, 0);
  assert.deepEqual(keys(await waiting(DB)), []);
});

const VALIDATING = "(SELECT id FROM labels WHERE name = 'Validating')";

test("seen works on every waiting row: Validating, due and ask, and is mine alone", async () => {
  const { db, DB } = world();
  db.prepare(`UPDATE items SET label_id = ${VALIDATING}, assignee = ? WHERE id = 1`).run(ADA.email);
  db.prepare("UPDATE items SET assignee = ?, due = '2026-12-07' WHERE id = 2").run(ADA.email);
  mention(db, ADA.email, 3, "ask");
  const before = await waiting(DB);
  assert.deepEqual(before.cards.map((c) => [c.key, c.reason]).sort(), [["BUG-1", "validating"], ["BUG-2", "due"], ["BUG-3", "ask"]]);
  assert.equal(before.count, 3);
  for (const [key, reason] of [["BUG-1", "validating"], ["BUG-2", "due"], ["BUG-3", "ask"]]) {
    assert.deepEqual((await postDismiss(context(DB, ADA), key)).body, { key, dismissed: true, reason });
  }
  const after = await waiting(DB);
  assert.deepEqual(keys(after), []);
  assert.equal(after.count, 0);
  assert.deepEqual((await postDismiss(context(DB, ADA), "BUG-4")).body, { key: "BUG-4", dismissed: false, reason: null }, "a card that waits on nobody is not marked");
  assert.deepEqual(keys(await waiting(DB, GRACE)), [], "a dated card Grace filed for Ada waits on Ada alone");
  const board = (await getOneBoard(context(DB, ADA, { url: new URL("https://p99.example.com/board") }))).body;
  assert.deepEqual(board.seen.sort(), ["BUG-1", "BUG-2", "BUG-3"]);
  assert.deepEqual(board.mentioned, []);
  assert.deepEqual(board.due, []);
  assert.deepEqual((await deleteDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: false, restored: true, reason: "validating" });
  assert.deepEqual(keys(await waiting(DB)), ["BUG-1"]);
});

test("seen goes away when something new happens to the card: a move, a new due day, a new mention", async () => {
  const { db, DB } = world();
  db.prepare(`UPDATE items SET label_id = ${VALIDATING}, assignee = ? WHERE id = 1`).run(ADA.email);
  db.prepare("UPDATE items SET assignee = ?, due = '2026-12-07' WHERE id = 2").run(ADA.email);
  mention(db, ADA.email, 3, "mention");
  for (const key of ["BUG-1", "BUG-2", "BUG-3"]) await postDismiss(context(DB, ADA), key);
  assert.deepEqual(keys(await waiting(DB)), []);
  db.prepare("UPDATE items SET label_id = (SELECT id FROM labels WHERE name = 'Planned') WHERE id = 1").run();
  db.prepare(`UPDATE items SET label_id = ${VALIDATING} WHERE id = 1`).run();
  db.prepare("UPDATE items SET due = '2026-12-08' WHERE id = 2").run();
  db.prepare("UPDATE mentions SET comment_id = 99, at = ? WHERE item_id = 3").run(AT);
  assert.deepEqual(keys(await waiting(DB)).sort(), ["BUG-1", "BUG-2", "BUG-3"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM seen").get().n, 0);
});

test("pin wins over seen on a Validating card, and the count holds it once", async () => {
  const { db, DB } = world();
  db.prepare(`UPDATE items SET label_id = ${VALIDATING} WHERE id = 1`).run();
  await putPin(context(DB, ADA), "BUG-1");
  await postDismiss(context(DB, ADA), "BUG-1");
  const body = await waiting(DB);
  assert.deepEqual(body.cards.map((c) => [c.key, c.reason, c.pinned]), [["BUG-1", "pinned", true]]);
  assert.equal(body.count, 1);
  await deletePin(context(DB, ADA), "BUG-1");
  const after = await waiting(DB);
  assert.deepEqual(keys(after), []);
  assert.equal(after.count, 0);
});

test("a mark on a Validating card ends the wait for one everywhere, and clearing it makes the card wait again", async () => {
  const { db, DB } = world(8);
  db.prepare(`UPDATE items SET label_id = ${VALIDATING}, assignee = ? WHERE id <= 7`).run(ADA.email);
  db.prepare("UPDATE items SET assignee = ?, due = '2026-12-07' WHERE id = 5").run(ADA.email);
  mention(db, ADA.email, 3);
  mention(db, ADA.email, 4, "ask");
  await putPin(context(DB, ADA), "BUG-6");
  const mark = (value, ids) => db.prepare("UPDATE items SET mark = ? WHERE id IN (SELECT value FROM json_each(?))").run(value, JSON.stringify(ids));
  const agree = async () => {
    const body = await waiting(DB);
    assert.equal(body.count, body.cards.length, "the count, which is also the badge, holds what the list shows");
    return body.cards.map((c) => [c.key, c.reason]).sort();
  };
  assert.equal((await agree()).length, 7);
  mark("check", [1, 3, 4, 5, 6]);
  mark("cross", [2]);
  assert.deepEqual(await agree(), [["BUG-3", "mention"], ["BUG-4", "ask"], ["BUG-5", "due"], ["BUG-6", "pinned"], ["BUG-7", "validating"]]);
  assert.deepEqual((await postDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: false, reason: null });
  mark(null, [1, 2]);
  assert.deepEqual((await agree()).filter(([key]) => /-[12]$/.test(key)), [["BUG-1", "validating"], ["BUG-2", "validating"]]);
  assert.deepEqual((await postDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: true, reason: "validating" });
});

test("a Validating card waits on the person it is assigned to, and on who filed it when it is assigned to no one", async () => {
  const { db, DB } = world(5);
  db.prepare(`UPDATE items SET label_id = ${VALIDATING}`).run();
  const assign = (id, email) => db.prepare("UPDATE items SET assignee = ? WHERE id = ?").run(email, id);
  assign(1, GRACE.email);
  assign(2, "Ada@Example.com");
  assign(3, GRACE.email);
  assign(5, ADA.email);
  db.prepare("UPDATE items SET reporter_email = ? WHERE id IN (1, 3)").run(ADA.email);
  mention(db, ADA.email, 3);
  const reasons = async (who) => {
    const body = await waiting(DB, who);
    assert.equal(body.count, body.cards.length, "the count, which is also the badge, holds what the list shows");
    return body.cards.map((c) => [c.key, c.reason]).sort();
  };
  assert.deepEqual(await reasons(ADA), [["BUG-2", "validating"], ["BUG-3", "mention"], ["BUG-5", "validating"]]);
  assert.deepEqual(await reasons(GRACE), [["BUG-1", "validating"], ["BUG-3", "validating"], ["BUG-4", "validating"]]);
  assert.deepEqual((await postDismiss(context(DB, ADA), "BUG-1")).body, { key: "BUG-1", dismissed: false, reason: null }, "a card Ada handed to Grace has nothing of hers to dismiss");
  assign(1, ADA.email);
  assert.ok((await reasons(ADA)).some(([key]) => key === "BUG-1"), "handed back, it waits on her again");
  await putPin(context(DB, ADA), "BUG-4");
  assert.ok((await reasons(ADA)).some(([key, why]) => key === "BUG-4" && why === "pinned"), "a pin still holds a card that waits on someone else");
});
