import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { K, useKit } from "../src/kit.js";
import { REACTIONS, REACTION_RULE, deleteReaction, putReaction, reactionsByComment, reactionsStatement } from "../src/reactions.js";
import { postDismiss } from "../src/needs-you.js";
import { waitingListStatement } from "../src/cards-read.js";
import { noteStatements } from "../src/tallies.js";
import { d1, migrated } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const AT = "2026-12-07T09:00:00.000Z";
const LATER = "2026-12-07T10:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false };
const ADAS_CLAUDE = { email: "ada@example.com", name: "Ada Lovelace", agent: true, via: "claude" };

useKit({
  loadOwnItem: async (c, raw) => {
    const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?1").bind(K.parseKey(raw)).first();
    if (!row) K.fail(404, "no such card");
    return row;
  },
  outside: (c) => c.outsider === true,
  push: (c, type, row, extra = {}) => c.pushes.push({ type, key: K.keyOf(row.kind, row.id), ...extra }),
});

function addItems(db, n) {
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
    VALUES (?, ?, 'bug', (SELECT min(id) FROM labels), 1, 't', '', '', '', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', ?, ?, ?, ?)`);
  for (let id = 1; id <= n; id++) add.run(id, `u${id}`, AT, AT, AT, AT);
}

function addComment(db, id, item, author, internal = false) {
  db.prepare(`INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at)
    VALUES (?, ?, ?, ?, '', 0, 'seen', ?, ?)`).run(id, item, `c${id}`, author, internal ? 1 : 0, AT);
}

function world(cards = 3) {
  const db = migrated(root);
  addItems(db, cards);
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(ADA.email, "ada", AT, ADA.name);
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(GRACE.email, "grace", AT, GRACE.name);
  addComment(db, 10, 1, GRACE.email);
  addComment(db, 11, 1, ADA.email);
  addComment(db, 12, 2, GRACE.email);
  addComment(db, 13, 1, GRACE.email, true);
  return { db, DB: d1(db) };
}

function context(DB, actor, extra = {}) {
  return { env: { DB }, actor, now: LATER, pushes: [], browser: false, manager: true, edit: true, scope: { all: true, host: null }, reach: { all: true, projects: null }, ...extra };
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

const emoji = (e) => encodeURIComponent(e);
const count = (db, sql, ...args) => db.prepare(sql).get(...args).n;

test("each of the five is given once per person, a second put changes nothing, and delete takes it back", async () => {
  const { db, DB } = world();
  const ada = context(DB, ADA);
  const first = await answer(putReaction(ada, "BUG-1", "10", emoji("👍")));
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body, { key: "BUG-1", comment: 10, emoji: "👍", on: true, reactions: [{ emoji: "👍", count: 1, mine: true }] });
  const again = await answer(putReaction(context(DB, ADAS_CLAUDE), "BUG-1", "10", emoji("👍")));
  assert.deepEqual(again.body.reactions, [{ emoji: "👍", count: 1, mine: true }], "Ada's Claude is Ada: still one 👍");
  const grace = await answer(putReaction(context(DB, GRACE), "BUG-1", "10", emoji("👍")));
  assert.deepEqual(grace.body.reactions, [{ emoji: "👍", count: 2, mine: true }]);
  for (const e of [...REACTIONS].reverse()) await answer(putReaction(ada, "BUG-1", "10", emoji(e)));
  const all = await answer(putReaction(ada, "BUG-1", "10", emoji("🎉")));
  assert.deepEqual(all.body.reactions.map((r) => [r.emoji, r.count]), [["👍", 2], ["👎", 1], ["👀", 1], ["✅", 1], ["🎉", 1]], "always in the five's own order");
  const off = await answer(deleteReaction(ada, "BUG-1", "10", emoji("👍")));
  assert.equal(off.status, 200);
  assert.equal(off.body.on, false);
  assert.deepEqual(off.body.reactions[0], { emoji: "👍", count: 1, mine: false });
  assert.equal(count(db, "SELECT count(*) AS n FROM reactions"), 5);
});

test("anything outside the five is refused and nothing is written", async () => {
  const { db, DB } = world();
  for (const raw of [emoji("❤️"), "+1", "agree", emoji("👍🏽"), "%E0%A4%A", "", emoji("👍 ")]) {
    const refused = await answer(putReaction(context(DB, ADA), "BUG-1", "10", raw));
    assert.equal(refused.status, 400, raw);
    assert.equal(refused.body.message, REACTION_RULE);
  }
  assert.equal(count(db, "SELECT count(*) AS n FROM reactions"), 0);
  assert.equal(count(db, "SELECT count(*) AS n FROM items WHERE updated_at <> ?", AT), 0);
});

test("a comment of another card, a missing one, or an internal note seen from outside is no such comment", async () => {
  const { db, DB } = world();
  for (const [id, extra] of [["12", {}], ["99", {}], ["x", {}], ["13", { outsider: true }]]) {
    const refused = await answer(putReaction(context(DB, GRACE, extra), "BUG-1", id, emoji("👀")));
    assert.equal(refused.status, 404, id);
    assert.equal(refused.body.message, "no such comment on this card");
  }
  const inside = await answer(putReaction(context(DB, GRACE), "BUG-1", "13", emoji("👀")));
  assert.equal(inside.status, 200);
  assert.equal(count(db, "SELECT count(*) AS n FROM reactions"), 1);
});

test("the live event names the comment's author and who reacted, with the counts, and an unchanged tap sends nothing", async () => {
  const { DB } = world();
  const ada = context(DB, ADA);
  await answer(putReaction(ada, "BUG-1", "10", emoji("✅")));
  assert.deepEqual(ada.pushes, [{ type: "reaction", key: "BUG-1", internal: false, comment: 10, emoji: "✅", on: true, count: 1, author: "grace", reactor: "ada", reactions: [{ emoji: "✅", count: 1 }] }]);
  const repeat = context(DB, ADA);
  await answer(putReaction(repeat, "BUG-1", "10", emoji("✅")));
  await answer(deleteReaction(repeat, "BUG-1", "10", emoji("🎉")));
  assert.deepEqual(repeat.pushes, [], "nothing changed, nobody is told");
  const own = context(DB, ADAS_CLAUDE);
  await answer(putReaction(own, "BUG-1", "11", emoji("👍")));
  assert.equal(own.pushes[0].author, own.pushes[0].reactor, "a reaction to your own comment, even by your Claude, names you twice so it notifies nobody");
  const internal = context(DB, GRACE);
  await answer(putReaction(internal, "BUG-1", "13", emoji("👀")));
  assert.equal(internal.pushes[0].internal, true, "a reaction to an internal note stays internal");
});

test("a reaction puts the card in nobody's waiting, writes no event and leaves the card unread for no one", async () => {
  const { db, DB } = world();
  const before = db.prepare("SELECT activity_at, public_activity_at, comment_count FROM items WHERE id = 1").get();
  await answer(putReaction(context(DB, ADA), "BUG-1", "10", emoji("🎉")));
  assert.equal(count(db, "SELECT count(*) AS n FROM mentions"), 0);
  assert.equal(count(db, "SELECT count(*) AS n FROM events"), 0);
  assert.deepEqual(db.prepare("SELECT activity_at, public_activity_at, comment_count FROM items WHERE id = 1").get(), before);
  assert.equal(db.prepare("SELECT updated_at FROM items WHERE id = 1").get().updated_at, LATER, "the card moves on the board's cursor so copies pick the counts up");
});

test("a card's reactions name who gave them, by profile name, then code name, then username", async () => {
  const { db, DB } = world();
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run("mary@example.com", "mary", AT, "");
  db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run("emmy@example.com", "emmy", AT, "");
  db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by) VALUES ('h1', 'x', 'Mary Jackson', 'Mary@example.com', ?, 'ada@example.com')").run(AT);
  for (const who of [ADA, GRACE, { email: "mary@example.com", name: "Mary", agent: false }, { email: "emmy@example.com", name: "Emmy", agent: false }]) {
    await answer(putReaction(context(DB, who), "BUG-1", "10", emoji("👍")));
  }
  const rows = reactionsByComment((await reactionsStatement(DB, 1, ADA.email).all()).results).get(10);
  assert.deepEqual(rows.map((r) => [r.emoji, r.count, r.who.sort()]), [["👍", 4, ["Ada Lovelace", "Grace Hopper", "Mary Jackson", "emmy"]]]);
  const givers = reactionsByComment((await reactionsStatement(DB, 1, ADA.email, true).all()).results).get(10)[0].by;
  assert.deepEqual(givers.map((g) => [g.email, g.at]).sort(), [[ADA.email, LATER], ["emmy@example.com", LATER], [GRACE.email, LATER], ["mary@example.com", LATER]]);
  assert.deepEqual(givers.map((g) => g.name).sort(), ["Ada Lovelace", "Grace Hopper", "Mary Jackson", "emmy"], "each giver keeps their own name and time");
});

