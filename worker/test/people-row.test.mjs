import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch, repo } from "./sheet-stage.mjs";

const SHOTS = join(repo, "tmp", "shots", "web");
const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace", avatar: null };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper", avatar: null };
const ALAN = { name: "Alan Turing", email: "alan@example.com", username: "alan.turing", avatar: null };
const ago = (minutes) => new Date(Date.now() - minutes * 60000 - 5000).toISOString();
const took = (p, via, minutes) => ({ name: p.name, username: p.username, agent: via !== null, via, avatar: null, at: ago(minutes) });
const FIVE = [took(ALAN, null, 3), took(ADA, "claude", 60), took(ADA, null, 240), took(GRACE, "claude-code", 1500), took(ADA, "codex", 2900)];
const TITLES = ["Assess portable projects, timeline takes and shared editing feedback", "Hear the capture card through the mixer while recording, like monitoring", "The password mail: silent drops, lockout when the email does not leave", "A card with many people on it", "A card from a Worker that knows only the last one", "Export the report as CSV from the orders page"];
const PEOPLE = [[took(ADA, "claude", 1), took(ADA, "astra", 660)], [took(ADA, null, 5), took(ADA, "claude", 720)], [took(GRACE, null, 120), took(ADA, "claude", 2900)], FIVE, null, [took(ADA, "claude", 2), took(GRACE, null, 90), took(ADA, "astra·cards", 200)]];
const CARDS = PEOPLE.map((people, i) => {
  const first = people ? people[0] : took(ADA, "claude", 7);
  const { at, avatar, ...by } = first;
  return {
    key: `TSK-${i + 1}`, kind: ["task", "feature", "bug", "task", "task", "feature"][i], project: ["Checkout", "Catalog"][i % 2], mark: null, status: "planned", label: "Planned", lane: i + 1, title: TITLES[i], host: null,
    assignee: [ADA, ADA, GRACE, ALAN, null, GRACE][i]?.username ?? null, order: String((i + 1) / 1000).padEnd(6, "0"), changed_at: at, done_at: null, changed_by: by, ...(people ? { people } : {}),
    handling: i === 5 ? { state: "working", at: ago(1) } : null,
  };
});

function answer(method, path) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: CARDS, projects: ["Checkout", "Catalog"], tints: [null, null], actives: [true, true], cursor: "c1", today: "2026-12-15", mentioned: [], due: [] };
  if (route === "/people") return { people: [ADA, GRACE, ALAN].map((p) => ({ ...p, role: "editor", projects: null })) };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: ["Checkout", "Catalog"].map((name) => ({ name, open: 3, closed: 0 })) };
  if (route.startsWith("/issues/") && method === "GET") {
    const by = (p, via) => ({ name: p.name, username: p.username, agent: via !== null, via, avatar: null });
    return {
      issue: { ...CARDS[5], markable: true, body: "Steps to see it.", assignee: GRACE, created_at: ago(300), updated_at: ago(2), reporter: by(GRACE, null) },
      comments: [["Can we get this as CSV?", by(GRACE, null)], ["The page already has the rows.", by(ADA, "claude")], ["The export is ready to try.", by(ADA, "astra·cards")]].map(([body, author], i) => ({ id: i + 1, parent_id: i === 2 ? 2 : null, body, author, internal: false, created_at: ago(90 - i), mentions: [], reactions: [] })),
      events: [{ kind: "label", detail: { from: "New", to: "Planned" }, agent: true, via: "astra", by: by(ADA, "astra"), actor: ADA.email, at: ago(80) }, { kind: "handling", detail: {}, agent: true, via: "claude", by: by(ADA, "claude"), actor: ADA.email, at: ago(1) }],
      attachments: [],
    };
  }
  return method === "GET" ? {} : { ok: true };
}

let browser;
before(async () => { browser = await launch(); mkdirSync(SHOTS, { recursive: true }); });
after(() => browser && browser.close());

