import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handle } from "../src/profile-store.js";
import { forgetPull, freshen } from "../src/profiles.js";
import { ownName, peopleOf, peopleRoutes } from "../src/people.js";
import { LABEL_COLUMNS, LABEL_JOIN } from "../src/boards.js";

import { postCard, postCardStatus } from "../src/cards-write.js";
import { getCard, listCards } from "../src/cards-read.js";
import { getOneBoard } from "../src/one-board.js";
import { isChars } from "../src/text.js";
import { d1 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-11-27T13:50:00.000Z";
const ADA = "ada@example.com";
const OLD = "Ada from an old config";
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false, via: null };

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new Failure(status, message);
};
const isUniqueViolation = (error) => /UNIQUE constraint failed/i.test(String(error && error.message));
const json = (status, body) => ({ status, body });
const keyOf = (kind, id) => `${kind === "bug" ? "BUG" : "FTR"}-${id}`;
const parseKey = (raw) => {
  const match = /^(?:[A-Za-z]{1,10}-)?(\d{1,15})$/.exec(String(raw).trim());
  return match ? Number(match[1]) : null;
};
const query = () => {
  const binds = [];
  return {
    binds,
    bind(value) {
      binds.push(value);
      return `?${binds.length}`;
    },
  };
};

useKit({ Failure, fail, forgetCodes: () => {}, isUniqueViolation, managersOf: () => [], peopleOf });
useKit({ clean: (v) => v, forgetCodes: () => {}, fail, json, managersOf: () => [], isUniqueViolation, readJson: async (c) => c.body, requireEmptyBody: () => {}, maxJson: 1 << 20 });
useKit({ MAX_JSON_BYTES: 1 << 20, fail, json, keyOf, parseKey, readJson: async (c) => c.body, requireManager: () => {}, requireEditor: () => {}, sendMail: () => {}, REPORTERS_TOKEN: "reporters" });
useKit({
  KIND_PREFIXES: { bug: "BUG", feature: "FTR" },
  MAX_BODY_CHARS: 65536,
  MAX_JSON_BYTES: 1 << 20,
  MAX_TITLE_CHARS: 200,
  PAGE_RULE: "page is not valid",
  clean: (v) => v,
  fail,
  forgetDirectory: () => {},
  isChars,
  isUid: (v) => typeof v === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(v),
  isUniqueViolation,
  json,
  keyOf,
  loadItem: async (c, raw) => {
    const row = await c.env.DB.prepare(`SELECT i.*, ${LABEL_COLUMNS} FROM items i ${LABEL_JOIN} WHERE i.id = ?1`).bind(parseKey(raw)).first();
    if (!row) fail(404, "no such item");
    return row;
  },
  pageless: (raw) => raw === undefined || raw === null,
  parseKey,
  push: (c, type) => c.pushes.push(type),
  query,
  readJson: async (c) => c.body,
  readStatement: (c, itemId) =>
    c.env.DB.prepare(
      `INSERT INTO reads (actor_email, item_id, read_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (actor_email, item_id) DO UPDATE SET read_at = excluded.read_at`,
    ).bind(c.actor.email, itemId, c.now),
  requireEditor: () => {},
  requireEmptyBody: () => {},
  searchText: (title, body) => `${title} ${body}`.toLowerCase(),
  validTitle: (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
});
const patchMe = peopleRoutes().find(([m]) => m === "PATCH")[2];

const sha = (text) => createHash("sha256").update(text).digest("hex");
const KEYS = signKeys();
const bucket = () => ({ async put() {}, async get() {}, async delete() {} });

function world() {
  const storeDb = new DatabaseSync(":memory:");
  storeDb.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const spaces = new Map();
  const store = {
    DB: d1(storeDb),
    BUCKET: bucket(),
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: KEYS.SIGN_KEY,
    ASK: { fetch: async () => Response.json({ member: true }) },
  };
  const fetcher = { fetch: async (request) => handle(request, store, NOW) };
  const space = (slug, rank) => {
    storeDb.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank);
    storeDb.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
    const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    const dir = join(root, "migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
    db.prepare("INSERT INTO projects (name, created_at) VALUES ('Shop', ?)").run(NOW);
    db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by) VALUES (?, 'x', 'Ada (old code)', ?, ?, 'test')").run(sha(slug), ADA, NOW);
    const env = { DB: d1(db), BUCKET: bucket(), SPACE: slug, PROFILES_KEY: `key-${slug}`, PROFILES: fetcher };
    const directory = { hosts: new Map(), projects: new Map([[1, { id: 1, name: "Shop" }]]) };
    spaces.set(slug, env);
    const context = (actor, { body, path = "/", read = false } = {}) => ({
      env,
      actor: { ...actor },
      role: "owner",
      manager: true,
      edit: true,
      browser: false,
      scope: { all: true, host: null },
      reach: { all: true, projects: null },
      dir: directory,
      url: new URL(`https://${slug}.example.com${path}`),
      now: NOW,
      pushes: [],
      body,
      read,
    });
    const as = async (actor, handler, args = [], options = {}) => {
      const c = context(actor, options);
      await ownName(c);
      const answer = await handler(c, ...args);
      assert.ok(answer.status < 300, JSON.stringify(answer.body));
      return answer.body;
    };
    return {
      db,
      as,
      pull: async () => {
        forgetPull();
        await freshen(env, NOW, 1);
      },
    };
  };
  return { space };
}

