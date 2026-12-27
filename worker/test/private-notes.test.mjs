import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deliverDigests, queueDigest } from "../src/digest.js";
import { PRIVATE_NOTES_GONE } from "../src/kit.js";
import { K, MINUTE, DAY, forgetSpent, later, realTime, root, world } from "./connector-world.mjs";

const SQL = readFileSync(join(root, "migrations", "0064_private_notes_gone.sql"), "utf8");
const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const real = globalThis.fetch;
const asked = [];
beforeEach(() => {
  asked.length = 0;
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), body: init?.body });
    return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
  };
});
afterEach(() => {
  globalThis.fetch = real;
  realTime();
  forgetSpent();
});

const ago = (ms) => new Date(Date.now() - ms).toISOString();

function left(w, item, by, body, at, { file = false, agent = 0, parent = null } = {}) {
  const uid = randomUUID();
  const { id } = w.db.prepare(`INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, author_agent, parent_id, created_at)
    VALUES (?, ?, ?, ?, 1, ?, 1, ?, ?, ?) RETURNING id`).get(item, uid, by.email, by.name, body, agent, parent, at);
  w.db.prepare("INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at) VALUES (?, ?, ?, 'comment', json_object('comment_id', ?, 'internal', json('true')), 1, ?)").run(item, by.email, agent, id, at);
  if (file) {
    w.db.prepare(`INSERT INTO attachments (item_id, comment_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at)
      VALUES (?, ?, ?, 1, 'file', 'plan.txt', 'text/plain', 3, 'x', ?, ?, ?, ?)`).run(item, id, `f-${uid}`, `issues/${item}/${uid}`, by.email, at, at);
    w.db.prepare("INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at) VALUES (?, ?, ?, 'attachment', '{\"name\":\"plan.txt\"}', 1, ?)").run(item, by.email, agent, at);
  }
  w.db.prepare("UPDATE items SET comment_count = comment_count + 1, attachment_count = attachment_count + ?, updated_at = max(updated_at, ?), activity_at = max(activity_at, ?) WHERE id = ?").run(file ? 1 : 0, at, at, item);
  return id;
}

async function space() {
  const w = await world();
  w.call = async (method, path, body, actor = ADA, want = 200) => {
    const got = await w.signed(method, `/_p99/v1${path}`, { body, actor });
    assert.equal(got.status, want, JSON.stringify(got.json));
    return got.json;
  };
  w.file = async (title, actor) => (await w.call("POST", "/cards", { client_uid: randomUUID(), project: "Checkout", title, body: "", kind: "bug" }, actor, 201)).card.key;
  for (const who of [ADA, GRACE]) w.db.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?, 'x')").run(who.email);
  await w.file("The total keeps the old price", GRACE);
  await w.file("Checkout is slow", ADA);
  await w.file("Nothing private here", GRACE);
  await w.call("POST", "/issues/1/comments", { client_uid: randomUUID(), body: "An ordinary word." }, GRACE, 201);
  await w.call("POST", "/issues/3/comments", { client_uid: randomUUID(), body: "Another ordinary word." }, ADA, 201);
  await w.call("POST", "/cards/BUG-2/status", { status: "validating" }, GRACE);
  return w;
}

const tables = (w) => w.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((t) => t.name);
const whole = (w) => Object.fromEntries(tables(w).map((t) => [t, w.all(`SELECT * FROM "${t}"`)]));
const without = (rows, ...names) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !names.includes(k))));

async function seenBy(w) {
  const out = {};
  for (const who of [ADA, GRACE]) for (const path of ["/cards/waiting", "/counts", "/board", "/cards"]) out[`${who.name} ${path}`] = await w.call("GET", path, undefined, who);
  return JSON.parse(JSON.stringify(out, (key, value) => (["etag", "now", "cursor"].includes(key) ? undefined : value)));
}

