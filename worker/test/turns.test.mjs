import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { answerTo, questionsIn } from "../src/turns.js";
import { MINUTE, later, realTime, world } from "./connector-world.mjs";

const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const CLAUDE = { ...ADA, agent: true, via: "claude" };
const CODEX = { ...ADA, agent: true, via: "codex" };
const GPT = { ...ADA, agent: true, via: "gpt" };
const ONE = "session-one";
const TWO = "session-two";

let uids = 0;
const uid = () => `turn-test-${(uids += 1)}`;

async function desk() {
  const w = await world({ more: { HUB: hub() } });
  w.live = w.env.HUB.said;
  w.call = async (method, path, body, actor = ADA, want = null) => {
    const got = await w.signed(method, `/_p99/v1${path}`, { body, actor });
    if (want !== null) assert.equal(got.status, want, JSON.stringify(got.json));
    return got.json;
  };
  w.file = async (actor = ADA) => (await w.call("POST", "/cards", { client_uid: uid(), project: "Checkout", title: "The total doesn't update" }, actor, 201)).card.key;
  w.say = (key, body, actor, more = {}, want = 201) => w.call("POST", `/issues/${key}/comments`, { client_uid: uid(), body, ...more }, actor, want);
  w.turn = (key, body, actor, to, more = {}, want = 201) => w.call("POST", `/cards/${key}/turns`, { client_uid: uid(), body, to, ...more }, actor, want);
  w.settle = (key, actor, other, want = 201) => w.call("POST", `/cards/${key}/settle`, other ? { with: other } : {}, actor, want);
  w.agree = (key, actor, comment, revision = 1, want = 200) => w.call("POST", `/cards/${key}/agree`, { comment, revision }, actor, want);
  w.take = (id, session, agent, revision = 1, want = 200) => w.call("POST", `/turns/${id}/take`, { revision, session, agent }, ADA, want);
  w.show = (key, actor = ADA) => w.call("GET", `/issues/${key}`, undefined, actor, 200);
  w.waiting = async (actor = ADA) => (await w.call("GET", "/cards/waiting", undefined, actor, 200)).cards;
  w.mine = async () => (await w.call("GET", "/turns", undefined, ADA, 200)).turns;
  return w;
}

function hub() {
  const said = [];
  return { said, idFromName: () => 1, get: () => ({ publish: async (events) => void said.push(...events) }) };
}

test("a comment to an agent opens one turn, is marked for it, and tells no person anywhere", async () => {
  const w = await desk();
  const key = await w.file(GRACE);
  await w.call("POST", `/cards/${key}/status`, { status: "planned" }, GRACE, 200);
  await w.say(key, "Does it happen on Firefox?", GRACE);
  const before = w.one("SELECT activity_at, public_activity_at FROM items");
  const counts = await w.call("GET", "/counts", undefined, GRACE, 200);
  const waits = w.all("SELECT * FROM mentions");
  const events = w.one("SELECT count(*) AS n FROM events").n;
  w.live.length = 0;
  later(1000);
  const said = await w.turn(key, "@grace says it stalls. What do you think?", CLAUDE, "astra");
  assert.equal(said.comment.to, "codex", "any word an agent is known by names it");
  assert.deepEqual([said.turn.state, said.turn.from, said.turn.to, said.turn.comment, said.turn.revision], ["waiting", "claude", "codex", said.comment.id, 1]);
  assert.deepEqual([said.talk.state, said.talk.agent, said.talk.other, said.talk.turns], ["talking", "claude", "codex", 1]);
  assert.deepEqual(w.one("SELECT activity_at, public_activity_at FROM items"), before, "it is no activity on the card");
  assert.deepEqual(await w.call("GET", "/counts", undefined, GRACE, 200), counts, "no badge moves");
  assert.deepEqual(w.all("SELECT * FROM mentions"), waits, "it waits on nobody");
  assert.equal(w.one("SELECT count(*) AS n FROM events").n, events);
  assert.deepEqual(w.live.map((e) => e.type), ["turn"], "the only live event is the turn");
  assert.equal(JSON.stringify(w.live).includes("stalls"), false, "the live event carries no text");
  const thread = await w.show(key, GRACE);
  const shown = thread.comments.at(-1);
  assert.deepEqual([shown.to, shown.revision, shown.author.agent], ["codex", 1, true]);
  assert.equal(thread.turns.length, 1);
  assert.equal(thread.turns[0].mine, false);
  assert.equal(thread.talk, null, "a talk is its own person's");
  assert.deepEqual((await w.mine()).map((t) => [t.key, t.to, t.project]), [[key, "codex", "Checkout"]]);
  assert.deepEqual((await w.call("GET", "/turns", undefined, GRACE, 200)).turns, [], "another person's agents hear nothing");
});

const laneOf = async (w, key) => (await w.call("GET", `/cards/${key}`, undefined, ADA, 200)).card.status;
const moves = (w) => w.live.filter((e) => e.type === "label").map((e) => [e.key, e.from, e.to]);
const put = (w, key, status) => w.call("POST", `/cards/${key}/status`, { status }, ADA, 200);
const answered = (w, key, body, want = 200) => w.call("POST", `/cards/${key}/answer`, body, ADA, want);
const asking = (w, key) => w.call("POST", `/cards/${key}/ask`, { text: "Grace wants CSV; I propose --csv" }, CLAUDE, 201);
const plan = async (w, key) => (await w.turn(key, "Cache the total per cart.", CLAUDE, "codex")).comment.id;
const eight = async (w, key) => {
  for (let n = 0; n < 8; n += 1) await w.turn(key, `Step ${n} of the plan is number ${n * 7}.`, n % 2 ? CODEX : CLAUDE, n % 2 ? "claude" : "codex");
};

const LEAVES = [
  ["a comment to an agent", null, (w, key) => plan(w, key)],
  ["a talk with another agent", null, (w, key) => w.settle(key, CLAUDE, "codex")],
  ["one agent settling alone", null, (w, key) => w.settle(key, CLAUDE)],
  ["a question to the person", null, asking],
  ["a plan both agents accept", plan, (w, key, id) => w.agree(key, CODEX, id)],
  ["a talk that stops", eight, (w, key) => w.turn(key, "One more thing.", CLAUDE, "codex", {}, 409)],
  ["the person's go", asking, (w, key) => answered(w, key, { go: true })],
  ["a go with one agent", async (w, key) => w.agree(key, CODEX, await plan(w, key)), (w, key) => answered(w, key, { with: "codex" })],
];

for (const [what, first, act] of LEAVES) test(`${what} takes a card out of New into Planned, and leaves every other lane alone`, async () => {
  for (const lane of ["new", "planned", "in-progress", "validating", "releasing"]) {
    const w = await desk();
    const key = await w.file(GRACE);
    const ready = first ? await first(w, key) : null;
    if (lane !== (await laneOf(w, key))) await put(w, key, lane);
    const seen = w.one("SELECT max(id) AS id FROM events").id;
    const mail = w.one("SELECT count(*) AS n FROM digest_events").n;
    w.live.length = 0;
    later(1000);
    await act(w, key, ready);
    const written = w.all("SELECT detail_json FROM events WHERE kind = 'label' AND id > ?", seen).map((e) => JSON.parse(e.detail_json));
    assert.equal(await laneOf(w, key), lane === "new" ? "planned" : lane);
    assert.deepEqual(written, lane === "new" ? [{ from: "New", to: "Planned", auto: true }] : [], lane);
    assert.deepEqual(moves(w), lane === "new" ? [[key, "New", "Planned"]] : [], lane);
    assert.equal(w.one("SELECT count(*) AS n FROM digest_events").n, mail, "the move sends no mail");
  }
});

test("a move out of New makes nothing unread, and a question still shows who the card waits for", async () => {
  const w = await desk();
  const key = await w.file(GRACE);
  const before = w.one("SELECT activity_at, public_activity_at FROM items");
  const counts = await w.call("GET", "/counts", undefined, GRACE, 200);
  later(1000);
  await plan(w, key);
  assert.deepEqual(w.one("SELECT activity_at, public_activity_at FROM items"), before);
  assert.deepEqual(await w.call("GET", "/counts", undefined, GRACE, 200), counts);
  const other = await w.file(GRACE);
  later(1000);
  await asking(w, other);
  const card = (await w.call("GET", "/board", undefined, ADA, 200)).cards.find((c) => c.key === other);
  assert.deepEqual([card.status, card.handling?.state], ["planned", "waiting"]);
});

