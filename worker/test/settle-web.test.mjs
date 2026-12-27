import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { KEY, launch, stage } from "./sheet-stage.mjs";
import { BOTH, ago, boarded, older, talked } from "./settle-stage.mjs";

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 393, height: 852, touch: true };
const SHORT = "The total keeps the old price.";
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const open = (size, issue, more = {}) => stage(browser, { ...size, body: SHORT, world: { issue, ...more } });
const answered = (body) => { const { talk_at, ...rest } = JSON.parse(body); assert.ok(Date.parse(talk_at), "the answer names the talk that was on screen"); return rest; };
const broke = (s) => s.errors.filter((e) => !e.startsWith("Failed to load resource"));
const texts = (page, sel) => page.locator(sel).allInnerTexts().then((all) => all.map((x) => x.replace(/\s+/g, " ").trim()));

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) test(`a run of what two agents say folds into one line that opens, and the people stay outside it, ${name}`, async () => {
  const s = await open(size, talked("turn"));
  assert.deepEqual(await texts(s.page, ".p99-talk-said"), ["Claude and Codex, 6 messages"]);
  assert.deepEqual(await s.page.locator(".p99-talk-line .p99-ai").evaluateAll((all) => all.map((e) => e.dataset.agent)), ["claude", "openai"]);
  const inside = s.page.locator(".p99-talk-list .p99-comment");
  assert.equal(await inside.count(), 6);
  assert.equal(await inside.first().isVisible(), false);
  assert.equal(await s.page.locator(".p99-thread > .p99-comment[data-entry=c20]").isVisible(), true, "the person's question isn't in the fold");
  await s.page.locator(".p99-talk-line").click();
  await s.page.waitForTimeout(500);
  assert.equal(await inside.first().isVisible(), true);
  assert.equal(await s.page.locator(".p99-talk-line").getAttribute("aria-expanded"), "true");
  assert.match(await s.page.locator("[data-entry=c30] .p99-meta").innerText(), /to\s+Codex/);
  assert.equal(await s.page.locator("[data-entry=c30] .p99-to .p99-ai").getAttribute("data-agent"), "openai");
  const look = (sel) => s.page.locator(sel).evaluate((e) => ({ size: parseFloat(getComputedStyle(e.querySelector(".p99-body")).fontSize), ink: getComputedStyle(e.querySelector(".p99-body")).color, reply: !!e.querySelector(".p99-reply") }));
  const quiet = await look("[data-entry=c30]"), loud = await look("[data-entry=c20]");
  assert.ok(quiet.size < loud.size, "an agent's words to another are smaller than a person's");
  assert.notEqual(quiet.ink, loud.ink);
  assert.deepEqual([quiet.reply, loud.reply], [false, true]);
  await s.page.locator(".p99-talk-line").click();
  assert.equal(await inside.first().isVisible(), false);
  const wide = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, "nothing pushes the page wider");
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("an ordinary comment between two agents' messages breaks the run, and the order turns the fold round with the thread", async () => {
  const s = await open(WIDE, (base) => {
    const t = talked("turn")(base);
    return { ...t, comments: [...t.comments, { ...t.comments.find((c) => c.id === 20), id: 90, body: "Any news?", created_at: ago(65) }] };
  });
  assert.deepEqual(await texts(s.page, ".p99-talk-said"), ["Claude and Codex, 3 messages", "Claude and Codex, 3 messages"]);
  assert.equal(await s.page.locator(".p99-thread > [data-entry=c90]").isVisible(), true);
  const inner = () => s.page.locator(".p99-talk-list .p99-comment").evaluateAll((all) => all.map((e) => e.dataset.entry));
  assert.deepEqual(await inner(), ["c30", "c31", "c32", "c33", "c34", "c35"]);
  await s.page.locator('.p99-order [data-v="new"]').click();
  assert.deepEqual(await inner(), ["c35", "c34", "c33", "c32", "c31", "c30"]);
  await s.context.close();
});

test("an open card reads its newest comments first until the person picks the other order, and the pick is kept", async () => {
  const s = await stage(browser, { ...WIDE, body: SHORT, order: null });
  const ids = () => s.page.locator(".p99-thread > .p99-comment").evaluateAll((all) => all.map((e) => e.dataset.entry));
  assert.deepEqual(await ids(), ["c3", "c2", "c1"]);
  assert.equal(await s.page.locator('.p99-order [data-v="new"]').getAttribute("aria-pressed"), "true");
  await s.page.locator('.p99-order [data-v="old"]').click();
  assert.deepEqual(await ids(), ["c1", "c2", "c3"]);
  await s.page.reload();
  await s.page.locator(".p99-thread > .p99-comment").first().waitFor();
  assert.deepEqual(await ids(), ["c1", "c2", "c3"]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("the foot of the card says whose turn it is, and turns to not seen by itself when the time comes", async () => {
  const turn = await open(WIDE, talked("turn"));
  assert.deepEqual(await texts(turn.page, ".p99-gate-row .p99-gate-said"), ["Grace Hopper still waits for an answer", "Claude’s turn"]);
  await turn.context.close();
  const soon = await open(PHONE, talked("soon"));
  await soon.page.locator(".p99-talk-line").click();
  await soon.page.locator(".p99-gate-row[data-state=unseen]").waitFor({ timeout: 4000 });
  assert.equal(await soon.page.locator(".p99-gate-row[data-state=unseen]").innerText(), "Claude hasn't answered yet");
  assert.equal(await soon.page.locator("[data-entry=c35] .p99-unseen").innerText(), "Claude hasn't answered yet");
  assert.equal(await soon.page.locator("[data-entry=c30] .p99-unseen").count(), 0);
  assert.equal(await soon.page.locator(".p99-talk").getAttribute("data-open"), "", "a reading fold stays open when the card is read again");
  await soon.context.close();
});

test("an agreed plan stands outside the fold, and go on the card sends one go", async () => {
  let kind = "agreed";
  const s = await open(PHONE, (base) => talked(kind)(base), { post: (path) => { if (path.endsWith("/answer")) kind = "turn"; } });
  assert.deepEqual(await texts(s.page, ".p99-talk-said"), ["Claude and Codex, 5 messages"]);
  assert.equal(await s.page.locator(".p99-thread > [data-entry=c35] .p99-agreed").innerText(), "Agreed plan");
  assert.equal(await s.page.locator(".p99-gate-read").innerText(), "Claude and Codex agreed on a plan");
  const high = await s.page.locator(".p99-gate-go").evaluate((e) => e.getBoundingClientRect().height);
  assert.ok(high >= 28);
  await s.page.locator(".p99-gate-go").click();
  await s.page.locator(".p99-gate-go").waitFor({ state: "detached", timeout: 3000 });
  assert.deepEqual(s.posts.filter(([, path]) => path.endsWith("/answer")).map(([method, path, body]) => [method, path, answered(body)]), [["POST", `/_p99/api/cards/${KEY}/answer`, { go: true }]]);
  await s.context.close();
});

test("a stopped talk shows both positions and what is recommended", async () => {
  const s = await open(WIDE, talked("stopped"));
  const said = await texts(s.page, ".p99-stopped-said");
  assert.deepEqual(said.map((line) => line.split(":")[0]), ["After 8 turns there is still no one plan.", "Codex", "Claude", "Claude recommends", "You decide"]);
  await s.page.locator(".p99-gate-no").click();
  await s.page.waitForTimeout(100);
  assert.deepEqual(s.posts.filter(([, path]) => path.endsWith("/answer")).map(([, , body]) => answered(body)), [{ go: false }]);
  await s.context.close();
});

test("a space from before the turns shows the same comments as ordinary ones and no foot", async () => {
  const s = await open(WIDE, older);
  assert.equal(await s.page.locator(".p99-talk, .p99-to, .p99-gate-row").count(), 0);
  assert.equal(await s.page.locator(".p99-thread > .p99-comment").count(), 10);
  assert.equal(await s.page.locator(".p99-gate").isVisible(), false);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) test(`a card no agent settles or asks anything on has no Go and no No, ${name}`, async () => {
  const s = await open(size, (base) => base);
  assert.equal(await s.page.locator(".p99-thread > .p99-comment").count(), 3);
  assert.equal(await s.page.locator(".p99-gate").isVisible(), false);
  assert.equal(await s.page.locator(".p99-gate button, .p99-gate-row").count(), 0);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("the board's tiles carry the turn in their foot, and a space without turns keeps what it had", async () => {
  const s = await stage(browser, { ...WIDE, world: { board: boarded, path: "/", ready: ".tile .say" } });
  const foot = (key) => s.page.locator(`.tile[data-key="${key}"] .say`);
  assert.equal(await foot("TSK-214").innerText(), "Codex’s turn");
  assert.equal(await foot("TSK-214").locator(".spark").getAttribute("data-agent"), "openai");
  assert.equal(await foot("TSK-215").innerText(), "Claude hasn't answered yet");
  assert.equal(await foot("TSK-216").innerText(), "waiting on @ada");
  assert.equal(await foot(KEY).count(), 0);
  await s.context.close();
  const old = await stage(browser, { ...WIDE, world: { board: (base) => { const { turns, settled, ...rest } = boarded(base); return rest; }, path: "/", ready: ".tile .say" } });
  assert.equal(await old.page.locator('.tile[data-key="TSK-214"] .say').count(), 0);
  assert.deepEqual(broke(old), []);
  await old.context.close();
});

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) test(`Waiting on you shows the agreed plan with go and no, and an ordinary question without them, ${name}`, async () => {
  const gone = new Set();
  const s = await stage(browser, { ...size, world: {
    board: (base) => {
      const b = boarded(base);
      const asks = Object.fromEntries(Object.entries({ ...b.asks, [KEY]: "Shall I ship it?" }).filter(([key]) => !gone.has(key)));
      return { ...b, asks, mentioned: Object.keys(asks), waits: {} };
    },
    post: (path) => gone.add(path.split("/").at(-2)),
    path: "/?pick=waiting", ready: ".wgo",
  } });
  const row = (key) => s.page.locator(`.wrow[data-key="${key}"]`);
  assert.match(await row("TSK-216").locator(".askline").innerText(), /^Agreed: Read the total again/);
  assert.match(await row("TSK-217").locator(".askline").innerText(), /^Disagree: after 8 turns/);
  assert.equal(await row(KEY).locator(".wgo").count(), 0);
  await row("TSK-216").locator(".wgo.go").click();
  await row("TSK-216").waitFor({ state: "detached", timeout: 3000 });
  await row("TSK-217").locator('[data-act="no"]').click();
  assert.equal(await s.page.locator(".askfull > p").first().innerText(), "Claude and Codex don't agree: after 8 turns there is still no one plan.");
  await s.page.locator(".askfull input[name=note]").fill("Smaller steps");
  await s.page.locator('.askfull [data-act="no"]').click();
  await s.page.waitForTimeout(100);
  assert.deepEqual(s.posts.filter(([, path]) => path.endsWith("/answer")).map(([, path, body]) => [path.split("/").at(-2), answered(body)]), [["TSK-216", { go: true }], ["TSK-217", { go: false, note: "Smaller steps" }]]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("reduced motion opens the fold without any movement", async () => {
  const s = await stage(browser, { ...WIDE, body: SHORT, motion: "reduce", world: { issue: talked("turn") } });
  await s.page.locator(".p99-talk-line").click();
  const moving = await s.page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().duration > 20).length);
  assert.equal(moving, 0);
  await s.context.close();
});

const NARROW = { width: 360, height: 740, touch: true };
const answers = (s) => s.posts.filter(([, path]) => path.endsWith("/answer")).map(([, path, body]) => [path.split("/").at(-2), answered(body)]);
const names = (page, sel) => page.locator(sel).evaluateAll((all) => all.map((e) => e.getAttribute("aria-label") || e.textContent));
const inView = (page, sel) => page.locator(sel).evaluateAll((all) => all.every((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.left >= 0 && b.right <= innerWidth && e.scrollWidth <= e.clientWidth + 1; }));

for (const [name, size] of [["wide", WIDE], ["phone", NARROW]]) test(`a plan of two agents has a go for each, and the one picked last comes first, ${name}`, async () => {
  let kind = "agreed";
  const s = await open(size, (base) => talked(kind, BOTH)(base), { post: (path) => { if (path.endsWith("/answer")) kind = "turn"; } });
  assert.deepEqual(await names(s.page, ".p99-gate-go, .p99-gate-no"), ["Go with Claude", "Go with Codex", "No"]);
  assert.deepEqual(await texts(s.page, ".p99-gate-go"), ["Go", "Go"]);
  assert.deepEqual(await s.page.locator(".p99-gate-go .p99-ai").evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.dataset.agent)), ["claude", "openai"]);
  assert.equal(await inView(s.page, ".p99-gate-go, .p99-gate-no"), true);
  const paint = (n) => s.page.locator(".p99-gate-go").nth(n).evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.notEqual(await paint(0), await paint(1), "only the first is the main button");
  await s.page.locator('.p99-gate-go[data-with="codex"]').click();
  await s.page.locator(".p99-gate-go").first().waitFor({ state: "detached", timeout: 3000 });
  assert.deepEqual(answers(s), [[KEY, { with: "codex" }]]);
  kind = "agreed";
  await s.page.reload();
  await s.page.locator(".p99-gate-go").first().waitFor();
  assert.deepEqual(await names(s.page, ".p99-gate-go"), ["Go with Codex", "Go with Claude"]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("at the largest text size the bar on a card and in Waiting keeps every button on a small phone, with the agents' marks", async () => {
  const s = await open(NARROW, talked("agreed", BOTH));
  await s.page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  await s.page.waitForTimeout(300);
  assert.deepEqual(await s.page.locator(".p99-gate-go .p99-ai").evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.dataset.agent)), ["claude", "openai"]);
  assert.deepEqual(await texts(s.page, ".p99-gate-go"), ["Go", "Go"]);
  assert.deepEqual(await names(s.page, ".p99-gate-go"), ["Go with Claude", "Go with Codex"]);
  assert.equal(await s.page.locator(".p99-gate-read").evaluate((e) => e.scrollHeight <= e.clientHeight), true, "the line keeps its whole height");
  assert.equal(await inView(s.page, ".p99-gate-go, .p99-gate-no"), true);
  await s.context.close();
  const w = await stage(browser, { ...NARROW, world: { board: (base) => boarded(base, BOTH), path: "/?pick=waiting", ready: ".wgo" } });
  for (const rem of ["16px", "32px"]) {
    await w.page.evaluate((v) => { document.documentElement.style.fontSize = v; }, rem);
    await w.page.waitForTimeout(300);
    assert.equal(await inView(w.page, ".wgo"), true, rem);
    assert.deepEqual(await texts(w.page, '.wrow[data-key="TSK-216"] .wgo'), ["Go", "Go", "No"], rem);
  }
  assert.deepEqual(await names(w.page, '.wrow[data-key="TSK-216"] .wgo'), ["Go with Claude on TSK-216", "Go with Codex on TSK-216", "No on TSK-216"]);
  await w.context.close();
});

test("a go on the card waits on its button, goes out once, and says when it did not arrive", async () => {
  const s = await open(WIDE, talked("agreed", BOTH));
  let sent = 0, answer = null;
  await s.page.route("**/answer", (route) => { sent += 1; answer = (how) => how(route); });
  const press = (agent) => s.page.locator(`.p99-gate-go[data-with="${agent}"]`).evaluate((e) => e.click());
  await press("codex");
  await press("codex");
  await press("claude");
  await s.page.waitForTimeout(250);
  assert.equal(sent, 1);
  assert.equal(await s.page.locator('.p99-gate-go[data-with="codex"]').getAttribute("aria-busy"), "true");
  assert.equal(await s.page.locator('.p99-gate-go[data-with="claude"]').isDisabled(), true);
  await answer((route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "conflict", message: "The plan changed." }) }));
  await s.page.getByText("The plan changed.").first().waitFor({ timeout: 3000 });
  await s.page.waitForTimeout(500);
  assert.equal(await s.page.locator('.p99-gate-go[data-with="claude"]').isDisabled(), false);
  assert.deepEqual(await names(s.page, ".p99-gate-go"), ["Go with Claude", "Go with Codex"], "a go that didn't arrive isn't remembered");
  await press("claude");
  await s.page.waitForTimeout(50);
  await answer((route) => route.abort());
  await s.page.getByText("Couldn't send; try again.").first().waitFor({ timeout: 3000 });
  assert.equal(sent, 2);
  await s.context.close();
});

test("in Waiting and in its sheet each agent has a go, a press goes out once, and a failure is said and leaves the card there", async () => {
  const gone = new Set();
  const s = await stage(browser, { ...WIDE, world: { board: (base) => { const b = boarded(base, BOTH); const asks = Object.fromEntries(Object.entries(b.asks).filter(([k]) => !gone.has(k))); return { ...b, asks, mentioned: Object.keys(asks), waits: {} }; }, post: (path) => gone.add(path.split("/").at(-2)), path: "/?pick=waiting", ready: ".wgo" } });
  const go = (key, agent) => s.page.locator(`.wrow[data-key="${key}"] .wgo[data-with="${agent}"]`);
  let sent = 0, held = null;
  await s.page.route("**/answer", (route) => { sent += 1; held = route; });
  await go("TSK-216", "codex").evaluate((e) => e.click());
  await go("TSK-216", "codex").evaluate((e) => e.click());
  await go("TSK-216", "claude").evaluate((e) => e.click());
  await s.page.waitForTimeout(250);
  assert.equal(sent, 1);
  assert.equal(await go("TSK-216", "codex").getAttribute("aria-busy"), "true");
  assert.equal(await go("TSK-216", "claude").isDisabled(), true);
  assert.equal(await go("TSK-217", "claude").isDisabled(), false);
  await held.abort();
  await s.page.getByText("Couldn't send; try again.").first().waitFor({ timeout: 3000 });
  await s.page.waitForTimeout(500);
  assert.equal(await go("TSK-216", "codex").isDisabled(), false);
  assert.equal(await go("TSK-216", "claude").isDisabled(), false);
  await s.page.unroute("**/answer");
  await go("TSK-216", "codex").click();
  await s.page.locator('.wrow[data-key="TSK-216"]').waitFor({ state: "detached", timeout: 3000 });
  await s.page.locator('.wrow[data-key="TSK-217"] .askline').click();
  assert.deepEqual(await names(s.page, ".askfull [data-act]"), ["No", "Go with Claude", "Go with Codex"]);
  await s.page.locator(".askfull input[name=note]").fill("Small steps");
  await s.page.locator(".askfull input[name=note]").press("Enter");
  await s.page.locator('.wrow[data-key="TSK-217"]').waitFor({ state: "detached", timeout: 3000 });
  assert.deepEqual(answers(s), [["TSK-216", { with: "codex" }], ["TSK-217", { with: "codex", note: "Small steps" }]]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("the card's history names who got the go, and what the other agent hears is nobody's turn", async () => {
  const event = (id, detail) => ({ kind: "answer", at: ago(id), actor: "ada@example.com", actor_name: "Ada Lovelace", by: { email: "ada@example.com", name: "Ada Lovelace", username: "ada", agent: false }, detail });
  const s = await open(WIDE, (base) => {
    const next = talked("agreed", BOTH)(base);
    const aside = { id: 90, kind: "no", comment: null, revision: null, from: "codex", to: "claude", state: "sent", opened_at: ago(1), sent_at: ago(1), unseen_at: null, mine: true };
    const lead = { ...aside, id: 91, kind: "go", from: null, to: "codex", state: "answered" };
    return { ...next, talk: { ...next.talk, state: "talking", builders: undefined }, turns: [...next.turns.map((x) => ({ ...x, state: "answered" })), aside, lead], events: [...base.events, event(400, { go: true }), event(300, { go: true, with: "claude" }), event(2, { go: true, with: "codex", note: "Small steps" })] };
  });
  const all = (await texts(s.page, ".p99-pill")).join("|");
  assert.match(all, /Go with Claude/);
  assert.match(all, /Go with Codex/);
  assert.match(all, /(^|\|)Go(\||$)/);
  assert.equal(await s.page.locator(".p99-gate-row:not(.p99-gate-asked)").count(), 0);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("a card closed with a last note has no turn, no question and no go at its foot", async () => {
  const s = await open(WIDE, talked("last"));
  assert.equal(await s.page.locator(".p99-gate").isVisible(), false);
  assert.equal(await s.page.locator(".p99-gate button, .p99-gate-row, .p99-stopped, .p99-unseen").count(), 0);
  assert.deepEqual(await texts(s.page, ".p99-talk-said"), ["Claude and Codex, 7 messages"]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("a plan accepted with the person's earlier words says so in the history and asks nothing", async () => {
  const s = await open(WIDE, talked("allowed"));
  assert.equal(await s.page.locator(".p99-gate").isVisible(), false);
  assert.equal(await s.page.locator('.p99-pill[data-event-kind="already_allowed"]').innerText(), "accepted the plan, already allowed");
  assert.equal(await s.page.locator('[data-event-kind~="already_allowed"] .p99-stopped-said').innerText(), "In our chat this morning: read the total again and grey the old one.");
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("a question an agent takes back leaves Waiting on you by itself, and the other one stays", async () => {
  let gone = false;
  const s = await stage(browser, { ...WIDE, world: {
    live: true,
    board: (base) => {
      const b = boarded(base);
      if (gone) for (const part of [b.asks, b.settled, b.waits]) delete part["TSK-216"];
      return { ...b, mentioned: Object.keys(b.asks), waits: gone ? { "TSK-217": b.waits["TSK-217"] } : b.waits };
    },
    path: "/?pick=waiting", ready: ".wgo",
  } });
  const row = (key) => s.page.locator(`.wrow[data-key="${key}"]`);
  assert.equal(await row("TSK-216").count(), 1);
  await s.page.waitForFunction(() => (window.p99Lines || []).some((line) => line.onmessage));
  gone = true;
  await s.page.evaluate((at) => {
    const said = JSON.stringify({ type: "change", key: "TSK-216", project: "Shop", space: "example", title: "One shipping request at a time", what: ["ask"], by: { name: "Ada Lovelace", agent: true, via: "claude" }, at });
    for (const line of window.p99Lines) if (line.onmessage) line.onmessage({ data: said });
  }, new Date().toISOString());
  await row("TSK-216").waitFor({ state: "detached", timeout: 5000 });
  assert.equal(await row("TSK-217").count(), 1);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});
