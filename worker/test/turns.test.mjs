import { test } from "node:test";
import assert from "node:assert/strict";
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
  assert.deepEqual(w.all("SELECT detail_json FROM events WHERE kind = 'answer'").map((e) => JSON.parse(e.detail_json)), [{ go: true, with: picked, note: "small steps" }]);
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
  assert.deepEqual(old.all("SELECT detail_json FROM events WHERE kind = 'answer'").map((e) => JSON.parse(e.detail_json)), [{ go: true }]);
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
  assert.deepEqual(card.ask.split("\n"), ["Claude and Codex stopped: 8 turns without one plan.", "Codex: Point 8.", "Claude: Point 7.", "Claude recommends: Point 9: take the cart cache."]);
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
  const said = (id, who, more = {}) => ({ id, author_email: `${who}@example.com`, author_agent: 0, parent_id: null, internal: 0, to_agent: null, created_at: "2026-10-02T00:00:00.000Z", ...more });
  const agent = (id, more = {}) => said(id, "ada", { author_agent: 1, ...more });
  const open = (...comments) => answerTo(row, comments, "Ada@example.com")?.id ?? null;
  assert.equal(open(), null, "his own card asks him nothing");
  assert.equal(open(said(1, "ada")), 1, "his own question waits for his agent");
  assert.equal(open(said(1, "ada"), agent(2)), null);
  assert.equal(open(said(1, "grace"), said(2, "ada")), null, "his own words answer the others");
  assert.equal(open(said(1, "grace"), said(2, "alan"), agent(3, { parent_id: 2 })), 1);
  assert.equal(open(said(1, "grace"), said(2, "alan", { parent_id: 1 })), 2, "a colleague answered the first");
  assert.equal(open(said(1, "grace"), agent(2, { internal: 1 })), 1, "a note for the team answers nobody");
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