test("a person's comment, an agent's ordinary comment and an answer nobody asked for leave a card in New", async () => {
  const w = await desk();
  const key = await w.file(GRACE);
  w.live.length = 0;
  await w.say(key, "Does it happen on Firefox?", GRACE);
  await w.say(key, "It does.", ADA);
  await answered(w, key, { go: true }, 404);
  await w.turn(key, "Hello", CLAUDE, "claude", {}, 400);
  assert.equal(await laneOf(w, key), "new");
  assert.deepEqual(moves(w), []);
});

test("sending one again with the same uid writes nothing twice, and an agent never writes to itself", async () => {
  const w = await desk();
  const key = await w.file();
  const body = { client_uid: uid(), body: "One plan: cache the total.", to: "codex" };
  const first = await w.call("POST", `/cards/${key}/turns`, body, CLAUDE, 201);
  const again = await w.call("POST", `/cards/${key}/turns`, body, CLAUDE, 200);
  assert.deepEqual(again, first);
  assert.equal(w.one("SELECT count(*) AS n FROM turns").n, 1);
  assert.equal(w.one("SELECT comment_count FROM items").comment_count, 1);
  await w.turn(key, "Hello", CLAUDE, "claude", {}, 400);
  await w.turn(key, "Hello", CLAUDE, "nobody", {}, 400);
  await w.turn(key, "Hello", ADA, "codex", {}, 403);
});

test("a turn goes waiting, sent, taken, answered, and only one session holds it", async () => {
  const w = await desk();
  const key = await w.file();
  const { turn } = await w.turn(key, "Cache the total.", CLAUDE, "codex");
  assert.equal(Date.parse(turn.unseen_at) - Date.parse(turn.opened_at), 30 * MINUTE);
  const sent = await w.call("POST", `/turns/${turn.id}/sent`, { revision: 1, session: ONE }, ADA, 200);
  assert.deepEqual([sent.sent, sent.turn.state, sent.turn.taken_at], [true, "sent", null], "sent says only that a queue took it");
  assert.equal((await w.call("POST", `/turns/${turn.id}/sent`, { revision: 1, session: TWO }, ADA, 200)).sent, false, "another computer leaves it alone");
  await w.show(key, CODEX);
  assert.equal((await w.mine())[0].state, "sent", "reading a card without a session takes nothing");
  await w.take(turn.id, ONE, "claude", 1, 409);
  await w.take(turn.id, ONE, "codex", 2, 409);
  const took = await w.take(turn.id, ONE, "codex");
  assert.deepEqual([took.taken, took.turn.state, took.turn.unseen_at], [true, "taken", null]);
  assert.equal((await w.take(turn.id, ONE, "codex")).taken, true, "the same session may read it again");
  const lost = await w.take(turn.id, TWO, "codex", 1, 409);
  assert.match(lost.message, /another session of Codex/);
  await w.turn(key, "I have it too", CODEX, "claude", { session: TWO }, 409);
  const back = await w.turn(key, "Cache it per cart.", CODEX, "claude", { session: ONE });
  assert.equal(back.comment.parent_id, turn.comment);
  const turns = (await w.show(key)).turns;
  assert.deepEqual(turns.map((t) => [t.from, t.to, t.state, t.answered_by]), [["claude", "codex", "answered", back.comment.id], ["codex", "claude", "waiting", null]]);
  await w.take(turn.id, TWO, "codex", 1, 409);
});

test("a session that ends without answering gives its turn back, and a newer comment takes the older turn's place", async () => {
  const w = await desk();
  const key = await w.file();
  const { turn } = await w.turn(key, "Cache the total.", CLAUDE, "codex");
  await w.take(turn.id, ONE, "codex");
  assert.equal((await w.call("POST", `/turns/${turn.id}/back`, { session: TWO }, ADA, 200)).back, false);
  assert.equal((await w.call("POST", `/turns/${turn.id}/back`, { session: ONE }, ADA, 200)).back, true);
  assert.equal((await w.mine())[0].state, "waiting");
  await w.take(turn.id, TWO, "codex");
  const next = await w.turn(key, "Cache it per cart instead.", CLAUDE, "codex");
  assert.deepEqual((await w.mine()).map((t) => t.id), [next.turn.id]);
  assert.equal(w.one("SELECT state FROM turns WHERE id = ?", turn.id).state, "dropped");
});

test("both agents accept one comment: the card waits for the person's go, and the go reaches the agent that settled", async () => {
  const w = await desk();
  const key = await w.file();
  assert.deepEqual((await w.settle(key, CLAUDE, "codex")).talk.state, "talking");
  await w.settle(key, CLAUDE, "codex", 200);
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  const own = await w.agree(key, CLAUDE, plan.comment.id);
  assert.deepEqual([own.agreed, own.waits_for], [false, "codex"], "writing a plan is accepting it; the other one must too");
  assert.deepEqual(await w.waiting(), []);
  w.live.length = 0;
  const done = await w.agree(key, CODEX, plan.comment.id);
  assert.deepEqual([done.agreed, done.talk.state, done.talk.comment, done.talk.revision], [true, "agreed", plan.comment.id, 1]);
  assert.deepEqual((await w.agree(key, CODEX, plan.comment.id)).agreed, true, "agreeing again changes nothing");
  const [card] = await w.waiting();
  assert.equal(card.reason, "ask");
  assert.match(card.ask, /^Claude and Codex agreed, waits for your go/);
  assert.match(card.ask, /Cache the total per cart\./);
  assert.deepEqual([card.settled.state, card.settled.comment, card.settled.revision], ["agreed", plan.comment.id, 1]);
  const board = await w.call("GET", "/board", undefined, ADA, 200);
  assert.equal(board.settled[key].state, "agreed");
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to]), [["agreed", "claude"]], "the one who wrote the plan hears of it");
  await w.call("POST", `/cards/${key}/answer`, { go: true }, CLAUDE, 403);
  assert.match((await w.call("POST", `/cards/${key}/answer`, { go: true, talk_at: "2026-01-01T00:00:00.000Z" }, ADA, 409)).message, /read the card again/, "a go on a plan that changed meanwhile says nothing");
  assert.equal((await w.waiting()).length, 1);
  await w.call("POST", `/cards/${key}/answer`, { go: true, note: "small steps", talk_at: card.settled.at }, ADA, 200);
  const [go] = await w.mine();
  assert.deepEqual([go.kind, go.to, go.from, go.comment], ["go", "claude", null, plan.comment.id]);
  assert.equal((await w.take(go.id, ONE, "claude")).turn.state, "answered", "news is over once read");
  assert.deepEqual(await w.mine(), []);
  assert.equal((await w.show(key)).talk.state, "ended");
  assert.deepEqual(await w.waiting(), []);
});

async function agreed(w) {
  const key = await w.file();
  await w.settle(key, CLAUDE, "codex");
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  await w.agree(key, CODEX, plan.comment.id);
  const [card] = await w.waiting();
  return { key, plan, at: card.settled.at, card };
}

for (const [picked, aside, name] of [["codex", "claude", "Codex"], ["claude", "codex", "Claude"]]) test(`a go with ${name} wakes ${name} alone, and the other agent hears who builds`, async () => {
  const w = await desk();
  const { key, plan, at, card } = await agreed(w);
  assert.deepEqual(card.settled.builders, ["claude", "codex"]);
  w.live.length = 0;
  const said = await w.call("POST", `/cards/${key}/answer`, { with: picked, note: "small steps", talk_at: at }, ADA, 200);
  assert.deepEqual([said.go, said.with, said.note], [true, picked, "small steps"]);
  const turns = await w.mine();
  assert.deepEqual(turns.filter((t) => t.kind === "go").map((t) => [t.to, t.from, t.comment, t.state]), [[picked, null, plan.comment.id, "waiting"]]);
  assert.deepEqual(turns.filter((t) => t.kind !== "go").map((t) => [t.kind, t.to, t.from]), [["no", aside, picked]]);
  const board = async () => (await w.call("GET", "/board", undefined, ADA, 200)).turns[key];
  assert.deepEqual([(await board()).kind, (await board()).to], ["go", picked], "the board names the one that builds");
  await w.take(turns.find((t) => t.kind === "go").id, ONE, picked);
  assert.equal(await board(), undefined, "the other agent's news is nobody's turn");
  assert.deepEqual(w.all("SELECT detail_json FROM events WHERE kind = 'answer'").map((e) => JSON.parse(e.detail_json)), [{ go: true, with: picked, note: "small steps", talk_at: at }]);
  const twice = await w.call("POST", `/cards/${key}/answer`, { with: picked, note: "small steps", talk_at: at }, ADA, 200);
  assert.deepEqual([twice.already, twice.go, twice.with], [true, true, said.with], "the same press sent twice is one go");
  const again = await w.call("POST", `/cards/${key}/answer`, { with: aside, talk_at: at }, ADA, 409);
  assert.match(again.message, /read the card again/);
  assert.equal(w.all("SELECT id FROM turns WHERE kind = 'go'").length, 1, "a second press gives no second go");
});