async function open(width, height, { phone = false, look = "light", text = 16, scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: look, hasTouch: phone, isMobile: phone });
  await ctx.addInitScript((look) => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:look", look);
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:ribbon", "off");
    localStorage.setItem("p99:drag-hint", "1");
    localStorage.setItem("p99:notice-asked", "1");
  }, look);
  const page = await ctx.newPage();
  if (text !== 16) await (await ctx.newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: text } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) return req.method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(req.method(), url.pathname + url.search)) });
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/");
  await page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelectorAll(".p99-board.is-open .p99-card").length >= 6, null, { timeout: 30000 });
  if (phone) await inBoard(page, (r) => [...r.querySelectorAll(".lanetabs .chip")].find((x) => /Planned/.test(x.textContent)).click());
  await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot, b = r.querySelector('.tile[data-key="TSK-1"]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && r.querySelector(".p99-board").getAnimations({ subtree: true }).every((a) => a.playState !== "running" || a.effect.getComputedTiming().iterations === Infinity); });
  return { ctx, page, errors };
}

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const rows = (page) => inBoard(page, (r) => Object.fromEntries([...r.querySelectorAll(".tile")].map((e) => {
  const box = (x) => x.getBoundingClientRect();
  const seen = [...e.querySelectorAll(".faces > *")].filter((x) => box(x).width > 0);
  const faces = seen.filter((x) => x.classList.contains("p99-face"));
  const f = box(e.querySelector(".f")), time = box(e.querySelector(".ago")), owner = box(e.querySelector(".f > .who"));
  const u = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  return [e.dataset.key, {
    who: faces.map((x) => x.dataset.user + (x.dataset.agent ? "+" + x.dataset.agent : "")), plus: (seen.find((x) => x.classList.contains("plus")) || {}).textContent || null, time: e.querySelector(".ago").textContent,
    said: e.querySelector(".faces").getAttribute("aria-label"), tips: faces.map((x) => x.dataset.tip || x.title), high: e.offsetHeight,
    size: faces.map((x) => box(x).width / u), step: faces.length > 1 ? (box(faces[1]).left - box(faces[0]).left) / u : null,
    badge: faces.filter((x) => x.dataset.agent).map((x) => { const b = box(x.querySelector(".p99-badge")), a = box(x), m = box(x.querySelector(".p99-badge svg")); return [b.width / u, (b.right - a.right) / u, (b.bottom - a.bottom) / u, m.width / u].map((n) => Math.round(n * 10) / 10); }),
    over: Math.min(time.left - box(seen[seen.length - 1]).right, owner.left - time.right, f.right - owner.right + 0.5),
    top: faces.map((x) => Number(getComputedStyle(x).zIndex)),
  }];
})));
async function run(opened, fn) {
  try {
    await fn(opened);
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.ctx.close();
  }
}

const all = (page) => inBoard(page, (r) => r.querySelectorAll(".tile").length).then(() => rows(page));

test("a phone's card shows everyone who took part, newest first, with the agent's mark on the face, then one time", async () => {
  await run(await open(411, 1100, { phone: true }), async ({ page }) => {
    const got = await all(page);
    assert.deepEqual(Object.values(got).map((x) => [x.who, x.plus, x.time]), [
      [["ada.lovelace+claude", "ada.lovelace+openai"], null, "1m"],
      [["ada.lovelace", "ada.lovelace+claude"], null, "5m"],
      [["grace.hopper", "ada.lovelace+claude"], null, "2h"],
      [["alan.turing", "ada.lovelace+claude", "ada.lovelace", "grace.hopper+claude"], "+1", "3m"],
      [["ada.lovelace+claude"], null, "7m"],
      [["ada.lovelace+claude", "grace.hopper", "ada.lovelace+openai"], null, "2m"],
    ]);
    for (const x of Object.values(got)) {
      assert.ok(x.size.every((n) => Math.abs(n - 28) < 0.1), JSON.stringify(x.size));
      if (x.step !== null) assert.ok(Math.abs(x.step - 27) < 0.1, String(x.step));
      for (const b of x.badge) assert.deepEqual(b, [17, 5, 4, 12]);
      assert.deepEqual(x.top, [4, 3, 2, 1].slice(0, x.top.length), "the leftmost lies on top");
      assert.ok(x.over >= 0, JSON.stringify(x));
    }
    assert.deepEqual(got["TSK-1"].tips, ["Claude for Ada Lovelace, 1m", "Codex for Ada Lovelace, 11h"]);
    assert.equal(got["TSK-4"].said, "Took part: Alan Turing, 3m; Claude for Ada Lovelace, 1h; Ada Lovelace, 4h; Claude for Grace Hopper, 1d; Codex for Ada Lovelace, 2d");
    const colours = await inBoard(page, (r) => [...r.querySelectorAll('[data-key="TSK-1"] .p99-badge')].map((b) => [getComputedStyle(b, "::after").backgroundColor, getComputedStyle(b.querySelector("path")).fill]));
    assert.deepEqual(colours, [["rgb(255, 255, 255)", "rgb(217, 119, 87)"], ["rgb(255, 255, 255)", "rgb(11, 12, 16)"]]);
  });
});

