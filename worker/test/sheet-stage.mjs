import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EARLY, darkCss, lookCss, lookModule } from "../src/look.js";

export const repo = fileURLToPath(new URL("../..", import.meta.url));
export const ORIGIN = "https://p99.example.com";
export const KEY = "TSK-213";
const HOST = "shop.example.com";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", username: "ada", avatar: null };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", username: "grace", avatar: null };
const NOW = "2026-12-11T10:00:00.000Z";
const TITLE = "The checkout total keeps the old shipping price after the address changes on the last step";
const PARAGRAPH = "When a shopper changes the delivery address on the last step, the total still shows the shipping price of the first address until the page is reloaded. The order is charged the right amount, so the page and the receipt disagree.";
export const BODY = Array.from({ length: 14 }, (_, n) => `${n + 1}. ${PARAGRAPH}`).join("\n\n");
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp" };

export async function chromium() {
  const require = createRequire(join(repo, "worker", "package.json"));
  const folder = join(require.resolve("playwright/package.json"), "..");
  const loaded = await import(pathToFileURL(join(folder, "index.mjs")).href);
  return loaded.chromium ?? loaded.default.chromium;
}

export async function launch(args = []) {
  return (await chromium()).launch({
    executablePath: process.env.P99_CHROMIUM || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    env: { ...process.env, TMPDIR: process.env.XDG_RUNTIME_DIR || process.env.TMPDIR, PULSE_SERVER: "unix:/nonexistent", PIPEWIRE_REMOTE: "/nonexistent" },
    args: ["--mute-audio", ...args],
  });
}

function files(root) {
  const web = join(root, "worker", "src", "web");
  const read = (name) => readFileSync(join(web, name), "utf8");
  const look = read("look.json");
  const css = lookCss(look) + read("p99.css");
  const tokens = css.slice(0, css.indexOf("[hidden]")).split(":host").join(":root");
  const stamp = (s) => s.split("__P99_VERSION__").join("4.1.0");
  const page = `<!doctype html><html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="text-scale" content="scale"><title>P99</title><style>${stamp(tokens + read("app-first.css") + darkCss(look))}</style><script>${EARLY}</script><link rel="stylesheet" id="app-css" href="/_p99/app.css?v=4.1.0" media="print"><script type="module" src="/_p99/app.js?v=4.1.0"></script></head><body><main id="app" class="app" data-screen="spaces"><div class="app-wait"></div></main></body></html>`;
  return {
    page,
    text: (name) => {
      if (name === "look.js") return { type: TYPES[".js"], body: stamp(lookModule(look)) };
      if (name === "p99.css") return { type: TYPES[".css"], body: stamp(css) };
      const full = join(web, name);
      if (!full.startsWith(web) || !existsSync(full)) return null;
      const ext = name.slice(name.lastIndexOf("."));
      const raw = readFileSync(full);
      return { type: TYPES[ext] || "application/octet-stream", body: /\.(js|css|svg)$/.test(name) ? stamp(raw.toString("utf8")) : raw };
    },
  };
}

function issue(edit, body = BODY, talk = true) {
  const events = [];
  const at = (m) => new Date(Date.parse("2026-12-01T09:00:00Z") + m * 60000).toISOString();
  ["New", "Planned", "In progress", "Validating"].forEach((to, n, all) => {
    if (n) events.push({ kind: "label", at: at(n * 600), actor: ADA.email, actor_name: ADA.name, by: ADA, detail: { from: all[n - 1], to } });
  });
  const comments = [1, 2, 3].map((n) => ({ id: n, body: `Seen again on the ${n === 1 ? "first" : n === 2 ? "second" : "third"} try. ${PARAGRAPH}`, created_at: at(n * 600 + 300), author: n === 2 ? GRACE : ADA, attachments: [], mentions: [] }));
  return {
    issue: { key: KEY, id: 213, kind: "task", title: TITLE, body, label: "Validating", status: "validating", stage: "validating", project: "Checkout", host: HOST, created_at: "2026-12-01T09:00:00Z", updated_at: at(2400), reporter: ADA, assignee: GRACE, mark: null, markable: true, editable: edit, due: null, page: {} },
    comments: talk ? comments : [],
    events: talk ? events : [],
    attachments: [],
  };
}