test("a go with an agent is refused when it isn't on the talk, comes with a no, names nobody, or the plan changed", async () => {
  const w = await desk();
  const { key, at } = await agreed(w);
  const refused = async (body, status, said, actor = ADA) => assert.match((await w.call("POST", `/cards/${key}/answer`, body, actor, status)).message, said);
  await refused({ with: "gpt", talk_at: at }, 409, /GPT doesn't settle this card/);
  await refused({ with: "ada", talk_at: at }, 400, /no agent is called ada/);
  await refused({ with: "codex", go: false, talk_at: at }, 400, /answer with go/);
  await refused({ with: "codex", talk_at: "2026-01-01T00:00:00.000Z" }, 409, /changed meanwhile/);
  await refused({ with: "codex", talk_at: at }, 403, /only the person/, CODEX);
  assert.equal((await w.waiting()).length, 1, "the plan still waits");
  assert.deepEqual((await w.mine()).map((t) => t.kind), ["agreed"]);
  await w.call("POST", `/cards/${key}/answer`, { go: true, with: "codex", talk_at: at }, ADA, 200);
  assert.deepEqual((await w.mine()).filter((t) => t.kind === "go").map((t) => t.to), ["codex"]);
});

test("a talk that stopped takes a go with one agent, and an answer without a name stays as it was", async () => {
  const w = await desk();
  const stopped = await w.file();
  for (let n = 1; n <= 8; n += 1) await w.turn(stopped, `Point ${n}.`, n % 2 ? CLAUDE : CODEX, n % 2 ? "codex" : "claude");
  await w.turn(stopped, "Point 9.", CLAUDE, "codex", {}, 409);
  assert.deepEqual((await w.waiting())[0].settled.builders, ["claude", "codex"]);
  await w.call("POST", `/cards/${stopped}/answer`, { with: "codex" }, ADA, 200);
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to, t.from]), [["no", "claude", "codex"], ["go", "codex", null]]);
  const old = await desk();
  const { key, at } = await agreed(old);
  await old.call("POST", `/cards/${key}/answer`, { go: true, talk_at: at }, ADA, 200);
  assert.deepEqual((await old.mine()).map((t) => [t.kind, t.to, t.from]), [["go", "claude", null]]);
  assert.deepEqual(old.all("SELECT detail_json FROM events WHERE kind = 'answer'").map((e) => JSON.parse(e.detail_json)), [{ go: true, talk_at: at }]);
});

test("the board says whose turn it is on each card, for the person's own agents only", async () => {
  const w = await desk();
  const key = await w.file();
  const board = (actor = ADA) => w.call("GET", "/board", undefined, actor, 200);
  assert.deepEqual((await board()).turns, {});
  const { turn } = await w.turn(key, "Cache the total.", CLAUDE, "codex");
  assert.deepEqual((await board()).turns, { [key]: { kind: "comment", from: "claude", to: "codex", state: "waiting", unseen_at: turn.unseen_at } });
  assert.deepEqual((await board(GRACE)).turns, {}, "another person's agents aren't on it");
  await w.take(turn.id, ONE, "codex");
  assert.deepEqual([(await board()).turns[key].state, (await board()).turns[key].unseen_at], ["taken", null]);
  const plan = await w.turn(key, "Cache it per cart.", CODEX, "claude");
  assert.equal((await board()).turns[key].to, "claude");
  await w.agree(key, CLAUDE, plan.comment.id);
  assert.deepEqual((await board()).turns, {}, "an agreement is the person's turn, not an agent's");
  assert.equal((await w.show(key)).talk.ask, (await w.waiting())[0].ask, "the opened card carries the same words");
  await w.call("POST", `/cards/${key}/answer`, { go: true }, ADA, 200);
  assert.deepEqual([(await board()).turns[key].kind, (await w.show(key)).talk.ask], ["go", null]);
  assert.match(w.db.prepare("EXPLAIN QUERY PLAN SELECT i.id FROM turns t INDEXED BY turns_open CROSS JOIN items i ON i.id = t.item_id WHERE t.email = 'ada@example.com' AND t.state IN ('waiting', 'sent', 'taken')").all().map((row) => row.detail).join("; "), /SEARCH t USING .*turns_open/);
});

test("an old comment, an old revision and an edited plan are never agreed on", async () => {
  const w = await desk();
  const key = await w.file();
  const old = await w.turn(key, "Cache the total.", CLAUDE, "codex");
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  assert.match((await w.agree(key, CODEX, old.comment.id, 1, 409)).message, /is the newest/);
  assert.match((await w.agree(key, CODEX, plan.comment.id, 2, 409)).message, /revision 1, not 2/);
  await w.agree(key, CODEX, plan.comment.id);
  assert.equal((await w.waiting()).length, 1);
  w.db.prepare("UPDATE comments SET body = 'Cache the total per user.' WHERE id = ?").run(plan.comment.id);
  assert.equal((await w.show(key)).comments.at(-1).revision, 2);
  assert.deepEqual(await w.waiting(), [], "an edit takes the agreement off the person's list");
  assert.deepEqual((await w.show(key)).talk.state, "talking");
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to, t.revision, t.state]), [["comment", "codex", 2, "waiting"]], "the other agent reads the new text");
  await w.agree(key, CODEX, plan.comment.id, 1, 409);
  assert.equal((await w.agree(key, CODEX, plan.comment.id, 2)).agreed, true);
  await w.turn(key, "One more thing: per currency.", CODEX, "claude");
  assert.deepEqual(await w.waiting(), [], "a newer comment opens the talk again");
});

test("eight turns without the person stop the talk, and the person starts it again", async () => {
  const w = await desk();
  const key = await w.file();
  for (let n = 1; n <= 8; n += 1) await w.turn(key, `Point ${n}.`, n % 2 ? CLAUDE : CODEX, n % 2 ? "codex" : "claude");
  const refused = await w.turn(key, "Point 9: take the cart cache.", CLAUDE, "codex", {}, 409);
  assert.equal(refused.error, "stopped");
  const [card] = await w.waiting();
  assert.equal(card.settled.state, "stopped");
  assert.deepEqual(card.ask.split("\n"), ["Claude and Codex don't agree: after 8 turns there is still no one plan.", "Codex: Point 8.", "Claude: Point 7.", "Claude recommends: Point 9: take the cart cache.", "You decide: go with Claude, go with Codex, or say no and write what you want instead."]);
  assert.equal(w.one("SELECT count(*) AS n FROM comments").n, 8, "the ninth isn't written");
  assert.deepEqual(await w.mine(), []);
  await w.turn(key, "Point 10.", CODEX, "claude", {}, 409);
  await w.settle(key, CODEX, "gpt", 409);
  await w.say(key, "Keep it simple.", ADA);
  assert.deepEqual(await w.waiting(), []);
  assert.equal((await w.turn(key, "Then the cart cache.", CLAUDE, "codex")).talk.turns, 1);
});

test("the same question back twice stops the talk", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "I would cache. Which cart do we keep?", CLAUDE, "codex");
  await w.turn(key, "Yours first: which cart do we keep?", CODEX, "claude");
  await w.turn(key, "The last one.", CLAUDE, "codex");
  const refused = await w.turn(key, "Still: Which cart, do we keep?", CODEX, "claude", {}, 409);
  assert.equal(refused.error, "stopped");
  assert.match((await w.waiting())[0].ask, /the same question came back/);
  assert.deepEqual([...questionsIn("Which one?\nWhich one? Yes.")], ["which one", "which one which one yes"]);
});