for (const [w, text] of [[411, 21], [360, 16], [360, 21], [320, 16], [320, 21], [320, 32], [1440, 16], [1440, 21], [700, 16]]) {
  test(`${w} at ${text}: the narrower the card, the fewer the faces and the larger the count, and the time and the owner stay clear`, async () => {
    await run(await open(w, 900, { phone: w < 700, text }), async ({ page }) => {
      for (const [key, x] of Object.entries(await all(page))) {
        const n = (PEOPLE[Number(key.slice(4)) - 1] || [1]).length;
        assert.ok(x.who.length >= 1 && x.who.length <= 4, key);
        assert.equal(x.over >= 0, true, `${w} at ${text}: ${key} ${JSON.stringify(x)}`);
        if (x.plus) assert.equal(x.who.length + Number(x.plus), n, key);
        else if (!(w === 320 && text === 32)) assert.equal(x.who.length, n, `${w} at ${text}: ${key}`);
      }
    });
  });
}

test("a card made narrower step by step drops its faces one at a time and counts them", async () => {
  const five = [];
  for (const w of [411, 260, 230, 200]) await run(await open(411, 900, { phone: true }), async ({ page }) => {
    await inBoard(page, (r, w) => r.querySelectorAll(".tile").forEach((e) => { e.style.width = w + "px"; }), w);
    const x = (await all(page))["TSK-4"];
    five.push([x.who.length, x.plus]);
    assert.ok(x.over >= 0, JSON.stringify(x));
  });
  assert.deepEqual(five, [[4, "+1"], [3, "+2"], [2, "+3"], [1, "+4"]]);
});

test("while an agent works on a card its line has its own place, and the faces, the marks and the time stay whole", async () => {
  await run(await open(1440, 900), async ({ page }) => {
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-key="TSK-6"] .say').dataset.said);
    const got = await inBoard(page, (r) => { const e = r.querySelector('[data-key="TSK-6"]'); return { said: e.dataset.said, say: e.querySelector(".say").textContent, faces: e.querySelectorAll(".faces .p99-face").length, clear: Math.max(...[...e.querySelectorAll(".faces .p99-face, .faces .p99-badge, .ago, .f > .who")].map((x) => x.getBoundingClientRect().bottom)) - e.querySelector(".say").getBoundingClientRect().top, faded: [...e.querySelectorAll(".p99-badge, .ago")].map((x) => getComputedStyle(x).opacity) }; });
    assert.equal(got.faces, 3);
    assert.ok(got.clear <= 0, `the line lies under the people: ${got.clear}`);
    assert.ok(got.faded.length > 1 && got.faded.every((x) => x === "1"), "no mark and no time fades");
    assert.equal(got.say, "working on it");
    assert.ok(["in", "on"].includes(got.said));
  });
});

