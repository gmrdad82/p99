import { DOOR, serveFront } from "./front-stage.mjs";

export const SPACES = [
  { handle: "northwind", name: "Northwind", url: "https://99.example.com/_p99/", prefix: "TSK" },
  { handle: "lab", name: "Ada Lab", url: "https://lab.example.com/_p99/", prefix: "LAB" },
  { handle: "docs", name: "Docs Desk", url: "https://docs.example.com/_p99/", prefix: "DOC" },
];
export const MORE_SPACES = [
  { handle: "harbor", name: "Harbor Lab", url: "https://harbor.example.com/_p99/", prefix: "HAR" },
  { handle: "moss", name: "Moss Office", url: "https://moss.example.com/_p99/", prefix: "MOS" },
  { handle: "pine", name: "Pine Club", url: "https://pine.example.com/_p99/", prefix: "PIN" },
  { handle: "quarry", name: "Quarry Works", url: "https://quarry.example.com/_p99/", prefix: "QUA" },
];
const ALL = SPACES.concat(MORE_SPACES);
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const PROJECTS = ["Checkout", "Catalog"];
const AT = "2026-12-01T09:00:00.000Z";

function cards(space, at) {
  return Array.from({ length: 6 }, (_, i) => {
    const n = i + 1, lane = LANES[(i + at) % 3];
    return {
      key: `${space.prefix}-${n}`, kind: ["video", "bug", "task", "improvement", "question", "feature"][(n + at) % 6], project: PROJECTS[n % 2], mark: null, status: lane.word, label: lane.label, lane: n,
      title: `${space.name} card ${n} on the sample shop`, assignee: [ADA, GRACE][n % 2].username, due: n === 2 ? "2026-12-24" : null,
      order: String(n / 1000).padEnd(6, "0"), changed_at: AT, done_at: null, changed_by: { name: GRACE.name, username: GRACE.username, agent: false, via: null },
    };
  });
}

function answer(space, at, path, extra) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: cards(space, at), projects: PROJECTS, tints: [null, null], actives: [true, true], cursor: "c1", ...(extra || {}) };
  if (route === "/people") return { people: [{ ...ADA, role: "owner", avatar: null, projects: null }, { ...GRACE, role: "editor", avatar: null, projects: null }] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  const card = /^\/issues\/([A-Z]+-\d+)$/.exec(route);
  if (card) {
    const c = cards(space, at).find((x) => x.key === card[1]);
    if (c) return { issue: { ...c, id: c.lane, body: `Also see [the next one](${DOOR}/${space.handle}/${space.prefix}-2).`, stage: c.status, host: "shop.example.com", created_at: AT, updated_at: AT, reporter: ADA, assignee: null, markable: false, editable: true, page: {} }, comments: [], events: [], attachments: [] };
  }
  if (route === "/space") return { space: { slug: space.handle, name: space.name }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 0 })) };
  return {};
}

export async function openSpaces(browser, { width, height, phone = false, look = "light", path = "/", scale = 1, colours = { northwind: 0, lab: 2, docs: 5, harbor: 7, moss: 3, pine: 9, quarry: 1 }, boards = {}, pictures = null, prefs = {}, folds = false, count = 3, ribbon = false, slugs = {}, init = null, reply = null, door = null }) {
  const SPACES = ALL.slice(0, count);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: look, hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(([look, handles]) => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:look", look);
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    for (const h of handles) localStorage.setItem("p99:door:" + h, "space-token-" + h);
  }, [look, SPACES.map((s) => s.handle)]);
  if (init) await ctx.addInitScript(init);
  if (!ribbon) await ctx.addInitScript(() => localStorage.setItem("p99:ribbon", "off"));
  if (folds) await ctx.addInitScript(() => { localStorage.setItem("p99:forgotten", "open"); localStorage.setItem("p99:archived", "open"); });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const lines = [];
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { lines.push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    const at = SPACES.findIndex((s) => req.url().startsWith(s.url));
    if (at >= 0) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const pic = pictures && pictures(SPACES[at], url.pathname.replace(/^\/_p99\/api/, "") + url.search);
      if (pic) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "image/png" }, body: pic });
      const own = reply && reply(SPACES[at], req.method(), url.pathname.replace(/^\/_p99\/api/, ""), req.postData(), url.search);
      if (own) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(own) });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(req.method() === "GET" ? answer(SPACES[at], at, url.pathname + url.search, boards[SPACES[at].handle]) : { ok: true }) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    const early = door && door(req.method(), url.pathname);
    if (early) return Promise.resolve(early).then((d) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) })).catch(() => {});
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: SPACES.map((s) => ({ handle: s.handle, name: s.name, url: s.url, slug: slugs[s.handle] || s.handle })) }) });
    if (url.pathname === "/id/api/prefs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prefs: { space_colours: colours, ...prefs } }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    if (SPACES.some((s) => url.pathname === "/" + s.handle || url.pathname.startsWith("/" + s.handle + "/"))) return serveFront(route, new URL("/", DOOR));
    return serveFront(route, url);
  });
  await page.goto(DOOR + path);
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .tile").length >= 3;
  }, null, { timeout: 30000 });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  return { ctx, page, errors, lines };
}

export const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
