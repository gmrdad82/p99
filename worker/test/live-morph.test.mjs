import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lookCss, lookDark, lookModule } from "../src/look.js";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const web = join(repo, "worker", "src", "web");
const CLIP = process.env.P99_LIVE_CLIP ? resolve(process.env.P99_LIVE_CLIP) : null;
const DOOR = "https://p99.example.com";
const BASE = "https://99.example.com/_p99/";
const LOOK = readFileSync(join(web, "look.json"), "utf8");
const P99_CSS = lookCss(LOOK) + readFileSync(join(web, "p99.css"), "utf8");
const TOKENS = P99_CSS.slice(0, P99_CSS.indexOf("[hidden]")).split(":host").join(":root");
const DARK = lookDark(LOOK);
const FIRST = TOKENS + readFileSync(join(web, "app-first.css"), "utf8") + `:root[data-look=dark]{${DARK}color-scheme:dark}\n@media (prefers-color-scheme:dark){:root[data-look=auto]{${DARK}color-scheme:dark}}\n`;
const PAGE = `<!doctype html><html lang="en" data-look="auto"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>P99</title>
<script src="/id/web/early.js"></script><link rel="stylesheet" href="/id/web/first.css"><link rel="stylesheet" href="/_p99/app.css"><link rel="stylesheet" href="/id/web/front.css">
<script type="module" src="/id/web/front.js"></script></head><body><main id="app" class="app front" data-screen="wait"></main></body></html>`;
const TYPES = { js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2", json: "application/json" };
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const OPEN = LANES.filter((l) => !l.closes);
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const KINDS = ["bug", "feature", "improvement", "question", "task"];
const PROJECTS = ["Checkout", "Catalog", "Receipts"];
const AT = "2026-12-01T09:00:00.000Z";

function world() {
  const cards = [];
  let v = 1;
  const add = (n, lane) => cards.push({
    key: `TSK-${n}`, kind: KINDS[n % KINDS.length], project: PROJECTS[n % PROJECTS.length], mark: lane.closes ? "check" : null, status: lane.word, label: lane.label,
    lane: lane.closes ? null : n, title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: [ADA, GRACE, null][n % 3]?.username ?? null,
    order: String(n / 1000).padEnd(6, "0"), changed_at: AT, done_at: lane.closes ? new Date().toISOString() : null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null }, v,
  });
  for (let n = 1; n <= 80; n++) add(n, n <= 44 ? LANES[0] : LANES[1 + (n % 5)]);
  return {
    cards, get v() { return v; },
    file(n, lane) { v++; add(n, lane); return cards.at(-1); },
    move(key, lane) { v++; const c = cards.find((x) => x.key === key); Object.assign(c, { status: lane.word, label: lane.label, done_at: lane.closes ? new Date().toISOString() : null, v }); return c; },
    mark(key) { v++; const c = cards.find((x) => x.key === key); Object.assign(c, { mark: "check", v }); return c; },
  };
}

function answer(W, method, path) {
  const url = new URL(path, "https://stub");
  const route = url.pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") {
    const since = Number(String(url.searchParams.get("since") || "c0").slice(1)) || 0;
    const cards = W.cards.filter((c) => c.v > since).map(({ v, ...c }) => c);
    return { board: { lanes: LANES }, cards, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c" + W.v };
  }
  if (route === "/people") return { people: [ADA, GRACE] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 1 })) };
  if (route === "/cards/waiting") return { count: 0, cards: [] };
  if (route === "/issues") return { issues: [], next_cursor: null };
  if (route === "/projects") return { projects: PROJECTS.map((name) => ({ name, open: 3, done: 1 })) };
  if (route === "/labels") return { labels: LANES.map((l, i) => ({ id: i + 1, name: l.label, closes: l.closes })) };
  return method === "GET" ? {} : { ok: true };
}

