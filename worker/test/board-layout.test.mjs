import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { film, filmed, filmedAtLeast, still } from "./frames.mjs";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";
import { readFileSync } from "node:fs";

const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const LONG = "Returns, refunds and the whole warehouse exchange desk";
const PROJECTS = ["Checkout", "Catalog", LONG];
const AT = "2026-12-01T09:00:00.000Z";
const CARDS = Array.from({ length: 30 }, (_, i) => {
  const n = i + 1, lane = LANES[i % 5];
  return {
    key: `TSK-${n}`, kind: ["bug", "feature", "task"][n % 3], project: PROJECTS[n % 3], mark: null, status: lane.word, label: lane.label, lane: n,
    title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: [ADA, GRACE, null][n % 3]?.username ?? null,
    order: String(n / 1000).padEnd(6, "0"), changed_at: AT, done_at: null, changed_by: { name: GRACE.name, username: GRACE.username, agent: n % 4 === 0, via: n % 4 === 0 ? "claude-code" : null },
  };
});

const TEAM = [
  { id: 1, name: ADA.name, email: ADA.email, username: ADA.username, avatar: null, role: "owner", self: true, pending: false, resend: true },
  { id: 2, name: GRACE.name, email: GRACE.email, username: GRACE.username, avatar: null, role: "editor", self: false, pending: false, resend: true },
  { id: 3, name: "Alan Turing", email: "alan@example.com", username: "alan.turing", avatar: null, role: "viewer", self: false, pending: true, resend: true },
];

function answer(method, path, o = {}) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (o.calls && method !== "GET" && method !== "OPTIONS" && route.startsWith("/codes")) o.calls.push([method, route, o.sent && o.sent()]);
  if (route === "/me") return { ...ADA, role: o.role || "owner", manager: (o.role || "owner") === "owner", version: "draft", ...(o.held ? { roles: o.held } : {}) };
  if (route === "/codes" && method === "GET") return { codes: TEAM, projects: PROJECTS, space: true };
  if (route === "/codes" && method === "POST") return { code: { id: 9, name: "Edsger Dijkstra", email: "edsger@example.com", role: "viewer" }, mail: "sent" };
  if (/^\/codes\/\d+\/(resend|relink)$/.test(route)) return { code: TEAM[2], mail: "sent" };
  if (/^\/codes\/\d+/.test(route)) return { ok: true };
  if (route === "/board" && o.board) return o.board;
  if (route === "/board") return { board: { lanes: LANES }, cards: CARDS, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
  if (route === "/people") return { people: [{ ...ADA, role: "owner", avatar: null, projects: null }, { ...GRACE, role: "editor", avatar: null, projects: null, ...(o.held ? { roles: o.held } : {}) }] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name) => ({ name, open: 9, closed: 1 })) };
  if (route === "/issues/TSK-3") return { issue: { ...CARDS[2], body: "", reporter: { ...ADA, agent: false, via: null } }, comments: [], attachments: [], events: [
    { actor: GRACE.email, actor_name: GRACE.name, agent: false, via: null, by: { name: GRACE.name, username: GRACE.username, agent: false, via: null, avatar: null }, kind: "title", detail: { from: "Card 3", to: CARDS[2].title }, at: AT },
    { actor: ADA.email, actor_name: ADA.name, agent: false, via: null, by: null, kind: "label", detail: { from: "New", to: "Planned" }, at: "2026-12-01T10:00:00.000Z" },
  ] };
  if (route === "/issues/TSK-6" || route === "/issues/TSK-7") {
    const card = CARDS.find((c) => c.key === route.split("/")[2]);
    const asked = route.endsWith("TSK-6");
    return {
      issue: { ...card, markable: true, body: "Steps to see it." },
      comments: [{ id: 1, parent_id: null, body: "Can we get this as CSV?", author: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, internal: false, created_at: AT, mentions: [], reactions: [] }],
      events: [{ kind: "comment", detail: {}, by: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, at: AT }, { kind: asked ? "ask" : "handling", detail: {}, agent: true, via: "claude-code", by: { name: ADA.name, username: ADA.username, agent: true, via: "claude-code" }, at: asked ? "2026-12-01T10:00:00.000Z" : new Date(Date.now() - 60000).toISOString() }],
    };
  }
  if (o.reactions && method === "GET" && route === "/issues/TSK-1") return { issue: { ...CARDS[0], markable: true, body: "" }, comments: [{ id: 1, parent_id: null, body: "Seen it too.", author: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, internal: false, created_at: AT, mentions: [], reactions: o.reactions }], events: [] };
  if (route.startsWith("/issues/")) {
    const card = CARDS.find((c) => c.key === route.split("/")[2]) || CARDS[0];
    return {
      issue: { ...card, markable: true, due: "2026-12-20", body: "Steps to see it." },
      comments: [{ id: 1, parent_id: null, body: "Seen it too.", author: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, internal: false, created_at: AT, mentions: [], reactions: [] }],
      events: [{ kind: "assignee", detail: { to: GRACE.username }, by: { name: ADA.name, username: ADA.username, agent: false, via: null }, at: AT }, { kind: "due", detail: { to: "2026-12-20" }, by: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, at: "2026-12-01T10:00:00.000Z" }],
    };
  }
  return method === "GET" ? {} : { ok: true };
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(width, height, phone = false, o = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: o.scale || 1, colorScheme: o.look || "light", hasTouch: phone, isMobile: phone });
  if (o.look) await ctx.addInitScript((look) => localStorage.setItem("p99:look", look), o.look);
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:ribbon", "off");
  });
  if (o.folds) await ctx.addInitScript(() => localStorage.setItem("p99:forgotten", "open"));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { (o.lines ||= []).push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  const flying = new Set();
  page.on("request", (q) => { if (q.url().startsWith(BASE)) flying.add(q); });
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (q) => flying.delete(q));
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      o.sent = () => { try { return JSON.parse(req.postData() || "null"); } catch (e) { return null; } };
      if (o.hold && req.method() !== "GET") await o.hold;
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(req.method(), url.pathname + url.search, o)) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/prefs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prefs: o.prefs || {} }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-card").length >= 5;
  }, null, { timeout: 30000 });
  if (o.hold) await still(page);
  else {
    await page.waitForFunction(() => { const live = document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-live"); return !live || live.dataset.state === "live"; }, null, { timeout: 10000 });
    do await still(page); while (flying.size);
  }
  return { ctx, page, errors };
}

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };

describe("board-layout", { concurrency: 4 }, () => {
test("wide: the rail holds All projects whole, and a long project name ends in an ellipsis while its count stays", async () => {
  const { ctx, page, errors } = await open(1440, 900);
  try {
    const got = await inBoard(page, (r, long) => {
      const b = (e) => { const x = e.getBoundingClientRect(); return { x: x.left, y: x.top, r: x.right, b: x.bottom, w: x.width }; };
      const rail = r.querySelector(".rail");
      const all = r.querySelector('.rail .rrow[data-project=""]');
      const row = r.querySelector(`.rail .rrow[data-name$="${long}"]`);
      const name = row.querySelector(".el"), count = row.querySelector(".pill");
      return { rail: b(rail), all: b(all), allName: all.querySelector(".el").scrollWidth <= all.querySelector(".el").clientWidth, row: b(row), clipped: name.scrollWidth > name.clientWidth, ellipsis: getComputedStyle(name).textOverflow, count: count && b(count), countText: count && count.textContent };
    }, LONG);
    assert.equal(Math.round(got.rail.w), 234, "the rail is 234 px");
    assert.ok(got.all.x >= got.rail.x && got.all.r <= got.rail.r, "All projects sits inside the rail, its highlight whole");
    assert.ok(got.allName, "All projects shows its whole name");
    assert.ok(got.clipped && got.ellipsis === "ellipsis", "the long name is cut with an ellipsis");
    assert.ok(got.count && got.count.r <= got.row.r && got.count.x >= got.row.x && got.countText === "10", `its count stays in its row: ${JSON.stringify(got.count)} ${got.countText}`);
    const lanes = await inBoard(page, (r) => r.querySelectorAll(".p99-col").length);
    assert.equal(lanes, 6, "six lanes side by side");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a wide board with its projects listed the totals, the people and Filters stand above the lanes, the project stands in the bar, and the bar holds where you are, the live link, the search and New card", async () => {
  const { ctx, page, errors } = await open(1920, 1080);
  try {
    const got = await inBoard(page, (r) => {
      const b = (sel) => { const x = r.querySelector(sel).getBoundingClientRect(); return { x: x.left, r: x.right, y: x.top, b: x.bottom }; };
      return { top: b(".top"), head: b(".bhead"), lanes: b(".lanes"), live: b(".top .livebox"), find: b(".top .searchwrap"), add: b(".top .p99-board-new"), crumbs: r.querySelector(".top .crumbs").textContent, name: r.querySelector(".bhead h1").textContent, picks: r.querySelectorAll(".bhead .pick").length, faces: [...r.querySelectorAll(".hface")].map((e) => [e.dataset.user, e.getAttribute("aria-label")]), filters: r.querySelector(".bhead .filters").getAttribute("aria-label") };
    });
    assert.ok(got.top.b <= got.head.y + 1 && got.head.b <= got.lanes.y + 1, JSON.stringify(got));
    assert.ok(got.live.r <= got.find.x && got.find.r <= got.add.x && got.add.r <= got.top.r);
    assert.match(got.crumbs, /^NO?Northwind$/, "one space is its logo and its name");
    assert.equal(got.name, "1 space · 30 open · 10 bugs");
    assert.equal(got.picks, 0, "no second list of projects beside the one on the left");
    assert.deepEqual(got.faces, [["ada.lovelace", "@ada.lovelace · 10 open"], ["grace.hopper", "@grace.hopper · 10 open"]]);
    assert.equal(got.filters, "Filters");
    const users = () => inBoard(page, (r) => [...new Set([...r.querySelectorAll(".p99-card .f > .who")].map((e) => e.dataset.user || ""))]);
    await inBoard(page, (r) => r.querySelector('.hface[data-user="ada.lovelace"]').click());
    await page.waitForFunction(() => /pick=@ada\.lovelace/.test(location.search));
    await still(page);
    assert.deepEqual(await users(), ["ada.lovelace"], "a face shows that person's cards");
    assert.deepEqual(await inBoard(page, (r) => [r.querySelector('.hface[data-user="ada.lovelace"]').getAttribute("aria-pressed"), r.querySelector(".fchip").textContent, r.querySelector(".filters .fcount").textContent]), ["true", "@ada.lovelace", "1"]);
    await inBoard(page, (r) => r.querySelector('.hface[data-user="ada.lovelace"]').click());
    await still(page);
    assert.equal((await users()).length, 3, "a second press shows everyone's");
    const row = await inBoard(page, (r) => { const b = r.querySelector('.rail .rrow[data-project]:not([data-project=""])'); b.click(); return b.dataset.project; });
    await still(page);
    const inside = await inBoard(page, (r) => ({ crumb: r.querySelector(".top .crumbs .t").textContent, dot: !!r.querySelector(".top .crumbs .pdot"), sums: r.querySelector(".bhead h1").textContent }));
    assert.ok(row.endsWith(inside.crumb), JSON.stringify([row, inside]));
    assert.ok(inside.dot, "the project's own colour stands by its name");
    assert.match(inside.sums, /\d+ open · \d+ bugs?$/);
    await inBoard(page, (r) => r.querySelector('.rail .rrow[data-project=""]').click());
    await inBoard(page, (r) => r.querySelector(".rail .fold-rail").click());
    await page.waitForTimeout(600);
    assert.deepEqual(await inBoard(page, (r) => [r.querySelector(".bhead h1").textContent, r.querySelector(".bhead .sub").textContent]), ["All projects", "1 space · 30 open · 10 bugs"], "with the list folded the name opens the projects");
    await inBoard(page, (r) => r.querySelector(".bhead .pick").click());
    assert.ok(await inBoard(page, (r) => !!r.querySelector('.over .prow[data-value="northwind/Checkout"], .over .prow[data-value="Checkout"]')), "the name opens the projects");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the theme switch sets Light, Dark or Auto, remembers it in this browser, and repaints the board", async () => {
  const { ctx, page, errors } = await open(1440, 900);
  try {
    const ground = () => inBoard(page, (r) => getComputedStyle(r.querySelector(".p99-board")).backgroundColor);
    const light = await ground();
    await inBoard(page, (r) => r.querySelector('.rail .looks [data-look="dark"]').click());
    await page.waitForFunction(() => document.documentElement.dataset.look === "dark");
    assert.equal(await page.evaluate(() => localStorage.getItem("p99:look")), "dark");
    assert.notEqual(await ground(), light, "the board turns dark");
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector('.rail .looks [data-look="dark"]').getAttribute("aria-checked") === "true");
    await inBoard(page, (r) => r.querySelector('.rail .looks [data-look="auto"]').click());
    await page.waitForFunction(() => document.documentElement.dataset.look === "auto");
    assert.equal(await page.evaluate(() => localStorage.getItem("p99:look")), null, "Auto keeps nothing, so the system decides");
    assert.equal(await ground(), light, "auto on a light system is light");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a card opens as a drawer from the right with its address in the URL, the lanes stay put, and Esc or back closes it", async () => {
  const { ctx, page, errors } = await open(1440, 900);
  try {
    const lanes = () => inBoard(page, (r) => [...r.querySelectorAll(".p99-col")].map((c) => { const b = c.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width)]; }));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const before = await lanes();
    const drawer = () => page.evaluate(() => { const p = document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open"); if (!p) return null; const b = p.getBoundingClientRect(); return { r: b.right, w: b.width, t: b.top, h: b.height }; });
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
    await page.waitForFunction(() => location.pathname === "/northwind/TSK-1");
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open"));
    await page.waitForFunction(() => { const p = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open"); return p.getAnimations().every((a) => a.playState !== "running") && Math.abs(p.getBoundingClientRect().right - innerWidth) < 1; });
    const d = await drawer();
    assert.ok(Math.abs(d.r - 1440) < 1 && Math.abs(d.w - 480) < 1 && d.t === 0 && d.h === 900, `the drawer is 480 px on the right, full height: ${JSON.stringify(d)}`);
    assert.deepEqual(await lanes(), before, "the lanes keep their place and width");
    assert.equal(await inBoard(page, (r) => r.querySelector('.p99-card[aria-current="true"]')?.dataset.key), "TSK-1", "the open card is marked");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => location.pathname === "/northwind" || location.pathname === "/");
    await page.waitForFunction(() => !document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open"));
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-2"]').click());
    await page.waitForFunction(() => location.pathname === "/northwind/TSK-2");
    await page.goBack();
    await page.waitForFunction(() => !location.pathname.endsWith("TSK-2"));
    await page.waitForFunction(() => !document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open"));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("medium: a 64 px icon rail, lanes at a fixed 300 px with lane tabs, and the drawer at 60% over a scrim", async () => {
  const { ctx, page, errors } = await open(1032, 1376);
  try {
    const got = await inBoard(page, (r) => ({
      irail: Math.round(r.querySelector(".irail").getBoundingClientRect().width),
      rail: getComputedStyle(r.querySelector(".rail")).display,
      lanes: [...r.querySelectorAll(".p99-col")].map((c) => [Math.round(c.getBoundingClientRect().width), c.querySelectorAll(".p99-card").length]),
      tabs: [...r.querySelectorAll(".lanetabs [data-lane]")].map((b) => b.textContent),
    }));
    assert.equal(got.irail, 64);
    assert.equal(got.rail, "none");
    assert.ok(got.lanes.every(([w, n]) => (n ? Math.abs(w - 300) <= 1 : w === 40)), `every lane with cards is 300 px and the empty Done lane a 40 px ribbon: ${got.lanes}`);
    assert.deepEqual(got.lanes.map(([, n]) => n > 0), [true, true, true, true, true, false]);
    assert.equal(got.tabs.length, 6, "six lane tabs with counts");
    const tall = await inBoard(page, (r) => [...r.querySelectorAll(".lanetabs .chip")].map((c) => Math.round(c.getBoundingClientRect().height)));
    assert.ok(tall.every((h) => h === 28), `lane tabs are 28 px tall: ${tall}`);
    assert.match(got.tabs[0], /^New\d+$/);
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
    await page.waitForFunction(() => { const p = document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open"); return p && p.getAnimations().every((a) => a.playState !== "running"); });
    const sheet = await page.evaluate(() => { const s = document.querySelector("p99-root.app-sheet").shadowRoot; return { w: Math.round(s.querySelector(".p99-panel").getBoundingClientRect().width), scrim: !s.querySelector(".p99-scrim").hidden }; });
    assert.equal(sheet.w, Math.round(1032 * 0.6));
    assert.ok(sheet.scrim, "a scrim sits behind the drawer");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("narrow: one lane in view at a time with a lane-tab row, full-width rows, a round new-card button and the bottom tabs Board, Waiting, Search, Settings", async () => {
  const { ctx, page, errors } = await open(393, 852, true);
  try {
    const got = await inBoard(page, (r) => ({
      shown: (() => { const L = r.querySelector(".lanes").getBoundingClientRect(); return [...r.querySelectorAll(".p99-col")].filter((c) => { const b = c.getBoundingClientRect(); return b.right > L.left + 1 && b.left < L.right - 1; }).length; })(),
      tabs: [...r.querySelectorAll(".tabs button")].map((b) => b.querySelector("span").textContent),
      tall: [...r.querySelectorAll(".tabs button")].every((b) => b.getBoundingClientRect().height >= 44),
      row: Math.round([...r.querySelectorAll(".p99-card")].find((c) => c.getBoundingClientRect().width > 0).getBoundingClientRect().width),
      lanesW: Math.round(r.querySelector(".lanes").getBoundingClientRect().width),
      fab: (() => { const b = r.querySelector(".fab").getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), getComputedStyle(r.querySelector(".fab")).borderRadius]; })(),
      names: [...r.querySelectorAll(".p99-card .who:not(.nobody)")].map((w) => [w.querySelector("b") ? w.querySelector("b").textContent : "", w.getAttribute("aria-label") || ""]),
    }));
    assert.equal(got.shown, 1, "one lane in view at a time");
    assert.deepEqual(got.tabs, ["Board", "Waiting", "Search", "Settings"]);
    assert.ok(got.tall, "the tabs are at least 44 px tall");
    assert.equal(got.row, got.lanesW - 16, "each card is its own block with a margin on both sides");
    assert.deepEqual(got.fab, [48, 48, "50%"]);
    assert.ok(got.names.length && got.names.every(([shown, said]) => shown === "" && /@\S+$/.test(said)), `cards show avatars only, each naming its username: ${got.names.join(", ")}`);
    const tab = await inBoard(page, (r) => {
      const c = r.querySelector('.lanetabs [data-lane="planned"]');
      const b = c.getBoundingClientRect();
      const hit = (y) => { const e = r.elementFromPoint(b.left + b.width / 2, y); return !!e && (e === c || c.contains(e)); };
      return { h: Math.round(b.height), above: hit(b.top - 6), below: hit(b.bottom + 6) };
    });
    assert.deepEqual(tab, { h: 28, above: true, below: true }, "the lane tab shows 28 px and is touched 44 px tall");
    await inBoard(page, (r) => r.querySelector('.lanetabs [data-lane="planned"]').click());
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; const L = r.querySelector(".lanes").getBoundingClientRect(); return [...r.querySelectorAll(".p99-col")].find((c) => Math.abs(c.getBoundingClientRect().left - L.left) < 1)?.dataset.word === "planned" && /lane=plan(&|$)/.test(location.search); }, null, { timeout: 5000 });
    await inBoard(page, (r) => r.querySelector('.tabs [data-go="waiting"]').click());
    await page.waitForFunction(() => /pick=waiting/.test(location.search));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the drawer's activity shows people by their picture and username, never a full name or an e-mail", async () => {
  const { ctx, page, errors } = await open(1440, 900);
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-3"]').click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelectorAll(".p99-event").length >= 2, null, { timeout: 15000 });
    const rows = await page.evaluate(() => [...document.querySelector("p99-root.app-sheet").shadowRoot.querySelectorAll(".p99-event-head")].map((e) => ({ text: e.textContent, disc: !!e.querySelector(".p99-disc") })));
    const all = rows.map((r) => r.text).join(" | ");
    assert.ok(all.includes(GRACE.username), all);
    assert.ok(rows.some((r) => r.text.includes(GRACE.username) && r.disc), "the username comes with the person's disc");
    for (const said of [GRACE.name, ADA.name, GRACE.email, ADA.email, "@example.com"]) assert.ok(!all.includes(said), `${said} in ${all}`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const list = (file, name) => JSON.parse(new RegExp(`export const ${name} = (\\[[^\\n]*\\]);`).exec(readFileSync(new URL(`../src/web/${file}`, import.meta.url), "utf8"))[1]);
const SHAPES = { board: { pills: list("board-kit.js", "PILLS"), chips: list("board-kit.js", "CHIPS"), rounds: list("board-kit.js", "ROUNDS"), icons: list("board-kit.js", "ICONS"), squares: list("board-kit.js", "SQUARES"), tall: list("board-kit.js", "TALL"), free: [...list("board-kit.js", "ROWS"), ...list("board-kit.js", "PICTURES")], thumb: [".fab"] }, sheet: { pills: list("sheet.js", "SHEET_PILLS"), chips: list("sheet.js", "SHEET_CHIPS"), rounds: list("sheet.js", "SHEET_ROUNDS"), icons: list("sheet.js", "SHEET_ICONS"), tall: list("sheet.js", "SHEET_TALL"), free: [".p99-disc"] } };

function chevrons(root, sels) {
  const out = [];
  const ruler = document.createElement("canvas").getContext("2d");
  for (const e of root.querySelectorAll(sels.join(","))) {
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const c = getComputedStyle(e);
    const inset = parseFloat((/(\d+(?:\.\d+)?)px/.exec(c.backgroundPositionX) || [0, 0])[1]);
    ruler.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const label = e.tagName === "SELECT" ? (e.selectedOptions[0] || {}).textContent || "" : e.value || e.placeholder || "";
    const textEnd = Math.min(b.left + parseFloat(c.paddingLeft) + ruler.measureText(label).width, b.right - parseFloat(c.paddingRight));
    const arrowLeft = b.right - inset - 10;
    const d = { name: (e.className || e.tagName) + " " + label, inset: Math.round(inset * 10) / 10, gap: Math.round((arrowLeft - textEnd) * 10) / 10, drawn: c.backgroundImage.startsWith("url(") && c.appearance === "none" };
    d.ok = d.drawn && d.inset >= 10 && d.gap >= 6;
    out.push(d);
  }
  return out;
}

function misshapen(root, pills, rounds, at, sizes = {}) {
  const bad = [];
  const seen = new Set();
  const touch = matchMedia("(pointer:coarse)").matches;
  const unit = parseFloat(getComputedStyle(root.querySelector("*")).getPropertyValue("--u")) || 1;
  const listed = [...pills, ...rounds, ...(sizes.icons || [])].map((x) => at + x).join(",");
  const is = (e, sels) => (sels || []).some((x) => e.matches(x));
  const reach = (e, x, y) => {
    if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) return true;
    const hit = root.elementFromPoint(x, y);
    if (!hit) return true;
    const own = hit.closest(listed + ",button,a,select,[role=button]");
    return own === e || (own && !own.contains(e)) || e.contains(hit);
  };
  const look = (sel, shape) => {
    const round = shape === "round";
    for (const e of root.querySelectorAll(at + sel)) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height || getComputedStyle(e).visibility === "hidden" || e.closest(".p99-dd>select")) continue;
      const c = getComputedStyle(e);
      const clear = (side) => (/rgba\(0, 0, 0, 0\)|transparent/.test(c[`border${side}Color`]) ? parseFloat(c[`border${side}Width`]) : 0) + (c.backgroundClip === "content-box" ? parseFloat(c[`padding${side}`]) : 0);
      const b = { width: box.width - clear("Left") - clear("Right"), height: box.height - clear("Top") - clear("Bottom") };
      const raw = c.borderTopLeftRadius.split(" ")[0];
      const r = raw.endsWith("%") ? (parseFloat(raw) / 100) * Math.min(b.width, b.height) * 2 : parseFloat(raw);
      const name = `${e.tagName.toLowerCase()}.${String(e.className).trim().replace(/\s+/g, ".") || "[" + String(e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30) + "]"} ${b.width.toFixed(1)}x${b.height.toFixed(1)} r=${raw}`;
      const most = is(e, sizes.free) ? Infinity : is(e, sizes.thumb) ? 48 : is(e, sizes.tall) ? 36 : 30;
      if (seen.has(e)) continue;
      if (shape !== "pill" && Math.abs(b.width - b.height) > 0.6) bad.push("not square: " + name);
      else if (b.width < b.height - 0.6) bad.push("squished: " + name);
      else if (round ? r < b.height / 2 - 0.6 : Math.abs(r - (is(e, sizes.chips) && !is(e, sizes.icons) ? 8 : 10) * unit) > 0.6) bad.push((round ? "not a circle: " : "not the shared corner: ") + name);
      else if (b.height > most + 0.6) bad.push(`taller than ${most}: ` + name);
      else if (touch && e.matches("button,select,a,[role=button]") && box.bottom > 0 && box.top < innerHeight) {
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        if (![[cx, cy - 21.5], [cx, cy + 21.5], [cx - 21.5, cy], [cx + 21.5, cy]].every(([x, y]) => reach(e, x, y))) bad.push("hit area under 44: " + name);
      }
      seen.add(e);
    }
  };
  for (const s of rounds) look(s, "round");
  for (const s of sizes.icons || []) look(s, "icon");
  for (const s of pills) look(s, "pill");
  for (const sel of sizes.squares || []) {
    for (const e of root.querySelectorAll(at + sel)) {
      if (!e.offsetWidth) continue;
      const raw = getComputedStyle(e).borderTopLeftRadius;
      const r = raw.endsWith("%") ? (parseFloat(raw) / 100) * e.offsetWidth : parseFloat(raw);
      if (Math.abs(e.offsetWidth - e.offsetHeight) > 0.6 || Math.abs(r - e.offsetWidth * 0.28) > 0.6) bad.push(`not a space square: ${e.className} ${e.offsetWidth}x${e.offsetHeight} r=${raw}`);
      seen.add(e);
    }
  }
  return { bad: [...new Set(bad)], count: seen.size };
}

for (const [w, hgt, phone] of [[1440, 900, false], [1032, 1376, false], [393, 852, true]]) {
  test(`every control is a pill or a circle and every space chip a rounded square, never squished, on the board and in the drawer at ${w}x${hgt}`, async () => {
    const { ctx, page, errors } = await open(w, hgt, phone);
    try {
      const board = await inBoard(page, (r, [src, S]) => (0, eval)(src)(r, S.pills, S.rounds, "", S), ["(" + String(misshapen) + ")", SHAPES.board]);
      assert.deepEqual(board.bad, [], "board controls");
      const team = await (async () => {
        if (w !== 1440) return { bad: [] };
        await inBoard(page, (r) => r.querySelector(".rail .app-space-pick").click());
        await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.dialog [data-act="people"]'));
        await inBoard(page, (r) => r.querySelector('.dialog [data-act="people"]').click());
        await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".dialog .team .team-row"));
        await inBoard(page, (r) => r.querySelector(".team-invite").click());
        await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-form"));
        const got = await inBoard(page, (r, [src, S]) => (0, eval)(src)(r, S.pills, S.rounds, ".dialog ", S), ["(" + String(misshapen) + ")", SHAPES.board]);
        const holders = await inBoard(page, (r) => [...r.querySelectorAll(".team-form input")].map((x) => x.placeholder));
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.querySelector("p99-root.app-board").shadowRoot.querySelector(".over .dialog"));
        return { bad: got.bad, holders };
      })();
      assert.deepEqual(team.bad, [], "people sheet controls");
      if (w === 1440) assert.deepEqual(team.holders, ["Name", "E-mail"]);
      const picks = await inBoard(page, (r, src) => (0, eval)(src)(r, ["select"]), "(" + String(chevrons) + ")");
      assert.ok(picks.every((d) => d.ok) && (w === 393 || picks.length >= 1), `board dropdowns keep their arrow in: ${JSON.stringify(picks)}`);
      assert.ok(board.count >= 20, `only ${board.count} board controls measured`);
      await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-4"]').click());
      await page.waitForFunction(() => { const p = document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open"); return p && p.querySelector(".p99-marks button") && p.querySelector(".p99-due-clear") && p.getAnimations({ subtree: true }).every((a) => a.playState !== "running"); });
      const sheet = await page.evaluate(([src, S]) => (0, eval)(src)(document.querySelector("p99-root.app-sheet").shadowRoot, S.pills, S.rounds, ".p99-panel ", S), ["(" + String(misshapen) + ")", SHAPES.sheet]);
      assert.deepEqual(sheet.bad, [], "drawer controls");
      assert.ok(sheet.count >= 12, `only ${sheet.count} drawer controls measured`);
      const drawn = await page.evaluate(([src, sels]) => (0, eval)(src)(document.querySelector("p99-root.app-sheet").shadowRoot, sels), ["(" + String(chevrons) + ")", [".p99-panel select"]]);
      assert.ok(drawn.length >= 1 && drawn.every((d) => d.ok), `drawer dropdowns keep their arrow in: ${JSON.stringify(drawn)}`);
      const names = await page.evaluate(() => [...document.querySelector("p99-root.app-sheet").shadowRoot.querySelectorAll(".p99-event-head b, .p99-comment .p99-meta b")].map((b) => b.textContent));
      assert.ok(names.length >= 3 && names.every((n) => /^[a-z0-9._-]+$/i.test(n)), `the drawer shows usernames only: ${names.join(", ")}`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

function sortedBoard(fresh) {
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const projects = ["Bravo", "Charlie", "Echo", "Alpha", "Delta"];
  const active = { Delta: ago(1), Echo: ago(3), Alpha: ago(30), Bravo: ago(30), Charlie: ago(40), ...fresh };
  const open = { Delta: 1, Echo: 1, Alpha: 2, Bravo: 2, Charlie: 5 };
  let n = 0;
  const cards = projects.flatMap((p) => Array.from({ length: open[p] }, () => {
    n += 1;
    return { key: `TSK-${n}`, kind: "task", project: p, mark: null, status: "planned", label: "Planned", lane: n, title: `Card ${n}`, host: null, assignee: null, order: String(n / 1000).padEnd(6, "0"), changed_at: active[p], done_at: null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null } };
  }));
  return { board: { lanes: LANES }, cards, projects, tints: projects.map(() => null), actives: projects.map((p) => active[p]), cursor: "c1" };
}
const railOrder = (page) => inBoard(page, (r) => [...r.querySelectorAll(".rail .rrow")].filter((b) => b.dataset.fold || b.dataset.project).map((b) => (b.dataset.fold ? "|" + b.dataset.fold : b.dataset.project.split("/").pop())).join(" "));

test("smart sort: active projects newest first, then the Forgotten fold of projects quiet for 14 days, most open cards first and ties by name", async () => {
  const { ctx, page, errors } = await open(1440, 900, false, { board: sortedBoard(), prefs: { sort_projects: "activity" }, folds: true });
  try {
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.rail [data-fold="forgotten"]'));
    assert.equal(await railOrder(page), "Delta Echo |forgotten Charlie Alpha Bravo");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
  const back = await open(1440, 900, false, { board: sortedBoard({ Bravo: new Date().toISOString() }), prefs: { sort_projects: "activity" }, folds: true });
  try {
    await back.page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.rail [data-fold="forgotten"]'));
    assert.equal(await railOrder(back.page), "Bravo Delta Echo |forgotten Charlie Alpha", "new activity brings a forgotten project back to the top");
  } finally {
    await back.ctx.close();
  }
});

test("manual order keeps the space's order and has no Forgotten fold", async () => {
  const { ctx, page, errors } = await open(1440, 900, false, { board: sortedBoard(), prefs: { sort_projects: "manual" }, folds: true });
  try {
    assert.equal(await railOrder(page), "Bravo Charlie Echo Alpha Delta");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const sheetText = (page) => inBoard(page, (r) => (r.querySelector(".dialog .team") || {}).textContent || "");
const openPeople = async (page, sel) => {
  await inBoard(page, (r, sel) => r.querySelector(sel).click(), sel);
  await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.dialog [data-act="people"]'));
  await inBoard(page, (r) => r.querySelector('.dialog [data-act="people"]').click());
  await page.waitForFunction(() => { const b = document.querySelector("p99-root.app-board").shadowRoot.querySelector(".dialog .team"); return b && b.querySelector(".team-row"); });
};

test("an Owner opens People from the space menu: members and a pending invite, invite by mail, resend, delete, change a role, new link and revoke, each asked first where it can't be undone", async () => {
  const calls = [];
  const { ctx, page, errors } = await open(1440, 900, false, { calls });
  try {
    await openPeople(page, ".rail .app-space-pick");
    const rows = await inBoard(page, (r) => [...r.querySelectorAll(".dialog .team-row")].map((x) => [x.closest("[data-list]").dataset.list, x.querySelector(".team-who b").textContent, x.querySelector("select") ? x.querySelector("select").value : x.querySelector(".pill").textContent]));
    assert.deepEqual(rows, [["pending", "alan.turing", "viewer"], ["members", "ada.lovelace", "Owner"], ["members", "grace.hopper", "editor"]]);
    assert.ok(!/example\.com|Lovelace|Hopper/.test(await sheetText(page)), "usernames only: no e-mail or full name in the list");

    await inBoard(page, (r) => r.querySelector(".team-invite").click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-form input[name=team-name]"));
    await inBoard(page, (r) => {
      const set = (n, v) => { const e = r.querySelector(`.team-form input[name=${n}]`); e.value = v; e.dispatchEvent(new Event("input")); };
      set("team-name", "Edsger Dijkstra");
      set("team-email", "edsger@example.com");
      r.querySelector('.team-roles [data-role="viewer"]').click();
      r.querySelector('.team-scope [data-scope="Catalog"]').click();
      r.querySelector(".team-send").click();
    });
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /Invite mailed to edsger@example.com/.test(x.textContent)));
    assert.deepEqual(calls.shift().slice(0, 2), ["POST", "/codes"]);

    const click = (sel) => inBoard(page, (r, sel) => r.querySelector(sel).click(), sel);
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-code="3"] [data-verb="resend"]'));
    await click('[data-code="3"] [data-verb="resend"]');
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /mailed again/.test(x.textContent)));
    await click('[data-code="3"] [data-verb="delete"]');
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-code="3"] [data-sure="delete"]'));
    await click('[data-code="3"] [data-sure="delete"]');
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /invite for alan.turing is gone/.test(x.textContent)));
    await inBoard(page, (r) => { const s = r.querySelector('[data-code="2"] select'); s.value = "viewer"; s.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /grace.hopper is now Viewer/.test(x.textContent)));
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-code="2"] [data-verb="relink"]'));
    await click('[data-code="2"] [data-verb="relink"]');
    await click('[data-code="2"] [data-sure="relink"]');
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /new link is on its way/.test(x.textContent)));
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-code="2"] [data-verb="revoke"]'));
    await click('[data-code="2"] [data-verb="revoke"]');
    assert.equal(calls.filter((c) => /revoke/.test(c[1])).length, 0, "revoke waits for the confirm");
    await click('[data-code="2"] [data-sure="revoke"]');
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /grace.hopper can no longer get in/.test(x.textContent)));
    assert.deepEqual(calls.map((c) => c.slice(0, 2)), [["POST", "/codes/3/resend"], ["DELETE", "/codes/3"], ["PATCH", "/codes/2"], ["POST", "/codes/2/relink"], ["POST", "/codes/2/revoke"]]);
    assert.deepEqual(calls[2][2], { role: "viewer" });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the Owner's invite sends name, e-mail, role and the chosen projects, and the sheet never shows a link or a code", async () => {
  const calls = [];
  const { ctx, page } = await open(1440, 900, false, { calls });
  try {
    await openPeople(page, ".rail .app-space-pick");
    await inBoard(page, (r) => r.querySelector(".team-invite").click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-form input[name=team-name]"));
    await inBoard(page, (r) => {
      r.querySelector(".team-form input[name=team-name]").value = "Edsger Dijkstra";
      r.querySelector(".team-form input[name=team-email]").value = "edsger@example.com";
      r.querySelector('.team-roles [data-role="viewer"]').click();
      r.querySelector('.team-scope [data-scope="Catalog"]').click();
      r.querySelector(".team-send").click();
    });
    await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".toast")].some((x) => /Invite mailed/.test(x.textContent)));
    const [method, route, body] = calls[0];
    assert.equal(method + " " + route, "POST /codes");
    assert.deepEqual({ ...body, client_uid: typeof body.client_uid }, { name: "Edsger Dijkstra", email: "edsger@example.com", role: "viewer", grant: { projects: ["Catalog"] }, client_uid: "string" });
    assert.ok(!/https?:\/\/|#p99=|secret/.test(await sheetText(page)));
  } finally {
    await ctx.close();
  }
});

test("an Editor on a phone sees the space's people read-only in a bottom sheet, with no invite or role controls", async () => {
  const { ctx, page, errors } = await open(393, 852, true, { role: "editor" });
  try {
    await openPeople(page, ".p99-bar-space");
    const got = await inBoard(page, (r) => {
      const d = r.querySelector(".dialog .team").closest(".dialog");
      const b = d.getBoundingClientRect();
      return { bottom: Math.round(b.bottom), width: Math.round(b.width), names: [...d.querySelectorAll(".team-who b")].map((x) => x.textContent), invite: !!d.querySelector(".team-invite"), selects: d.querySelectorAll("select").length, verbs: d.querySelectorAll("[data-verb]").length, note: d.querySelector(".team-note").textContent };
    });
    assert.deepEqual(got, { bottom: 852, width: 393, names: ["ada.lovelace", "grace.hopper"], invite: false, selects: 0, verbs: 0, note: "Only an Owner changes who is in this space." });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("someone whose role differs by project is said to have each role on its own projects, in People and in Settings", async () => {
  const held = [{ role: "editor", projects: ["Checkout"] }, { role: "viewer", projects: null }];
  const said = "Editor in Checkout, Viewer in every other project";
  const { ctx, page, errors } = await open(1440, 900, false, { role: "editor", held });
  try {
    await openPeople(page, ".rail .app-space-pick");
    const rows = await inBoard(page, (r) => [...r.querySelectorAll(".dialog .team-row")].map((x) => [x.querySelector(".team-who b").textContent, (x.querySelector(".pill, .team-held") || {}).textContent]));
    assert.deepEqual(rows, [["ada.lovelace", "Owner"], ["grace.hopper", said]]);
    await page.keyboard.press("Escape");
    await inBoard(page, (r) => [...r.querySelectorAll('[data-go="me"], .cog')].find((b) => b.getClientRects().length).click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-view="me"] [data-space]'));
    assert.equal(await inBoard(page, (r) => r.querySelector('[data-view="me"] [data-space] .space-acts .faint').textContent), said);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a Viewer at medium width opens People from the icon rail's space button and only reads it", async () => {
  const calls = [];
  const { ctx, page, errors } = await open(1032, 1376, false, { role: "viewer", calls });
  try {
    await openPeople(page, ".irail .space-spot");
    const got = await inBoard(page, (r) => ({ names: [...r.querySelectorAll(".team .team-who b")].map((x) => x.textContent), invite: !!r.querySelector(".dialog .team-invite"), verbs: r.querySelectorAll(".dialog [data-verb], .dialog select").length }));
    assert.deepEqual(got, { names: ["ada.lovelace", "grace.hopper"], invite: false, verbs: 0 });
    assert.deepEqual(calls, []);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const PROPOSAL = "Grace wants the export as CSV; I propose adding --csv to the export.";
function askedBoard(mine) {
  const by = { name: ADA.name, username: ADA.username, agent: true, via: "claude-code" };
  const cards = CARDS.map((c) => c.key === "TSK-6" ? { ...c, changed_by: by, changed_at: "2026-12-01T10:00:00.000Z", handling: { state: "waiting", on: ADA.username, at: "2026-12-01T10:00:00.000Z" } }
    : c.key === "TSK-7" ? { ...c, changed_by: by, changed_at: new Date(Date.now() - 60000).toISOString(), handling: { state: "working", at: new Date(Date.now() - 60000).toISOString() } } : c);
  return { board: { lanes: LANES }, cards, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1", mentioned: mine ? ["TSK-6", "TSK-2"] : ["TSK-2"], asks: mine ? { "TSK-6": PROPOSAL } : {} };
}
const waitingRows = (page) => inBoard(page, (r) => [...r.querySelectorAll('[data-view="waiting"] .p99-card')].map((x) => ({ key: x.dataset.key, ask: (x.querySelector(".asktext") || {}).textContent || null, mark: !!x.querySelector(".askline .spark"), buttons: [...x.querySelectorAll(".wact button")].map((b) => b.dataset.act) })));
const chips = (page) => inBoard(page, (r) => Object.fromEntries([...r.querySelectorAll(".tile .say .shim")].map((x) => [x.closest(".tile").dataset.key, x.textContent])));

for (const [w, hgt, phone, tab] of [[1440, 900, false, '.rail [data-go="waiting"]'], [393, 852, true, '.tabs [data-go="waiting"]']]) {
  test(`an ask for the person shows its agent-marked proposal on its card in Waiting on you and whole when pressed, and no buttons to answer it, at ${w}x${hgt}`, async () => {
    const { ctx, page, errors } = await open(w, hgt, phone, { board: askedBoard(true) });
    try {
      await inBoard(page, (r, sel) => r.querySelector(sel).click(), tab);
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-view="waiting"] .askline'));
      const rows = await waitingRows(page);
      assert.deepEqual(rows.filter((x) => x.ask !== null), [{ key: "TSK-6", ask: PROPOSAL, mark: true, buttons: ["ask", "seen"] }], "only the ask carries a proposal, and nothing answers it");
      await inBoard(page, (r) => r.querySelector(".askline").click());
      const whole = await inBoard(page, (r) => { const x = r.querySelector(".dialog .askfull"); return { text: x.querySelector("p").textContent, by: x.querySelector(".askby b").textContent, mark: !!x.querySelector(".askby .p99-badge"), buttons: x.querySelectorAll("button").length }; });
      assert.deepEqual(whole, { text: PROPOSAL, by: ADA.username, mark: true, buttons: 0 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("a colleague never sees the proposal, but every tile shows its status in the footer", async () => {
  const { ctx, page, errors } = await open(1440, 900, false, { board: askedBoard(false) });
  try {
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".tile .say .shim").length >= 2);
    const got = await chips(page);
    assert.equal(got["TSK-6"], "waiting on @ada.lovelace");
    assert.equal(got["TSK-7"], "working on it");
    const tones = await inBoard(page, (r) => [...r.querySelectorAll(".tile .say")].map((x) => x.dataset.handling).sort());
    assert.deepEqual(tones, ["waiting", "working"]);
    await inBoard(page, (r) => r.querySelector('.rail [data-go="waiting"]').click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-view="waiting"]'));
    const rows = await waitingRows(page);
    assert.ok(rows.length > 0 && rows.every((x) => x.ask === null && x.key !== "TSK-6"), JSON.stringify(rows.slice(0, 3)));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [key, text] of [["TSK-6", "waiting on @ada.lovelace"], ["TSK-7", "working on it"]]) {
  test(`the drawer shows "${text}" beside the agent-marked name while it lasts`, async () => {
    const { ctx, page, errors } = await open(1440, 900, false, { board: askedBoard(false) });
    try {
      await inBoard(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`).click(), key);
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open .p99-field-handling"));
      const got = await page.evaluate(() => { const f = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open .p99-field-handling"); return { name: f.querySelector("b").textContent.replace(/claude-code/, "").trim(), mark: !!f.querySelector(".p99-face .p99-badge"), chip: f.querySelector(".p99-handling").textContent }; });
      assert.deepEqual(got, { name: ADA.username, mark: true, chip: text });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("the drawer shows no handling chip once someone comments after it", async () => {
  const { ctx, page } = await open(1440, 900, false, { board: askedBoard(false) });
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-4"]').click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open .p99-facts"));
    assert.equal(await page.evaluate(() => !!document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open .p99-field-handling")), false);
  } finally {
    await ctx.close();
  }
});

function roomy(root) {
  const R = (e) => e.getBoundingClientRect();
  const panel = root.querySelector(".p99-panel.is-open");
  const menu = panel.querySelector(".p99-menu");
  const bad = [];
  const P = R(panel), M = R(menu);
  const view = document.documentElement.clientWidth;
  if (M.left < Math.max(P.left, 0) + 8 || M.right > Math.min(P.right, view) - 8) bad.push(`menu ${Math.round(M.left)}..${Math.round(M.right)} in panel ${Math.round(P.left)}..${Math.round(P.right)}`);
  if (menu.scrollWidth > menu.clientWidth + 1) bad.push(`menu scrolls sideways ${menu.scrollWidth} > ${menu.clientWidth}`);
  const inside = (e, box, gap, name) => {
    const r = R(e);
    if (r.width === 0 || r.height === 0) return;
    if (r.left - box.left < gap - 0.5 || box.right - r.right < gap - 0.5) bad.push(`${name} ${Math.round(r.left - box.left)}/${Math.round(box.right - r.right)} from its box`);
  };
  const ms = getComputedStyle(menu);
  const inner = { left: M.left + parseFloat(ms.borderLeftWidth), right: M.right - parseFloat(ms.borderRightWidth) };
  for (const part of menu.children) {
    if (part.hidden) continue;
    for (const e of part.querySelectorAll("h3, label > span:first-child, input:not([type=hidden]), button, p, .p99-combo, select")) {
      if (e.closest(".p99-delete")) continue;
      if (e.closest("[hidden]") || !e.getClientRects().length) continue;
      inside(e, inner, 14, e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : ""));
    }
  }
  for (const input of menu.querySelectorAll("input:not([type=hidden]):not([type=file])")) {
    if (!input.getClientRects().length) continue;
    const cs = getComputedStyle(input);
    const left = parseFloat(cs.paddingLeft), right = parseFloat(cs.paddingRight);
    if (left < 12) bad.push(`input ${input.name || input.placeholder} padding-left ${left}`);
    const arrow = input.getAttribute("role") === "combobox" || cs.backgroundImage !== "none";
    if (right < (arrow ? 30 : 12)) bad.push(`input ${input.name || input.placeholder} padding-right ${right}`);
    if (input.scrollWidth > input.clientWidth + 1 && !input.value) bad.push(`input ${input.name} hint clipped`);
  }
  const danger = menu.querySelector(".p99-delete");
  if (danger && danger.getClientRects().length) {
    const D = R(danger);
    const ds = getComputedStyle(danger);
    for (const side of ["Left", "Right", "Top", "Bottom"]) if (parseFloat(ds["padding" + side]) < 12) bad.push(`delete block padding-${side.toLowerCase()} ${ds["padding" + side]}`);
    inside(danger, inner, 14, "delete block");
    for (const e of danger.querySelectorAll("h3, p, button")) {
      if (!e.getClientRects().length) continue;
      inside(e, { left: D.left, right: D.right }, 12, "delete " + e.tagName.toLowerCase());
      if (e.scrollWidth > e.clientWidth + 1) bad.push(`delete ${e.tagName.toLowerCase()} clips its text`);
      if (e.tagName === "P") for (const rect of e.getClientRects()) if (rect.right > D.right - 12) bad.push("delete sentence runs to the edge");
    }
  }
  return bad;
}

for (const look of ["dark", "light"]) {
  for (const [w, hgt] of [[390, 844], [320, 640], [360, 760], [430, 932], [1440, 900]]) {
    test(`${w}x${hgt} ${look}: the card's … panel keeps its padding: Duplicate of, Link and the delete block sit inside with room, phone to desktop, light and dark`, async () => {
      const phone = w < 900;
      const { ctx, page, errors } = await open(w, hgt, phone, { look, scale: process.env.P99_PAD_SHOTS && w === 390 ? 3 : 1 });
      await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-4"]').click());
      await page.waitForFunction(() => { const p = document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open"); return p && p.querySelector("[data-view=item] .p99-more[aria-expanded]") && p.getAnimations({ subtree: true }).every((a) => a.playState !== "running"); });
      await page.evaluate(() => document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open [data-view=item] .p99-more[aria-expanded]").click());
      await page.waitForFunction(() => { const m = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open .p99-menu:not([hidden])"); return m && m.querySelector(".p99-delete") && m.querySelector("input[name=ref]"); });
      await still(page);
      if (process.env.P99_PAD_SHOTS && w === 390) await page.screenshot({ path: `${process.env.P99_PAD_SHOTS}/more-390-${look}.png` });
      const bad = await page.evaluate((src) => (0, eval)(src)(document.querySelector("p99-root.app-sheet").shadowRoot), "(" + String(roomy) + ")");
      assert.deepEqual(bad, [], `${w}x${hgt} ${look}`);
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  }
}

for (const [w, phone, bar] of [[1440, false, ".bhead"], [1000, false, ".top"], [390, true, ".ntitle"]]) {
  test(`${w}: Filters holds the kinds, the three marks with no words and the people: one press filters, a count and a chip say so, a second press or Clear shows every card`, async () => {
    const marked = CARDS.map((c, i) => ({ ...c, status: "validating", label: "Validating", mark: [null, "check", "cross"][i % 3] }));
    const board = { board: { lanes: LANES }, cards: marked, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
    const keys = (page) => inBoard(page, (r) => [...r.querySelectorAll(".p99-card")].map((c) => c.dataset.key).sort());
    const { ctx, page, errors } = await open(w, 844, phone, { board });
    try {
      const button = bar + " .filters";
      const all = await keys(page);
      const show = async () => { await inBoard(page, (r, sel) => r.querySelector(sel).click(), button); await still(page); };
      const press = async (value) => { await show(); await inBoard(page, (r, sel) => r.querySelector(sel).click(), `.over .prow[data-value="${value}"]`); await still(page); };
      const state = () => inBoard(page, (r, bar) => ({ n: (r.querySelector(bar + " .fcount") || {}).textContent || "", said: r.querySelector(bar + " .filters").getAttribute("aria-label"), chips: [...r.querySelectorAll(bar + " .fchip")].map((c) => c.dataset.filter) }), bar);
      await show();
      const got = await inBoard(page, (r) => ({ heads: [...r.querySelectorAll(".over .phead")].map((x) => x.textContent), kinds: [...r.querySelectorAll('.over .prow[data-value^="kind:"]')].map((x) => x.dataset.value), who: [...r.querySelectorAll('.over .prow[data-value^="who:"]')].map((x) => x.dataset.value), marks: [...r.querySelectorAll('.over .prow[data-value^="mark:"]')].map((x) => { const g = x.querySelector(".p99-tick"), gb = g.getBoundingClientRect(), xb = x.getBoundingClientRect(); return { value: x.dataset.value, glyph: g.className, words: x.querySelector(".lab").textContent, name: x.getAttribute("aria-label"), mid: Math.abs(gb.top + gb.height / 2 - (xb.top + xb.height / 2)) < 1 }; }) }));
      assert.deepEqual(got.heads, ["Kind", "Mark", "Assigned to"]);
      assert.deepEqual(got.kinds, ["kind:", "kind:bug", "kind:feature", "kind:task"]);
      assert.deepEqual(got.who, ["who:ada.lovelace", "who:grace.hopper"]);
      assert.deepEqual(got.marks, [["check", "Worked"], ["cross", "Didn't work"], ["none", "Unmarked"]].map(([value, name]) => ({ value: "mark:" + value, glyph: "p99-tick " + value, words: "", name, mid: true })));
      await page.keyboard.press("Escape");
      await still(page);
      assert.deepEqual(await state(), { n: "", said: "Filters", chips: [] });
      if (!phone) assert.ok(await inBoard(page, (r, bar) => [...r.querySelector(bar).children].every((x) => x.getBoundingClientRect().right <= innerWidth), bar), "the bar fits");
      await press("mark:cross");
      assert.ok(await inBoard(page, (r) => { const c = [...r.querySelectorAll(".p99-card")]; return c.length > 0 && c.every((x) => !!x.querySelector(".p99-tick.cross")); }), "only crossed cards stay");
      assert.match(await page.evaluate(() => location.search), /mark=cross/);
      await press("kind:bug");
      assert.deepEqual(await state(), { n: "2", said: "Filters, 2 on", chips: ["kind", "mark"] });
      assert.ok(await inBoard(page, (r) => [...r.querySelectorAll(".p99-card")].every((x) => x.dataset.kind === "bug" && !!x.querySelector(".p99-tick.cross"))));
      await inBoard(page, (r, bar) => r.querySelector(bar + ' .fchip[data-filter="kind"]').click(), bar);
      await still(page);
      assert.deepEqual((await state()).chips, ["mark"], "a chip clears its own filter");
      await press("mark:cross");
      assert.deepEqual(await keys(page), all, "a second press shows every card");
      await press("mark:none");
      assert.ok(await inBoard(page, (r) => { const c = [...r.querySelectorAll(".p99-card")]; return c.length > 0 && c.every((x) => !x.querySelector(".p99-tick.check,.p99-tick.cross")); }), "the empty circle keeps the unmarked cards");
      await press("who:ada.lovelace");
      assert.equal((await state()).n, "2");
      await show();
      await inBoard(page, (r) => r.querySelector('.over [data-act="clear"]').click());
      await still(page);
      assert.deepEqual([await keys(page), (await state()).n], [all, ""], "Clear filters shows every card");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("Filters and a card's actions open as the one drop-down under their button: rounded panel, rounded rows, a tick on the chosen row, icons at the left, and the keyboard", async () => {
  const { ctx, page, errors } = await open(1000, 900);
  try {
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".top .filters"), null, { timeout: 5000 });
    await inBoard(page, (r) => { const b = r.querySelector(".top .filters"); b.focus(); b.click(); });
    await still(page);
    const kinds = await inBoard(page, (r) => {
      const b = r.querySelector(".top .filters");
      const d = r.querySelector(".over.drop .dialog.drop");
      const rows = [...d.querySelectorAll('.prow[data-value^="kind:"]')];
      const db = d.getBoundingClientRect(), bb = b.getBoundingClientRect();
      return { expanded: b.getAttribute("aria-expanded"), radius: getComputedStyle(d).borderTopLeftRadius, shadow: getComputedStyle(d).boxShadow !== "none", scrim: getComputedStyle(r.querySelector(".over.drop")).backgroundColor,
        rowRadius: getComputedStyle(rows[0]).borderTopLeftRadius, ticks: rows.map((x) => !!x.querySelector(".tick")), marks: rows.slice(1).every((x) => !!x.querySelector(".kg svg")),
        under: db.top >= bb.bottom && db.top - bb.bottom <= 8, header: getComputedStyle(d.querySelector(".dh")).display };
    });
    assert.deepEqual({ ...kinds, rowRadius: "" }, { expanded: "true", radius: "12px", shadow: true, scrim: "rgba(0, 0, 0, 0)", rowRadius: "", ticks: [true, false, false, false], marks: true, under: true, header: "none" });
    assert.ok(parseFloat(kinds.rowRadius) >= 6, `rounded rows: ${kinds.rowRadius}`);
    await page.keyboard.press("t");
    await page.keyboard.press("Enter");
    await still(page);
    assert.deepEqual(await inBoard(page, (r) => [!!r.querySelector(".over"), r.querySelector(".top .fchip").textContent, r.querySelector(".top .filters").getAttribute("aria-expanded"), r.activeElement === r.querySelector(".top .filters")]), [false, "Task", "false", true], "typing a letter and Enter picks that kind, closes the drop-down and leaves the keyboard on Filters");
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-14"] .more').click());
    await still(page);
    const acts = await inBoard(page, (r) => {
      const d = r.querySelector(".over.drop .dialog.drop");
      return [...d.querySelectorAll(".prow")].map((x) => [x.dataset.value, (x.querySelector(".lab") || { textContent: "" }).textContent.trim(), !!x.querySelector("svg.i"), x.firstElementChild.matches(".p99-tick") ? x.firstElementChild.className : ""]);
    });
    assert.deepEqual(acts.map((a) => a[0]), ["move", "drop", "check", "cross", "pin", "copy"]);
    assert.ok(acts.every((a) => !/^[✓✕○]/.test(a[1])), "plain labels: " + JSON.stringify(acts));
    assert.deepEqual(acts.map((a) => a[3] || (a[2] ? "icon" : "")), ["icon", "icon", "p99-tick check", "p99-tick cross", "icon", "icon"], "check and cross lead with the card's own mark, the rest with their icon");
    await page.keyboard.press("Escape");
    await still(page);
    assert.equal(await inBoard(page, (r) => !!r.querySelector(".over")), false);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

function statusBoard(state) {
  const at = new Date(Date.now() - 60000).toISOString();
  const cards = CARDS.map((c) => c.key === "TSK-1" && state ? { ...c, handling: { state, on: state === "waiting" ? ADA.username : null, at } } : c);
  return { board: { lanes: LANES }, cards, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
}

const footing = (page) => inBoard(page, (r) => {
  const a = r.querySelector('.tile[data-key="TSK-1"]'), b = r.querySelector('.tile[data-key="TSK-6"]');
  const A = a.getBoundingClientRect(), B = b.getBoundingClientRect();
  const say = a.querySelector(".say"), shim = say && say.querySelector(".shim");
  const S = say && say.getBoundingClientRect(), T = shim && shim.getBoundingClientRect();
  const cs = getComputedStyle(a);
  return {
    h: A.height, next: B.top, said: say ? say.dataset.said : null, text: shim ? shim.textContent : null,
    inside: !S || (S.left >= A.left - 0.01 && S.right <= A.right + 0.01 && S.top >= A.top && Math.abs(S.bottom - (A.bottom - parseFloat(cs.borderBottomWidth))) < 0.6),
    whole: !shim || (shim.scrollWidth <= shim.clientWidth + 0.5 && T.top >= S.top && T.bottom <= S.bottom + 0.5),
    sweeps: !shim || getComputedStyle(shim).animationName === "shim",
  };
});

async function turn(page, o, state, words) {
  o.board = statusBoard(state);
  await film(page, (r) => {
    const a = r.querySelector('.tile[data-key="TSK-1"]'), b = r.querySelector('.tile[data-key="TSK-6"]');
    return a && b ? { h: a.getBoundingClientRect().height, next: b.getBoundingClientRect().top, op: a.querySelector(".say") ? Number(getComputedStyle(a.querySelector(".say")).opacity) : -1 } : null;
  });
  o.lines.at(-1).send(JSON.stringify({ host: "shop.example.com", type: "handling", key: "TSK-1", at: AT, by: { name: ADA.name, username: ADA.username, agent: true } }));
  await page.waitForFunction((words) => {
    const say = document.querySelector("p99-root.app-board").shadowRoot.querySelector('.tile[data-key="TSK-1"] .say');
    const op = say ? Number(getComputedStyle(say).opacity) : 0;
    return words === null ? op === 0 : op === 1 && say.querySelector(".shim").textContent === words;
  }, words, { timeout: 20000 });
  await filmedAtLeast(page, 30);
  return filmed(page);
}

for (const [w, hgt, phone, name] of [[1440, 900, false, "wide"], [1032, 1376, true, "tablet"], [393, 852, true, "phone"]]) {
  test(`${name}: Claude's status is a shimmering footer at the card's foot, and the card grows by it smoothly`, async () => {
    const o = { board: statusBoard(null) };
    const { ctx, page, errors } = await open(w, hgt, phone, o);
    try {
      await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-live")?.dataset.state === "live", null, { timeout: 30000 });
      const bare = await footing(page);
      assert.equal(bare.said, null, "no footer without a status");
      for (const [state, text] of [["working", "working on it"], ["waiting", "waiting on @ada.lovelace"], [null, null]]) {
        const frames = await turn(page, o, state, text);
        const got = await footing(page);
        assert.ok(frames.length > 20, `frames filmed: ${frames.length}`);
        const foot = got.h - bare.h;
        assert.ok(state ? foot > 20 && foot < 30 : Math.abs(foot) < 0.01, `${state}: the card is ${got.h}, bare ${bare.h}`);
        assert.ok(Math.abs(got.next - bare.next - foot) < 0.6, `${state}: the card below follows: ${got.next} from ${bare.next}`);
        if (state !== "waiting") assert.ok(frames.some((f) => f.h > bare.h + 1 && f.h < bare.h + 22), `${state}: the height eases: ${[...new Set(frames.map((f) => f.h))]}`);
        if (state === "working") assert.ok(frames.some((f) => f.op > 0.02 && f.op < 0.98), `the footer eases in: ${[...new Set(frames.map((f) => f.op.toFixed(2)))]}`);
        if (state === null) assert.ok(frames.some((f) => f.op > 0.02 && f.op < 0.98), `the footer eases out: ${[...new Set(frames.map((f) => f.op.toFixed(2)))]}`);
        assert.equal(got.text, text === null ? (got.said === "out" ? "waiting on @ada.lovelace" : null) : text);
        assert.ok(got.inside, "the footer lies inside the card, on its bottom edge");
        assert.ok(got.whole, "the status text is whole on the footer");
        assert.ok(got.sweeps, "the status text shimmers");
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("two cards' shimmers are out of step, each with its own pace", async () => {
  const { ctx, page, errors } = await open(1440, 900, false, { board: askedBoard(false) });
  try {
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".tile .say .shim").length >= 2);
    const got = await inBoard(page, (r) => [...r.querySelectorAll(".tile .say .shim")].map((x) => { const tm = x.getAnimations()[0].effect.getComputedTiming(); return { pace: getComputedStyle(x).animationDuration, at: ((tm.localTime - tm.delay) % tm.duration) / tm.duration }; }));
    assert.equal(got.length, 2);
    assert.notEqual(got[0].pace, got[1].pace, "each card has its own pace");
    assert.ok(Math.abs(got[0].at - got[1].at) > 0.05, `the bands are apart: ${got[0].at} and ${got[1].at}`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("who reacted names each giver with their agent's own mark in the tip, and the button keeps its emoji and count", async () => {
  const by = [{ name: ADA.name, username: ADA.username, agent: true, via: "codex" }, { name: GRACE.name, username: GRACE.username, agent: true, via: null }, { name: "Alan Turing", agent: false, via: null }];
  const { ctx, page, errors } = await open(1440, 900, false, { reactions: [{ emoji: "👍", count: 3, mine: false, by }, { emoji: "🎉", count: 1, mine: false, by: by.slice(2) }] });
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
    const pill = page.locator(".p99-panel.is-open .p99-react").first();
    await pill.waitFor();
    assert.equal(await pill.getAttribute("aria-label"), "Ada Lovelace ⬡ Codex, Grace Hopper ✻, and Alan Turing reacted 👍");
    assert.equal(await pill.textContent(), "👍3");
    assert.equal(await pill.locator(".p99-ai").count(), 0);
    await pill.hover();
    const tip = page.locator("p99-tip .tip[data-on]");
    await tip.waitFor();
    assert.equal(await tip.textContent(), "Ada Lovelace, Grace Hopper, and Alan Turing reacted 👍");
    assert.deepEqual(await tip.locator(".p99-ai").evaluateAll((all) => all.map((e) => [e.dataset.agent, e.getAttribute("aria-label"), Math.round(e.getBoundingClientRect().width), !!e.querySelector("svg")])), [["openai", "Codex for Ada Lovelace", 13, true], ["claude", "Claude for Grace Hopper", 13, true]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [width, height, phone] of [[1428, 1257, false], [2560, 1440, false], [1032, 1376, true], [1376, 1032, true], [390, 844, true]]) test(`${width}x${height}: a lane whose cards all fit has no scroll bar, an empty lane has none, and no card covers the next`, async () => {
  const few = CARDS.filter((c) => ["new", "in-progress"].includes(c.status)).slice(0, 5).map((c) => ({ ...c, title: `${c.title}: the full specification and every sheet that goes with it` }));
  const board = { board: { lanes: LANES }, cards: few, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
  const { ctx, page, errors } = await open(width, height, phone, { board });
  try {
    const got = await inBoard(page, (r) => [...r.querySelectorAll(".p99-col .cards")].map((list) => {
      const tiles = [...list.querySelectorAll(".p99-card")].map((t) => t.getBoundingClientRect());
      return { cards: tiles.length, over: list.scrollHeight - list.clientHeight, bar: list.offsetWidth - list.clientWidth, covers: tiles.filter((t, i) => i && t.top < tiles[i - 1].bottom).length };
    }));
    assert.ok(got.some((l) => l.cards > 1) && got.some((l) => l.cards === 0), `${width}: lanes with cards and without`);
    for (const l of got) assert.ok(l.over <= 0 && l.bar === 0 && l.covers === 0, `${width}x${height}: ${JSON.stringify(got)}`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [width, height, phone] of [[1428, 1257, false], [1032, 1376, true], [852, 393, true], [390, 844, true]]) test(`${width}x${height}: every card on the board is as tall as what it holds: one line of title or two, and never more`, async () => {
  const titles = ["Short", "A title that runs to two whole lines on a card of this width, no more", "A title so long that it would need four lines on any card of this board, and so it ends in an ellipsis after the second line of them, always"];
  const cards = CARDS.map((c, i) => ({ ...c, title: titles[i % 3] }));
  const board = { board: { lanes: LANES }, cards, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1" };
  const { ctx, page, errors } = await open(width, height, phone, { board });
  try {
    const got = await inBoard(page, (r) => [...r.querySelectorAll(".p99-col .p99-card")].filter((t) => t.checkVisibility() && t.getBoundingClientRect().height).map((t) => {
      const b = (s) => t.querySelector(s).getBoundingClientRect(), title = t.querySelector(".t"), f = b(".f"), T = t.getBoundingClientRect();
      return { h: Math.round(T.height * 10) / 10, lines: Math.round(b(".t").height / parseFloat(getComputedStyle(title).lineHeight)), hole: f.top - b(".t").bottom, foot: T.bottom - f.bottom };
    }));
    assert.ok(got.length > 5);
    assert.ok(got.every((x) => x.hole < 12 && x.foot < 16), `no hole: ${JSON.stringify(got)}`);
    assert.deepEqual([...new Set(got.map((x) => x.lines))].sort(), [1, 2]);
    assert.ok(Math.max(...got.filter((x) => x.lines === 1).map((x) => x.h)) < Math.min(...got.filter((x) => x.lines === 2).map((x) => x.h)));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

function fullBoard(more = {}) {
  const at = new Date(Date.now() - 60000).toISOString();
  const by = (username, agent, via) => ({ username, name: username, agent, via: agent ? via : null, at });
  const people = [by("ada.lovelace", true, "claude"), by("grace.hopper", true, "codex"), by("alan.turing"), by("edsger"), by("barbara"), by("donald"), by("ada.lovelace"), by("grace.hopper")];
  const due = new Date(Date.now() + 864e5).toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);
  const cards = CARDS.map((c, i) => (c.key === "TSK-4" ? { ...c, key: "IMP-12804", kind: "improvement", project: LONG, mark: "check", people, changed_by: people[0], changed_at: at, comments: 1284, due, handling: { state: "waiting", on: ADA.username, at } } : { ...c, comments: [0, null, 12][i % 3], due: i % 4 ? null : due }));
  const done = { ...CARDS[0], key: "TSK-90", status: "done", label: "Done", mark: "check", done_at: at, due: "2026-12-24", due_from: "2026-12-20" };
  return { board: { lanes: LANES }, cards: [...cards, done], projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1", today, pins: { "IMP-12804": at }, ...more };
}

const seenRows = (page) => inBoard(page, (r) => [...r.querySelectorAll(".lanes .tile")].filter((e) => e.checkVisibility()).map((e) => {
  const T = e.getBoundingClientRect(), cs = getComputedStyle(e);
  const parts = [".kg", ".key", ".h .p99-tick", ".h .p99-card-due", ".more", ".t", ".chip-p", ".talk", ".ago", ".pk", ".cloud", ".pinmark", ".f > .who", ".say"];
  const at = Object.fromEntries(parts.map((s) => [s, e.querySelector(s)]).filter(([, x]) => x && x.checkVisibility()).map(([s, x]) => { const b = x.getBoundingClientRect(); return [s, { l: b.left, r: b.right, t: b.top, b: b.bottom, cut: x.scrollWidth > x.clientWidth + 1 && s !== ".chip-p" && s !== ".t" && s !== ".more" }]; }));
  const names = Object.keys(at).filter((s) => s !== ".pk" || cs);
  const over = [];
  names.forEach((a, i) => names.slice(i + 1).forEach((b) => { if (Math.min(at[a].r, at[b].r) - Math.max(at[a].l, at[b].l) > 0.6 && Math.min(at[a].b, at[b].b) - Math.max(at[a].t, at[b].t) > 0.6) over.push(a + " on " + b); }));
  return { key: e.dataset.key, w: T.width, h: T.height, names, over, out: names.filter((s) => at[s].l < T.left || at[s].r > T.right + 0.5 || at[s].b > T.bottom + 0.5), cut: names.filter((s) => at[s].cut), due: (e.querySelector(".h .p99-card-due .el") || {}).textContent || "", tip: (e.querySelector(".p99-card-due") || { getAttribute: () => "" }).getAttribute("data-tip") || (e.querySelector(".p99-card-due") || {}).title || "", talk: (e.querySelector(".talk") || { getAttribute: () => null }).getAttribute("aria-label") };
}));

for (const [w, hgt, phone, name] of [[1914, 1080, false, "six lanes at 260"], [1440, 900, false, "300 px lanes"], [844, 390, true, "a phone on its side"], [390, 844, true, "a phone"]]) {
  test(`${name}: every card is as tall as what it holds, its rows never meet, and the busiest card shows all it holds`, async () => {
    const { ctx, page, errors } = await open(w, hgt, phone, { board: fullBoard() });
    try {
      await inBoard(page, (r) => r.querySelectorAll('.tile[data-key="IMP-12804"]').forEach((e) => { e.setAttribute("data-picked", ""); const cloud = document.createElement("span"); cloud.className = "cloud"; cloud.style.cssText = "flex:none;width:16px;height:16px"; if (!e.querySelector(".cloud")) e.querySelector(".pinmark").before(cloud); }));
      if (phone && w < 700) { await inBoard(page, (r) => r.querySelector('.lanetabs [data-lane="validating"]').click()); await page.waitForTimeout(700); }
      const got = await seenRows(page);
      assert.ok(got.filter((x) => !x.names.includes(".say")).every((x) => x.h < 150), JSON.stringify(got.filter((x) => x.h >= 150 && !x.names.includes(".say"))));
      for (const x of got) assert.deepEqual([x.over, x.out, x.cut], [[], [], []], `${x.key} at ${x.w}`);
      const full = got.find((x) => x.key === "IMP-12804");
      for (const part of [".kg", ".key", ".h .p99-tick", ".more", ".chip-p", ".talk", ".pk", ".cloud", ".pinmark", ".ago", ".f > .who", ".say"]) assert.ok(full.names.includes(part), `${part} shows`);
      assert.equal(full.talk, "1,284 comments");
      assert.equal(got.find((x) => x.key === "TSK-1").talk, null, "no comments, no sign");
      assert.equal(got.find((x) => x.key === "TSK-2").talk, null, "an unknown count shows nothing, never zero");
      const done = got.find((x) => x.key === "TSK-90");
      assert.deepEqual([done.due, done.tip], ["Dec 24", "Due Sun, Dec 20 to Thu, Dec 24"], "a done card keeps day and month, the span is in the tip");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

for (const [w, phone] of [[1440, false], [390, true]]) for (const role of ["owner", "viewer"]) test(`${w}, ${role}: New card stands on New alone and in the bar, on the raised + of every phone page, and nowhere for a viewer`, async () => {
  const { ctx, page, errors } = await open(w, 844, phone, { role });
  try {
    const got = await inBoard(page, (r) => ({ lanes: [...r.querySelectorAll(".lane-add")].map((e) => e.closest(".p99-col").dataset.word), bar: r.querySelectorAll(".top .p99-board-new").length, fab: r.querySelector(".fab").checkVisibility() }));
    assert.deepEqual(got, role === "viewer" ? { lanes: [], bar: 0, fab: false } : phone ? { lanes: [], bar: 0, fab: true } : { lanes: ["new"], bar: 1, fab: false }, `${w} ${role}`);
    if (phone && role === "owner") {
      const mid = await inBoard(page, (r) => { const f = r.querySelector(".fab").getBoundingClientRect(); return [Math.abs(f.left + f.width / 2 - innerWidth / 2) < 1, [...r.querySelectorAll(".tabs button")].every((b) => { const x = b.getBoundingClientRect(); return x.right <= f.left || x.left >= f.right; }), f.top < r.querySelector(".tabs").getBoundingClientRect().top]; });
      assert.deepEqual(mid, [true, true, true], "in the middle of the tabs, raised, over none of them");
      await inBoard(page, (r) => r.querySelector('.tabs [data-go="waiting"]').click());
      await still(page);
      assert.equal(await inBoard(page, (r) => r.querySelector(".fab").checkVisibility()), true);
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a change that has not reached the space yet puts the crossed cloud on its card, and the answer takes it off", async () => {
  let let_go;
  const held = new Promise((done) => { let_go = done; });
  const { ctx, page, errors } = await open(1440, 900, false, { hold: held });
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').focus());
    await page.keyboard.press("m");
    await page.keyboard.press("2");
    const cloud = (want) => page.waitForFunction((want) => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.p99-col[data-word="planned"] .p99-card[data-key="TSK-1"] .cloud[aria-label="Waiting to be sent"]') === want, want, { timeout: 5000 });
    await cloud(true);
    let_go();
    await cloud(false);
    assert.deepEqual(errors, []);
  } finally {
    let_go();
    await ctx.close();
  }
});
});
