import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOOR, serveFront } from "../../../worker/test/front-stage.mjs";
import { launch } from "../../../worker/test/sheet-stage.mjs";

export { DOOR, launch };

const here = fileURLToPath(new URL(".", import.meta.url));
const demo = fileURLToPath(new URL("../../../core/demo/", import.meta.url));
const NOW = Date.parse("2026-12-19T10:00:00Z");
const TODAY = "2026-12-19";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const ago = (m) => new Date(NOW - m * 60000).toISOString();
const day = (n) => new Date(Date.parse(TODAY) + n * 86400000).toISOString().slice(0, 10);

export function busy() {
  const all = read(join(demo, "sample.json"));
  const more = read(join(here, "cards.json"));
  const cards = [...all.cards];
  for (const c of more.cards) {
    const at = cards.findIndex((x) => x.key === c.key && x.space === c.space);
    if (at >= 0) cards[at] = { ...cards[at], ...c };
    else cards.unshift(c);
  }
  return { ...all, projects: [...all.projects, ...more.projects], cards, waiting: [...more.waiting, ...all.waiting], picked: more.picked };
}

const DATA = busy();
const baseOf = (slug) => `https://${slug}.example.com/_p99/`;
const people = new Map(DATA.people.map((p) => [p.username, p]));
const by = (who, agent = false, via = null) => {
  const p = people.get(who);
  return { name: p ? p.name : who, username: who, agent: !!agent, via: agent ? via || "claude" : null, avatar: `/_p99/api/avatars/${who}?v=1` };
};

function took(c) {
  const did = [c.last, ...(c.people || []), ...(c.comments || []), ...(c.events || []), { who: c.reporter, ago: c.created, agent: c.agent, via: c.via }].filter(Boolean).sort((a, b) => a.ago - b.ago);
  const seen = new Set();
  return did.map((p) => ({ ...by(p.who, p.agent, p.via), at: ago(p.ago) })).filter((p) => {
    const id = p.username + "/" + (p.agent ? p.via : "");
    return !seen.has(id) && seen.add(id);
  });
}

function shown(c, n) {
  const took_part = took(c);
  const { at, ...last } = took_part[0];
  const lane = DATA.lanes.find((l) => l.lane === c.lane);
  return {
    key: c.key, kind: c.kind, project: c.project, status: c.lane, label: lane.label, lane: c.lane === "done" ? null : n, title: c.title, host: "shop.example.com",
    assignee: c.assignee || null, order: String(n + 1).padStart(4, "0"), created_at: ago(c.created), changed_at: at, done_at: c.lane === "done" ? ago(c.done ?? c.created) : null,
    changed_by: last, people: took_part, comments: c.comment_count ?? (c.comments || []).length, mark: c.mark || null, due: c.due === undefined || c.due === null ? null : day(c.due), due_from: null,
    ...(c.queued ? { unsent: true } : {}),
    ...(c.handling ? { handling: { state: c.handling.state, on: c.handling.on || null, at: ago(c.handling.ago) } } : {}),
  };
}

const cardsOf = (space) => DATA.cards.filter((c) => c.space === space);

function board(space, count) {
  const cards = cardsOf(space).map(shown);
  const projects = DATA.projects.filter((p) => p.space === space && !p.archived);
  const waits = DATA.waiting.filter((w) => w.space === space);
  const known = cards.map(({ comments, ...c }) => (count ? { ...c, comments } : c));
  return {
    board: { lanes: DATA.lanes.map((l) => ({ word: l.lane, label: l.label, closes: l.lane === "done" })) },
    cards: known, projects: projects.map((p) => p.name), tints: projects.map((p) => p.tint), actives: projects.map((p) => !p.quiet), archived: DATA.projects.filter((p) => p.space === space && p.archived).map((p) => p.name),
    mentioned: waits.filter((w) => w.reason === "mention" || w.reason === "reply").map((w) => w.key),
    asks: Object.fromEntries(waits.filter((w) => w.ask).map((w) => [w.key, w.ask])),
    waits: Object.fromEntries(waits.filter((w) => ["mention", "reply", "ask"].includes(w.reason)).map((w) => [w.key, { reason: w.reason, at: ago(300) }])),
    pins: Object.fromEntries(waits.filter((w) => w.pinned !== undefined).map((w) => [w.key, ago(w.pinned)])),
    seen: [], due: waits.filter((w) => w.reason === "due").map((w) => w.key), today: TODAY, cursor: "c|1", took_part: true, comment_counts: true,
  };
}

function thread(space, key) {
  const c = cardsOf(space).find((x) => x.key === key);
  if (!c) return null;
  const card = shown(c, 1);
  return {
    issue: { ...card, assignee: c.assignee ? by(c.assignee) : null, stage: c.lane, body: c.body || "", markable: c.lane === "validating" || c.lane === "done", updated_at: card.changed_at, reporter: by(c.reporter, c.agent, c.via) },
    comments: (c.comments || []).map((m) => ({ id: m.id, parent_id: m.parent ?? null, body: m.body, author: by(m.who, m.agent, m.via), internal: !!m.internal, created_at: ago(m.ago), mentions: [], reactions: (m.reactions || []).map((r) => ({ emoji: r.emoji, count: r.count, mine: r.mine, by: r.by, givers: r.givers || [] })), attachments: [] })),
    events: (c.events || []).map((e) => ({ kind: "title", at: ago(e.ago), actor: `${e.who}@example.com`, by: by(e.who, e.agent, e.via), detail: { from: "", to: c.title } })),
    attachments: [],
  };
}