test("one agent alone settles by bringing its proposal to the person", async () => {
  const w = await desk();
  const key = await w.file();
  const alone = await w.settle(key, CLAUDE, null);
  assert.deepEqual([alone.talk.state, alone.talk.other], ["alone", null]);
  assert.match((await w.agree(key, CLAUDE, 1, 1, 409)).message, /alone/);
  await w.call("POST", `/cards/${key}/ask`, { text: "I propose a cart cache" }, CLAUDE, 201);
  await w.call("POST", `/cards/${key}/answer`, { go: false, note: "not now" }, ADA, 200);
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to, t.comment]), [["no", "claude", null]]);
});

test("a third agent needs the person to name it, and closing the card ends the talk", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "Cache the total.", CLAUDE, "codex");
  await w.turn(key, "I have a plan too", GPT, "claude", {}, 409);
  await w.settle(key, GPT, null, 409);
  const changed = await w.settle(key, CLAUDE, "gpt");
  assert.deepEqual([changed.talk.agent, changed.talk.other, changed.talk.turns], ["claude", "gpt", 1]);
  assert.deepEqual(await w.mine(), [], "the turn to the agent left out is dropped");
  await w.turn(key, "Cache the total.", CLAUDE, "gpt");
  await w.call("POST", `/cards/${key}/status`, { status: "done" }, ADA, 200);
  assert.deepEqual(await w.mine(), []);
  assert.equal((await w.show(key)).talk.state, "ended");
  await w.turn(key, "More", GPT, "claude", {}, 409);
});

test("answer_to names the person's open question; the talk never answers it, and only answer does", async () => {
  const w = await desk();
  const key = await w.file(GRACE);
  assert.deepEqual([(await w.show(key)).answer_to.comment, (await w.show(key)).answer_to.author.username], [null, "grace"], "a card nobody answered waits itself");
  const asked = await w.say(key, "Does it lose the coupon?", GRACE);
  await w.turn(key, "Grace asks about the coupon. I say yes.", CLAUDE, "codex");
  const plan = await w.turn(key, "So do I.", CODEX, "claude");
  await w.agree(key, CLAUDE, plan.comment.id);
  const open = (await w.show(key)).answer_to;
  assert.deepEqual([open.comment, open.author.name], [asked.id, "Grace Hopper"], "what agents say to each other answers nobody");
  assert.deepEqual((await w.call("GET", `/cards/${key}`, undefined, ADA, 200)).answer_to.comment, asked.id);
  assert.match((await w.say(key, "Yes, it does.", CLAUDE, {}, 409)).message, /p99 card answer/);
  await w.say(key, "Yes, it does.", CLAUDE, { parent: asked.id, answers: asked.id + 90 }, 409);
  const before = w.one("SELECT count(*) AS n FROM turns").n;
  await w.say(key, "Yes, it does.", CLAUDE, { parent: asked.id, answers: asked.id });
  assert.equal((await w.show(key)).answer_to, null);
  assert.equal(w.one("SELECT count(*) AS n FROM turns").n, before, "an answer opens no turn");
  assert.equal(w.one("SELECT reason FROM mentions WHERE email = 'grace@example.com'").reason, "reply", "the person who asked hears of it as today");
  await w.say(key, "And again.", CLAUDE, { parent: asked.id, answers: asked.id }, 409);
});

test("answer_to follows replies, several people and the person's own question", () => {
  const row = { reporter_email: "ada@example.com", reporter_agent: 0, created_at: "2026-10-01T00:00:00.000Z" };
  const said = (id, who, more = {}) => ({ id, author_email: `${who}@example.com`, author_agent: 0, parent_id: null, to_agent: null, created_at: "2026-10-02T00:00:00.000Z", ...more });
  const agent = (id, more = {}) => said(id, "ada", { author_agent: 1, ...more });
  const open = (...comments) => answerTo(row, comments, "Ada@example.com")?.id ?? null;
  assert.equal(open(), null, "his own card asks him nothing");
  assert.equal(open(said(1, "ada")), 1, "his own question waits for his agent");
  assert.equal(open(said(1, "ada"), agent(2)), null);
  assert.equal(open(said(1, "grace"), said(2, "ada")), null, "his own words answer the others");
  assert.equal(open(said(1, "grace"), said(2, "alan"), agent(3, { parent_id: 2 })), 1);
  assert.equal(open(said(1, "grace"), said(2, "alan", { parent_id: 1 })), 2, "a colleague answered the first");
  assert.equal(open(said(1, "grace"), agent(2, { to_agent: "codex" })), 1);
  assert.equal(open(said(1, "grace", { author_agent: 1 })), null, "another person's agent asks nothing here");
});

test("a member's own sign-in marks its agent, so an invited person's agents settle too", async () => {
  const w = await desk();
  const key = await w.file();
  const totp = w.digits("grace");
  const { cookie } = await w.boardSignIn("grace", totp);
  const post = async (path, body, via) => {
    const response = await w.send(`${w.origin}/_p99/api${path}`, { method: "POST", headers: { origin: w.origin, "x-p99-app": "1", cookie, "content-type": "application/json", ...(via ? { "x-p99-agent": via } : {}) }, body: JSON.stringify(body) });
    return { status: response.status, json: await response.json() };
  };
  assert.equal((await post(`/cards/${key}/settle`, { with: "codex" })).status, 403, "the person herself is no agent");
  const settled = await post(`/cards/${key}/settle`, { with: "codex" }, "claude%C2%B7import");
  assert.equal(settled.status, 201, JSON.stringify(settled.json));
  assert.equal(w.one("SELECT email, agent FROM talks").email, "grace@example.com");
  assert.equal((await post(`/cards/${key}/turns`, { client_uid: uid(), body: "Hello", to: "codex" }, "1")).status, 201);
});

test("a person's new e-mail keeps their turns, their talk and what waits for their go", async () => {
  const w = await desk();
  const [open, agreed] = [await w.file(), await w.file()];
  await w.turn(open, "Cache the total.", CLAUDE, "codex");
  const plan = await w.turn(agreed, "Cache it per cart.", CLAUDE, "codex");
  await w.agree(agreed, CODEX, plan.comment.id);
  await w.call("POST", "/people/rename", { from: ADA.email, to: "ada.lovelace@example.com" }, ADA, 200);
  const now = { ...ADA, email: "ada.lovelace@example.com" };
  assert.deepEqual((await w.waiting(now)).map((card) => [card.key, card.settled.state]), [[agreed, "agreed"]]);
  assert.deepEqual((await w.call("GET", "/turns", undefined, now, 200)).turns.map((t) => [t.key, t.to]), [[open, "codex"], [agreed, "claude"]]);
  assert.equal(w.one("SELECT count(*) AS n FROM turns WHERE email = 'ada@example.com'").n + w.one("SELECT count(*) AS n FROM talks WHERE email = 'ada@example.com'").n, 0);
});

test("a deleted card takes its turns with it, and turns and talks are in the backup", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "Cache the total.", CLAUDE, "codex");
  await w.call("DELETE", `/issues/${key}`, undefined, ADA, 200);
  assert.deepEqual([w.one("SELECT count(*) AS n FROM turns").n, w.one("SELECT count(*) AS n FROM talks").n], [0, 0]);
  const { BACKUP_TABLES } = await import("../src/backup.js");
  assert.deepEqual(["turns", "talks"].filter((name) => !BACKUP_TABLES.some((t) => t.name === name)), []);
  realTime();
});

test("the open turns are read through their index", async () => {
  const w = await desk();
  const plan = w.all("EXPLAIN QUERY PLAN SELECT * FROM turns t WHERE t.email = 'a' AND t.state IN ('waiting', 'sent', 'taken')").map((r) => r.detail).join("\n");
  assert.match(plan, /USING INDEX turns_open/);
});

globalThis.FixedLengthStream ??= class extends TransformStream {
  constructor() {
    super({}, { highWaterMark: 64 }, { highWaterMark: 64 });
  }
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);
const shot = (name, bytes = PNG) => ({ name, type: "image/png", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), head: bytes.subarray(0, 1024).toString("base64") });

async function filed(w, key, files, body, actor = CLAUDE, to = "codex") {
  const check = await w.check(key, body, files, actor, to);
  const uids = [];
  for (const [at, file] of files.entries()) uids.push(check.files[at] ?? (await w.hold(key, file.name, file.data, actor)));
  return { check, uids };
}

