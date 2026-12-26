import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";

export { DOOR, launch };
export const EMAIL = "ada@example.com";
const TODAY = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const AT = "2026-12-01T09:00:00.000Z";
const ADA = { name: "Ada Lovelace", email: EMAIL, username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const HOMES = [{ handle: "northwind", name: "Northwind", prefix: "TSK" }, { handle: "lab", name: "Ada Lab", prefix: "LAB" }].map((s) => ({ ...s, slug: s.handle, url: `https://${s.handle}.example.com/_p99/` }));
const TITLES = ["The basket forgets its lines after a reload", "Prices on the shop page wrap on a phone", "Show the delivery day before paying", "A blank page after signing out", "Sort the catalog by what sold this week", "The invoice shows yesterday's address", "Let a buyer keep two addresses", "The search box loses its first letter"];

const card = (s, n) => {
  const lane = LANES[(n * 3) % 4];
  return {
    key: `${s.prefix}-${n}`, kind: ["bug", "task", "feature"][n % 3], project: ["Checkout", "Catalog"][n % 2], mark: null, status: lane.word, label: lane.label, lane: n, title: TITLES[(n + (s.prefix === "LAB" ? 3 : 0)) % TITLES.length],
    host: "shop.example.com", assignee: ADA.username, due: n === 2 ? new Date(Date.parse(TODAY) + 3 * 864e5).toISOString().slice(0, 10) : null, order: String(n / 1000).padEnd(6, "0"), created_at: AT, changed_at: AT, done_at: null, comments: n % 3,
    changed_by: { name: GRACE.name, username: GRACE.username, agent: false, via: null }, people: [{ ...GRACE, at: AT }],
  };
};

function data() {
  const boards = new Map(HOMES.map((s) => [s.handle, {
    board: { lanes: LANES }, cards: Array.from({ length: 8 }, (_, i) => card(s, i + 1)), projects: ["Checkout", "Catalog"], tints: [0, 4], actives: [true, true], archived: [],
    mentioned: [`${s.prefix}-1`, `${s.prefix}-4`], asks: {}, waits: { [`${s.prefix}-1`]: { reason: "mention", at: AT }, [`${s.prefix}-4`]: { reason: "reply", at: AT } }, pins: {}, seen: [], due: [], today: TODAY, cursor: "c1", took_part: true, comment_counts: true,
  }]));
  const threads = new Map();
  for (const s of HOMES) for (const c of boards.get(s.handle).cards) threads.set(`${s.handle}/${c.key}`, {
    issue: { ...c, assignee: ADA, stage: c.status, markable: false, updated_at: AT, reporter: { ...GRACE, agent: false }, body: "The lines are there until the page is read again.\n\nSeen on the sample shop with two lines in the basket.", commits: [], github: [], projects: ["Checkout", "Catalog"] },
    comments: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, parent_id: null, body: `Note ${i + 1}: the basket still forgets after a reload, twice out of three times.`, author: { ...(i % 2 ? ADA : GRACE), agent: false }, internal: false, created_at: AT, mentions: [], reactions: [] })),
    events: [], attachments: [],
  });
  return { boards, threads };
}

export function world() {
  return { ...data(), email: EMAIL, wait: 0, hold: null, away: false, ended: false, board: null, asked: [] };
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function stand(browser, w, { width = 1440, height = 900, look = "light", phone = width < 600, reduce = false, scale = 1, font = "", root = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: look, hasTouch: phone, isMobile: phone, reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addInitScript(([look, handles, email, font, size]) => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:look", look);
    localStorage.setItem("p99:notice-asked", "1");
    localStorage.setItem("p99:ribbon", "off");
    if (font) localStorage.setItem("p99:font", font);
    if (size) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = size + "px"; });
    if (sessionStorage.getItem("stood")) return;
    sessionStorage.setItem("stood", "1");
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email }));
    for (const h of handles) localStorage.setItem("p99:door:" + h, "space-token-" + h);
  }, [look, HOMES.map((s) => s.handle), w.email, font, root]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { if (w.away) return ws.close(); (w.lines ||= []).push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const s = HOMES.find((x) => req.url().startsWith(x.url));
    const api = s || url.pathname.startsWith("/id/api/");
    if (!s && url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (!api) return serveFront(route, /^\/(northwind|lab)(\/|$)/.test(url.pathname) || /^\/_waiting/.test(url.pathname) ? new URL("/", DOOR) : url);
    const headers = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    w.asked.push(req.method() + " " + url.pathname + url.search);
    const send = (body, status = 200) => route.fulfill({ status, headers, body: JSON.stringify(body) }).catch(() => {});
    if (w.hold) await w.hold;
    if (w.wait) await pause(w.wait);
    if (w.away) return route.abort().catch(() => {});
    if (url.pathname === "/id/api/code") return send({ sent: true }, 202);
    if (url.pathname === "/id/api/check") { w.ended = false; return send({ token: "door-token", email: w.email, spaces: HOMES.map(({ prefix, ...x }) => x) }); }
    if (w.ended) return send({ error: "sign in again" }, 401);
    if (s) {
      const path = url.pathname.replace(/^\/_p99\/api/, "");
      const key = /^\/issues\/([A-Z]+-\d+)$/.exec(path);
      if (req.method() !== "GET") return send(path === "/stream-ticket" ? { ticket: "live" } : { ok: true });
      if (path === "/me") return send({ ...ADA, role: "owner", manager: true, version: "draft" });
      if (path === "/people" || path === "/assignees") return send({ people: [{ ...ADA, role: "owner", projects: null }, { ...GRACE, role: "editor", projects: null }] });
      if (path === "/space") return send({ space: { slug: s.handle, name: s.name }, projects: [{ name: "Checkout", open: 3, closed: 0 }] });
      if (path === "/board") {
        const d = w.boards.get(s.handle), q = url.searchParams.get("q");
        return send(q ? { ...d, cards: d.cards.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())) } : d);
      }
      if (key) return w.threads.has(`${s.handle}/${key[1]}`) ? send(w.threads.get(`${s.handle}/${key[1]}`)) : send({ error: "no such card" }, 404);
      return send({});
    }
    if (url.pathname === "/id/api/spaces") return send({ email: w.email, spaces: HOMES.filter((x) => !w.only || w.only.includes(x.handle)).map(({ prefix, ...x }) => x) });
    if (url.pathname === "/id/api/prefs") return send({ prefs: { notice_asked: true, space_colours: { northwind: 0, lab: 5 } } });
    if (url.pathname === "/id/api/profile") return send({ profile: { ...ADA, email: w.email, chosen: true } });
    return send({});
  });
  return { ctx, page, errors };
}

