import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOOR, serveFront } from "./front-stage.mjs";
import { moved } from "./moved.mjs";
import { launch } from "./sheet-stage.mjs";

const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const AT = "2026-12-01T09:00:00.000Z";
const CARDS = Array.from({ length: 36 }, (_, i) => {
  const n = i + 1, lane = LANES[i < 16 ? 0 : 1 + (i % 4)];
  return {
    key: `TSK-${n}`, kind: "task", project: "Checkout", mark: null, status: lane.word, label: lane.label, lane: n, title: `Card ${n} on the sample shop`, host: "shop.example.com",
    assignee: null, order: "a" + String(n).padStart(2, "0"), changed_at: AT, done_at: null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null },
  };
});

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const R = () => document.querySelector("p99-root.app-board").shadowRoot;

const board = readFileSync(new URL("../src/web/board.js", import.meta.url), "utf8");
const [PICK_MS, LIFT_MS] = ["PICK_MS", "LIFT_MS"].map((name) => Number(new RegExp(`^const ${name} = (\\d+);$`, "m").exec(board)[1]));

async function open(width, height, o = {}) {
  const phone = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: true, isMobile: phone });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:drag-hint", "1");
  });
  await ctx.addInitScript(([pick, lift]) => {
    const later = window.setTimeout;
    window.setTimeout = (run, ms, ...more) => later(run, (ms === pick && window.__noPick) || (ms === lift && window.__noLift) ? 60000 : ms, ...more);
  }, [PICK_MS, LIFT_MS]);
  const page = await ctx.newPage();
  const errors = [];
  const calls = [];
  const list = structuredClone(CARDS);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = url.pathname.replace(/^\/_p99\/api/, "");
      const body = req.method() === "GET" ? null : JSON.parse(req.postData() || "null");
      calls.push([req.method(), path, body]);
      const json = (status, v) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(v) });
      if (path === "/me") return json(200, { ...ADA, role: o.role || "owner", manager: !o.role, version: "draft" });
      if (path === "/board") return json(200, { board: { lanes: LANES }, cards: list, projects: ["Checkout"], tints: [null], actives: [true], cursor: "c1" });
      if (path === "/people") return json(200, { people: [ADA] });
      if (path === "/stream-ticket") return json(200, { ticket: "live-ticket" });
      if (path === "/space") return json(200, { space: { slug: "northwind", name: "Northwind" }, projects: [{ name: "Checkout", open: 30, closed: 0 }] });
      if (path === "/move") {
        if (o.refuse) return json(403, { error: "viewers can't move cards" });
        if (body.keys) {
          const cards = body.keys.map((key, i) => ({ key, order: "0" + String(i).padStart(2, "0") }));
          moved(list, LANES, body, Object.fromEntries(cards.map((c) => [c.key, c.order])));
          return json(200, { lane: body.lane, cards });
        }
        const at = (k) => list.find((c) => c.key === k).order;
        const order = body.before ? at(body.before).slice(0, -1) + String.fromCharCode(at(body.before).slice(-1).charCodeAt(0) - 1) + "z" : body.after ? at(body.after) + "m" : "a00";
        moved(list, LANES, body, { [body.key]: order });
        return json(200, { card: { key: body.key, order } });
      }
      return json(200, req.method() === "GET" ? {} : { ok: true });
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
  const cdp = await ctx.newCDPSession(page);
  const finger = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  const moves = () => calls.filter((c) => c[1] === "/move");
  const reads = () => calls.filter((c) => c[0] === "GET" && c[1] === "/board").length;
  return { ctx, page, errors, finger, moves, reads };
}

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg], { timeout: 10000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const spot = (page, key, dx) => inBoard(page, (r, [key, dx]) => { const b = r.querySelector(`.p99-card[data-key="${key}"]`).getBoundingClientRect(); return [dx == null ? b.left + b.width / 2 : b.left + dx, b.top + b.height / 2]; }, [key, dx]);
const inView = (page) => inBoard(page, (r) => { const L = r.querySelector(".lanes").getBoundingClientRect(); return [...r.querySelectorAll(".p99-col")].find((c) => Math.abs(c.getBoundingClientRect().left - L.left) < 2)?.dataset.word || null; });
const keysIn = (page, word) => inBoard(page, (r, word) => [...r.querySelectorAll(`.p99-col[data-word="${word}"] .p99-card`)].map((c) => c.dataset.key), word);

async function glide(finger, from, to, steps = 8, gap = 0) {
  for (let i = 1; i <= steps; i++) {
    await finger("touchMove", [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
    if (gap) await wait(gap);
  }
}

test("on a phone a swipe slides to the next lane under the finger, the lane tabs follow, and a swipe from the very edge is left to the browser", async () => {
  const { ctx, page, errors, finger, moves } = await open(390, 844);
  try {
    assert.equal(await inView(page), "new");
    await page.evaluate(() => { window.__noLift = true; });
    const y = 420;
    await finger("touchStart", [300, y]);
    await glide(finger, [300, y], [180, y + 4], 6, 16);
    const mid = await inBoard(page, (r) => r.querySelector(".lanes").scrollLeft);
    assert.ok(mid > 60, `the lane follows the finger: ${mid}`);
    await glide(finger, [180, y + 4], [90, y + 6], 3, 16);
    await finger("touchEnd");
    await until(page, (r) => { const L = r.querySelector(".lanes"); return L.scrollLeft === L.clientWidth; });
    assert.equal(await inView(page), "planned");
    await until(page, (r) => r.querySelector('.lanetabs [data-lane="planned"]').getAttribute("aria-pressed") === "true" && /lane=plan(&|$)/.test(location.search));
    const ink = await inBoard(page, (r) => { const a = r.querySelector(".lanetabs .ink").getBoundingClientRect(), b = r.querySelector('.lanetabs [data-lane="planned"]').getBoundingClientRect(); return Math.abs(a.left - b.left) + Math.abs(a.width - b.width); });
    assert.ok(ink < 2, `the tab highlight sits on Planned: ${ink}`);
    await finger("touchStart", [6, y]);
    await glide(finger, [6, y], [200, y + 4], 8, 16);
    await finger("touchEnd");
    await wait(400);
    assert.equal(await inView(page), "planned", "a swipe from the edge does not move the lanes");
    await finger("touchStart", [90, y]);
    await glide(finger, [90, y], [330, y + 4], 8, 16);
    await finger("touchEnd");
    await until(page, (r) => r.querySelector(".lanes").scrollLeft === 0);
    assert.deepEqual(moves(), [], "a swipe moves no card");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone a long press lifts a card, a drag reorders it in its lane with one move call and no board read", async () => {
  const { ctx, page, errors, finger, moves, reads } = await open(390, 844);
  try {
    const before = await keysIn(page, "new");
    const was = reads();
    const from = await spot(page, before[0], 60);
    const to = await spot(page, before[2], 60);
    await page.evaluate(() => { window.__noPick = true; });
    await finger("touchStart", from);
    await until(page, (r) => !!r.querySelector(".p99-ghost"));
    await glide(finger, from, [to[0], to[1] + 10], 10, 16);
    await until(page, (r) => !!r.querySelector(".slot"));
    await finger("touchEnd");
    await wait(900);
    assert.equal(moves().length, 1);
    const sent = moves()[0][2];
    assert.deepEqual({ ...sent, before: undefined }, { key: before[0], from: "New", to: "new", before: undefined });
    assert.ok(before.indexOf(sent.before) > 1, `the card goes further down the lane: ${sent.before}`);
    const now = await keysIn(page, "new");
    assert.equal(now[now.indexOf(before[0]) + 1], sent.before, "the card stays where it was dropped");
    assert.equal(reads(), was, "the move reads no board");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone a lifted card held at the right edge slides to the next lane after a dwell and drops there", async () => {
  const { ctx, page, errors, finger, moves } = await open(390, 844);
  try {
    const [key] = await keysIn(page, "new");
    const from = await spot(page, key, 60);
    await page.evaluate(() => { window.__noPick = true; });
    await finger("touchStart", from);
    await until(page, (r) => !!r.querySelector(".p99-ghost"));
    await glide(finger, from, [384, from[1] + 30], 8, 16);
    await until(page, (r) => r.querySelector(".board").dataset.edge === "right");
    await until(page, (r) => { const L = r.querySelector(".lanes"); return Math.abs(L.scrollLeft - L.clientWidth) < 2; });
    await glide(finger, [384, from[1] + 30], [200, from[1] + 30], 4, 16);
    await until(page, (r) => r.querySelector(".p99-col.is-target")?.dataset.word === "planned");
    await finger("touchEnd");
    await until(page, (r, key) => r.querySelector(`.p99-card[data-key="${key}"]`)?.closest(".p99-col")?.dataset.word === "planned", key);
    assert.equal(moves().length, 1);
    assert.equal(moves()[0][2].to, "planned");
    assert.equal(await inView(page), "planned");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a touch hold picks cards, a tap adds more, and dragging one carries them all as a stack that drops in picked order with one bulk call", async () => {
  const { ctx, page, errors, finger, moves } = await open(820, 1180);
  try {
    const keys = await keysIn(page, "new");
    const a = await spot(page, keys[2], 60);
    await finger("touchStart", a);
    await until(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`).hasAttribute("data-picked"), keys[2]);
    await finger("touchEnd");
    assert.equal(await inBoard(page, () => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-ghost")), false, "the hold picks instead of carrying");
    const b = await spot(page, keys[0], 60);
    await finger("touchStart", b);
    await finger("touchEnd");
    await until(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`).hasAttribute("data-picked"), keys[0]);
    await until(page, (r) => !r.querySelector(".pickbar").hidden && /2/.test(r.querySelector(".pickbar").textContent));
    const into = await inBoard(page, (r) => { const b = r.querySelector('.p99-col[data-word="planned"] .p99-cards').getBoundingClientRect(); return [b.left + b.width / 2, b.top + 60]; });
    const c = await spot(page, keys[2], 60);
    await page.evaluate(() => { window.__noPick = true; });
    await finger("touchStart", c);
    await until(page, (r) => !!r.querySelector(".p99-ghost.stack"));
    assert.equal(await inBoard(page, (r) => r.querySelector(".p99-ghost .count").textContent), "2");
    await glide(finger, c, into, 10, 16);
    await until(page, (r) => r.querySelector(".p99-col.is-target")?.dataset.word === "planned");
    await finger("touchEnd");
    await until(page, (r, ks) => { const got = [...r.querySelectorAll('.p99-col[data-word="planned"] .p99-card')].map((e) => e.dataset.key); return got[0] === ks[0] && got[1] === ks[1]; }, [keys[2], keys[0]]);
    assert.equal(moves().length, 1);
    assert.deepEqual(moves()[0][2], { keys: [keys[2], keys[0]], lane: "planned" });
    assert.equal(await inBoard(page, (r) => r.querySelectorAll("[data-picked]").length), 0, "the drop clears the selection");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("with a mouse, Ctrl-click picks several cards and dragging one moves them all; a single drag reorders", async () => {
  const { ctx, page, errors, moves } = await open(1400, 1080);
  try {
    const keys = await keysIn(page, "new");
    await page.keyboard.down("Control");
    for (const k of [keys[1], keys[4]]) { const p = await spot(page, k, 60); await page.mouse.click(p[0], p[1]); }
    await page.keyboard.up("Control");
    await until(page, (r) => r.querySelectorAll("[data-picked]").length === 2);
    const from = await spot(page, keys[4], 60);
    const into = await inBoard(page, (r) => { const b = r.querySelector('.p99-col[data-word="in-progress"] .p99-cards').getBoundingClientRect(); return [b.left + b.width / 2, b.top + 40]; });
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + ((into[0] - from[0]) * i) / 12, from[1] + ((into[1] - from[1]) * i) / 12);
    await until(page, (r) => !!r.querySelector(".p99-ghost.stack") && r.querySelector(".p99-col.is-target")?.dataset.word === "in-progress");
    await page.mouse.up();
    await until(page, (r, ks) => { const got = [...r.querySelectorAll('.p99-col[data-word="in-progress"] .p99-card')].map((e) => e.dataset.key); return got[0] === ks[0] && got[1] === ks[1]; }, [keys[1], keys[4]]);
    assert.deepEqual(moves()[0][2], { keys: [keys[1], keys[4]], lane: "in-progress" });
    const left = await keysIn(page, "new");
    const p = await spot(page, left[0], 60), q = await spot(page, left[2], 60);
    await page.mouse.move(p[0], p[1]);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(p[0], p[1] + ((q[1] + 10 - p[1]) * i) / 8);
    await page.mouse.up();
    await until(page, (r, key) => [...r.querySelectorAll('.p99-col[data-word="new"] .p99-card')].map((c) => c.dataset.key).indexOf(key) > 0, left[0]);
    const sent = moves()[1][2];
    assert.equal(sent.key, left[0]);
    assert.ok(left.indexOf(sent.before) > 1, `the card goes further down: ${sent.before}`);
    const now = await keysIn(page, "new");
    assert.equal(now[now.indexOf(left[0]) + 1], sent.before, "the card stays where it was dropped");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a refused move puts the card back and says so", async () => {
  const { ctx, page, errors, finger } = await open(390, 844, { refuse: true });
  try {
    const before = await keysIn(page, "new");
    const tab = await inBoard(page, (r) => { const b = r.querySelector('.lanetabs [data-lane="validating"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const from = await spot(page, before[0], 60);
    await finger("touchStart", from);
    await until(page, (r) => !!r.querySelector(".p99-ghost"));
    await glide(finger, from, tab, 8, 16);
    await until(page, (r) => !!r.querySelector('.lanetabs [data-lane="validating"][data-target]'));
    await finger("touchEnd");
    await until(page, (r) => [...r.querySelectorAll(".toast.bad")].some((t) => /back where it was/.test(t.textContent)));
    assert.deepEqual(await keysIn(page, "new"), before, "the card is back in its place");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a viewer swipes lanes but a long press lifts nothing and opens nothing", async () => {
  const { ctx, page, errors, finger, moves } = await open(390, 844, { role: "viewer" });
  try {
    const [key] = await keysIn(page, "new");
    const from = await spot(page, key, 60);
    await finger("touchStart", from);
    await wait(900);
    await finger("touchEnd");
    assert.equal(await inBoard(page, (r) => !!r.querySelector(".p99-ghost") || r.querySelectorAll("[data-picked]").length > 0), false);
    await wait(300);
    assert.equal(await page.evaluate(() => location.pathname), "/", "the click a long press leaves behind opens no card");
    await finger("touchStart", [300, 420]);
    await glide(finger, [300, 420], [30, 424], 10, 16);
    await finger("touchEnd");
    await until(page, (r) => { const L = r.querySelector(".lanes"); return L.scrollLeft === L.clientWidth; });
    assert.deepEqual(moves(), []);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