async function withFiles() {
  const w = await desk();
  w.check = (key, body, files, actor = CLAUDE, to = "codex", want = 200, more = {}) => w.call("POST", `/cards/${key}/turns/check`, { client_uid: more.client_uid ?? uid(), body, to, files: files.map(({ data, ...file }) => file), ...more }, actor, want);
  w.hold = async (key, name, data = PNG, actor = CLAUDE, want = 201, as = uid(), type = "image/png") => {
    const got = await w.bytes("PUT", `/_p99/v1/issues/${key}/attachments/${as}?name=${encodeURIComponent(name)}&role=file&for=turn`, data, type, actor);
    assert.equal(got.status, want, JSON.stringify(got.json));
    return as;
  };
  return w;
}

const picture = (name, fill = 7) => {
  const data = Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(40, fill)]);
  return { ...shot(name, data), data };
};

test("a comment to an agent arrives with both its files, and nobody is told or shown anything before they are in", async () => {
  const w = await withFiles();
  const key = await w.file(GRACE);
  await put(w, key, "planned");
  const before = w.one("SELECT activity_at, attachment_count FROM items");
  const events = w.one("SELECT count(*) AS n FROM events").n;
  w.live.length = 0;
  later(1000);
  const { check, uids } = await filed(w, key, [picture("a.png", 1), picture("b.png", 2)], "Look at the total in both.");
  assert.deepEqual([check.said, check.stops, check.files], [false, false, [null, null]]);
  assert.deepEqual([(await w.show(key)).attachments, w.live, w.all("SELECT * FROM turns")], [[], [], []], "files on their way show nowhere and wake nobody");
  assert.deepEqual(w.one("SELECT activity_at, attachment_count FROM items"), before);
  const said = await w.turn(key, "Look at the total in both.", CLAUDE, "codex", { files: uids, seen: check.seen });
  assert.deepEqual(said.attachments.map((a) => [a.name, a.comment_id]), [["a.png", said.comment.id], ["b.png", said.comment.id]]);
  assert.deepEqual(w.live.map((e) => e.type), ["turn"], "one notice, after the files");
  const thread = await w.show(key, GRACE);
  assert.deepEqual(thread.comments.at(-1).attachments, thread.attachments.map((a) => a.id));
  assert.equal(thread.attachments.length, 2);
  assert.deepEqual(w.one("SELECT activity_at, attachment_count, public_attachment_count FROM items"), { activity_at: before.activity_at, attachment_count: 2, public_attachment_count: 2 });
  assert.equal(w.one("SELECT count(*) AS n FROM events").n, events);
});

