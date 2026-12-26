import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { KEY, launch, stage } from "./sheet-stage.mjs";
import { ago, boarded, older, talked } from "./settle-stage.mjs";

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
  assert.deepEqual(said.map((line) => line.split(":")[0]), ["Codex", "Claude", "Claude recommends"]);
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
  assert.match(await row("TSK-217").locator(".askline").innerText(), /^Stopped: 8 turns/);
  assert.equal(await row(KEY).locator(".wgo").count(), 0);
  await row("TSK-216").locator(".wgo.go").click();
  await row("TSK-216").waitFor({ state: "detached", timeout: 3000 });
  await row("TSK-217").locator('[data-act="no"]').click();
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
