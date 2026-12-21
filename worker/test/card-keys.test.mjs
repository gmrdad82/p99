import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { K, KIND_PREFIXES, currentKey, detailToday, keyOf, kindOfPrefix, parseKey, useKit } from "../src/kit.js";
import { trailerIds } from "../src/github.js";
import { postCard } from "../src/cards-write.js";
import { getCard } from "../src/cards-read.js";
import { LABEL_COLUMNS, LABEL_JOIN } from "../src/boards.js";
import { d1 } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-12-14T10:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false, via: null };
const PREFIX = { bug: "BUG", feature: "FTR", improvement: "IMP", question: "ASK", task: "TSK", video: "VID" };
const OLD = [["FEAT", "FTR"], ["TASK", "TSK"], ["Q", "ASK"]];

useKit({
  readJson: async (c) => c.body,
  requireEditor: () => {},
  requireEmptyBody: () => {},
  push: (c, type) => c.pushes.push(type),
  forgetDirectory: () => {},
  sendMail: () => {},
  pageless: (raw) => raw === undefined || raw === null,
  validTitle: (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
  peopleChanged: () => {},
  peopleMoved: () => {},
  loadItem: async (c, raw) => {
    const row = await c.env.DB.prepare(`SELECT i.*, ${LABEL_COLUMNS} FROM items i ${LABEL_JOIN} WHERE i.id = ?1`).bind(K.parseKey(raw)).first();
    if (!row) K.fail(404, "no such card");
    return row;
  },
});

function space() {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  const dir = join(root, "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
  db.prepare("INSERT INTO projects (name, created_at) VALUES ('Studio', ?)").run(NOW);
  const env = { DB: d1(db), SPACE: "acme" };
  const directory = { hosts: new Map(), projects: new Map([[1, { id: 1, name: "Studio" }]]) };
  const as = async (handler, args = [], body = undefined) => {
    const c = {
      env,
      actor: { ...ADA },
      role: "owner",
      manager: true,
      edit: true,
      browser: false,
      scope: { all: true, host: null },
      reach: { all: true, projects: null },
      dir: directory,
      url: new URL("https://acme.example.com/"),
      now: NOW,
      pushes: [],
      body,
    };
    try {
      const answer = await handler(c, ...args);
      return { status: answer.status, body: await answer.json() };
    } catch (error) {
      if (error instanceof K.Failure) return { status: error.status, body: { message: error.message } };
      throw error;
    }
  };
  const file = (kind, n) => as(postCard, [], { client_uid: `uid-${kind}-${n}`, project: "Studio", kind, title: `A ${kind} card` });
  return { db, as, file };
}

test("each kind gets its three-letter prefix, video included", () => {
  assert.deepEqual(KIND_PREFIXES, PREFIX);
  for (const [kind, prefix] of Object.entries(PREFIX)) {
    assert.equal(prefix.length, 3, kind);
    assert.equal(keyOf(kind, 1654), `${prefix}-1654`);
    assert.equal(kindOfPrefix(prefix), kind);
    assert.equal(kindOfPrefix(prefix.toLowerCase()), kind);
  }
});

test("an old prefix reads as the same card number, and an unknown prefix is refused", () => {
  for (const [old, now] of OLD) {
    assert.equal(parseKey(`${old}-4699`), 4699, old);
    assert.equal(parseKey(`${old.toLowerCase()}-4699`), 4699, old);
    assert.equal(kindOfPrefix(old), kindOfPrefix(now), old);
    assert.equal(currentKey(`${old}-4699`), `${now}-4699`, old);
  }
  assert.equal(parseKey("VID-12"), 12);
  assert.equal(parseKey("12"), 12);
  assert.equal(parseKey(encodeURIComponent("FEAT-1654")), 1654);
  for (const raw of ["XYZ-12", "FEATURE-12", "ITEM-12", "Q1-12", "-12", "BUG-", "BUG-0"]) assert.equal(parseKey(raw), null, raw);
  assert.equal(kindOfPrefix("hasOwnProperty"), null);
  assert.equal(currentKey("XYZ-12"), "XYZ-12");
  assert.equal(currentKey("FTR-12"), "FTR-12");
});

test("commit trailers name cards by their new keys and their old ones, never an unknown prefix", () => {
  const found = trailerIds("Fixes: FTR-3, FEAT-4, VID-5\nRefs: TSK-6 TASK-7 ASK-8 Q-9 XYZ-10 ftr-11");
  assert.deepEqual([...found.fixes].sort((a, b) => a - b), [3, 4, 5]);
  assert.deepEqual([...found.refs].sort((a, b) => a - b), [6, 7, 8, 9]);
});

test("a video card is filed and keyed VID, and every old key finds the same card with its key today", async () => {
  const s = space();
  const made = {};
  for (const kind of Object.keys(PREFIX)) {
    const filed = await s.file(kind, 1);
    assert.equal(filed.status, 201, JSON.stringify(filed.body));
    made[kind] = filed.body.card.key;
    assert.match(made[kind], new RegExp(`^${PREFIX[kind]}-\\d+$`));
  }
  assert.equal(s.db.prepare("SELECT kind FROM items WHERE id = ?").get(parseKey(made.video)).kind, "video");

  for (const [old, now] of OLD) {
    const kind = kindOfPrefix(now);
    const number = made[kind].split("-")[1];
    const read = await s.as(getCard, [`${old}-${number}`]);
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.equal(read.body.card.key, `${now}-${number}`, old);
    const lower = await s.as(getCard, [`${old.toLowerCase()}-${number}`]);
    assert.equal(lower.body.card.key, `${now}-${number}`);
  }

  const unknown = await s.as(getCard, [`XYZ-${made.video.split("-")[1]}`]);
  assert.equal(unknown.status, 404);

  const refused = await s.file("story", 2);
  assert.equal(refused.status, 400);
  assert.equal(refused.body.message, "kind must be bug, feature, improvement, question, task or video");
});

test("a merge event made under an old key reads with its key today, and free text keeps its words", async () => {
  const s = space();
  const target = await s.file("task", 1);
  const id = parseKey(target.body.card.key);
  const add = s.db.prepare("INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at) VALUES (?, 'ada@example.com', ?, ?, 0, ?)");
  add.run(id, "merge", JSON.stringify({ into: "FEAT-12" }), NOW);
  add.run(id, "merge", JSON.stringify({ item: "TASK-7" }), NOW);
  add.run(id, "merge", JSON.stringify({ item: "Q-9" }), NOW);
  add.run(id, "merge", JSON.stringify({ into: "FEAT-12 later" }), NOW);
  add.run(id, "title", JSON.stringify({ into: "FEAT-12" }), NOW);
  const read = await s.as(getCard, [`TASK-${id}`]);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const said = read.body.events.filter((ev) => ev.kind === "merge" || ev.kind === "title").map((ev) => ev.detail);
  assert.deepEqual(said, [{ into: "FTR-12" }, { item: "TSK-7" }, { item: "ASK-9" }, { into: "FEAT-12 later" }, { into: "FEAT-12" }]);
  assert.deepEqual(detailToday("merge", { into: "BUG-3", item: "XYZ-4" }), { into: "BUG-3", item: "XYZ-4" });
});