test("a second file that fails sends nothing, and the retry sends only what is missing", async () => {
  const w = await withFiles();
  const key = await w.file();
  const files = [picture("a.png", 1), picture("b.png", 2)];
  const text = "Compare them.";
  const as = uid();
  const first = await w.check(key, text, files, CLAUDE, "codex", 200, { client_uid: as });
  const one = await w.hold(key, "a.png", files[0].data);
  await w.hold(key, "b.png", Buffer.from("not a picture at all"), CLAUDE, 400);
  await w.turn(key, text, CLAUDE, "codex", { client_uid: as, files: [one, "never-came"], seen: first.seen }, 409);
  assert.deepEqual([w.all("SELECT * FROM turns"), w.all("SELECT * FROM comments"), (await w.show(key)).attachments], [[], [], []]);
  const again = await w.check(key, text, files, CLAUDE, "codex", 200, { client_uid: as });
  assert.deepEqual(again.files, [one, null]);
  const two = await w.hold(key, "b.png", files[1].data);
  assert.equal((await w.bytes("PUT", `/_p99/v1/issues/${key}/attachments/${two}?name=b.png&role=file&for=turn`, files[1].data, "image/png", CLAUDE)).status, 200, "a file that is there is not stored again");
  const body = { client_uid: as, files: [one, two], seen: again.seen };
  const said = await w.turn(key, text, CLAUDE, "codex", body);
  assert.deepEqual(await w.turn(key, text, CLAUDE, "codex", body, 200), said, "a lost answer asked for again writes nothing twice");
  assert.equal((await w.check(key, text, files, CLAUDE, "codex", 200, { client_uid: as })).said, true);
  assert.deepEqual([w.one("SELECT count(*) AS n FROM comments").n, w.one("SELECT count(*) AS n FROM turns").n, w.one("SELECT count(*) AS n FROM attachments").n, w.one("SELECT attachment_count AS n FROM items").n], [1, 1, 2, 2]);
  const reused = await w.turn(key, "The same two again.", CLAUDE, "codex", { files: [one, two] }, 409);
  assert.match(reused.message, /isn't ready on this card any more/);
  assert.equal(w.one("SELECT count(*) AS n FROM comments").n, 1);
});

test("everything about the files is checked before the first one is sent", async () => {
  const w = await withFiles();
  const key = await w.file();
  const good = picture("a.png");
  const no = async (files, want, said) => assert.match((await w.check(key, "Look.", files, CLAUDE, "codex", want)).message, said);
  await no([good, { ...good, name: "b.png", head: Buffer.from("plain words").toString("base64") }], 400, /b\.png doesn't look like image\/png/);
  await no([good, { ...good, name: "big.png", bytes: 21 * 1024 * 1024 }], 413, /big\.png is over 20 MB/);
  await no([{ ...good, bytes: 0 }], 400, /a\.png is empty/);
  await no([{ ...good, name: "a/b.png" }], 400, /no slashes/);
  await no([], 400, /files must list/);
  await w.check(key, "Look.", [good], ADA, "codex", 403);
  w.db.prepare("UPDATE items SET attachment_count = 29").run();
  await no([good, picture("b.png", 9)], 409, /room for 1 more, not 2/);
  assert.equal((await w.check(key, "Look.", [good])).said, false);
  w.db.prepare("UPDATE items SET attachment_count = 30").run();
  await no([good], 409, /room for 0 more, not 1/);
  await w.hold(key, "a.png", PNG, CLAUDE, 409);
  assert.equal(w.one("SELECT count(*) AS n FROM attachments").n, 0);
});

test("a card that moved on while the files were sent gets no comment", async () => {
  const w = await withFiles();
  const key = await w.file();
  await w.turn(key, "Cache the total.", CLAUDE, "codex");
  const { check, uids } = await filed(w, key, [picture("a.png")], "Look at this.", CODEX, "claude");
  later(1000);
  await w.turn(key, "No, cache it per cart.", CLAUDE, "codex");
  const late = await w.turn(key, "Look at this.", CODEX, "claude", { files: uids, seen: check.seen }, 409);
  assert.match(late.message, /moved on while the files were sent/);
  assert.equal(w.one("SELECT count(*) AS n FROM comments").n, 2);
  const now = await w.check(key, "Look at this.", [picture("a.png")], CODEX, "claude");
  assert.deepEqual(now.files, uids, "the file is there for the next try");
  await w.turn(key, "Look at this.", CODEX, "claude", { files: uids, seen: now.seen });
  assert.equal((await w.show(key)).attachments.length, 1);
  await w.call("PATCH", `/issues/${key}`, { resolution: "fixed" }, ADA, 200);
  assert.match((await w.check(key, "More.", [picture("c.png", 3)], CLAUDE, "codex", 409)).message, /this card is closed/);
});

test("a card no agent settles or asks about carries no talk and no ask, whatever is filed, said and moved on it", async () => {
  const w = await desk();
  const key = await w.file(CLAUDE);
  await w.say(key, "Does it happen on Firefox?", GRACE);
  await w.say(key, "It does.", CLAUDE);
  await w.say(key, "I see it too.", CODEX);
  await w.call("POST", `/cards/${key}/status`, { status: "validating", client_uid: uid(), note: "Done, please look." }, CODEX, 200);
  assert.deepEqual([w.all("SELECT * FROM talks"), w.all("SELECT * FROM turns"), w.all("SELECT * FROM mentions WHERE reason = 'ask' OR ask IS NOT NULL")], [[], [], []]);
  const [thread, card, board] = [await w.show(key), await w.call("GET", `/cards/${key}`, undefined, ADA, 200), await w.call("GET", "/board", undefined, ADA, 200)];
  assert.deepEqual([thread.talk, thread.turns, card.talk, card.turns, board.settled ?? {}, board.turns], [null, [], null, [], {}, {}]);
  for (const shown of await w.waiting()) assert.deepEqual([shown.ask ?? null, shown.settled ?? null], [null, null]);
});

const straight = (w, key, agent, want = 200, actor = ADA, more = {}) => w.call("POST", `/cards/${key}/answer`, { with: agent, ...more }, actor, want);
const answers = (w) => w.all("SELECT detail_json FROM events WHERE kind = 'answer'").map((e) => JSON.parse(e.detail_json));

test("a go on the person's own card that nobody settles is one turn for exactly that agent, and the card leaves New", async () => {
  const w = await desk();
  const key = await w.file();
  const said = await straight(w, key, "codex", 200, ADA, { note: "small steps" });
  assert.deepEqual([said.key, said.go, said.with, said.note, said.already], [key, true, "codex", "small steps", false]);
  assert.deepEqual([said.turn.kind, said.turn.straight, said.turn.to, said.turn.from, said.turn.comment, said.turn.revision, said.turn.state], ["go", true, "codex", null, null, null, "waiting"]);
  assert.deepEqual((await w.mine()).map((t) => [t.id, t.kind, t.to, t.straight, t.key]), [[said.turn.id, "go", "codex", true, key]]);
  assert.deepEqual(answers(w), [{ go: true, with: "codex", note: "small steps" }]);
  assert.deepEqual([(await w.show(key)).issue.label, (await w.show(key)).talk], ["Planned", null]);
  const told = w.live.filter((e) => e.type === "turn");
  assert.deepEqual(told.map((e) => [e.turn.id, e.turn.kind, e.turn.to, e.turn.comment, e.talk]), [[said.turn.id, "go", "codex", null, null]]);
  assert.equal((await w.call("GET", "/board", undefined, ADA, 200)).turns[key].to, "codex");
  assert.deepEqual(await w.waiting(), []);
});

test("the same go again while its turn is open answers that turn with its state, and a taken one can be asked again", async () => {
  const w = await desk();
  const key = await w.file();
  const { turn } = await straight(w, key, "codex");
  await w.call("POST", `/turns/${turn.id}/sent`, { revision: null, session: ONE }, ADA, 200);
  w.live.length = 0;
  const again = await straight(w, key, "Codex", 200, ADA, { note: "once more" });
  assert.deepEqual([again.already, again.turn.id, again.turn.state, again.note], [true, turn.id, "sent", null]);
  assert.deepEqual([w.live, answers(w).length, w.all("SELECT id FROM turns").length], [[], 1, 1]);
  await w.call("POST", `/turns/${turn.id}/take`, { revision: null, session: ONE, agent: "claude" }, ADA, 409);
  await w.call("POST", `/turns/${turn.id}/take`, { revision: null, session: ONE, agent: "codex" }, ADA, 200);
  const shown = (await w.show(key)).turns.find((t) => t.id === turn.id);
  assert.deepEqual([shown.state, Boolean(shown.taken_at)], ["answered", true]);
  const next = await straight(w, key, "codex");
  assert.deepEqual([next.already, next.turn.id > turn.id, next.turn.state], [false, true, "waiting"]);
});

test("two callers at once give one go", async () => {
  const w = await desk();
  const key = await w.file();
  const said = await Promise.all([straight(w, key, "codex"), straight(w, key, "codex"), straight(w, key, "codex")]);
  assert.equal(new Set(said.map((s) => s.turn.id)).size, 1);
  assert.deepEqual(said.map((s) => s.already).sort(), [false, true, true]);
  assert.deepEqual([w.all("SELECT id FROM turns").length, answers(w).length, w.live.filter((e) => e.type === "turn").length], [1, 1, 1]);
  assert.equal(w.all("SELECT id FROM events WHERE kind = 'label'").length, 1);
});

test("a go straight to an agent is refused for an agent, another person's card, a closed card and an unknown label", async () => {
  const w = await desk();
  const key = await w.file();
  const refused = async (at, agent, status, said, actor = ADA) => assert.match((await straight(w, at, agent, status, actor)).message, said);
  await refused(key, "codex", 403, /only the person/, CLAUDE);
  await refused(key, "codex", 403, /only the person/, CODEX);
  await refused(await w.file(GRACE), "codex", 403, /you didn't file this card/);
  for (const label of ["cursor", "ada", ""]) await refused(key, label, 400, /no agent is called/);
  await w.call("POST", `/cards/${key}/status`, { status: "done" }, ADA, 200);
  await refused(key, "codex", 409, /this card is closed/);
  assert.deepEqual([w.all("SELECT * FROM turns"), answers(w)], [[], []]);
});

test("a card agents settle, or one with an open question, takes no go straight to an agent", async () => {
  const w = await desk();
  const refused = async (key, agent, actor = ADA) => assert.match((await straight(w, key, agent, 409, actor)).message, /doesn't settle this card/);
  const talking = await w.file();
  await w.settle(talking, CLAUDE, "codex");
  await refused(talking, "gpt");
  await straight(w, talking, "codex", 404);
  const asked = await w.file();
  await w.call("POST", `/cards/${asked}/ask`, { text: "Shall I?" }, CLAUDE, 201);
  await refused(asked, "codex");
  const theirs = await w.file();
  await w.settle(theirs, { ...GRACE, agent: true, via: "claude" }, "codex");
  await refused(theirs, "codex");
  const { key } = await agreed(w);
  const said = await straight(w, key, "codex");
  assert.deepEqual([said.turn, said.already], [undefined, undefined]);
  await refused(key, "claude");
  await refused(key, "codex");
  assert.deepEqual(w.all("SELECT to_agent, comment_id > 0 AS plan FROM turns WHERE kind = 'go'").map((t) => [t.to_agent, t.plan]), [["codex", 1]]);
});

test("closing the card drops a go nobody took", async () => {
  const w = await desk();
  const key = await w.file();
  const { turn } = await straight(w, key, "codex");
  await w.call("POST", `/cards/${key}/status`, { status: "done" }, ADA, 200);
  assert.deepEqual(await w.mine(), []);
  assert.equal(w.one("SELECT state FROM turns").state, "dropped");
  await w.call("POST", `/turns/${turn.id}/take`, { revision: null, session: ONE, agent: "codex" }, ADA, 409);
});

test("an acceptance counts as taken once a session has it, and a go still waits to be read", async () => {
  const w = await desk();
  const key = await w.file();
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  await w.agree(key, CODEX, plan.comment.id);
  const [news] = await w.mine();
  const sent = await w.call("POST", `/turns/${news.id}/sent`, { revision: 1, session: ONE }, ADA, 200);
  assert.deepEqual([sent.sent, sent.turn.state, Boolean(sent.turn.taken_at), Boolean(sent.turn.ended_at)], [true, "answered", true, true]);
  assert.deepEqual(await w.mine(), []);
  assert.equal((await w.waiting()).length, 1, "the plan still waits for the person");
  await straight(w, key, "claude");
  const go = (await w.mine()).find((t) => t.kind === "go");
  assert.equal((await w.call("POST", `/turns/${go.id}/sent`, { revision: 1, session: ONE }, ADA, 200)).turn.state, "sent");
});

test("a card filed again with the same key is the first card, also when both arrive at once", async () => {
  const w = await desk();
  const card = { client_uid: "request.7f-1", project: "Checkout", title: "Catalogue request 7f" };
  const both = await Promise.all([w.call("POST", "/cards", card), w.call("POST", "/cards", card)]);
  assert.equal(both[0].card.key, both[1].card.key);
  assert.deepEqual(both.map((r) => r.already).sort(), [false, true]);
  const again = await w.call("POST", "/cards", { ...card, title: "Another title" }, ADA, 200);
  assert.deepEqual([again.already, again.card.title], [true, card.title]);
  assert.equal(w.one("SELECT count(*) AS n FROM items WHERE client_uid = 'request.7f-1'").n, 1);
  await w.call("POST", "/cards", card, GRACE, 409);
});

const BEFORE = "He said in this chat: take the two projects.";
const last = (w, key, body, actor, to, want = 201, more = {}) => w.call("POST", `/cards/${key}/turns/last`, { client_uid: uid(), body, to, ...more }, actor, want);
const agreeDone = (w, key, actor, comment, revision = 1, want = 200, done = BEFORE) => w.call("POST", `/cards/${key}/agree/done`, { comment, revision, done }, actor, want);
const askDone = (w, key, actor, asked, want = 200, done = BEFORE) => w.call("POST", `/cards/${key}/ask/done`, { asked, done }, actor, want);
const history = (w, kind) => w.all("SELECT actor_via AS via, detail_json FROM events WHERE kind = ? ORDER BY id", kind).map((e) => [e.via, JSON.parse(e.detail_json)]);
const ask = (w, key, text, actor = CLAUDE) => w.call("POST", `/cards/${key}/ask`, { text }, actor, 201);
const boardOf = (w) => w.call("GET", "/board", undefined, ADA, 200);

test("a last note is told once, leaves nobody a turn, asks the person nothing and moves no card", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "I move the video today. Do you need anything?", CLAUDE, "codex");
  await put(w, key, "new");
  w.live.length = 0;
  later(1000);
  const said = await last(w, key, "Nothing is needed.", CODEX, "claude");
  assert.deepEqual([said.turn.kind, said.turn.to, said.turn.state, said.comment.to, said.talk.state, said.talk.turns], ["last", "claude", "waiting", "claude", "ended", 2]);
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to, t.comment]), [["last", "claude", said.comment.id]], "Claude is told");
  const [thread, card, board] = [await w.show(key), await w.call("GET", `/cards/${key}`, undefined, ADA, 200), await boardOf(w)];
  for (const shown of [thread, card]) assert.deepEqual([shown.talk.state, shown.turns.map((t) => [t.kind, t.state]), shown.asked], ["ended", [["comment", "answered"]], null], "an older P99 finds no open turn and no ask");
  assert.deepEqual([board.turns, board.settled, board.asks, await w.waiting()], [{}, {}, {}, []]);
  assert.equal(await laneOf(w, key), "new");
  assert.deepEqual(w.live.map((e) => [e.type, e.turn?.kind, e.talk]), [["turn", "last", "ended"]]);
  const sent = await w.call("POST", `/turns/${said.turn.id}/sent`, { revision: 1, session: ONE }, ADA, 200);
  assert.deepEqual([sent.sent, sent.turn.state], [true, "answered"], "one session has it and it is over");
  assert.deepEqual(await w.mine(), []);
});

