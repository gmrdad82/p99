import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";

const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const PROJECTS = ["Checkout"];
const LANE_OF = { 1: 3, 2: 0, 3: 0, 4: 5, 5: 1, 6: 2 };

const CARDS = Object.entries(LANE_OF).map(([n, at]) => {
  const lane = LANES[at];
  return {
    key: `TSK-${n}`, kind: "task", project: "Checkout", mark: null, status: lane.word, label: lane.label, lane: Number(n), title: `Card ${n} on the sample shop`,
    host: "shop.example.com", assignee: null, order: String(n / 1000).padEnd(6, "0"), changed_at: `2026-12-01T0${n}:00:00.000Z`, done_at: null,
    changed_by: { name: GRACE.name, username: GRACE.username, agent: false, via: null },
  };
});

function answer(method, path) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: CARDS, projects: PROJECTS, tints: [null], actives: [true], cursor: "c1", mentioned: ["TSK-2", "TSK-3"], pins: { "TSK-5": "2026-12-01T10:00:00.000Z", "TSK-4": "2026-12-01T08:00:00.000Z" } };
  if (route === "/people") return { people: [ADA, GRACE] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 1 })) };
  if (route === "/cards/waiting") return { count: 0, cards: [] };
  if (route === "/projects") return { projects: PROJECTS.map((name) => ({ name, open: 3, done: 1 })) };
  if (route === "/labels") return { labels: LANES.map((l, i) => ({ id: i + 1, name: l.label, closes: l.closes })) };
  return method === "GET" ? {} : { ok: true };
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(width, height, phone) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:drag-hint", "1");
  });
  const page = await ctx.newPage();
  const errors = [];
  const sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (req.method() !== "GET" && !url.pathname.endsWith("/stream-ticket")) sent.push(req.method() + " " + url.pathname.replace(/^\/_p99\/api/, ""));
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(req.method(), url.pathname + url.search)) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/?mark=none");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-card").length >= 3;
  }, null, { timeout: 30000 });
  await inBoard(page, (r) => r.querySelector('[data-go="waiting"]').click());
  await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll('.page[data-view="waiting"] .line').length >= 4, null, { timeout: 10000 });
  await settle(page);
  const touch = phone ? await ctx.newCDPSession(page) : null;
  const finger = (type, at) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  return { ctx, page, errors, sent, finger };
}

const settle = (page) => page.evaluate(() => Promise.all(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const order = (page) => inBoard(page, (r) => Array.from(r.querySelectorAll('.page[data-view="waiting"] .line'), (e) => e.dataset.key + (e.hasAttribute("data-pinned") ? "*" : "")));
const rowAt = (page, key, x) => inBoard(page, (r, [key, x]) => { const b = r.querySelector(`.page[data-view="waiting"] .line[data-key="${key}"]`).getBoundingClientRect(); return [b.left + (x < 0 ? b.width + x : x), b.top + 18]; }, [key, x]);
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg], { timeout: 5000 });

async function sentAre(sent, want) {
  for (const end = Date.now() + 5000; sent.length < want.length && Date.now() < end; ) await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(sent, want);
}

async function swipe(finger, from, dx, dy = 0, steps = 8) {
  await finger("touchStart", from);
  for (let i = 1; i <= steps; i++) await finger("touchMove", [from[0] + (dx * i) / steps, from[1] + (dy * i) / steps]);
  await finger("touchEnd");
}

