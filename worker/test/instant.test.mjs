import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { DOOR, calm, cards, inBoard, inSheet, launch, shelf, shelved, shown, stand, until, world } from "./instant-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const gate = (w) => { let free; w.hold = new Promise((ok) => (free = ok)); return () => { w.hold = null; free(); }; };
const waits = (page) => page.evaluate(() => !!document.querySelector("p99-root.app-cold"));
const cold = (page) => page.evaluate(() => { const r = document.querySelector("p99-root.app-cold")?.shadowRoot; return r ? { tiles: r.querySelectorAll(".tile.waits").length, bars: r.querySelectorAll(".p99-shimmer").length, view: r.querySelector(".p99-board").dataset.view, words: r.textContent.trim(), moving: getComputedStyle(r.querySelector(".p99-shimmer")).animationName } : null; });
const text = (page) => inBoard(page, (r) => r.querySelector(".content").innerText);
const cardThere = (page) => until("the card", () => inSheet(page, (r) => !!r.querySelector(".p99-panel.is-open [data-view=item] .p99-thread")));

async function warm(w, o = {}, path = "/") {
  const t = await stand(browser, w, o);
  await t.page.goto(DOOR + path);
  await shown(t.page, path === "/" ? 16 : 1);
  await shelved(t.page);
  return t;
}