function file(path) {
  const name = path.replace(/^\/(id\/web|_p99)\//, "");
  if (name === "early.js") return ["js", 'document.documentElement.dataset.look="auto";'];
  if (name === "first.css") return ["css", FIRST];
  if (name === "look.js") return ["js", lookModule(LOOK)];
  if (name === "p99.css") return ["css", P99_CSS];
  const full = join(web, name);
  if (!full.startsWith(web) || !existsSync(full)) return null;
  const ext = name.split(".").pop();
  const body = readFileSync(full);
  return [ext, /^(js|css|svg)$/.test(ext) ? body.toString("utf8").split("__P99_VERSION__").join("draft") : body];
}

async function chromium() {
  const require = createRequire(join(repo, "worker", "package.json"));
  const folder = join(require.resolve("playwright/package.json"), "..");
  const loaded = await import(pathToFileURL(join(folder, "index.mjs")).href);
  return loaded.chromium ?? loaded.default.chromium;
}

let browser;
before(async () => {
  browser = await (await chromium()).launch({
    executablePath: process.env.P99_CHROMIUM || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    env: { ...process.env, TMPDIR: process.env.XDG_RUNTIME_DIR || process.env.TMPDIR },
    args: ["--mute-audio", "--hide-scrollbars", "--font-render-hinting=none"],
  });
});
after(() => browser && browser.close());

async function open(W, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "dark" });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const lines = [];
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => {
    lines.push(ws);
    ws.onMessage((m) => { if (m === "ping") ws.send("pong"); });
  });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(W, req.method(), url.pathname + url.search)) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    if (url.pathname.startsWith("/id/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const got = file(url.pathname);
    if (!got) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[got[0]] || "application/octet-stream", body: got[1] });
  });
  await page.goto(DOOR + "/?mark=none");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-col[data-label] .p99-card").length >= 20;
  }, null, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-live")?.dataset.state === "live", null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
  return { ctx, page, errors, lines };
}

const settle = (page) => page.evaluate(() => Promise.all(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));

function arm(page) {
  return page.evaluate(() => {
    const r = document.querySelector("p99-root.app-board").shadowRoot;
    const board = r.querySelector(".p99-board");
    const W = (window.__watch = { placeholders: [], loading: 0, tops: new Map() });
    for (const l of r.querySelectorAll(".p99-cards")) W.tops.set(l.dataset.word, l.scrollTop);
    W.page = scrollY;
    const BAD = ".p99-loading, .p99-shimmer, .p99-skeleton, .p99-rows-wait, [aria-busy=true]";
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "attributes") {
          if (m.attributeName === "class" && board.classList.contains("is-loading")) W.loading++;
          if (m.attributeName === "aria-busy" && m.target.getAttribute("aria-busy") === "true") W.placeholders.push("aria-busy on " + m.target.className);
          continue;
        }
        for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches(BAD) || n.querySelector(BAD))) W.placeholders.push(n.className || n.localName);
      }
    }).observe(r, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-busy"] });
  });
}

async function burst(page, W, lines) {
  const ws = lines.at(-1);
  const send = (ev) => ws.send(JSON.stringify({ host: "shop.example.com", by: { name: GRACE.name, username: GRACE.username }, at: AT, ...ev }));
  const events = [];
  for (let n = 0; n < 20; n++) events.push(() => { const c = W.file(100 + n, OPEN[n % OPEN.length]); send({ type: "item", key: c.key, title: c.title }); });
  const moved = W.cards.filter((c) => c.status === "new").slice(-15).map((c) => c.key);
  for (const [n, key] of moved.entries()) events.push(() => { const to = OPEN[1 + (n % 4)]; W.move(key, to); send({ type: "label", key, from: "New", to: to.label }); });
  const marked = W.cards.filter((c) => c.status !== "new" && c.status !== "done").slice(0, 15).map((c) => c.key);
  for (const key of marked) events.push(() => { W.mark(key); send({ type: "change", key, mark: "check" }); });
  assert.equal(events.length, 50);
  const order = [];
  for (let i = 0; i < 20; i++) order.push(events[i], events[20 + (i % 15)], events[35 + (i % 15)]);
  const seen = new Set();
  for (const go of order) {
    if (seen.has(go)) continue;
    seen.add(go);
    go();
  }
  return { moved, marked };
}

const counts = (page) => page.evaluate(() => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  return Object.fromEntries(Array.from(r.querySelectorAll(".p99-col[data-word]"), (c) => [c.dataset.word, Number(c.querySelector(".p99-col-head .p99-count").textContent)]));
});

