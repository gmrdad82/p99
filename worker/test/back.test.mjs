import { describe, test, after, before } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const FACES = [
  { tag: "phone", width: 393, height: 852, phone: true },
  { tag: "tablet", width: 1032, height: 1376 },
  { tag: "desktop", width: 1440, height: 900 },
];

const state = (page) => page.evaluate(() => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  const s = document.querySelector("p99-root.app-sheet");
  const p = s && s.shadowRoot && s.shadowRoot.querySelector(".p99-panel.is-open");
  const q = new URLSearchParams(location.search);
  return {
    view: [...r.querySelectorAll("[data-view]")].map((e) => e.dataset.view)[0] || "board",
    path: location.pathname, lane: q.get("lane") || "",
    card: p ? (p.querySelector(".p99-key")?.textContent || "new") : "",
    over: !!r.querySelector(".over:not(.out)"),
    find: [...r.querySelectorAll('input[name^="p99-find"]')].map((e) => e.value).join(""),
    length: history.length,
  };
});

async function until(page, want, why) {
  const end = Date.now() + 5000;
  let got;
  for (;;) {
    got = await state(page);
    if (Object.keys(want).every((k) => got[k] === want[k])) break;
    if (Date.now() > end) break;
    await page.waitForTimeout(40);
  }
  for (const k of Object.keys(want)) assert.equal(got[k], want[k], `${why}: ${k} in ${JSON.stringify(got)}`);
  await page.waitForTimeout(120);
  return got;
}