test("the board, Waiting on you and a card are drawn from the kept copy before any answer", async () => {
  const w = world();
  const { ctx, page, errors } = await warm(w);
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
    await cardThere(page);
    await until("the card kept", async () => Object.keys(await shelf(page)).includes("!northwind|TSK-1"));
    const free = gate(w);
    await page.goto(DOOR + "/");
    await shown(page);
    assert.equal((await cards(page)).length, 16);
    assert.equal(await waits(page), false, "no placeholder over a kept board");
    await page.goto(DOOR + "/?pick=waiting");
    await until("the kept waiting cards", () => inBoard(page, (r) => r.querySelectorAll(".waitgrid > .tile[data-id]").length >= 4));
    await page.goto(DOOR + "/northwind/TSK-1");
    await cardThere(page);
    assert.equal(await inSheet(page, (r) => r.querySelectorAll(".p99-thread > li").length), 9);
    free();
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a card opened from the board is its kept copy at once, and the fresh answer changes it in place", async () => {
  const w = world();
  const { ctx, page, errors } = await warm(w);
  try {
    const open = () => inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-2"]').click());
    await open();
    await cardThere(page);
    await until("the card kept", async () => Object.keys(await shelf(page)).includes("!northwind|TSK-2"));
    await page.keyboard.press("Escape");
    await until("the card shut", async () => !(await inSheet(page, (r) => !!r.querySelector(".p99-panel.is-open"))));
    await inSheet(page, (r) => r.querySelector("[data-view=item]")?.setAttribute("data-shut", ""));
    const free = gate(w);
    await open();
    await until("the kept card", () => inSheet(page, (r) => !!r.querySelector(".p99-panel.is-open [data-view=item]:not([data-shut]) .p99-thread")));
    await calm(page);
    await until("the comment box to take the keyboard", () => inSheet(page, (r) => { const f = r.querySelector(".p99-compose textarea"); f.focus(); return r.activeElement === f; }));
    await calm(page);
    await inSheet(page, (r) => { const f = r.querySelector(".p99-compose textarea"); f.focus(); f.value = "half a thought"; f.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true })); r.querySelector(".p99-thread > li:nth-child(4)").scrollIntoView(); window.__kept = r.querySelector("[data-view=item]"); window.__row = r.querySelector(".p99-thread > li:nth-child(4)"); });
    const rest = async () => {
      let was = NaN;
      return until("the row to stand still", async () => {
        await calm(page);
        const now = await inSheet(page, () => window.__row.getBoundingClientRect().top + 1000);
        await page.waitForTimeout(60);
        const same = Math.abs(now - was) < 0.5;
        was = now;
        return same ? now : 0;
      });
    };
    const before = await rest();
    const t = w.threads.get("northwind/TSK-2");
    t.issue.title = "A title someone changed";
    t.comments.push({ ...t.comments[0], id: 99, body: "One more note while you were away." });
    free();
    await until("the change", () => inSheet(page, (r) => r.querySelector("#p99-title").textContent.includes("someone changed") && r.querySelectorAll(".p99-thread > li").length === 10));
    const top = await rest();
    const got = await inSheet(page, (r) => ({ same: window.__kept === r.querySelector("[data-view=item]") && window.__row.isConnected, typed: r.querySelector(".p99-compose textarea").value, focus: r.activeElement?.tagName}));
    assert.equal(got.same, true, "the open card stays the same card, and so do its unchanged notes");
    assert.equal(got.typed, "half a thought");
    assert.equal(got.focus, "TEXTAREA");
    assert.ok(Math.abs(top - before) <= 1, `the page stays where it was read: ${before} then ${top}`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a refresh of the board keeps the scroll and fades only what changed", async () => {
  const w = world();
  const { ctx, page, errors } = await warm(w, { height: 480 });
  try {
    const free = gate(w);
    await page.reload();
    await shown(page);
    await calm(page);
    const was = await inBoard(page, (r) => {
      const l = r.querySelector('.p99-cards[data-word="new"]');
      l.scrollTop = 120;
      window.__faded = [];
      const run = Element.prototype.animate;
      Element.prototype.animate = function (k, o) { if (this.closest?.(".tile")) window.__faded.push((this.closest("[data-key]")?.dataset.key || "") + this.className); return run.call(this, k, o); };
      return l.scrollTop;
    });
    assert.ok(was > 0);
    w.boards.get("northwind").cards.find((c) => c.key === "TSK-4").title = "Sorted by what sold";
    free();
    await until("the change", () => inBoard(page, (r) => r.textContent.includes("Sorted by what sold")));
    await calm(page);
    const got = await inBoard(page, (r) => ({ top: r.querySelector('.p99-cards[data-word="new"]').scrollTop, faded: window.__faded }));
    assert.ok(Math.abs(got.top - was) <= 22, `scroll ${was} then ${got.top}`);
    const texts = got.faded.filter((x) => !/tile/.test(x));
    assert.ok(texts.length > 0 && texts.every((x) => x.startsWith("TSK-4")), "only the changed card fades: " + got.faded.join(" | "));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a true cold start shows shimmering shapes only after 120 ms, and never an empty board", async () => {
  const w = world();
  const { ctx, page, errors } = await stand(browser, w);
  try {
    const free = gate(w);
    await page.goto(DOOR + "/");
    await until("the shapes", () => waits(page));
    const c = await cold(page);
    assert.equal(c.view, "board");
    assert.ok(c.tiles >= 8 && c.bars > 30, JSON.stringify(c));
    assert.equal(c.words, "", "a placeholder says nothing and counts nothing");
    assert.equal(c.moving, "p99-shimmer");
    free();
    await shown(page);
    await until("the shapes to go", async () => !(await waits(page)));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a quick answer draws no placeholder, and reduced motion holds the placeholder still", async () => {
  const quick = world();
  const a = await stand(browser, quick);
  try {
    await a.page.addInitScript(() => { window.__shapes = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains("app-cold")) window.__shapes = performance.now(); }).observe(document, { childList: true, subtree: true }); window.__ran = performance.now(); });
    const free = gate(quick);
    await a.page.goto(DOOR + "/", { waitUntil: "commit" });
    await until("the shapes", () => waits(a.page));
    assert.ok(await a.page.evaluate(() => window.__shapes - performance.getEntriesByName(document.querySelector("script[type=module]").src)[0].responseEnd >= 115), "nothing before 120 ms");
    free();
    await shown(a.page);
    await shelved(a.page);
    await a.page.reload();
    await shown(a.page);
    await a.page.waitForTimeout(300);
    assert.equal(await a.page.evaluate(() => window.__shapes), 0, "none over a kept copy");
  } finally { await a.ctx.close(); }
  const still = world();
  const b = await stand(browser, still, { reduce: true });
  try {
    gate(still);
    await b.page.goto(DOOR + "/", { waitUntil: "commit" });
    await until("the shapes", () => waits(b.page));
    assert.equal((await cold(b.page)).moving, "none");
  } finally { await b.ctx.close(); }
});

