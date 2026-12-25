import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DOOR, serveFront } from "./front-stage.mjs";
import { moved } from "./moved.mjs";
import { launch } from "./sheet-stage.mjs";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const web = join(repo, "worker", "src", "web");
const STILLS = process.env.P99_DRAG_STILLS ? resolve(process.env.P99_DRAG_STILLS) : null;
const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const KINDS = ["bug", "feature", "improvement", "question", "task"];
const PROJECTS = ["Checkout", "Catalog", "Receipts"];
const AT = "2026-12-01T09:00:00.000Z";

const CARDS = Array.from({ length: 40 }, (_, i) => {
  const n = i + 1, lane = LANES[i < 20 ? 0 : 1 + (i % 4)];
  return {
    key: `TSK-${n}`, kind: KINDS[n % KINDS.length], project: PROJECTS[n % PROJECTS.length], mark: null, status: lane.word, label: lane.label,
    lane: n, title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: [ADA, GRACE, null][n % 3]?.username ?? null,
    order: String(n / 1000).padEnd(6, "0"), changed_at: AT, done_at: null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null },
  };
});

function answer(list, method, path, body) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: list, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
  if (route === "/people") return { people: [ADA, GRACE] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 1 })) };
  if (route === "/cards/waiting") return { count: 0, cards: [] };
  if (route === "/issues") return { issues: [], next_cursor: null };
  if (route === "/projects") return { projects: PROJECTS.map((name) => ({ name, open: 3, done: 1 })) };
  if (route === "/labels") return { labels: LANES.map((l, i) => ({ id: i + 1, name: l.label, closes: l.closes })) };
  if (route === "/move" && body) moved(list, LANES, body);
  return method === "GET" ? {} : { ok: true };
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const wordOf = (file, name) => Number(new RegExp(`^const ${name} = (\\d+);$`, "m").exec(readFileSync(join(web, file), "utf8"))[1]);
const PICK_MS = wordOf("board.js", "PICK_MS"), LIFT_MS = wordOf("board.js", "LIFT_MS"), TIP_MS = wordOf("tip.js", "PRESS");

async function open(width, height, phone) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: true, isMobile: phone });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:drag-hint", "1");
  });
  await ctx.addInitScript(([pick, tip, lift]) => {
    const later = window.setTimeout;
    window.setTimeout = (run, ms, ...more) => later(ms === tip ? () => { run(); window.__tipped = true; } : run, ms === pick ? 60000 : ms === tip ? lift + 5 : ms, ...more);
  }, [PICK_MS, TIP_MS, LIFT_MS]);
  const page = await ctx.newPage();
  const errors = [];
  const list = structuredClone(CARDS);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(list, req.method(), url.pathname + url.search, req.postData() ? req.postDataJSON() : null)) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/?mark=none");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-col[data-label] .p99-card").length >= 20;
  }, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
  const touch = await ctx.newCDPSession(page);
  const finger = (type, at) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  return { ctx, page, errors, finger };
}

const settle = (page) => page.evaluate(() => Promise.all(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);

function laneSpots(page) {
  return inBoard(page, (r) => {
    const seen = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; };
    const mid = (e, dx) => { const b = e.getBoundingClientRect(); return [dx == null ? b.left + b.width / 2 : b.left + dx, b.top + b.height / 2]; };
    return Array.from(r.querySelectorAll(".p99-col[data-word]"), (col) => {
      const card = Array.from(col.querySelectorAll(".p99-card")).find(seen);
      const head = col.querySelector(".p99-col-head");
      return { word: col.dataset.word, card: card ? mid(card, 30) : null, into: card ? mid(card) : seen(head) ? mid(head) : mid(col) };
    });
  });
}

const lifted = (page) => page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-ghost"), null, { timeout: 5000 });
const lit = (page, word) => page.waitForFunction((word) => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  const on = Array.from(r.querySelectorAll(".p99-col.is-target"), (c) => c.dataset.word);
  return word === null ? on.length === 0 : on.length === 1 && on[0] === word;
}, word, { timeout: 5000 });