export const OWN = "https://p99.northwind.example.com";
export async function standOwn(browser, w, { width = 1280, height = 800, look = "light", phone = width < 600 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: look, hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, { ...init, mode: "open" }); };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== OWN) return route.fulfill({ status: 404, body: "" });
    if (/^\/([A-Z]+-\d+)?$/.test(url.pathname)) return route.fulfill({ status: 200, contentType: "text/html", body: ownPage(w.mark) });
    if (!url.pathname.startsWith("/_p99/app/") && !url.pathname.startsWith("/_p99/api/")) return serveFront(route, url);
    w.asked.push(req.method() + " " + url.pathname + url.search);
    const send = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    if (w.hold) await w.hold;
    if (w.away) return route.abort().catch(() => {});
    if (w.ended) return send({ error: "sign in again" }, 401);
    const path = url.pathname.replace(/^\/_p99\/api/, "");
    const key = /^\/issues\/([A-Z]+-\d+)$/.exec(path);
    if (path === "/_p99/app/spaces") return send({ name: ADA.name, space: { slug: "northwind", name: "Northwind" }, switch: [], projects: ["Checkout", "Catalog"], spaces: [], today: TODAY });
    if (path === "/_p99/app/signout") { w.mark = ""; return send({ ok: true }); }
    if (req.method() !== "GET") return send(path === "/stream-ticket" ? { ticket: "live" } : { ok: true });
    if (path === "/me" || path === "/me/profile") return send({ ...ADA, avatar: null, role: "owner", manager: true, version: "draft", space_order: [], space_colours: {}, sort_spaces: "manual", sort_projects: "manual" });
    if (path === "/people" || path === "/assignees") return send({ people: [{ ...ADA, role: "owner", projects: null }, { ...GRACE, role: "editor", projects: null }] });
    if (path === "/space") return send({ space: { slug: "northwind", name: "Northwind" }, projects: ["Checkout", "Catalog"].map((name, tint) => ({ name, hosts: [], tint, open: 3, closed: 0 })) });
    if (path === "/board") return send(w.boards.get("northwind"));
    if (key) return w.threads.has("northwind/" + key[1]) ? send(w.threads.get("northwind/" + key[1])) : send({ error: "no such card" }, 404);
    return send({});
  });
  return { ctx, page, errors };
}
const ownPage = (mark) => `<!doctype html><html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P99</title><link rel="stylesheet" href="/_p99/first.css"><link rel="stylesheet" href="/_p99/app.css"><script type="module" src="/_p99/app.js"></script></head><body><main id="app" class="app" data-screen="${mark ? "spaces" : "signin"}"${mark ? ` data-kept="${mark}"` : ""}>${mark ? '<div class="app-wait" role="status" aria-busy="true"></div>' : ""}</main></body></html>`;

export const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => { const r = document.querySelector("p99-root.app-board")?.shadowRoot; return r ? (0, eval)(src)(r, arg) : null; }, ["(" + String(fn) + ")", arg]);
export const inSheet = (page, fn, arg) => page.evaluate(([src, arg]) => { const r = document.querySelector("p99-root.app-sheet")?.shadowRoot; return r ? (0, eval)(src)(r, arg) : null; }, ["(" + String(fn) + ")", arg]);
export async function until(what, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await fn();
    if (got) return got;
    if (Date.now() > end) throw new Error("never: " + what);
    await pause(15);
  }
}
export const cards = (page) => inBoard(page, (r) => [...r.querySelectorAll(".p99-card[data-key]")].map((c) => c.dataset.key));
export const shown = (page, n = 16) => until(n + " cards", async () => ((await cards(page)) || []).length >= n);
export const shelf = (page) => page.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open("p99-boards", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("b");
  r.onsuccess = () => {
    const d = r.result, all = {}, t = d.transaction("b").objectStore("b").openCursor();
    t.onsuccess = () => { const c = t.result; if (!c) { d.close(); return ok(all); } all[c.key] = c.value; c.continue(); };
  };
}));
export const shelved = (page) => until("both boards kept", async () => { const k = Object.keys(await shelf(page)); return k.some((x) => x.startsWith("northwind|")) && k.some((x) => x.startsWith("lab|")) && k.includes("~prefs"); });
export const calm = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect.getComputedTiming().iterations === Infinity));