test("a last note delivered twice is one note", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "Shall I wait?", CLAUDE, "codex");
  const as = uid();
  const first = await last(w, key, "No need.", CODEX, "claude", 201, { client_uid: as });
  assert.deepEqual(await last(w, key, "No need.", CODEX, "claude", 200, { client_uid: as }), first);
  assert.deepEqual([w.one("SELECT count(*) AS n FROM comments").n, w.one("SELECT count(*) AS n FROM turns WHERE kind = 'last'").n, w.one("SELECT n FROM talks").n], [2, 1, 2]);
});

test("a last note is no plan to accept, not even after the talk is opened again", async () => {
  const w = await desk();
  const key = await w.file();
  await w.turn(key, "Cache the total.", CLAUDE, "codex");
  const note = await last(w, key, "Cache it per cart, nothing else.", CODEX, "claude");
  assert.match((await w.agree(key, CLAUDE, note.comment.id, 1, 409)).message, /no plan waits/);
  assert.match((await agreeDone(w, key, CLAUDE, note.comment.id, 1, 409)).message, /no plan waits/);
  await w.settle(key, CLAUDE, "codex");
  assert.match((await w.agree(key, CLAUDE, note.comment.id, 1, 409)).message, /is a last note, not a plan/);
  const plan = await w.turn(key, "So: cache it per cart.", CODEX, "claude");
  assert.equal((await w.agree(key, CLAUDE, plan.comment.id)).agreed, true);
});

test("a turn after a last note opens the talk again under the same limits, and the person's comment starts them afresh", async () => {
  const w = await desk();
  const key = await w.file();
  for (let n = 1; n <= 7; n += 1) await w.turn(key, `Point ${n}.`, n % 2 ? CLAUDE : CODEX, n % 2 ? "codex" : "claude");
  assert.equal((await last(w, key, "Point 8, and that is all.", CODEX, "claude")).talk.turns, 8);
  assert.equal((await w.turn(key, "Point 9.", CLAUDE, "codex", {}, 409)).error, "stopped", "a last note doesn't start the count again");
  const other = await w.file();
  await w.turn(other, "Point 1.", CLAUDE, "codex");
  await last(w, other, "Point 2, the last.", CODEX, "claude");
  const again = await w.turn(other, "One thing after all.", CLAUDE, "codex");
  assert.deepEqual([again.talk.state, again.talk.turns, (await boardOf(w)).turns[other].to], ["talking", 3, "codex"]);
  await last(w, other, "Fine.", CODEX, "claude");
  await w.say(other, "Go on, you two.", ADA);
  assert.equal((await w.turn(other, "Then this.", CLAUDE, "codex")).talk.turns, 1);
});

test("a talk at its limit still ends with one last note, and notes have a limit too", async () => {
  const w = await desk();
  const key = await w.file();
  await eight(w, key);
  assert.equal((await last(w, key, "You are right, nothing more.", CLAUDE, "codex")).talk.state, "ended");
  assert.deepEqual(await w.waiting(), [], "nothing waits on the person");
  assert.match((await last(w, key, "And thanks.", CODEX, "claude", 409)).message, /not even a last note/);
  assert.deepEqual(await w.waiting(), []);
  const quiet = await w.file();
  for (let n = 0; n < 8; n += 1) await last(w, quiet, `Note ${n}.`, CLAUDE, "codex");
  await last(w, quiet, "Note 9.", CLAUDE, "codex", 409);
});

test("a last note never clears what the person has to decide, nor an answer an agent hasn't read", async () => {
  const w = await desk();
  const { key } = await agreed(w);
  assert.match((await last(w, key, "Nothing more.", CODEX, "claude", 409)).message, /waits for the person/);
  assert.equal((await w.waiting()).length, 1);
  await answered(w, key, { with: "codex" });
  assert.match((await last(w, key, "Good luck.", CLAUDE, "codex", 409)).message, /Codex hasn't read the person's answer yet/);
  assert.deepEqual((await w.mine()).map((t) => [t.kind, t.to]), [["no", "claude"], ["go", "codex"]]);
  const stopped = await w.file();
  await eight(w, stopped);
  await w.turn(stopped, "One more.", CLAUDE, "codex", {}, 409);
  await last(w, stopped, "Forget it.", CLAUDE, "codex", 409);
  assert.equal((await w.waiting())[0].settled.state, "stopped");
  const asked = await w.file();
  await w.turn(asked, "I ask Ada about the price.", CLAUDE, "codex");
  await ask(w, asked, "Is 5 euros right?");
  await last(w, asked, "Fine with me.", CODEX, "claude");
  assert.equal((await w.waiting()).find((c) => c.key === asked).ask, "Is 5 euros right?");
});

test("a plan that lands while a last note is on its way keeps the person's decision", async () => {
  const w = await desk();
  const key = await w.file();
  const plan = await w.turn(key, "Cache it per cart.", CLAUDE, "codex");
  const batch = w.env.DB.batch.bind(w.env.DB);
  w.env.DB.batch = async (all) => {
    if (all.length > 5 && w.one("SELECT state FROM talks").state === "talking") w.db.prepare("UPDATE talks SET state = 'agreed', comment_id = ?, revision = 1").run(plan.comment.id);
    return batch(all);
  };
  assert.match((await last(w, key, "Never mind.", CLAUDE, "codex", 409)).message, /waits for the person/);
  assert.deepEqual([w.one("SELECT count(*) AS n FROM comments").n, w.one("SELECT state FROM talks").state], [1, "agreed"]);
});

test("this morning's plan: accepted with the person's own earlier words, it asks nothing, goes to nobody and moves nothing", async () => {
  const w = await desk();
  const key = await w.file();
  await put(w, key, "new");
  const plan = await w.turn(key, "I take the two projects, you keep the rest.", CODEX, "claude");
  await put(w, key, "new");
  w.live.length = 0;
  later(1000);
  const done = await agreeDone(w, key, CLAUDE, plan.comment.id);
  assert.deepEqual([done.agreed, done.waits_for, done.done, done.already, done.talk.state, done.talk.comment], [true, null, BEFORE, false, "ended", plan.comment.id]);
  assert.deepEqual(history(w, "already_allowed"), [["claude", { comment: plan.comment.id, revision: 1, done: BEFORE }]]);
  assert.deepEqual([await w.waiting(), await w.mine(), history(w, "answer"), history(w, "ask")], [[], [], [], []], "no question, no Go, nobody woken");
  assert.equal(await laneOf(w, key), "new");
  const board = await boardOf(w);
  assert.deepEqual([board.turns, board.settled, board.asks], [{}, {}, {}]);
  const again = await agreeDone(w, key, CLAUDE, plan.comment.id);
  assert.deepEqual([again.already, again.done, history(w, "already_allowed").length], [true, BEFORE, 1], "delivered twice it is written once");
  assert.equal((await w.show(key)).events.at(-1).detail.done, BEFORE);
});

