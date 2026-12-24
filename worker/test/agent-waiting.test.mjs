import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { forgetSpent, realTime, world } from "./connector-world.mjs";

const real = { fetch: globalThis.fetch, log: console.log };
beforeEach(() => {
  globalThis.fetch = async () => {
    throw new Error("the network was asked");
  };
  console.log = () => {};
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  console.log = real.log;
  realTime();
  forgetSpent();
});

const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const AGENT = { ...ADA, agent: true, via: "Claude Code" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };

async function stage() {
  const w = await world();
  const ask = async (method, path, body, actor = ADA) => {
    const done = await w.signed(method, `/_p99/v1${path}`, { body, actor });
    assert.ok(done.status < 300, `${method} ${path}: ${JSON.stringify(done.json)}`);
    return done.json;
  };
  const file = async (title) => (await ask("POST", "/cards", { client_uid: randomUUID(), project: "Checkout", title, body: "", kind: "bug" }, GRACE)).card.key;
  const say = (key, body, actor, more = {}) => ask("POST", `/cards/${key}/comments`, { client_uid: randomUUID(), body, ...more }, actor);
  const waiting = async () => Object.fromEntries((await ask("GET", "/cards/waiting")).cards.map((c) => [c.key, c.reason]));
  const cards = { ask: await file("Asked"), mention: await file("Mentioned"), reply: await file("Replied to") };
  await ask("POST", `/cards/${cards.ask}/ask`, { text: "May I ship it?" }, AGENT);
  await say(cards.mention, "@ada can you look?", GRACE);
  const mine = await say(cards.reply, "What broke?", ADA);
  await say(cards.reply, "The total.", GRACE, { parent: mine.comment.id });
  const held = { [cards.ask]: "ask", [cards.mention]: "mention", [cards.reply]: "reply" };
  assert.deepEqual(await waiting(), held);
  return { w, ask, say, waiting, cards, held };
}

const DOES = {
  "a comment": ({ say }, key) => say(key, "Looking.", AGENT),
  "an assignment": ({ ask }, key) => ask("PATCH", `/issues/${key}`, { assignee: "me" }, AGENT),
  "a mark": ({ ask }, key) => ask("PATCH", `/issues/${key}`, { mark: "check" }, AGENT),
  "a move with a comment": ({ ask }, key) => ask("POST", `/cards/${key}/status`, { status: "in-progress", note: "On it.", client_uid: randomUUID() }, AGENT),
  "a link": ({ ask }, key) => ask("POST", `/cards/${key}/links`, { ref: "v1.2.3" }, AGENT),
  "a project change": ({ ask }, key) => ask("PATCH", `/issues/${key}`, { project: "Catalog" }, AGENT),
  "reading it": ({ ask }, key) => ask("GET", `/issues/${key}`, undefined, AGENT),
};

for (const [what, act] of Object.entries(DOES)) {
  test(`${what} by a person's agent leaves their ask, mention and reply waiting`, async () => {
    const s = await stage();
    if (what === "a mark") for (const key of Object.values(s.cards)) await s.ask("POST", `/cards/${key}/status`, { status: "validating" }, GRACE);
    for (const key of Object.values(s.cards)) await act(s, key);
    assert.deepEqual(await s.waiting(), s.held);
  });
}

test("a person's own comment takes any of them off, also after their agent acted", async () => {
  const s = await stage();
  for (const key of Object.values(s.cards)) await s.say(key, "Looking.", AGENT);
  for (const key of Object.values(s.cards)) await s.say(key, "Done.", ADA);
  assert.deepEqual(await s.waiting(), {});
});

test("a person's own reading takes a mention and a reply off, not an ask, also after their agent read the card", async () => {
  const s = await stage();
  for (const key of Object.values(s.cards)) {
    await s.ask("GET", `/issues/${key}`, undefined, AGENT);
    await s.ask("GET", `/issues/${key}`);
  }
  assert.deepEqual(await s.waiting(), { [s.cards.ask]: "ask" });
});

test("an assistant's comment and assignment through the connector leave them waiting", async () => {
  const s = await stage();
  const v = await s.w.connect("ada");
  for (const key of Object.values(s.cards)) {
    for (const [tool, input] of [["comment_on_card", { text: "Looking." }], ["assign_card", { person: "me" }]]) {
      const done = await v.call(tool, { key: `example/${key}`, ...input });
      assert.equal(done.json.result.isError, undefined, done.text);
    }
  }
  assert.deepEqual(await s.waiting(), s.held);
});

test("a comment written with a move keeps its writer's own role", async () => {
  const s = await stage();
  const roles = async (who, key) => {
    const { cookie } = await s.w.boardSignIn(who, s.w.digits(who));
    const moved = await s.w.board("POST", `/cards/${key}/status`, cookie, { status: "in-progress", note: `From ${who}.`, client_uid: randomUUID() });
    assert.equal(moved.status, 200, moved.text);
    const thread = await s.ask("GET", `/issues/${key}`);
    return thread.comments.find((cm) => cm.body === `From ${who}.`).author.role;
  };
  assert.equal(await roles("grace", s.cards.ask), null);
  assert.equal(await roles("ada", s.cards.mention), "owner");
});