test("Waiting shows pinned cards first, oldest pin first, each with a pin mark, then the rest newest first", async () => {
  const { ctx, page, errors } = await open(390, 844, true);
  try {
    assert.deepEqual(await order(page), ["TSK-4*", "TSK-5*", "TSK-3", "TSK-2", "TSK-1"]);
    assert.equal(await inBoard(page, (r) => r.querySelectorAll(".line[data-pinned] .pinmark").length), 2);
    assert.equal(await inBoard(page, (r) => r.querySelector('[data-go="waiting"] .badge')?.textContent), "5", "the badge counts pinned cards");
    assert.equal(await inBoard(page, (r) => getComputedStyle(r.querySelector(".line .pinbtn")).display), "none", "a touch screen swipes instead of showing the pin button");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a swipe right on a mention reveals the blue Seen block, takes the card off, and Undo brings it back", async () => {
  const { ctx, page, errors, sent, finger } = await open(390, 844, true);
  try {
    const from = await rowAt(page, "TSK-2", 60);
    await finger("touchStart", from);
    for (let i = 1; i <= 4; i++) await finger("touchMove", [from[0] + 15 * i, from[1]]);
    const block = await inBoard(page, (r) => { const b = r.querySelector(".swipeact.seen"); const s = getComputedStyle(b); return { left: b.getBoundingClientRect().left, radius: s.borderTopLeftRadius, colour: s.backgroundColor, ink: s.color, icon: !!b.querySelector("svg.i"), text: b.textContent }; });
    assert.equal(block.radius, "0px");
    assert.equal(block.ink, "rgb(17, 17, 17)");
    assert.equal(block.colour, "rgb(47, 115, 184)");
    assert.ok(block.icon && block.text === "");
    for (let i = 5; i <= 10; i++) await finger("touchMove", [from[0] + 15 * i, from[1]]);
    await finger("touchEnd");
    await until(page, (r) => !r.querySelector('.line[data-key="TSK-2"]'));
    await sentAre(sent, ["POST /cards/TSK-2/dismiss"]);
    await until(page, (r) => !!r.querySelector(".toast.undo"));
    assert.match(await inBoard(page, (r) => r.querySelector(".toast.undo span").textContent), /^Seen · TSK-2$/);
    await inBoard(page, (r) => r.querySelector(".toast.undo button").click());
    await until(page, (r) => !!r.querySelector('.line[data-key="TSK-2"]'));
    await sentAre(sent, ["POST /cards/TSK-2/dismiss", "DELETE /cards/TSK-2/dismiss"]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a short swipe springs back, and a vertical drag and a start at the left edge do nothing", async () => {
  const { ctx, page, errors, sent, finger } = await open(390, 844, true);
  try {
    await swipe(finger, await rowAt(page, "TSK-3", -60), -40);
    await settle(page);
    await until(page, (r) => !r.querySelector(".swipeact") && !r.querySelector(".line.swiping"));
    assert.equal(await inBoard(page, (r) => r.querySelector('.line[data-key="TSK-3"] .t').style.transform), "");
    await swipe(finger, await rowAt(page, "TSK-3", 120), 30, 160);
    await swipe(finger, await rowAt(page, "TSK-3", 8), 220);
    await settle(page);
    assert.equal(await inBoard(page, (r) => r.querySelectorAll(".swipeact").length), 0);
    assert.deepEqual(sent, []);
    assert.deepEqual(await order(page), ["TSK-4*", "TSK-5*", "TSK-3", "TSK-2", "TSK-1"]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a swipe left reveals the violet Pin block and pins the card under the older pins; on a pinned card it unpins", async () => {
  const { ctx, page, errors, sent, finger } = await open(390, 844, true);
  try {
    const from = await rowAt(page, "TSK-3", -40);
    await finger("touchStart", from);
    for (let i = 1; i <= 4; i++) await finger("touchMove", [from[0] - 15 * i, from[1]]);
    const block = await inBoard(page, (r) => { const b = r.querySelector(".swipeact.pin"); const row = b.parentElement.getBoundingClientRect(); return { right: Math.round(row.right - b.getBoundingClientRect().right), colour: getComputedStyle(b).backgroundColor }; });
    assert.equal(block.right, 0, "the block sits at the row's right end");
    assert.equal(block.colour, "rgb(75, 68, 214)");
    for (let i = 5; i <= 12; i++) await finger("touchMove", [from[0] - 15 * i, from[1]]);
    await finger("touchEnd");
    await until(page, (r) => r.querySelector('.line[data-key="TSK-3"]')?.hasAttribute("data-pinned"));
    await sentAre(sent, ["PUT /cards/TSK-3/pin"]);
    assert.deepEqual(await order(page), ["TSK-4*", "TSK-5*", "TSK-3*", "TSK-2", "TSK-1"]);
    await swipe(finger, await rowAt(page, "TSK-4", -40), -220);
    await until(page, (r) => !r.querySelector('.line[data-key="TSK-4"]'));
    await sentAre(sent, ["PUT /cards/TSK-3/pin", "DELETE /cards/TSK-4/pin"]);
    assert.deepEqual(await order(page), ["TSK-5*", "TSK-3*", "TSK-2", "TSK-1"], "a done card with nothing else waiting leaves once unpinned");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("with a mouse each waiting row has a Pin or Unpin button that pins and unpins", async () => {
  const { ctx, page, errors, sent } = await open(1440, 900, false);
  try {
    assert.equal(await inBoard(page, (r) => r.querySelector('.line[data-key="TSK-5"] .pinbtn').textContent), "Unpin");
    await inBoard(page, (r) => r.querySelector('.line[data-key="TSK-2"] .pinbtn').click());
    await until(page, (r) => r.querySelector('.line[data-key="TSK-2"]')?.hasAttribute("data-pinned"));
    await inBoard(page, (r) => r.querySelector('.line[data-key="TSK-5"] .pinbtn').click());
    await until(page, (r) => !r.querySelector('.line[data-key="TSK-5"]')?.hasAttribute("data-pinned"));
    await sentAre(sent, ["PUT /cards/TSK-2/pin", "DELETE /cards/TSK-5/pin"]);
    assert.deepEqual(await order(page), ["TSK-4*", "TSK-2*", "TSK-3", "TSK-1"], "an unpinned card that waits on nothing else leaves");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Seen works on every waiting row: a swipe right on a card waiting on a check takes it off on release", async () => {
  const { ctx, page, errors, sent, finger } = await open(390, 844, true);
  try {
    await swipe(finger, await rowAt(page, "TSK-1", 60), 220);
    await until(page, (r) => !r.querySelector('.line[data-key="TSK-1"]'));
    await sentAre(sent, ["POST /cards/TSK-1/dismiss"]);
    assert.deepEqual(await order(page), ["TSK-4*", "TSK-5*", "TSK-3", "TSK-2"]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("with a mouse every unpinned waiting row has a Dismiss button, and it takes the card off", async () => {
  const { ctx, page, errors, sent } = await open(1440, 900, false);
  try {
    assert.equal(await inBoard(page, (r) => r.querySelectorAll('.page[data-view="waiting"] .line .dismiss').length), 3);
    assert.equal(await inBoard(page, (r) => r.querySelectorAll('.page[data-view="waiting"] .line[data-pinned] .dismiss').length), 0);
    await inBoard(page, (r) => r.querySelector('.line[data-key="TSK-1"] .dismiss').click());
    await until(page, (r) => !r.querySelector('.line[data-key="TSK-1"]'));
    await sentAre(sent, ["POST /cards/TSK-1/dismiss"]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