test("old private notes, some of them minutes old, become ordinary comments and nobody is told", async () => {
  const w = await space();
  const old = left(w, 1, ADA, "@grace an old plan for the team", ago(40 * DAY), { file: true });
  const minutes = left(w, 1, ADA, "@grace this one is two minutes old", ago(2 * MINUTE), { agent: 1 });
  const answer = left(w, 2, GRACE, "@ada and this one a minute", ago(MINUTE), { file: true });
  w.db.exec("DELETE FROM digest_events; DELETE FROM digest_state");
  const before = whole(w);
  const shown = await seenBy(w);
  asked.length = 0;
  w.db.exec(SQL);
  const after = whole(w);
  for (const name of Object.keys(before)) {
    if (["items", "comments", "attachments", "events", "changes"].includes(name)) continue;
    assert.deepEqual(after[name], before[name], `${name} is untouched`);
  }
  assert.deepEqual(without(after.items, "public_comment_count", "public_attachment_count", "public_activity_at"), without(before.items, "public_comment_count", "public_attachment_count", "public_activity_at"), "no card looks changed");
  assert.deepEqual(without(after.comments, "internal"), without(before.comments, "internal"), "every word is kept");
  assert.deepEqual(without(after.attachments, "internal"), without(before.attachments, "internal"));
  assert.deepEqual(without(after.events, "internal", "detail_json"), without(before.events, "internal", "detail_json"));
  assert.deepEqual(after.events.filter((e) => e.kind === "label"), before.events.filter((e) => e.kind === "label"), "a move keeps its own mark");
  for (const name of ["comments", "attachments"]) assert.ok(after[name].every((r) => r.internal === 0), name);
  assert.ok(after.events.every((e) => !["comment", "attachment"].includes(e.kind) || (e.internal === 0 && JSON.parse(e.detail_json).internal === undefined)));
  assert.deepEqual(after.items.map((i) => [i.comment_count, i.public_comment_count, i.attachment_count, i.public_attachment_count]), [[3, 3, 1, 1], [1, 1, 1, 1], [1, 1, 0, 0]]);
  assert.equal(after.items[0].public_activity_at, after.items[0].activity_at);
  assert.deepEqual(await seenBy(w), shown, "waiting, counts and the board say what they said");

  const kit = { keyOf: K.keyOf, managers: () => [], spaceName: () => "Example", appHost: () => "board.example.com", pageLink: () => null, cardLinks: () => ({}), hash: async () => "x", imageToken: async () => "x", offToken: async () => "x" };
  const env = { ...w.env, RESEND_API_KEY: "test" };
  const dir = { mail: { provider: "resend", sender: "P99 <p99@example.com>" }, hosts: new Map(), projects: new Map() };
  const deliver = () => deliverDigests(env, dir, Date.now() + DAY, kit);
  await deliver();
  assert.deepEqual(asked, [], "no mail, hook or notification leaves");

  for (const who of [ADA, GRACE]) {
    const thread = await w.call("GET", "/issues/BUG-1", undefined, who);
    assert.deepEqual(thread.comments.map((c) => c.internal), [false, false, false]);
    assert.ok([old, minutes].every((id) => thread.comments.some((c) => c.id === id)));
    assert.deepEqual(thread.attachments.map((a) => a.name), ["plan.txt"]);
  }
  assert.equal((await w.call("GET", "/issues/BUG-2")).comments[0].id, answer);
  const words = { what: "comment", body: "An ordinary word after it.", actor: { name: GRACE.name, agent: false } };
  await queueDigest(env, dir, [{ item_id: 1, project: 1, detail: words }], GRACE.email, Date.now());
  await deliver();
  assert.equal(asked.filter((a) => a.body.includes("An ordinary word after it.")).length, 1, "the next comment is mailed as always");
  assert.ok(asked.every((a) => !/old plan|two minutes old|a minute/.test(a.body)));
  const settled = whole(w);
  w.db.exec(SQL);
  assert.deepEqual(whole(w), settled, "a second run finds nothing to do");
});

test("an older version's comment is taken, its private note is refused in plain words and never written", async () => {
  const w = await space();
  const rows = () => JSON.stringify(whole(w).comments);
  const said = await w.call("POST", "/issues/1/comments", { client_uid: randomUUID(), body: "From an older app.", internal: false }, ADA, 201);
  assert.equal(said.internal, false, "an older app still reads the field");
  const before = rows();
  const refused = await w.call("POST", "/issues/1/comments", { client_uid: randomUUID(), body: "For the team only.", internal: true }, ADA, 400);
  assert.equal(refused.message, PRIVATE_NOTES_GONE);
  assert.equal((await w.call("POST", "/cards/BUG-1/comments", { client_uid: randomUUID(), body: "For the team only.", internal: true }, ADA, 400)).message, PRIVATE_NOTES_GONE);
  assert.equal(rows(), before);
});

test("the migration reads the comments and files once and finds everything else by its card", async () => {
  const w = await space();
  const plans = SQL.split(/;\s*\n/).map((sql) => sql.trim()).filter(Boolean).map((sql) => w.all(`EXPLAIN QUERY PLAN ${sql}`).map((r) => r.detail));
  assert.equal(plans.length, 4);
  for (const plan of plans) for (const step of plan) assert.doesNotMatch(step, /SCAN (items|events)/, plan.join("; "));
});

test("a note an older Worker wrote after the upgrade reads as an ordinary comment", async () => {
  const w = await space();
  const id = left(w, 1, ADA, "Written in the gap", ago(MINUTE));
  const thread = await w.call("GET", "/issues/BUG-1", undefined, { email: "alan@example.com", name: "Alan Turing" });
  assert.deepEqual([thread.comments.at(-1).id, thread.comments.at(-1).internal], [id, false]);
});