test("the card's page draws the agent on the face as the board does, and no second mark beside the name", async () => {
  await run(await open(1440, 1100, { scale: 2 }), async ({ page }) => {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-6"]').click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelectorAll(".p99-panel.is-open .p99-comment").length === 3);
    await page.waitForFunction(() => document.querySelector("p99-root.app-sheet").shadowRoot.querySelectorAll(".p99-panel.is-open .p99-comment .p99-face .p99-ball, .p99-panel.is-open .p99-comment .p99-disc-i > *").length > 2);
    const got = await page.evaluate(() => { const r = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open"); const of = (s) => [...r.querySelectorAll(s)].map((x) => { const f = x.querySelector(".p99-face"); return f ? [f.dataset.agent, f.getAttribute("aria-label")] : null; }); return { comments: of(".p99-comment"), events: of(".p99-event"), now: of(".p99-field-handling"), beside: r.querySelectorAll(".p99-comment .p99-ai, .p99-event .p99-ai, .p99-field-handling .p99-ai").length, vias: [...r.querySelectorAll(".p99-comment .p99-via")].map((x) => x.textContent), sizes: [...r.querySelectorAll(".p99-comment .p99-disc-i")].map((x) => Math.round(x.getBoundingClientRect().width)) }; });
    assert.deepEqual(got.comments, [["openai", "Codex for ada.lovelace · cards"], ["claude", "Claude for ada.lovelace · claude"], null]);
    const quoted = await page.evaluate(() => { const f = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open .p99-quote .p99-face"); return f && [f.dataset.agent, f.getAttribute("aria-label"), Math.round(f.getBoundingClientRect().width)]; });
    assert.deepEqual(quoted, ["claude", "Claude for ada.lovelace · claude", 20], "a quoted comment shows who wrote it with the agent's mark");
    assert.ok(got.events.some((x) => x && x[1] === "Codex for ada.lovelace"), JSON.stringify(got.events));
    assert.equal(got.now[0][1], "Claude for ada.lovelace · claude");
    assert.equal(got.beside, 0);
    assert.equal(new Set(got.sizes).size, 1, "a face with a mark is as large as one without");
    if (process.env.P99_SHOTS) await page.waitForTimeout(900);
    if (process.env.P99_SHOTS) await page.screenshot({ path: join(SHOTS, "card-page.png") });
  });
});

const markLook = (seats) => seats.map((b) => {
  const g = b.querySelector(".p99-tick"), c = getComputedStyle(g), s = getComputedStyle(b);
  return { mark: g.className.replace("p99-tick ", ""), ink: c.color, ground: c.backgroundColor, ring: c.boxShadow, seat: s.backgroundColor, fade: s.opacity, size: Math.round(g.getBoundingClientRect().width), round: c.borderRadius };
});

test("check, cross and circle look the same in a lane's filter and the card's switch, always in colour, the chosen one on the accent", async () => {
  for (const look of ["light", "dark"]) await run(await open(1440, 1100, { look, scale: 2 }), async ({ page }) => {
    const filter = () => inBoard(page, (r, f) => (0, eval)(f)([...r.querySelectorAll('.p99-col[data-word="validating"] .marks .p99-seat')]), String(markLook));
    const free = await filter();
    assert.deepEqual(free.map((x) => x.mark), ["check", "cross", "none"]);
    await inBoard(page, (r) => r.querySelector('.p99-col[data-word="validating"] .marks [data-f="none"]').click());
    await page.waitForTimeout(400);
    const chosen = await filter();
    assert.notEqual(chosen[2].seat, free[2].seat);
    if (process.env.P99_SHOTS) await page.locator('p99-root.app-board .p99-col[data-word="validating"] .marks').screenshot({ path: join(SHOTS, `marks-filter-${look}.png`) });
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-6"]').click());
    const inCard = (fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-sheet").shadowRoot, arg), [String(fn), arg]);
    await page.waitForFunction(() => document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelectorAll(".p99-panel.is-open .p99-marks .p99-seat").length === 3);
    await page.waitForTimeout(400);
    const card = await inCard((r, f) => (0, eval)(f)([...r.querySelectorAll(".p99-marks .p99-seat")]), String(markLook));
    assert.deepEqual(card, chosen, `${look}: the card's switch is drawn as the filter`);
    assert.equal(new Set(card.map((x) => x.ink)).size, 3, "each in its own colour");
    if (process.env.P99_SHOTS) await page.locator("p99-root.app-sheet .p99-marks").screenshot({ path: join(SHOTS, `marks-card-${look}.png`) });
    await inCard((r) => r.querySelectorAll(".p99-marks .p99-seat").forEach((b) => b.setAttribute("aria-disabled", "true")));
    assert.deepEqual(await inCard((r, f) => (0, eval)(f)([...r.querySelectorAll(".p99-marks .p99-seat")]), String(markLook)), card, "a card that takes no mark yet shows them in colour too");
  });
});

test("on a phone the marks in Filters are in colour before anything is chosen", async () => {
  for (const look of ["light", "dark"]) await run(await open(411, 900, { phone: true, look }), async ({ page }) => {
    await inBoard(page, (r) => r.querySelector(".ntitle .filters").click());
    await page.waitForTimeout(300);
    const got = await inBoard(page, (r) => { const g = r.querySelector('.over .prow[data-value="mark:check"] .p99-tick.check'); return g && { ink: getComputedStyle(g).color, good: getComputedStyle(g).getPropertyValue("--tick-good").trim(), shown: g.getBoundingClientRect().width > 0 }; });
    assert.ok(got && got.shown, "the row shows the check's own mark");
    const [r, g, b] = got.ink.match(/[\d.]+/g).map(Number);
    assert.ok(g > r && g > b, `${look}: green, not grey: ${got.ink}`);
  });
});

if (process.env.P99_SHOTS) test("pictures", async () => {
  for (const [name, w, hgt, phone] of [["phone", 411, 900, true], ["desktop", 1440, 900, false]]) for (const look of ["light", "dark"]) for (const [size, text] of [["0.8", 13], ["1.0", 16], ["1.3", 21]])
    await run(await open(w, hgt, { phone, look, text, scale: phone ? 3.5 : 2 }), ({ page }) => page.screenshot({ path: join(SHOTS, `${name}-${look}-${size}.png`) }));
});