test("each giver carries the agent that reacted for them, and a row from before says the person did", async () => {
  const { db, DB } = world();
  db.prepare("INSERT INTO reactions (comment_id, email, emoji, created_at) VALUES (10, ?, '👍', ?)").run(GRACE.email, AT);
  const codex = { ...ADA, agent: true, via: "codex" };
  await answer(putReaction(context(DB, codex), "BUG-1", "10", emoji("👍")));
  await answer(putReaction(context(DB, ADA), "BUG-1", "10", emoji("👍")));
  await answer(putReaction(context(DB, { ...ADA, agent: true, via: null }), "BUG-1", "10", emoji("✅")));
  await answer(putReaction(context(DB, { ...ADA, via: "codex" }), "BUG-1", "10", emoji("🎉")));
  const read = async (givers) => reactionsByComment((await reactionsStatement(DB, 1, ADA.email, givers).all()).results).get(10);
  const told = [
    ["👍", [["Ada Lovelace", true, "codex"], ["Grace Hopper", false, null]]],
    ["✅", [["Ada Lovelace", true, null]]],
    ["🎉", [["Ada Lovelace", false, null]]],
  ];
  for (const givers of [true, false]) assert.deepEqual((await read(givers)).map((r) => [r.emoji, r.by.map((g) => [g.name, g.agent, g.via]).sort()]), told);
  assert.ok((await read(false)).every((r) => r.by.every((g) => !("email" in g))), "a card read without e-mails stays without them");
  await answer(deleteReaction(context(DB, codex), "BUG-1", "10", emoji("👍")));
  await answer(putReaction(context(DB, ADA), "BUG-1", "10", emoji("👍")));
  assert.deepEqual((await read(true))[0].by.find((g) => g.email === ADA.email).agent, false, "given again by the person, it is the person's own");
});