test("a space whose first answer is still coming never reads as empty", async () => {
  const w = world();
  w.boards.get("northwind").cards = w.boards.get("northwind").cards.filter((c) => c.status !== "planned");
  const { ctx, page, errors } = await stand(browser, w);
  try {
    let free;
    const late = new Promise((ok) => (free = ok));
    await page.route(/lab\.example\.com\/_p99\/api\/board/, async (route) => { if (route.request().method() === "GET") await late; return route.fallback(); });
    await page.goto(DOOR + "/");
    await until("the first space", async () => ((await cards(page)) || []).length === 6);
    const got = await inBoard(page, (r) => ({
      text: r.querySelector(".content").innerText + r.querySelector(".rail").innerText,
      ghosts: r.querySelectorAll('.lane[data-word="planned"] .tile.waits, [data-word="planned"] .tile.waits').length,
      counts: r.querySelectorAll(".lane .p99-count").length,
    }));
    assert.doesNotMatch(got.text, /No cards|\b0\b/);
    assert.ok(got.ghosts > 0, "the lane still coming shows placeholders");
    assert.equal(got.counts, 0, "a count not known yet is absent");
    free();
    await shown(page, 14);
    await until("the counts", () => inBoard(page, (r) => r.querySelectorAll(".lane .p99-count").length > 0 && !r.querySelector(".tile.waits")));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("an answer that arrived empty says so", async () => {
  const w = world();
  for (const b of w.boards.values()) Object.assign(b, { cards: b.cards.filter((c) => c.status === "new"), mentioned: [], waits: {} });
  const { ctx, page } = await stand(browser, w);
  try {
    await page.goto(DOOR + "/");
    await shown(page, 2);
    await until("the empty lanes", async () => /No cards|\b0\b/.test(await text(page)));
  } finally { await ctx.close(); }
});

test("with the server away the kept board stays, with when it was read", async () => {
  const w = world();
  const { ctx, page, errors } = await warm(w);
  try {
    w.away = true;
    await page.reload();
    await shown(page);
    await until("the words", async () => /out of reach .*Showing what was read/.test(await text(page)));
    assert.equal((await cards(page)).length, 16);
    assert.equal(await page.evaluate(() => document.getElementById("app").dataset.screen), "board");
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-2"]').click());
    await until("the card says why", () => inSheet(page, (r) => !!r.querySelector(".p99-failed, .p99-kept, .p99-error")));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a search shows its last answer at once, and says none only once the server has", async () => {
  const w = world();
  const { ctx, page, errors } = await warm(w);
  try {
    const go = DOOR + "/?q=basket";
    await page.goto(go);
    const found = (n) => until(n + " found", () => inBoard(page, (r, n) => r.querySelectorAll('[data-word="found"] .p99-card').length >= n, n));
    await found(2);
    await until("the search kept", async () => !!(await shelf(page))["~sought"]);
    const free = gate(w);
    await page.goto(go);
    await found(2);
    await page.goto(DOOR + "/?q=zebra");
    await until("the hunt", () => inBoard(page, (r) => !!r.querySelector('[data-word="found"] .tile.waits')));
    assert.doesNotMatch(await text(page), /No cards match/);
    free();
    await until("the honest answer", async () => /No cards match/.test(await text(page)));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("signing out, a session that ended and another person leave nothing of the copy", async () => {
  const w = world();
  const { ctx, page } = await warm(w);
  try {
    assert.equal((await shelf(page))["~form"].who, w.email);
    await page.evaluate(() => localStorage.setItem("p99:door", JSON.stringify({ token: "other-token", email: "grace@example.com" })));
    w.email = "grace@example.com";
    let free = gate(w);
    await page.reload({ waitUntil: "commit" });
    await until("the shapes", () => waits(page));
    assert.equal(await page.evaluate(() => !!document.querySelector("p99-root.app-board .p99-card")), false);
    const kept = await shelf(page);
    assert.deepEqual(Object.keys(kept), ["~form"], "another person's shelf starts empty");
    free();
    await shown(page);
    await shelved(page);
    w.ended = true;
    await page.reload();
    await until("the sign-in", () => page.evaluate(() => document.getElementById("app").dataset.screen === "signin"));
    await until("an empty shelf", async () => Object.keys(await shelf(page)).length === 0);
    assert.equal(await waits(page), false);
  } finally { await ctx.close(); }
});

test("a copy of another format is dropped, a copy of another version of the same format is not, and no token is kept", async () => {
  const w = world();
  const { ctx, page } = await warm(w);
  try {
    assert.doesNotMatch(JSON.stringify(await shelf(page)), /space-token|door-token/);
    const put = (key, change) => page.evaluate(([key, change]) => new Promise((ok) => {
      const r = indexedDB.open("p99-boards", 1);
      r.onsuccess = () => {
        const t = r.result.transaction("b", "readwrite"), st = t.objectStore("b"), g = st.openCursor(IDBKeyRange.bound(key, key + "\uffff"));
        g.onsuccess = () => { if (g.result) st.put({ ...g.result.value, ...change }, g.result.key); };
        t.oncomplete = () => { r.result.close(); ok(); };
      };
    }), [key, change]);
    const free = gate(w);
    await put("northwind|", { v: "0.0.1" });
    await page.reload();
    await shown(page);
    await put("~form", { form: 1 });
    await page.reload({ waitUntil: "commit" });
    await until("the shapes", () => waits(page));
    assert.deepEqual(Object.keys(await shelf(page)), ["~form"]);
    free();
    await shown(page);
  } finally { await ctx.close(); }
});

test("the kept board is on the page within 200 ms of the page's script", async () => {
  const w = world();
  const { ctx, page } = await warm(w);
  try {
    await ctx.addInitScript(() => {
      const at = setInterval(() => {
        const r = document.querySelector("p99-root.app-board")?.shadowRoot;
        if (!r || !r.querySelector(".p99-card[data-key]")) return;
        clearInterval(at);
        window.__first = performance.now() - performance.getEntriesByType("resource").find((e) => /front\.js/.test(e.name)).responseEnd;
      }, 4);
    });
    gate(w);
    const took = [];
    for (let i = 0; i < 3; i++) {
      await page.reload();
      took.push(await until("the kept board", () => page.evaluate(() => window.__first || 0)));
    }
    assert.ok(Math.min(...took) < 200, took.map(Math.round).join(", "));
  } finally { await ctx.close(); }
});

test("a card's address in a space the kept list doesn't name yet waits for the fresh list and opens the card", async () => {
  const w = world();
  w.only = ["northwind"];
  const { ctx, page, errors } = await stand(browser, w);
  try {
    await page.goto(DOOR + "/");
    await shown(page, 8);
    await until("the list kept", async () => ((await shelf(page))["~spaces"] || []).length === 1);
    w.only = null;
    await page.evaluate(() => localStorage.setItem("p99:door:lab", "space-token-lab"));
    const free = gate(w);
    await page.goto(DOOR + "/lab/LAB-2");
    await until("the wait", () => page.evaluate(() => document.getElementById("app").dataset.screen === "wait"));
    await page.waitForTimeout(200);
    assert.equal(new URL(page.url()).pathname, "/lab/LAB-2");
    free();
    await cardThere(page);
    assert.equal(new URL(page.url()).pathname, "/lab/LAB-2");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a card's address keeps through a list that can't be read, and Try again opens the card", async () => {
  const w = world();
  w.only = ["northwind"];
  const { ctx, page, errors } = await stand(browser, w);
  try {
    await page.goto(DOOR + "/");
    await shown(page, 8);
    await until("the list kept", async () => ((await shelf(page))["~spaces"] || []).length === 1);
    w.only = null;
    await page.evaluate(() => localStorage.setItem("p99:door:lab", "space-token-lab"));
    w.away = true;
    await page.goto(DOOR + "/lab/LAB-2");
    await page.waitForSelector(".app-problem .app-primary");
    assert.equal(new URL(page.url()).pathname, "/lab/LAB-2");
    w.away = false;
    await page.click(".app-problem .app-primary");
    await cardThere(page);
    assert.equal(new URL(page.url()).pathname, "/lab/LAB-2");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a card's address stands through a sign-in", async () => {
  const w = world();
  const { ctx, page, errors } = await stand(browser, w);
  try {
    w.ended = true;
    await page.goto(DOOR + "/lab/LAB-2");
    await page.locator("#signin input[name=email]").fill("ada@example.com");
    await page.locator("#signin button[type=submit]").click();
    await page.locator("#signin input[name=code]").pressSequentially("246810");
    await until("the sign-in done", () => page.evaluate(() => !["signin", "wait"].includes(document.getElementById("app").dataset.screen)));
    assert.equal(new URL(page.url()).pathname, "/lab/LAB-2");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