const agent = { email: ADA, name: OLD, agent: true, via: null };

async function namesShown(space, reader) {
  const card = await space.as(reader, getCard, ["BUG-1"]);
  const listed = (await space.as(reader, listCards, [], { path: "/cards?status=validating" })).cards.find((x) => x.key === "BUG-1");
  const board = (await space.as(reader, getOneBoard, [], { path: "/board" })).cards.find((x) => x.key === "BUG-1");
  return {
    reporter: card.card.reporter.name,
    changed_by: card.card.changed_by.name,
    comments: card.comments.map((cm) => cm.author.name),
    events: card.events.map((ev) => [ev.kind, ev.by.name]),
    listed: [listed.reporter.name, listed.changed_by.name],
    board: board.changed_by.name,
  };
}

function everywhere(name) {
  return {
    reporter: name,
    changed_by: name,
    comments: [name],
    events: [
      ["created", name],
      ["label", name],
      ["status", name],
      ["comment", name],
    ],
    listed: [name, name],
    board: name,
  };
}

test("a filing, a status move and a comment by one person all show the profile name, and a rename in another space changes them all", async () => {
  const w = world();
  const acme = w.space("acme", 0);
  const abbey = w.space("abbey", 1);

  const filed = await acme.as(agent, postCard, [], { body: { client_uid: "uid-filed", project: "Shop", kind: "bug", title: "The total does not update" } });
  assert.equal(filed.card.key, "BUG-1");
  assert.equal(acme.db.prepare("SELECT reporter_name FROM items WHERE id = 1").get().reporter_name, OLD, "a card filed before any profile keeps the name it was filed with");

  await acme.as({ email: ADA, name: OLD, agent: false, via: null }, patchMe, [], { body: { name: "Ada Lovelace" } });
  const moved = await acme.as(agent, postCardStatus, ["BUG-1"], { body: { status: "validating", note: "Fixed in the totals.", client_uid: "uid-note" } });
  assert.equal(moved.card.changed_by.name, "Ada Lovelace");
  assert.equal(moved.comment.author.name, "Ada Lovelace");
  assert.equal(acme.db.prepare("SELECT author_name FROM comments WHERE client_uid = 'uid-note'").get().author_name, "Ada Lovelace", "a write records the profile name, not the config's");

  assert.deepEqual(await namesShown(acme, GRACE), everywhere("Ada Lovelace"));
  assert.deepEqual(await namesShown(acme, agent), everywhere("Ada Lovelace"), "Ada reading her own card sees her profile name, not her config's");

  await abbey.pull();
  await abbey.as({ email: ADA, name: "Ada (old code)", agent: false, via: null }, patchMe, [], { body: { name: "Ada King" } });
  await acme.pull();
  assert.deepEqual(await namesShown(acme, GRACE), everywhere("Ada King"));
  assert.deepEqual(await namesShown(acme, agent), everywhere("Ada King"));
  assert.equal(acme.db.prepare("SELECT reporter_name FROM items WHERE id = 1").get().reporter_name, OLD, "the stored card keeps its history");
});

test("a person with no profile name shows what was stored with the card, never a code's label", async () => {
  const w = world();
  const acme = w.space("acme", 0);
  acme.db.prepare("UPDATE codes SET email = 'grace@example.com'").run();
  await acme.as(agent, postCard, [], { body: { client_uid: "uid-filed", project: "Shop", kind: "bug", title: "The basket forgets its coupon" } });
  await acme.as(agent, postCardStatus, ["BUG-1"], { body: { status: "validating", note: "Looking.", client_uid: "uid-note" } });
  acme.db.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by) VALUES ('h-ada', 'x', 'Ada (old code)', ?, ?, 'test')").run(ADA, NOW);
  assert.deepEqual(await namesShown(acme, GRACE), everywhere(OLD));
});

test("a mover with no profile name and no other trace still sees their own signed name", async () => {
  const w = world();
  const acme = w.space("acme", 0);
  await acme.as(GRACE, postCard, [], { body: { client_uid: "uid-filed", project: "Shop", kind: "bug", title: "The search box loses its text" } });
  await acme.as(agent, postCardStatus, ["BUG-1"], { body: { status: "validating" } });
  const card = await acme.as(agent, getCard, ["BUG-1"]);
  assert.equal(card.card.reporter.name, "Grace Hopper");
  assert.equal(card.card.changed_by.name, OLD);
  assert.deepEqual(card.events.filter((ev) => ev.kind === "status").map((ev) => ev.by.name), [OLD]);
  const listed = (await acme.as(agent, listCards, [], { path: "/cards?status=validating" })).cards.find((x) => x.key === "BUG-1");
  assert.equal(listed.changed_by.name, OLD);
  const board = (await acme.as(agent, getOneBoard, [], { path: "/board" })).cards.find((x) => x.key === "BUG-1");
  assert.equal(board.changed_by.name, OLD);
  const seen = await acme.as(GRACE, getCard, ["BUG-1"]);
  assert.notEqual(seen.card.changed_by.name, "Ada (old code)", "a code's label is never shown as a person's name");
});