test("a renamed or merged person keeps the agent of each reaction", async () => {
  const { db, DB } = world();
  await answer(putReaction(context(DB, { ...ADA, agent: true, via: "codex" }), "BUG-1", "10", emoji("👍")));
  await answer(putReaction(context(DB, { ...ADA, agent: true, via: "codex" }), "BUG-1", "10", emoji("✅")));
  await answer(putReaction(context(DB, GRACE), "BUG-1", "10", emoji("✅")));
  const sql = [...readFileSync(join(root, "src", "worker.js"), "utf8").matchAll(/run\("([^"]* reactions [^"]*)"\)/g)].map((m) => m[1]);
  assert.equal(sql.length, 2);
  await DB.batch(sql.map((text) => DB.prepare(text).bind(ADA.email, GRACE.email)));
  assert.deepEqual(db.prepare("SELECT email, emoji, giver_agent, giver_via FROM reactions ORDER BY emoji").all().map((r) => Object.values(r)), [
    [GRACE.email, "✅", 0, null],
    [GRACE.email, "👍", 1, "codex"],
  ]);
});

test("a deleted comment takes its reactions with it", async () => {
  const { db, DB } = world();
  await answer(putReaction(context(DB, ADA), "BUG-1", "10", emoji("👍")));
  await answer(putReaction(context(DB, ADA), "BUG-1", "11", emoji("👍")));
  db.prepare("DELETE FROM comments WHERE id = 10").run();
  assert.deepEqual(db.prepare("SELECT comment_id FROM reactions").all().map((r) => r.comment_id), [11]);
});