test("a burst of 50 live changes from outside the page updates the board in place: lane counts follow every move, no placeholders, scroll and focus stay", async () => {
  const W = world();
  const { ctx, page, errors, lines } = await open(W, 2560, 1440);
  try {
    await page.evaluate(() => {
      const r = document.querySelector("p99-root.app-board").shadowRoot;
      const list = r.querySelector('.p99-col[data-word="new"] .p99-cards');
      list.scrollTop = Math.min(140, list.scrollHeight - list.clientHeight);
    });
    const focused = await page.evaluate(() => {
      const r = document.querySelector("p99-root.app-board").shadowRoot;
      const row = r.querySelector('.p99-col[data-word="new"] .p99-card[data-key="TSK-3"]') || r.querySelector('.p99-col[data-word="new"] .p99-card');
      row.focus({ preventScroll: true });
      return row.dataset.id;
    });
    await arm(page);
    const { moved } = await burst(page, W, lines);
    const want = Object.fromEntries(LANES.map((l) => [l.word, W.cards.filter((c) => c.status === l.word).length]));
    await page.waitForFunction((want) => Array.from(document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-col[data-word]")).every((c) => Number(c.querySelector(".p99-col-head .p99-count").textContent) === want[c.dataset.word]), want, { timeout: 10000 });
    assert.deepEqual(await counts(page), want, "every lane's count matches the cards it holds");
    const got = await page.evaluate((focused) => {
      const r = document.querySelector("p99-root.app-board").shadowRoot;
      const W = window.__watch;
      const tops = [];
      for (const l of r.querySelectorAll(".p99-cards")) if (W.tops.has(l.dataset.word) && W.tops.get(l.dataset.word) !== l.scrollTop && l.dataset.word !== "new") tops.push([l.dataset.word, W.tops.get(l.dataset.word), l.scrollTop]);
      return { placeholders: W.placeholders, loading: W.loading, tops, page: scrollY - W.page, focus: r.activeElement && r.activeElement.dataset.id, focused };
    }, focused);
    assert.deepEqual(got.placeholders, [], "no placeholder row or busy state is ever drawn");
    assert.equal(got.loading, 0, "the board never goes back to its loading look");
    assert.deepEqual(got.tops, [], "every lane keeps its scroll");
    assert.equal(got.page, 0, "the page keeps its scroll");
    if (!moved.includes(focused.split("/").pop())) assert.equal(got.focus, got.focused, "the focused row keeps the keyboard");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

async function film(page, shots) {
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", (f) => {
    shots.push({ t: f.metadata.timestamp, data: f.data });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  shots.stop = () => cdp.send("Page.stopScreencast");
  await page.waitForTimeout(800);
}

function frames(shots, dir) {
  mkdirSync(dir, { recursive: true });
  const FPS = 30;
  const t0 = shots[0].t, end = shots.at(-1).t + 0.5;
  let at = 0;
  for (let n = 0; t0 + n / FPS <= end; n++) {
    while (at + 1 < shots.length && shots[at + 1].t <= t0 + n / FPS) at++;
    writeFileSync(join(dir, String(n).padStart(6, "0") + ".png"), Buffer.from(shots[at].data, "base64"));
  }
}

const tops = (page, word) => page.evaluate((word) => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  const list = r.querySelector(`.p99-col[data-word="${word}"] .p99-cards`);
  const box = list.getBoundingClientRect();
  return { scroll: list.scrollTop, cards: Array.from(list.querySelectorAll(":scope > .p99-card"), (e) => [e.dataset.key, Math.round(e.getBoundingClientRect().top - box.top)]).filter(([, y]) => y >= 0 && y < box.height - 40) };
}, word);

test("a card filed from outside above a scrolled lane keeps the cards on screen where they were, and one filed at a lane's top eases in", async () => {
  const W = world();
  const { ctx, page, errors, lines } = await open(W, 2560, 1440);
  try {
    await page.evaluate(() => {
      const r = document.querySelector("p99-root.app-board").shadowRoot;
      const list = r.querySelector('.p99-col[data-word="new"] .p99-cards');
      list.scrollTop = Math.round((list.scrollHeight - list.clientHeight) / 2);
    });
    const was = await tops(page, "new");
    assert.ok(was.scroll > 0 && was.cards.length >= 3, JSON.stringify(was));
    const planned = await tops(page, "planned");
    assert.equal(planned.scroll, 0);
    const send = (ev) => lines.at(-1).send(JSON.stringify({ host: "shop.example.com", by: { name: GRACE.name, username: GRACE.username }, at: AT, ...ev }));
    const a = W.file(0.25, OPEN[0]);
    send({ type: "item", key: a.key, title: a.title });
    const b = W.file(0.5, OPEN[1]);
    send({ type: "item", key: b.key, title: b.title });
    await page.waitForFunction((key) => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-key="${key}"]`), b.key, { timeout: 10000 });
    const moving = await page.evaluate((key) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-col[data-word="planned"] .p99-card[data-key="${key}"]`).getAnimations().length, b.key);
    assert.ok(moving > 0, "the card filed at the top of Planned eases in");
    const shifted = await page.evaluate(() => Array.from(document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll('.p99-col[data-word="planned"] .p99-card')).slice(1, 4).every((e) => e.getAnimations().length > 0));
    assert.ok(shifted, "the cards below it slide down");
    await settle(page);
    const now = await tops(page, "new");
    assert.deepEqual(now.cards.map(([k]) => k), was.cards.map(([k]) => k), "the same cards are on screen in New");
    assert.ok(now.cards.every(([, y], i) => Math.abs(y - was.cards[i][1]) <= 1), "the cards on screen in New did not move: " + JSON.stringify([was.cards, now.cards]));
    assert.ok(now.scroll > was.scroll, "New scrolled by the card filed above the view");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