const go = (page, view) => inBoard(page, (r, v) => {
  const all = [...r.querySelectorAll(`[data-go="${v}"]`), ...(v === "me" ? r.querySelectorAll(".cog") : [])];
  all.find((e) => e.checkVisibility()).click();
}, view);
const card = (page, key) => inBoard(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`).click(), key);
const cross = (page) => page.evaluate(() => document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open .p99-x").click());

function each(name, body, more = {}) {
  for (const face of FACES) test(`${face.tag}: ${name}`, async () => {
    const { tag, ...size } = face;
    const { ctx, page, errors } = await openSpaces(browser, { ...size, ...more });
    try {
      await body(page, face);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

describe("back", { concurrency: 4 }, () => {
for (const way of ["Escape", "back"]) each(`${way} leaves each page for the one it was opened from`, async (page) => {
  const away = () => (way === "back" ? page.goBack() : page.keyboard.press("Escape"));
  await go(page, "waiting");
  await until(page, { view: "waiting" }, "Waiting opens");
  await go(page, "me");
  await until(page, { view: "me" }, "Settings opens");
  await away();
  await until(page, { view: "waiting" }, "Settings returns to Waiting");
  await away();
  await until(page, { view: "board" }, "Waiting returns to the board");
  await page.goForward();
  await until(page, { view: "waiting" }, "forward opens it again");
});

for (const way of ["Escape", "cross", "back"]) each(`a card closed by ${way} leaves no second board behind`, async (page) => {
  await go(page, "me");
  await until(page, { view: "me" }, "Settings opens");
  await page.goBack();
  await until(page, { view: "board" }, "the board");
  await card(page, "TSK-1");
  const open = await until(page, { card: "TSK-1", path: "/northwind/TSK-1" }, "the card opens");
  if (way === "Escape") await page.keyboard.press("Escape");
  else if (way === "cross") await cross(page);
  else await page.goBack();
  await until(page, { card: "", view: "board" }, "the card closes");
  assert.equal((await state(page)).length, open.length);
  await page.goForward();
  await until(page, { card: "TSK-1" }, "the card is the next entry, so closing it went back");
});

each("a card opened by its own link closes onto its board", async (page) => {
  await until(page, { card: "TSK-1" }, "the link opens the card");
  await cross(page);
  await until(page, { card: "", path: "/northwind", view: "board" }, "the cross shows the board");
}, { path: "/northwind/TSK-1" });

each("search keeps every letter and goes back to where it was opened, with the field empty", async (page, face) => {
  await go(page, "waiting");
  await until(page, { view: "waiting" }, "Waiting opens");
  if (face.phone) await go(page, "search");
  else await page.keyboard.press("/");
  await page.waitForTimeout(300);
  await page.keyboard.type("card", { delay: 60 });
  await until(page, { view: "search", find: "card" }, "the search");
  await page.goBack();
  await until(page, { view: "waiting", find: "" }, "back leaves the search");
  if (face.phone) await go(page, "search");
  else await page.keyboard.press("/");
  await page.waitForTimeout(300);
  await page.keyboard.type("card", { delay: 60 });
  await until(page, { view: "search", find: "card" }, "the search again");
  await page.keyboard.press("Escape");
  if (face.phone) {
    await until(page, { view: "search", find: "" }, "Esc empties the field first");
    await page.keyboard.press("Escape");
  }
  await until(page, { view: "waiting", find: "" }, "Esc leaves the search");
});

each("a search starts at three characters, once, and an emptied field brings the page back", async (page, face) => {
  const asked = [];
  page.on("request", (r) => { const q = new URL(r.url()).searchParams.get("q"); if (q && r.url().includes("/board?")) asked.push(q); });
  await go(page, "waiting");
  await until(page, { view: "waiting" }, "Waiting opens");
  if (face.phone) await go(page, "search");
  else await page.keyboard.press("/");
  await page.waitForTimeout(300);
  await page.keyboard.type("ca", { delay: 40 });
  await page.waitForTimeout(400);
  await until(page, { view: face.phone ? "search" : "waiting", find: "ca" }, "two letters search nothing");
  assert.deepEqual(asked, []);
  await page.keyboard.type("rd", { delay: 40 });
  await until(page, { view: "search", find: "card" }, "the search");
  await page.waitForTimeout(500);
  assert.deepEqual([...new Set(asked)], ["card"], "one search for the whole word");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
  await until(page, { view: face.phone ? "search" : "waiting", find: "" }, "the field is empty");
  await page.keyboard.type("card", { delay: 40 });
  await until(page, { view: "search", find: "card" }, "the next words need no press");
});

each("the new card form closes by back and the page under it stays", async (page) => {
  await page.keyboard.press("n");
  await until(page, { over: true }, "the space list");
  await page.keyboard.press("Escape");
  await until(page, { over: false, view: "board" }, "Esc closes the space list");
  await page.keyboard.press("n");
  await until(page, { over: true }, "the space list again");
  await page.keyboard.press("Enter");
  await until(page, { over: false, card: "new" }, "the form");
  await page.goBack();
  await until(page, { card: "", view: "board", path: "/" }, "back closes the form");
});

each("a list closes when the page goes back", async (page) => {
  await go(page, "waiting");
  await until(page, { view: "waiting" }, "Waiting opens");
  await page.keyboard.press("p");
  await until(page, { over: true }, "the project list");
  await page.goBack();
  await until(page, { over: false }, "no list is left open");
});

test("phone: the lane chosen on the board is there after a page and after a card", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 393, height: 852, phone: true });
  try {
    await inBoard(page, (r) => r.querySelectorAll(".lanetabs .chip")[1].click());
    await page.waitForTimeout(900);
    const lane = (await state(page)).lane;
    const left = () => inBoard(page, (r) => Math.round(r.querySelector(".p99-cols")?.scrollLeft ?? -1));
    const at = await left();
    assert.ok(lane && at > 0, `a second lane is shown: ${lane} at ${at}`);
    await go(page, "waiting");
    await until(page, { view: "waiting" }, "Waiting opens");
    await page.goBack();
    await until(page, { view: "board", lane }, "the board returns");
    assert.ok(Math.abs(await left() - at) < 2, "the lane is in place");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("where the browser tells a page about back, a list takes that back for itself", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 393, height: 852, phone: true });
  try {
    await page.evaluate(() => {
      globalThis.watchers = [];
      globalThis.CloseWatcher = class { constructor() { watchers.push(this); } destroy() { this.gone = true; } };
    });
    await page.keyboard.press("p");
    await until(page, { over: true }, "the project list");
    assert.equal(await page.evaluate(() => watchers.length), 1);
    await page.evaluate(() => watchers[0].onclose());
    await until(page, { over: false, view: "board" }, "the list closes");
    assert.equal(await page.evaluate(() => watchers[0].gone), true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

each("back after sending a new card returns to the board, never to the form", async (page) => {
  const cors = { "access-control-allow-origin": "https://p99.example.com", "access-control-allow-headers": "authorization, content-type, x-p99-app, accept" };
  const json = (body) => ({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });
  await page.route(/\/projects(\?.*)?$/, (r) => (r.request().method() === "GET" ? r.fulfill(json({ projects: [{ name: "Website" }] })) : r.fallback()));
  await page.route(/\/cards(\?.*)?$/, (r) => (r.request().method() === "POST" ? r.fulfill(json({ card: { key: "TSK-2" } })) : r.fallback()));
  await page.keyboard.press("n");
  await until(page, { over: true }, "the space list");
  await page.keyboard.press("Enter");
  await until(page, { card: "new" }, "the form");
  const form = page.locator("p99-root.app-sheet .p99-new");
  await form.locator("select[name=project] option").first().waitFor({ state: "attached" });
  await form.locator("input[name=title]").fill("Made up for the back test");
  await form.locator("button[type=submit]").click();
  await until(page, { card: "TSK-2", path: "/northwind/TSK-2" }, "the new card opens");
  await page.goBack();
  await until(page, { card: "", view: "board", path: "/" }, "back shows the board");
});
});