function answer(space, method, path, o) {
  const url = new URL(path, "https://stub");
  const route = url.pathname.replace(/^\/_p99\/api/, "");
  const me = { ...by(DATA.me), email: DATA.email, role: o.role || "owner", manager: (o.role || "owner") === "owner", version: "draft", space_order: [], email_me: true };
  if (method !== "GET") return { ok: true };
  if (route === "/me" || route === "/me/profile") return me;
  if (route === "/board") return board(space, !o.unknown);
  const held = /^\/issues\/([A-Za-z]+-\d+)$/.exec(route);
  if (held) return thread(space, held[1]);
  const list = DATA.people.map((p) => ({ ...by(p.username), email: `${p.username}@example.com`, role: p.role, projects: null }));
  if (route === "/people" || route === "/assignees") return { people: list };
  if (route === "/codes") return { codes: list.map((p, n) => ({ ...p, id: n + 1, self: p.username === DATA.me, pending: false, resend: true })), projects: DATA.projects.filter((p) => p.space === space).map((p) => p.name), space: true };
  if (route === "/space") return { space: { slug: space, name: DATA.spaces.find((s) => s.slug === space).name }, projects: DATA.projects.filter((p) => p.space === space && !p.archived).map((p) => ({ name: p.name, open: cardsOf(space).filter((c) => c.project === p.name && c.lane !== "done").length, closed: 3, tint: p.tint })) };
  if (route === "/labels" || route === "/lanes") return { labels: DATA.lanes.map((l) => ({ name: l.label, closes: l.lane === "done" })) };
  if (route === "/projects") return { projects: DATA.projects.filter((p) => p.space === space).map((p) => ({ name: p.name })) };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/issues") return { issues: [], items: [], next: null };
  if (route === "/cards/waiting") return { cards: [] };
  if (route === "/connections") return { connections: [], everyone: true };
  return {};
}

export async function open(browser, { width, height, look = "light", touch = false, scale = 1, path = "/", role = "", unknown = false, text = 0, signedIn = true, settle = 500 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: look, hasTouch: touch, isMobile: touch, reducedMotion: "reduce", timezoneId: "Europe/Madrid", locale: "en-GB" });
  await ctx.addInitScript(([look, spaces, email]) => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:look", look);
    localStorage.setItem("p99:notice-asked", "1");
    localStorage.setItem("p99:ribbon", "off");
    if (!email) return;
    localStorage.setItem("p99:door", JSON.stringify({ token: "sample-door", email }));
    for (const s of spaces) localStorage.setItem("p99:door:" + s, "sample-" + s);
  }, [look, DATA.spaces.map((s) => s.slug), signedIn ? DATA.email : ""]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (value) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(value) });
    const space = DATA.spaces.find((s) => req.url().startsWith(baseOf(s.slug)));
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (space) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const face = /\/avatars\/([a-z.]+)$/.exec(url.pathname);
      if (face && people.has(face[1])) return route.fulfill({ status: 200, headers: cors, contentType: "image/png", body: readFileSync(join(demo, "faces", people.get(face[1]).face)) });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(space.slug, req.method(), url.pathname + url.search, { role, unknown }) ?? {}) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return json({ email: DATA.email, spaces: DATA.spaces.map((s) => ({ handle: s.slug, name: s.name, url: baseOf(s.slug), slug: s.slug, tint: s.tint })) });
    if (url.pathname === "/id/api/prefs") return json({ prefs: { notice_asked: true, space_colours: Object.fromEntries(DATA.spaces.map((s) => [s.slug, s.tint])) } });
    if (url.pathname === "/id/api/profile") return json({ profile: { ...by(DATA.me), avatar: null, email: DATA.email, chosen: true } });
    if (url.pathname === "/id/api/signins") return json({ signins: [{ id: "a1", device: "Chrome on Linux", at: ago(700), seen_at: ago(1), expires_at: ago(-9000), current: true }] });
    if (url.pathname === "/id/api/connections") return json({ connections: [], connect: DATA.connections.connect });
    if (/^\/[a-z0-9-]+(\/[A-Za-z]+-\d+)?\/?$/.test(url.pathname) && !url.pathname.startsWith("/_p99") && !existsSync(join(here, "../../../worker/src/web", url.pathname))) {
      return serveFront(route, new URL("/", url));
    }
    return serveFront(route, url);
  });
  await page.goto(DOOR + path);
  if (text) await page.addStyleTag({ content: `:root{font-size:${text}px}` });
  await page.waitForTimeout(settle);
  return { ctx, page, errors };
}

export const boardShown = (page, least = 3) => page.waitForFunction((least) => {
  const r = document.querySelector("p99-root.app-board")?.shadowRoot;
  return !!r && r.querySelectorAll(".p99-card[data-id]").length >= least;
}, least, { timeout: 30000 });

export const cardShown = (page) => page.waitForFunction(() => !!document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open [data-view=item] .p99-thread"), null, { timeout: 30000 });

export const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), ["(" + String(fn) + ")", arg]);