async function glide(finger, from, to, steps = 8) {
  for (let i = 1; i <= steps; i++) await finger("touchMove", [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
}

async function still(page, name) {
  if (!STILLS) return;
  mkdirSync(STILLS, { recursive: true });
  await page.screenshot({ path: join(STILLS, name), animations: "allow" });
  console.log(join(STILLS, name));
}

const laneOf = (page, id) => inBoard(page, (r, id) => r.querySelector(`.p99-card[data-id="${id}"]`)?.closest(".p99-col")?.dataset.word || null, id);
const firstIn = (page, word) => inBoard(page, (r, word) => r.querySelector(`.p99-col[data-word="${word}"] .p99-card`)?.dataset.id || null, word);

test("a touch long press lifts the card, a drag over the second lane lights that lane only, the light follows the finger, and the drop moves the card to the lane under it", async () => {
  const { ctx, page, errors, finger } = await open(1440, 900, false);
  try {
    const moves = [];
    page.on("request", (q) => { if (q.method() === "POST" && q.url().includes("/move")) moves.push(JSON.parse(q.postData())); });
    const lanes = await laneSpots(page);
    const [home, second, third] = lanes;
    assert.ok(home.card, "the first lane shows a card");
    const id = await firstIn(page, home.word);
    await finger("touchStart", home.card);
    await lifted(page);
    await glide(finger, home.card, second.into);
    await lit(page, second.word);
    const ghost = await inBoard(page, (r) => getComputedStyle(r.querySelector(".p99-ghost")).boxShadow);
    assert.notEqual(ghost, "none", "the lifted card casts a shadow");
    await still(page, "web-1440x900-mid-drag.png");
    await glide(finger, second.into, third.into);
    await lit(page, third.word);
    await finger("touchEnd");
    await lit(page, null);
    await page.waitForFunction(() => !document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-ghost"), null, { timeout: 5000 });
    await page.waitForFunction(([id, word]) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.closest(".p99-col")?.dataset.word === word, [id, third.word], { timeout: 5000 });
    assert.equal(moves.length, 1, "one move is sent");
    assert.equal(moves[0].to, third.word, "the card goes to the lane it was dropped on");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a ghost of the carried card shows where it will land, the others make room, and it goes home when let go outside", async () => {
  const { ctx, page, errors } = await open(2560, 1440, false);
  try {
    const lanes = await laneSpots(page);
    const id = await firstIn(page, lanes[0].word);
    const look = (word) => inBoard(page, (r, word) => {
      const list = r.querySelector(`.p99-col[data-word="${word}"] .p99-cards`), slot = list.querySelector(":scope > .slot");
      const box = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
      const next = slot && slot.nextElementSibling;
      return { slot: slot && box(slot), shade: slot ? slot.querySelectorAll(".shade").length : 0, first: slot === [...list.children].filter((e) => !e.classList.contains("lifted"))[0], next: next && next.matches(".p99-card:not(.lifted)") ? box(next) : null, slots: r.querySelectorAll(".slot").length };
    }, word);
    const go = async (from, to) => { for (let i = 1; i <= 10; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10); };
    const from = lanes[0].card, there = lanes[2].card;
    const head = await inBoard(page, (r, word) => { const b = r.querySelector(`.p99-col[data-word="${word}"] .p99-col-head`).getBoundingClientRect(); return [b.left + b.width / 2, b.top + 4]; }, lanes[2].word);
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    await go(from, head);
    await lit(page, lanes[2].word);
    await page.waitForTimeout(300);
    const over = await look(lanes[2].word);
    await still(page, "web-ghost-top.png");
    assert.ok(over.slot && over.first, "the ghost stands at the top of the lane");
    assert.equal(over.shade, 1, "it shows the card");
    assert.equal(over.slots, 1);
    assert.ok(over.next.top >= over.slot.bottom, "the card under it makes room");
    await go(head, [there[0], there[1] + 130]);
    await page.waitForTimeout(300);
    assert.equal((await look(lanes[2].word)).first, false, "it follows the pointer down the lane");
    await still(page, "web-ghost-lower.png");
    await go(there, [head[0], 6]);
    await lit(page, null);
    assert.ok((await look(lanes[0].word)).slot, "outside every lane the ghost is back home");
    await page.mouse.up();
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; return !r.querySelector(".p99-ghost") && !r.querySelector(".slot"); }, null, { timeout: 5000 });
    assert.equal(await laneOf(page, id), lanes[0].word);
    assert.equal(await firstIn(page, lanes[0].word), id);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a card dropped on a lane's head or empty space moves to that lane, as in the desktop app", async () => {
  const { ctx, page, errors } = await open(2560, 1440, false);
  try {
    const lanes = await laneSpots(page);
    const id = await firstIn(page, lanes[0].word);
    const from = lanes[0].card;
    const head = await inBoard(page, (r, word) => { const col = r.querySelector(`.p99-col[data-word="${word}"]`); const c = col.getBoundingClientRect(), b = col.querySelector(".p99-col-head").getBoundingClientRect(); return [c.left + Math.min(c.width, b.width) - 20, b.top + b.height / 2]; }, lanes[5].word);
    assert.ok(await inBoard(page, (r, word) => r.querySelector(`.p99-col[data-word="${word}"]`).classList.contains("thin"), lanes[5].word), "the empty last lane is a ribbon, and takes the drop at its head");
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(from[0] + ((head[0] - from[0]) * i) / 10, from[1] + ((head[1] - from[1]) * i) / 10);
    await lit(page, lanes[5].word);
    await page.mouse.up();
    await page.waitForFunction(([id, word]) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.closest(".p99-col")?.dataset.word === word, [id, lanes[5].word], { timeout: 5000 });
    const low = await inBoard(page, (r, word) => { const c = r.querySelector(`.p99-col[data-word="${word}"]`); const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.bottom - 30]; }, lanes[4].word);
    const next = await firstIn(page, lanes[0].word);
    const at = await laneSpots(page);
    await page.mouse.move(at[0].card[0], at[0].card[1]);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(at[0].card[0] + ((low[0] - at[0].card[0]) * i) / 10, at[0].card[1] + ((low[1] - at[0].card[1]) * i) / 10);
    await lit(page, lanes[4].word);
    await page.mouse.up();
    await page.waitForFunction(([id, word]) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.closest(".p99-col")?.dataset.word === word, [next, lanes[4].word], { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone a plain swipe scrolls the lane and picks up no card", async () => {
  const { ctx, page, errors, finger } = await open(390, 844, true);
  try {
    await inBoard(page, (r) => {
      window.__ghosts = 0;
      new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains("p99-ghost")) window.__ghosts++; }).observe(r, { childList: true, subtree: true });
    });
    const [home] = (await laneSpots(page)).filter((l) => l.card);
    const from = home.card, to = [from[0], from[1] - 300];
    await finger("touchStart", from);
    await glide(finger, from, to, 6);
    await finger("touchEnd");
    await page.waitForFunction((word) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-col[data-word="${word}"] .p99-cards`).scrollTop > 0, home.word, { timeout: 5000 });
    const got = await inBoard(page, (r) => ({ ghosts: window.__ghosts, placeholder: r.querySelectorAll(".is-placeholder").length, target: r.querySelectorAll(".is-target").length }));
    assert.deepEqual(got, { ghosts: 0, placeholder: 0, target: 0 }, "the swipe lifted no card");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone a long press lifts the card and lights its lane and its name in the lane strip", async () => {
  const { ctx, page, errors, finger } = await open(390, 844, true);
  try {
    const [home] = (await laneSpots(page)).filter((l) => l.card);
    await finger("touchStart", home.card);
    await lifted(page);
    await glide(finger, home.card, [home.card[0], home.card[1] + 120], 4);
    await lit(page, home.word);
    const strip = await inBoard(page, (r) => Array.from(r.querySelectorAll(".p99-lanes button[data-target]"), (b) => b.dataset.word));
    assert.deepEqual(strip, [home.word], "the lane strip names the target lane");
    await still(page, "web-390x844-mid-drag.png");
    await finger("touchEnd");
    await lit(page, null);
    assert.deepEqual(await inBoard(page, (r) => r.querySelectorAll(".p99-lanes button[data-target]").length), 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone a card dropped on a lane's tab moves to that lane, and the card's ⋯ offers the lane picker as the way without dragging", async () => {
  const { ctx, page, errors, finger } = await open(390, 844, true);
  try {
    const [home] = (await laneSpots(page)).filter((l) => l.card);
    const id = await firstIn(page, home.word);
    const tab = await inBoard(page, () => { const b = document.querySelector("p99-root.app-board").shadowRoot.querySelector('.p99-lanes [data-lane="planned"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await finger("touchStart", home.card);
    await lifted(page);
    await page.waitForFunction(() => window.__tipped);
    await glide(finger, home.card, tab, 2);
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.p99-lanes [data-lane="planned"][data-target]'), null, { timeout: 5000 });
    await finger("touchEnd");
    await page.waitForFunction((id) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.dataset.word === "planned", id, { timeout: 5000 });
    const other = await firstIn(page, home.word);
    await inBoard(page, (r, id) => r.querySelector(`.p99-card[data-id="${id}"] .more`).click(), other);
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-pickbox"), null, { timeout: 5000 });
    await inBoard(page, (r) => r.querySelector('.p99-pickbox [data-value="move"]').click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-pickbox .prow").length === 6, null, { timeout: 5000 });
    await inBoard(page, (r) => r.querySelector('.p99-pickbox [data-value="releasing"]').click());
    await page.waitForFunction((id) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.dataset.word === "releasing", other, { timeout: 5000 });
    const count = await inBoard(page, (r) => r.querySelector('.p99-lanes [data-lane="releasing"] .p99-count').textContent);
    assert.equal(count, "6", "the Releasing tab counts the card that moved in");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("m on a focused card opens the lane picker, and a digit moves the card there", async () => {
  const { ctx, page, errors } = await open(2560, 1440, false);
  try {
    const [home] = await laneSpots(page);
    const id = await firstIn(page, home.word);
    await inBoard(page, (r, id) => r.querySelector(`.p99-card[data-id="${id}"]`).focus(), id);
    await page.keyboard.press("m");
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-pickbox .prow").length === 6, null, { timeout: 5000 });
    await page.keyboard.press("4");
    await page.waitForFunction((id) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-id="${id}"]`)?.closest(".p99-col")?.dataset.word === "validating", id, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the drag's motion is eased, never stepped", () => {
  for (const name of ["board.js", "board-kit.js", "board-frame.js", "p99.css"]) assert.doesNotMatch(readFileSync(join(web, name), "utf8"), /steps\(/, name);
});