test("a card's reactions are read through the comments and reactions indexes, never a scan, on a 3,300-card space", () => {
  const { db, DB } = world(3300);
  const statement = reactionsStatement(DB, 1, ADA.email);
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${statement.sql.replace(/\?(\d)/g, "?")}`).all(1, ADA.email).map((r) => r.detail);
  assert.ok(plan.some((d) => /^SEARCH cm USING (COVERING )?INDEX comments_item \(item_id=\?\)/.test(d)), plan.join("\n"));
  assert.ok(plan.some((d) => /^SEARCH r USING (COVERING )?INDEX sqlite_autoindex_reactions_1 \(comment_id=\?\)/.test(d)), plan.join("\n"));
  assert.ok(plan.every((d) => !/^SCAN (cm|r|comments|reactions|items)\b/.test(d)), plan.join("\n"));
});

test("a reply waits on the author it answers with reason reply, never on yourself, and a mention in it says mention", async () => {
  const { db, DB } = world();
  db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, role, grant_json) VALUES ('h1', 'a', ?, ?, ?, 'setup', 'editor', '{\"space\":true}')").run(ADA.name, ADA.email, AT);
  const say = (actor, uid, body, parent) => DB.batch(noteStatements(context(DB, actor), { id: 1 }, uid, { body, parent }));
  await say(GRACE, "r1", "thanks", 11);
  assert.deepEqual(db.prepare("SELECT email, item_id, comment_id, reason FROM mentions").all().map((r) => ({ ...r })), [{ email: "ada@example.com", item_id: 1, comment_id: db.prepare("SELECT id FROM comments WHERE client_uid = 'r1'").get().id, reason: "reply" }]);
  const listed = await waitingListStatement(context(DB, ADA)).all();
  assert.deepEqual(listed.results.filter((r) => r.id === 1).map((r) => r.why), ["reply"]);
  await say(ADAS_CLAUDE, "r2", "my Claude answers my own comment", 11);
  assert.deepEqual(db.prepare("SELECT comment_id FROM mentions").all().map((r) => r.comment_id), [db.prepare("SELECT id FROM comments WHERE client_uid = 'r1'").get().id], "her own Claude's reply waits on nobody and leaves Grace's reply waiting on Ada");
  await say(ADA, "r2b", "answering it myself", 11);
  assert.equal(count(db, "SELECT count(*) AS n FROM mentions"), 0, "answering on the card herself takes it off");
  await say(GRACE, "r3", "@ada one more", 11);
  assert.deepEqual(db.prepare("SELECT reason FROM mentions").all().map((r) => r.reason), ["mention"]);
});

test("dismiss takes the card off your own waiting, writes no event and leaves everyone else's", async () => {
  const { db, DB } = world();
  db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, 1, 10, ?, 'reply'), (?, 1, 11, ?, 'mention')").run(ADA.email, AT, "emmy@example.com", AT);
  const seen = count(db, "SELECT n FROM changes WHERE what = 'seen'");
  const gone = await answer(postDismiss(context(DB, ADA), "BUG-1"));
  assert.deepEqual(gone, { status: 200, body: { key: "BUG-1", dismissed: true, reason: "reply" } });
  assert.deepEqual(db.prepare("SELECT email FROM seen").all().map((r) => r.email), ["ada@example.com"]);
  assert.equal(count(db, "SELECT count(*) AS n FROM events"), 0);
  assert.equal(count(db, "SELECT n FROM changes WHERE what = 'seen'"), seen + 1, "the waiting list's tag moves so the next read drops the card");
  const nothing = await answer(postDismiss(context(DB, ADA), "BUG-1"));
  assert.deepEqual(nothing.body, { key: "BUG-1", dismissed: false, reason: null });
});