function board() {
  const card = { key: KEY, kind: "task", project: "Checkout", status: "validating", label: "Validating", lane: 1, title: TITLE, host: HOST, mark: null, assignee: "grace", reporter: "ada", order: 1, due: null, due_from: null, changed_at: NOW, updated_at: NOW, created_at: "2026-12-01T09:00:00Z", done_at: null, changed_by: null };
  const words = ["new", "planned", "in-progress", "validating", "releasing", "done"];
  const names = ["New", "Planned", "In progress", "Validating", "Releasing", "Done"];
  return { board: { lanes: words.map((word, n) => ({ word, label: names[n], closes: n === 5 })) }, cards: [card], projects: ["Checkout"], tints: [0], actives: [null], mentioned: [], today: "2026-12-11", due: [], cursor: "||0" };
}

function answer(path, edit, body, talk) {
  if (path === "/_p99/app/spaces") return { name: ADA.name, space: { slug: "shop", name: "Example Shop" }, switch: [], projects: ["Checkout"], spaces: [{ host: HOST, project: "Checkout", open: 1, role: "owner" }], today: "2026-12-11" };
  if (path === "/_p99/api/space") return { space: { slug: "shop", name: "Example Shop" }, projects: [{ name: "Checkout", hosts: [HOST], tint: 0 }] };
  if (path === "/_p99/api/me" || path === "/_p99/api/me/profile") return { ...ADA, role: "owner", manager: true, email_me: false, space_order: [] };
  if (path === "/_p99/api/board") return board();
  if (path === `/_p99/api/issues/${KEY}`) return issue(edit, body, talk);
  if (path === "/_p99/api/labels" || path === "/_p99/api/lanes") return { labels: board().board.lanes.map((l) => ({ name: l.label, closes: l.closes })) };
  if (path === "/_p99/api/people" || path === "/_p99/api/assignees") return { people: [ADA, GRACE] };
  if (path === "/_p99/api/projects") return { projects: [{ name: "Checkout" }] };
  return null;
}

export async function stage(browser, { root = repo, width, height, dark = false, edit = true, body = BODY, talk = true, order = "old", touch = false, platform = null, scale = 1, motion = null, world = {} } = {}) {
  const served = files(root);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: dark ? "dark" : "light", hasTouch: touch, isMobile: touch, ...(motion ? { reducedMotion: motion } : {}) });
  const posts = [];
  if (platform) await context.addInitScript((p) => Object.defineProperty(Navigator.prototype, "platform", { get: () => p }), platform);
  await context.addInitScript(([order, live]) => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, { ...init, mode: "open" }); };
    try { if (order) localStorage.setItem("p99:order", order); } catch (x) {}
    window.WebSocket = class {
      constructor() {
        this.readyState = 3;
        if (!live) return;
        this.readyState = 1;
        window.p99Lines = [...(window.p99Lines || []), this];
        setTimeout(() => this.onopen && this.onopen(), 0);
      }
      close() {} send() {} addEventListener() {} removeEventListener() {}
    };
    window.EventSource = class { constructor() { this.readyState = 2; } close() {} addEventListener() {} removeEventListener() {} };
  }, [order, !!world.live]);
  const missed = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    const path = url.pathname;
    if (path === "/" || /^\/[A-Za-z]{1,10}-\d+$/.test(path)) return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: served.page });
    const kept = world.file && world.file(path);
    if (kept) return route.fulfill(kept);
    if (path.startsWith("/_p99/api/") || path.startsWith("/_p99/app/")) {
      if (route.request().method() !== "GET") {
        posts.push([route.request().method(), path, route.request().postData()]);
        if (world.post) world.post(path, route.request().postData());
        const said = world.answer && world.answer(route.request().method(), path + url.search, route.request().postDataBuffer());
        return route.fulfill({ status: 200, contentType: "application/json", body: path.endsWith("/stream-ticket") ? '{"ticket":"live"}' : JSON.stringify(said ?? {}) });
      }
      let data = answer(path, edit, body, talk);
      if (world.issue && path === `/_p99/api/issues/${KEY}`) data = world.issue(data);
      if (world.board && path === "/_p99/api/board") data = world.board(data);
      if (data === null) missed.push(path);
      return route.fulfill({ status: data === null ? 404 : 200, contentType: "application/json", body: JSON.stringify(data ?? { error: "no such route" }) });
    }
    const file = served.text(path.replace(/^\/_p99\//, ""));
    if (!file) {
      missed.push(path);
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ status: 200, contentType: file.type, body: file.body });
  });
  const page = await context.newPage();
  const errors = [];
  const asked = [];
  page.on("pageerror", (e) => errors.push(String(e && e.stack || e)));
  page.on("console", (m) => { if (m.type() === "error" && !new URL(m.location().url || ORIGIN).pathname.startsWith("/_p99/api/avatars/")) errors.push([m.text(), m.location().url].filter(Boolean).join(" ")); });
  page.on("request", (q) => asked.push(q.method() + " " + new URL(q.url()).pathname));
  await page.goto(`${ORIGIN}${world.path ?? `/${KEY}`}`);
  if (world.path) {
    await page.waitForFunction((sel) => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector(sel)), world.ready, { timeout: 15000 });
    await page.waitForTimeout(400);
    return { page, context, missed, errors, posts };
  }
  await page.waitForFunction(() => {
    const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s?.querySelector('.p99-panel.is-open [data-view="item"] .p99-thread'));
    return !!r;
  }, null, { timeout: 15000 }).catch(async (e) => {
    throw new Error(`the card never opened: ${e.message}\nmissed ${missed.join(" ")}\nerrors ${errors.join("\n")}\nasked ${asked.join(" ")}\nscreen ${await page.evaluate(() => [...document.querySelectorAll("p99-root")].map((x) => x.className + ":" + (x.shadowRoot ? [...x.shadowRoot.querySelectorAll(".p99-panel,[data-view]")].map((e) => e.className + "/" + (e.dataset.view || "")).join(",") : "-")).join(" | "))}`);
  });
  await page.waitForTimeout(700);
  return { page, context, missed, errors, posts };
}