test("accepting with earlier words checks the same plan and revision, and needs the words, an agent and the talk", async () => {
  const w = await desk();
  const key = await w.file();
  const old = await w.turn(key, "Cache the total.", CLAUDE, "codex");
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  assert.match((await agreeDone(w, key, CODEX, old.comment.id, 1, 409)).message, /is the newest/);
  w.db.prepare("UPDATE comments SET body = 'Cache the total per user.' WHERE id = ?").run(plan.comment.id);
  assert.match((await agreeDone(w, key, CODEX, plan.comment.id, 1, 409)).message, /revision 2, not 1/);
  for (const words of ["", "   ", undefined, 7, "x".repeat(501)]) assert.match((await agreeDone(w, key, CODEX, plan.comment.id, 2, 400, words ?? null)).message, /done must say/);
  await agreeDone(w, key, ADA, plan.comment.id, 2, 403);
  assert.match((await agreeDone(w, key, GPT, plan.comment.id, 2, 409)).message, /Claude and Codex settle this card/);
  assert.equal((await agreeDone(w, key, CLAUDE, plan.comment.id, 2)).agreed, false, "one's own plan isn't accepted by oneself");
  assert.deepEqual([history(w, "already_allowed"), (await w.show(key)).talk.state], [[], "talking"]);
  assert.equal((await agreeDone(w, key, CODEX, plan.comment.id, 2)).agreed, true);
  await w.turn(key, "One more thing: per currency.", CLAUDE, "codex");
  assert.match((await agreeDone(w, key, CODEX, plan.comment.id, 2, 409)).message, /is the newest/, "a late retry accepts nothing newer");
});

test("accepting with earlier words leaves a question of another kind on the person's list", async () => {
  const w = await desk();
  const key = await w.file();
  const plan = await w.turn(key, "Cache the total per cart.", CLAUDE, "codex");
  await ask(w, key, "Is 5 euros right?");
  await agreeDone(w, key, CODEX, plan.comment.id);
  assert.deepEqual((await w.waiting()).map((c) => [c.ask, c.settled ?? null]), [["Is 5 euros right?", null]]);
});

test("either agent takes the question of their agreement back, once, and the Waiting list and the live line follow", async () => {
  for (const actor of [CLAUDE, CODEX]) {
    const w = await desk();
    const { key, at } = await agreed(w);
    assert.deepEqual((await w.show(key)).asked.at, at, "the card names the question by its time");
    const listed = () => w.signed("GET", "/_p99/v1/cards/waiting", { actor: ADA });
    assert.equal((await listed()).json.count, 1);
    w.live.length = 0;
    later(1000);
    const done = await askDone(w, key, actor, at);
    assert.deepEqual([done.withdrawn, done.already, done.done, done.talk.state], [true, false, BEFORE, "ended"]);
    assert.equal((await listed()).json.count, 0);
    assert.ok(w.live.some((e) => e.type === "change" && e.key === key && e.what.includes("ask")), "open apps and boards read the list again");
    assert.deepEqual([await w.mine(), history(w, "answer"), (await boardOf(w)).settled, (await w.show(key)).asked], [[], [], {}, null], "no Go, and the news of the agreement is gone");
    assert.deepEqual(history(w, "already_answered"), [[actor.via, { asked: at, done: BEFORE }]]);
    assert.equal((await askDone(w, key, actor, at)).already, true);
    assert.equal(history(w, "already_answered").length, 1);
    await answered(w, key, { go: true, talk_at: at }, 409);
    await answered(w, key, { go: true }, 404);
  }
});

test("a late retry never takes a newer question off the list, and a question answered meanwhile is refused", async () => {
  const w = await desk();
  const key = await w.file();
  later(1000);
  const first = (await ask(w, key, "Shall I add --csv?")).at;
  later(1000);
  const second = (await ask(w, key, "Shall I add --tsv?")).at;
  assert.notEqual(first, second);
  assert.match((await askDone(w, key, CLAUDE, first, 409)).message, /a newer question waits/);
  await askDone(w, key, CLAUDE, second);
  later(1000);
  await ask(w, key, "Shall I add --json?");
  assert.equal((await askDone(w, key, CLAUDE, second)).already, true, "the retry of what was done says so");
  assert.deepEqual((await w.waiting()).map((c) => c.ask), ["Shall I add --json?"]);
  const third = (await w.show(key)).asked.at;
  await answered(w, key, { go: true });
  assert.match((await askDone(w, key, CLAUDE, third, 409)).message, /no question waits/);
  for (const bad of [undefined, null, "soon", 5]) await askDone(w, key, CLAUDE, bad, 400);
});

test("a question replaced between the check and the write stays", async () => {
  const w = await desk();
  const key = await w.file();
  const at = (await ask(w, key, "Shall I add --csv?")).at;
  const batch = w.env.DB.batch.bind(w.env.DB);
  let raced = false;
  w.env.DB.batch = async (all) => {
    if (all.length > 6 && !raced) {
      raced = true;
      w.db.prepare("UPDATE mentions SET ask = 'Shall I add --tsv?', at = '2099-01-01T00:00:00.000Z' WHERE reason = 'ask'").run();
    }
    return batch(all);
  };
  await askDone(w, key, CLAUDE, at, 409);
  assert.equal(raced, true);
  assert.deepEqual([(await w.waiting()).map((c) => c.ask), history(w, "already_answered")], [["Shall I add --tsv?"], []]);
});

test("another agent, the person and another person take no question back", async () => {
  const w = await desk();
  const key = await w.file();
  const at = (await ask(w, key, "Shall I add --csv?")).at;
  assert.match((await askDone(w, key, CODEX, at, 403)).message, /Claude asked this question, so only Claude takes it back/);
  assert.match((await askDone(w, key, ADA, at, 403)).message, /only an agent takes its own question back/);
  assert.match((await askDone(w, key, { ...GRACE, agent: true, via: "claude" }, at, 409)).message, /no question waits/);
  assert.equal((await w.waiting()).length, 1);
  const other = await desk();
  const settled = await agreed(other);
  assert.match((await askDone(other, settled.key, GPT, settled.at, 403)).message, /Claude and Codex agreed on this plan, so only one of them/);
  assert.equal((await other.waiting()).length, 1);
});

test("taking a question back leaves a mention, and a plan that still waits comes back in its own words", async () => {
  const w = await desk();
  const key = await w.file();
  const at = (await ask(w, key, "Shall I add --csv?")).at;
  later(1000);
  await w.say(key, `@${w.one("SELECT username FROM people WHERE email = 'ada@example.com'").username} look at this too`, GRACE);
  await askDone(w, key, CLAUDE, at);
  assert.deepEqual((await w.waiting()).map((c) => c.reason), ["mention"]);
  const two = await agreed(w);
  const words = (await w.waiting()).find((c) => c.key === two.key).ask;
  later(1000);
  const newer = (await ask(w, two.key, "And is 5 euros right?", CODEX)).at;
  await askDone(w, two.key, CLAUDE, two.at, 409);
  const done = await askDone(w, two.key, CODEX, newer);
  assert.equal(done.talk.state, "agreed");
  const back = (await w.waiting()).find((c) => c.key === two.key);
  assert.deepEqual([back.ask, back.settled.state, (await w.show(two.key)).asked.at], [words, "agreed", two.at]);
  await answered(w, two.key, { go: true, talk_at: two.at });
});

test("a newer question stays when the agents open their agreed plan again", async () => {
  const w = await desk();
  const { key } = await agreed(w);
  later(1000);
  await ask(w, key, "Is 5 euros right?", CODEX);
  await w.turn(key, "One more thing on the plan.", CODEX, "claude");
  assert.deepEqual((await w.waiting()).map((c) => [c.ask, c.settled ?? null]), [["Is 5 euros right?", null]]);
});

test("a talk without agreement is taken back by the agent that brought it, and the two may talk again", async () => {
  const w = await desk();
  const key = await w.file();
  await eight(w, key);
  await w.turn(key, "One more thing.", CLAUDE, "codex", {}, 409);
  const at = (await w.show(key)).asked.at;
  await askDone(w, key, CODEX, at, 403);
  assert.equal((await askDone(w, key, CLAUDE, at)).talk.state, "ended");
  assert.deepEqual(await w.waiting(), []);
  assert.equal((await w.turn(key, "Then as he said.", CLAUDE, "codex")).talk.turns, 1);
});
