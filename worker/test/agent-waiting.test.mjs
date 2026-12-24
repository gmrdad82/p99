import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { forgetSpent, later, realTime, world } from "./connector-world.mjs";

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

const ASKED = "May I ship it?";
const NAMES_ADA = {
  "a mention": (s, key) => s.say(key, "Thanks @ada", GRACE),
  "a reply": (s, key) => s.say(key, "The total.", GRACE, { parent: s.mine }),
  "a move with a comment": (s, key) => s.ask("POST", `/cards/${key}/status`, { status: "in-progress", note: "Over to @ada", client_uid: randomUUID() }, GRACE),
  "a mark with a comment": async (s, key) => {
    await s.ask("POST", `/cards/${key}/status`, { status: "validating" }, GRACE);
    await s.ask("PATCH", `/issues/${key}`, { mark: "check", note: "Fine for @ada" }, GRACE);
  },
  "an assistant's mention": async (s, key) => s.use("comment_on_card", { key, text: "Thanks @ada" }),
  "an assistant's reply": async (s, key) => s.use("comment_on_card", { key, text: "The total.", reply_to: s.mine }),
  "an assistant's move with a comment": async (s, key) => s.use("move_card", { key, lane: "in-progress", comment: "Over to @ada" }),
  "an assistant's mark with a comment": async (s, key) => {
    await s.ask("POST", `/cards/${key}/status`, { status: "validating" }, GRACE);
    await s.use("mark_card", { key, mark: "check", comment: "Fine for @ada" });
  },
};

async function asked() {
  const s = await stage();
  const key = s.cards.ask;
  s.mine = (await s.say(key, "What broke?", ADA)).comment.id;
  await s.ask("POST", `/cards/${key}/ask`, { text: ASKED }, AGENT);
  s.waits = async () => (await s.ask("GET", "/cards/waiting")).cards.filter((c) => c.key === key).map((c) => [c.reason, c.ask]);
  s.answer = () => s.ask("POST", `/cards/${key}/answer`, { go: true, note: "Go." });
  s.use = async (tool, { key: one, ...input }) => {
    s.grace ??= await s.w.connect("grace");
    const done = await s.grace.call(tool, { key: `example/${one}`, ...input });
    assert.equal(done.json.result.isError, undefined, done.text);
  };
  return { s, key };
}

for (const [what, act] of Object.entries(NAMES_ADA)) {
  test(`${what} by someone else keeps a pending question and its answer, and waits after it`, async () => {
    const { s, key } = await asked();
    await act(s, key);
    assert.deepEqual(await s.waits(), [["ask", ASKED]]);
    assert.equal((await s.answer()).ask, ASKED);
    assert.deepEqual(await s.waits(), [[what.includes("reply") ? "reply" : "mention", undefined]]);
    const said = s.w.one("SELECT max(created_at) AS at FROM comments").at;
    assert.equal(s.w.one("SELECT at FROM mentions WHERE email = 'ada@example.com' AND ask IS NULL AND item_id = ?", Number(key.split("-")[1])).at, said);
    await s.ask("GET", `/issues/${key}`);
    assert.deepEqual(await s.waits(), []);
  });
}

test("a mention the person has read by the time they answer waits no more", async () => {
  const { s, key } = await asked();
  await s.say(key, "Thanks @ada", GRACE);
  await s.ask("GET", `/issues/${key}`);
  assert.deepEqual(await s.waits(), [["ask", ASKED]]);
  await s.answer();
  assert.deepEqual(await s.waits(), []);
});

test("a question an agent asks on a card with an unread mention does not lose the mention", async () => {
  const s = await stage();
  const key = s.cards.mention;
  await s.ask("POST", `/cards/${key}/ask`, { text: ASKED }, AGENT);
  assert.equal((await s.waiting())[key], "ask");
  await s.ask("POST", `/cards/${key}/answer`, { go: false });
  assert.equal((await s.waiting())[key], "mention");
});

test("an answer is written once, and a second one is refused", async () => {
  const { s, key } = await asked();
  await s.say(key, "Thanks @ada", GRACE);
  await s.answer();
  const again = await s.w.signed("POST", `/_p99/v1/cards/${key}/answer`, { body: { go: true } });
  assert.equal(again.status, 404);
  assert.equal(s.w.all("SELECT id FROM events WHERE kind = 'answer'").length, 1);
});

const UNREAD_ACTS = {
  "a comment": DOES["a comment"],
  "an assignment": DOES["an assignment"],
  "a link": DOES["a link"],
  "a project change": DOES["a project change"],
  "a read": DOES["reading it"],
  "a mark": DOES["a mark"],
  "a move with a comment": DOES["a move with a comment"],
  "a merge": ({ ask, spare }, key) => ask("POST", "/merge", { items: [spare.pop()], into: key }, AGENT),
  "an assistant's comment": ({ use }, key) => use("comment_on_card", { key, text: `Looking, ${randomUUID()}.` }),
  "an assistant's assignment": ({ use }, key) => use("assign_card", { key, person: "me" }),
  "an assistant's read": ({ use }, key) => use("read_card", { key }),
  "an assistant's mark": ({ use }, key) => use("mark_card", { key, mark: "check" }),
  "an assistant's move": ({ use }, key) => use("move_card", { key, lane: "releasing" }),
};
const LEAVES_READ = ["a comment", "an assignment", "a link", "a project change", "a read", "a mark", "a merge", "an assistant's comment", "an assistant's assignment", "an assistant's read", "an assistant's mark"];

for (const [what, act] of Object.entries(UNREAD_ACTS)) {
  test(`${what} by a person's agent never marks a card read for the person`, async () => {
    const { s, key } = await asked();
    s.spare = [s.cards.reply, s.cards.mention];
    s.use = async (tool, { key: one, ...input }) => {
      s.mineToo ??= await s.w.connect("ada");
      const done = await s.mineToo.call(tool, { key: `example/${one}`, ...input });
      assert.equal(done.json.result.isError, undefined, done.text);
    };
    await s.ask("POST", `/cards/${key}/status`, { status: "validating" }, GRACE);
    const unread = async () => (await s.ask("GET", "/issues?scope=all&status=any&limit=100")).issues.find((i) => i.key === key).unread;
    await s.ask("GET", `/issues/${key}`);
    assert.equal(await unread(), false);
    if (LEAVES_READ.includes(what)) {
      await act(s, key);
      assert.equal(await unread(), false, "what the person's own agent did is not new for them");
    }
    later(1000);
    await s.say(key, "One more thing.", GRACE);
    assert.equal(await unread(), true);
    later(1000);
    if (what === "a project change") await s.ask("PATCH", `/issues/${key}`, { project: "Catalog" }, AGENT).then(() => s.ask("PATCH", `/issues/${key}`, { project: "Checkout" }, AGENT));
    else await act(s, key);
    assert.equal(await unread(), true);
    await s.ask("GET", `/issues/${key}`);
    assert.equal(await unread(), false);
  });
}

test("a card a person's agent files is not new for the person", async () => {
  const s = await stage();
  const list = async () => (await s.ask("GET", "/issues?scope=all&status=any&limit=100")).issues;
  const made = await s.ask("POST", "/cards", { client_uid: randomUUID(), project: "Checkout", title: "Filed", body: "", kind: "bug" }, AGENT);
  assert.equal((await list()).find((i) => i.key === made.card.key).unread, false);
});