export function sheetFacts() {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s?.querySelector('.p99-panel.is-open [data-view="item"]'));
  const panel = r.querySelector(".p99-panel.is-open");
  const v = panel.querySelector('[data-view="item"]');
  const box = (e) => {
    if (!e || !e.checkVisibility()) return null;
    const b = e.getBoundingClientRect();
    return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
  };
  const scrolls = [...panel.querySelectorAll("*")].filter((e) => !e.matches("textarea,input,select")).filter((e) => {
    const s = getComputedStyle(e);
    return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
  });
  const details = v.querySelector(".p99-details");
  const firstText = (e) => {
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walk.nextNode())) if (n.textContent.trim()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      return { x: b.left, y: b.top };
    }
    return null;
  };
  const title = v.querySelector("#p99-title");
  const field = v.querySelector(".p99-title-field");
  const head = v.querySelector(".p99-item-head");
  return {
    sheet: box(panel),
    view: { w: innerWidth, h: innerHeight },
    radius: getComputedStyle(panel).borderRadius,
    close: box(panel.querySelector(".p99-x")),
    where: box(v.querySelector(".p99-facts")),
    key: box(v.querySelector(".p99-labels .p99-key")),
    title: box(title),
    titleText: title ? firstText(title) : null,
    titleFont: title ? getComputedStyle(title).font : null,
    field: box(field),
    fieldFont: field ? getComputedStyle(field).font : null,
    details: box(details),
    discussion: box(v.querySelector(".p99-discussion")),
    hints: box(r.querySelector(".app-hints")),
    link: v.querySelector(".p99-labels .p99-copy svg path")?.getAttribute("d") ?? null,
    attach: !!details && !!v.querySelector(".p99-details-attach") && v.querySelector(".p99-details-attach").compareDocumentPosition(details) === Node.DOCUMENT_POSITION_PRECEDING && (() => {
      const disc = v.querySelector(".p99-discussion");
      return !disc || !!(v.querySelector(".p99-details-attach").compareDocumentPosition(disc) & Node.DOCUMENT_POSITION_FOLLOWING);
    })(),
    attachInHead: !!head && !!head.querySelector(".p99-details-attach,input[type=file]"),
    scrolls: scrolls.map((e) => e.className || e.tagName.toLowerCase()),
    pinned: head ? Object.entries({ project: ".p99-facts", key: ".p99-key", link: ".p99-copy", kind: ".p99-kind", title: "#p99-title" }).filter(([, q]) => head.querySelector(q)).map(([name]) => name) : [],
    headSticky: head ? getComputedStyle(head).position : null,
    fields: box(v.querySelector(".p99-facts")),
    head: box(head),
    fold: box(v.querySelector(".p99-fold")),
    manageSummary: !!v.querySelector(".p99-more-box > summary"),
  };
}
