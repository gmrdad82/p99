import look, { deepFocus, dueShown, joinNames, typing, watchFields } from "/_p99/look.js?v=__P99_VERSION__";
import { answerBody, composed, doneAt, dropdown, dropStyle, goFirst, goPicked, inTime, laneOrder, overOf, pressing, shortNum, motion, onUnit, scrolling, len, unit } from "/_p99/sheet.js?v=__P99_VERSION__";
import { tips } from "/_p99/tip.js?v=__P99_VERSION__";
import { agentFor, agentOf, agentSvg } from "/_p99/agents.js?v=__P99_VERSION__";
import { B, BASE_CSS, awaited, waitBar, waitCard, DONE_PAGE, EASE, KINDS, KIND_HEARD, KIND_NAME, KIND_SAID, KIND_TINT, LANE_HEARD, LANE_SAID, MARKS, MARK_FILTER, MEDIUM, SHAPES_CSS, SPANS, TOOLS, WIDE, ago, awaitsMark, clock, closes, cls, coarse, dark, disc, enc, filtered, folkKey, h, icon, idOf, inSpace, live, kept, kindOf, known, laneAt, laneCards, laneIcon, laneInk, laneOfWord, lanes, markDot, markGlyph, markable, mine, mixed, narrow, norm, note, onMe, openCount, openedId, person, projectChip, projectColour, projectIcon, put, qs, real, shownKey, spaceBadge, spaceEdge, spacesNow, spark, t, waitingCards, waitsOf, who } from "/_p99/board-kit.js?v=__P99_VERSION__";
import { FRAME_CSS, fanOf, foldRail, railFolded, inviteBadge, keysSheet, markFold, meNow, mePage, over, overlay, paintIrail, paintRail, paintTabs, picker, projects, railEdges, shutOver, startSort } from "/_p99/board-frame.js?v=__P99_VERSION__";

const LIVE_QUIET = 600;
export const HOLD_MS = 380;
const LIFT_MS = 220;
const MORPH_MS = 200;
const PICK_MS = 700;
export const SHIFT_MS = 220;
const CHANGE_MS = 200;
const DWELL_MS = 450;
const EDGE = 16;
const SIDE = 36;
const MOVE_KEYS = 25;
const ROLL_MS = 160;
const ASKED = "p99:notice-asked";
const DUE_TOLD = "p99:due-told";
const DUE_KEPT = 300;
const SLOW_MS = 800;
const HEAD_FACES = 5;
const unsent = new Map();
const flying = new Map();

export function open(ctx) {
  if (B.el && B.root !== ctx.root) { hang(); B.el = null; B.open = false; B.data = null; }
  B.ctx = ctx;
  if (!B.el) build(ctx.root);
  if (!B.open) show();
  folks();
  return load();
}

export function close() {
  if (!B.open) return;
  B.open = false;
  endDrag(true);
  shutOver();
  hang();
  if (B.el) B.el.classList.remove("is-open");
  if (B.ctx && B.ctx.closed) B.ctx.closed();
}

function viewParams() {
  const out = [];
  if (B.lane && LANE_SAID[B.lane]) out.push(["lane", LANE_SAID[B.lane]]);
  if (B.view === "waiting") out.push(["pick", "waiting"]);
  else if (B.who) out.push(["pick", "@" + B.who]);
  else if (B.kind) out.push(["pick", KIND_SAID[B.kind]]);
  if (B.mark && B.view === "board") out.push(["mark", B.mark]);
  if (B.view === "me") out.push(["view", "me"]);
  if (B.view === "search") out.push(["q", B.q || ""]);
  return out;
}

export function search(projects) {
  const parts = projects.map((p) => ["project", p]).concat(viewParams());
  return parts.length ? "?" + parts.map(([k, v]) => k + "=" + enc(v)).join("&") : "";
}

export function setView(params) {
  const get = (k) => (params && typeof params.get === "function" ? params.get(k) : null);
  const lane = LANE_HEARD[String(get("lane") || "").toLowerCase()] || "";
  const pick = String(get("pick") || "").trim();
  const q = get("q");
  const was = [B.view, B.kind, B.mark, B.who, B.q, B.lane].join("\u0000");
  B.lane = lane || (narrow() ? B.lane : "");
  B.kind = "";
  B.mark = get("mark") === "check" || get("mark") === "cross" ? get("mark") : "";
  B.who = "";
  B.view = "board";
  if (pick.toLowerCase() === "waiting" || pick.toLowerCase().startsWith("waiting:") || pick.toLowerCase() === "wait") B.view = "waiting";
  else if (pick[0] === "@" && pick.length > 1) B.who = pick.slice(1).toLowerCase();
  else if (KIND_HEARD[pick.toLowerCase()]) B.kind = KIND_HEARD[pick.toLowerCase()];
  if (get("view") === "me") B.view = "me";
  if (q !== null && q !== undefined) { B.view = "search"; B.q = q; } else if (B.view === "search") B.view = "board";
  if (B.view !== "search") B.q = "";
  for (const f of [B.find, B.find2]) if (f && !B.typing && f.value !== B.q && (B.view !== "search" || B.root.activeElement !== f)) f.value = B.q;
  if (was !== [B.view, B.kind, B.mark, B.who, B.q, B.lane].join("\u0000") && B.data && B.open) { paint(); if (B.view === "search") hunt(); }
}

export function noteView(push, into) {
  if (B.view !== "search" && B.q) B.q = B.find.value = B.find2.value = "";
  if (B.ctx && typeof B.ctx.viewed === "function") B.ctx.viewed(!!push, null, !!into);
}

function leaveView() {
  if (typeof B.ctx.retreat !== "function" || !B.ctx.retreat()) go("board");
}

export function scroll(at) {
  if (!at || !B.lanesEl) return;
  requestAnimationFrame(() => { B.lanesEl.scrollLeft = at.x || 0; });
}

export function drawer(on) {
  B.drawer = !!on;
  if (!on) B.opened = "";
  if (B.el) B.el.toggleAttribute("data-drawer", B.drawer);
  markOpen();
}

function markOpen() {
  if (!B.el) return;
  const id = openedId();
  for (const e of B.root.querySelectorAll(".p99-card[aria-current=true]")) if (e.dataset.id !== id) e.setAttribute("aria-current", "false");
  if (!id) return void (B.marked = "");
  const e = B.root.querySelector(`.p99-card[data-id="${qs(id)}"]`);
  if (!e) return;
  e.setAttribute("aria-current", "true");
  if (narrow() || B.marked === id) return;
  B.marked = id;
  const list = e.closest(".p99-cards");
  if (list) {
    const r = e.getBoundingClientRect(), b = list.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) e.scrollIntoView({ block: "nearest" });
  }
}

export function repaint() { if (B.data && B.open) paint(); }
export function reload(eased) { if (!B.open) return; if (eased) B.easeNext = true; return load(); }

export function fuzzy(query, text) {
  const q = String(query || "").toLowerCase().trim();
  if (!q) return true;
  const s = String(text || "").toLowerCase();
  if (s.includes(q)) return true;
  let at = 0;
  for (const ch of q) {
    at = s.indexOf(ch, at);
    if (at < 0) return false;
    at++;
  }
  return true;
}

function build(root) {
  B.root = root;
  watchFields(root);
  tips(root);
  const style = new CSSStyleSheet();
  style.replaceSync(CSS);
  root.adoptedStyleSheets = root.adoptedStyleSheets.concat([style]);
  dropStyle(root);
  B.find = h("input", { type: "search", name: "p99-find", class: "field search", placeholder: t("search_cards"), "aria-label": t("search_cards"), autocomplete: "off", spellcheck: "false", enterkeyhint: "search", oninput: typed, onkeydown: findKeys });
  B.find2 = h("input", { type: "search", name: "p99-find-n", class: "field search", placeholder: t("search_cards"), "aria-label": t("search_cards"), autocomplete: "off", spellcheck: "false", enterkeyhint: "search", oninput: typed, onkeydown: findKeys });
  B.find.value = B.find2.value = B.q || "";
  B.findBox = h("label", { class: "searchwrap p99-find" }, h("span", { class: "faint lead" }, icon("search", 18)), B.find, h("span", { class: "slash", "aria-hidden": "true", text: "/" }));
  B.findPage = null;
  B.live = h("span", { class: "p99-live", role: "status", "data-state": "off", "data-tip-side": "left", "data-tip": t("offline_tip") }, h("span", { class: "ldot", "aria-hidden": "true" }), h("span", { class: "lword", text: t("offline_live") }));
  B.retry = h("button", { type: "button", class: "btn ghost live-retry", hidden: true, title: t("retry_live"), onclick: () => { hang(); listen(); } }, t("retry"));
  B.liveBox = h("span", { class: "livebox" }, B.live, B.retry);
  B.rail = h("aside", { class: "rail", "aria-label": t("projects") });
  B.irail = h("nav", { class: "irail", "aria-label": t("projects") });
  B.top = h("header", { class: "top" });
  B.ntitle = h("header", { class: "ntitle" });
  B.bhead = h("div", { class: "bhead" });
  B.content = h("section", { class: "content" });
  B.tabs = h("nav", { class: "tabs", "aria-label": t("board") });
  B.fab = h("button", { type: "button", class: "fab p99-board-new", "aria-label": t("new_card"), title: t("new_card"), onclick: (e) => addCard(e.currentTarget) }, icon("plus", 26));
  B.say = h("p", { class: "sr", role: "status", "aria-live": "polite" });
  B.notes = h("div", { class: "notes", "aria-live": "polite" });
  B.pickbar = h("div", { class: "pickbar", hidden: true });
  B.main = h("main", { class: "main" }, B.top, B.ntitle, B.bhead, B.content, B.pickbar, B.tabs, B.fab);
  B.frame = h("div", { class: "frame" }, B.rail, B.irail, B.main);
  B.el = h("div", { class: "p99-board is-page", role: "region", "aria-label": t("board"), tabindex: "-1" }, B.frame, B.notes, B.say);
  root.append(B.el);
  new ResizeObserver(sized).observe(B.el);
  onUnit(() => {
    if (!B.el) return;
    sized();
    repaint();
  });
  sized();
  markFold();
  B.el.addEventListener("pointerdown", (e) => { B.swallow = false; B.held = false; B.downAt = e.pointerType === "mouse" ? 0 : e.timeStamp; press(e); });
  B.el.addEventListener("click", tap);
  B.el.addEventListener("contextmenu", (e) => { if ((B.drag && B.drag.touch) || B.held) e.preventDefault(); });
  B.el.addEventListener("keydown", tileKeys);
  B.el.addEventListener("touchstart", edgeStart, { passive: true });
  B.el.addEventListener("scroll", () => { if (B.rolling) rolled(); }, { capture: true, passive: true });
  B.el.addEventListener("touchmove", edgeMove, { passive: false });
  if (!build.wired) {
    build.wired = true;
    addEventListener("keydown", hotkeys);
    addEventListener("touchstart", (e) => { B.touching = e.touches.length; }, { capture: true, passive: true });
    addEventListener("wheel", rolled, { capture: true, passive: true });
    for (const k of ["touchend", "touchcancel"]) addEventListener(k, (e) => { B.touching = e.touches.length; if (!B.touching) flush(); }, { capture: true, passive: true });
    addEventListener("popstate", () => { shutOver(); queueMicrotask(markOpen); });
    dark.addEventListener("change", () => repaint());
    coarse.addEventListener("change", () => repaint());
    addEventListener("storage", (e) => { if (!e.key || e.key === "p99:look" || e.key === "p99:font" || e.key === "p99:code-font") repaint(); });
    document.addEventListener("visibilitychange", () => { B.touching = 0; flush(); if (!document.hidden && B.open && B.stale) refresh(); });
    if (globalThis.visualViewport) visualViewport.addEventListener("resize", keyboardUp);
  }
}

function keyboardUp() {
  const vv = globalThis.visualViewport;
  const up = Math.max(0, innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty("--kb", Math.round(up) + "px");
}

function sized() {
  const w = (B.el.getBoundingClientRect().width || innerWidth) / unit();
  const now = w >= WIDE ? "wide" : w >= MEDIUM ? "medium" : "narrow";
  if (now === B.cls && B.el.dataset.cls) return railEdges();
  B.cls = now;
  B.el.dataset.cls = now;
  if (B.data && B.open) paint();
}

function show() {
  B.open = true;
  B.el.hidden = false;
  B.el.classList.add("is-open");
  requestAnimationFrame(() => { if (B.open && !B.root.activeElement) B.el.focus({ preventScroll: true }); setTimeout(listen, 0); });
}

function query() { return typeof B.ctx.query === "function" ? B.ctx.query() : ""; }

function path() { return "/board?done=" + (B.need || DONE_PAGE); }

function load() {
  const seq = ++B.seq;
  if (!B.data) waitingScreen();
  return B.ctx.call("GET", path()).then((d) => {
    if (seq !== B.seq || !B.open) return;
    if (!d || !d.board || !Array.isArray(d.board.lanes)) {
      if (B.ctx.painted) B.ctx.painted();
      if (!B.data) return blank(t("load_failed"), () => load());
      return note(t("load_failed"), true);
    }
    if (d.down) {
      if (B.ctx.painted) B.ctx.painted();
      B.data = null;
      return blank(d.down);
    }
    const cards = Array.isArray(d.cards) ? d.cards.slice() : [];
    if (typeof d.today === "string") B.today = d.cold ? later(d.today, dayNow()) : d.today;
    B.cold = !!d.cold;
    marked(cards, d.mentioned, d.asks, d.waits);
    settledOf(cards, d.settled, d.turns);
    pinsOf(cards, d.pins);
    seenOf(cards, d.seen);
    datedOf(cards, d);
    for (const c of cards) if (flying.has(idOf(c))) Object.assign(c, flying.get(idOf(c)));
    const now = clock();
    if (!d.cold) for (const s of (spacesNow() || { spaces: [] }).spaces) if (s.joined && !(d.away || []).some((a) => a.space === s.handle)) B.seen[s.handle] = now;
    B.ease = !!B.data && !!B.easeNext;
    B.easeNext = false;
    B.data = { board: d.board, cards: cards.sort(laneOrder), away: Array.isArray(d.away) ? d.away : [], done: d.done || null, pending: Array.isArray(d.pending) ? d.pending : [] };
    B.stale = false;
    news(cards, B.data.away.length > 0 || B.data.pending.length > 0, d.asked || {});
    paint();
    watchTurns();
    if (B.view === "search") hunt();
    if (B.ctx.painted) B.ctx.painted();
    if (B.ctx.shown) B.ctx.shown();
  }).catch((e) => {
    if (B.ctx.painted) B.ctx.painted();
    if (e && e.status === 401) return close();
    if (seq !== B.seq) return;
    const over = overOf(e);
    if (over) return B.data ? note(over, "warn") : blank(over, () => load(), "status");
    if (!B.data) return blank((e && e.status && e.message) || t("load_failed"), () => load());
    note((e && e.message) || t("load_failed"), true);
  });
}

function waitingScreen() {
  put(B.content, h("p", { class: "sr", role: "status", "aria-busy": "true", text: t("loading") }));
  if (B.ctx.wait) B.ctx.wait(B.view);
}

const later = (a, b) => (a > b ? a : b);
function dayNow() {
  const d = new Date(clock());
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const WAIT_LANES = [3, 4, 2, 3, 2];
const WAIT_ROWS = [58, 44, 70, 38, 62, 50];

export function placeholder(view, wide) {
  const size = wide / unit();
  const at = size >= WIDE ? "wide" : size >= MEDIUM ? "medium" : "narrow";
  const cards = (n, from = 0) => Array.from({ length: n }, (_, i) => waitCard(from + i));
  const row = (w) => h("div", { class: "rrow" }, waitBar(len(18), 18), waitBar(w + "%", 11));
  const rail = h("aside", { class: "rail" },
    h("div", { class: "rhead" }, waitBar(len(64), 26)),
    h("div", { class: "space" }, waitBar(len(32), 32), waitBar("56%", 13)),
    row(34), row(60), h("div", { class: "rlabel" }, waitBar(len(58), 9)), WAIT_ROWS.map(row));
  const irail = h("nav", { class: "irail" }, Array.from({ length: 7 }, () => h("span", { class: "spot" }, waitBar(len(28), 28, "wd"))));
  const top = h("header", { class: "top" }, h("div", { class: "title" }, waitBar(len(150), 14)), h("span", { class: "spacer" }), waitBar(len(50), 11), h("div", { class: "searchwrap" }, waitBar("100%", 32)), waitBar(len(at === "wide" ? 108 : 32), 32));
  const ntitle = h("header", { class: "ntitle" + (view === "board" ? "" : " ruled") }, view === "board" ? [
    h("div", { class: "nrow" }, waitBar(len(30), 30), waitBar(len(104), 14), h("span", { class: "spacer" }), waitBar(len(28), 28, "wd"), waitBar(len(30), 30, "wd")),
    h("div", { class: "nrow wt" }, waitBar(len(150), 20), h("span", { class: "spacer" }), waitBar(len(28), 28, "wd")),
  ] : [waitBar(len(130), 18)]);
  const head = view === "board" ? h("div", { class: "bhead" }, h("div", { class: "htitle wt" }, waitBar(len(210), 22))) : null;
  const lane = (n, i) => h("section", { class: "lane" }, h("h2", null, waitBar(len(16), 16, "wd"), waitBar(len([42, 64, 84, 78, 70][i]), 12)), h("div", { class: "cards" }, cards(n, i)));
  const lanes = () => h("div", { class: "board" },
    h("nav", { class: "lanetabs" }, [54, 86, 98, 92, 84].map((w) => waitBar(len(w), 28, "wc"))),
    h("div", { class: "lanes", style: { "--open": 5, "--thin": 0, "--gaps": 4 } }, (at === "narrow" ? [6] : WAIT_LANES).map(lane)));
  const grid = () => h("div", { class: "page", "data-view": view }, h("div", { class: "inner full" }, h("div", { class: "whead" }, waitBar(len(170), 12)), h("div", { class: "waitgrid" }, cards(at === "narrow" ? 5 : 8))));
  const settings = () => h("div", { class: "page", "data-view": "me" }, h("div", { class: "inner" }, [2, 3, 2].map((n) => h("div", { class: "section" }, h("div", { class: "lbl" }, waitBar(len(90), 9)), Array.from({ length: n }, (_, i) => h("div", { class: "rrow" }, waitBar([46, 62, 38][i] + "%", 12), h("span", { class: "spacer" }), waitBar(len(72), 24)))))));
  const content = h("section", { class: "content" }, view === "waiting" || view === "search" ? grid() : view === "me" ? settings() : lanes());
  const tabs = h("nav", { class: "tabs" }, Array.from({ length: 4 }, () => h("span", { class: "wn" }, waitBar(len(22), 22), waitBar(len(36), 8))));
  return h("div", { class: "p99-board is-page cold", "data-cls": at, "data-view": view, "data-fold": railFolded() ? "" : null }, h("div", { class: "frame" }, rail, irail, h("div", { class: "main" }, top, ntitle, head, content, tabs)));
}

export const waitSheet = () => { const s = new CSSStyleSheet(); s.replaceSync(CSS); return s; };

function blank(text, retry, role = "alert") {
  put(B.content, h("div", { class: "blank", role }, h("p", { text }), retry ? h("button", { type: "button", class: "btn", text: t("retry"), onclick: retry }) : null));
}

export function paint() {
  if (B.frame_q) return;
  B.frame_q = requestAnimationFrame(() => { B.frame_q = 0; paintNow(); });
}

function keepScroll() {
  const out = { lanes: B.lanesEl ? [B.lanesEl.scrollLeft, B.lanesEl.scrollTop] : null, lists: {}, page: null, tabs: null };
  for (const l of B.content.querySelectorAll(".p99-cards")) out.lists[l.dataset.word] = l.scrollTop;
  const pg = B.content.querySelector(".page");
  if (pg) out.page = [pg.dataset.view, pg.scrollTop];
  const tb = B.content.querySelector(".lanetabs");
  if (tb) out.tabs = tb.scrollLeft;
  return out;
}

function restoreScroll(k) {
  if (B.lanesEl && k.lanes) { B.lanesEl.scrollLeft = k.lanes[0]; }
  for (const l of B.content.querySelectorAll(".p99-cards")) if (l.dataset.word in k.lists) l.scrollTop = k.lists[l.dataset.word];
  const pg = B.content.querySelector(".page");
  if (pg && k.page && k.page[0] === pg.dataset.view) pg.scrollTop = k.page[1];
  const tb = B.content.querySelector(".lanetabs");
  if (tb && k.tabs != null) tb.scrollLeft = k.tabs;
}

function paintNow() {
  if (!B.data || !B.el) return;
  if ((B.drag && B.drag.up) || B.touching || B.sliding || B.rolling) { B.later = true; return; }
  B.strip = typeof B.ctx.strip === "function" ? B.ctx.strip(B.data.cards) : null;
  dropStranger();
  const k = keepScroll();
  const was = B.drawn;
  if (was) B.seenAt[was] = k;
  const ease = B.ease && (B.view === "board" || B.view === "waiting" || B.view === "search") && was === B.view ? before() : null;
  const wide = B.view === "board" ? lanesWas() : new Map();
  B.ease = false;
  const had = deepFocus(B.root);
  const held = had && had.closest && had.closest(".p99-card") === had ? had.dataset.id : had && B.content.contains(had) ? null : undefined;
  const inWait = had && had.closest && had.closest(".waitgrid > .p99-card");
  const seat = inWait ? { id: inWait.dataset.id, act: had.dataset.act || "", at: [...inWait.parentNode.children].indexOf(inWait) } : null;
  const kept = had && had.closest && (had.closest("[data-pick]") ? `[data-pick="${had.closest("[data-pick]").dataset.pick}"] button` : had.closest("[data-keep]") ? `[data-keep="${qs(had.closest("[data-keep]").dataset.keep)}"]` : had.closest(".looks") ? ".looks [aria-checked=true]" : had.matches(".cog") ? ".cog" : "");
  const keptIn = kept && !kept.startsWith("[data-keep") ? (had.closest(".rail") ? ".rail " : ".page ") : "";
  B.el.dataset.view = B.view;
  markFold();
  B.el.toggleAttribute("data-single", !!(B.strip && B.strip.now.length === 1));
  paintRail();
  paintIrail();
  B.el.toggleAttribute("data-add", adding());
  paintTop();
  paintNtitle();
  paintHead();
  if (B.view === "waiting") put(B.content, waitingPage());
  else if (B.view === "search") put(B.content, searchPage());
  else if (B.view === "me") put(B.content, mePage());
  else {
    B.sayNext = new Map();
    put(B.content, boardView());
    B.said = B.sayNext;
    B.sayNext = null;
  }
  layTiles();
  paintTabs();
  paintPickbar();
  restoreScroll(was === B.view ? k : B.seenAt[B.view] || k);
  B.drawn = B.view;
  if (had && (had === B.find || had === B.find2)) {
    if (was === "search" && B.view !== "search" && !B.typing) had.blur();
    else if (B.root.activeElement !== had && had.isConnected) had.focus({ preventScroll: true });
  }
  if (B.view !== "search") B.typing = false;
  if (ease) after(ease);
  if (B.view === "board") morphLanes(wide);
  if (held) { const back = B.content.querySelector(`.p99-card[data-id="${qs(held)}"]`); if (back) back.focus({ preventScroll: true }); }
  if (seat && !had.isConnected) focusSeat(seat);
  if (kept && !had.isConnected) { const back = B.root.querySelector(keptIn + kept); if (back) back.focus({ preventScroll: true }); }
  afterPaint();
  markOpen();
}

function layTiles() {
  if (!B.tileSizes) B.tileSizes = new ResizeObserver(placeTiles);
  B.tileSizes.disconnect();
  const grid = placeTiles();
  if (!grid) return;
  B.tileSizes.observe(grid.closest(".page"));
  for (const e of grid.children) B.tileSizes.observe(e);
}

function placeTiles() {
  const grid = B.content.querySelector(".waitgrid");
  if (!grid || !grid.children.length) return null;
  const tiles = [...grid.children];
  for (const e of tiles) e.style.gridColumn = "1";
  const s = getComputedStyle(grid), gap = parseFloat(s.columnGap) || 0;
  const ends = s.gridTemplateColumns.split(" ").map(() => 0);
  const tall = tiles.map((e) => parseFloat(getComputedStyle(e).height) || 0);
  tiles.forEach((e, i) => {
    const at = ends.reduce((low, end, n) => (end < ends[low] - 0.5 ? n : low), 0);
    e.style.gridColumn = String(at + 1);
    e.style.marginTop = ends[at] + "px";
    ends[at] += tall[i] + gap;
  });
  return grid;
}

function focusSeat(seat) {
  const cards = [...B.content.querySelectorAll(".waitgrid > .p99-card")];
  const card = cards.find((e) => e.dataset.id === seat.id);
  const to = card ? (seat.act && card.querySelector(`[data-act="${seat.act}"]`)) || card : cards[Math.min(seat.at, cards.length - 1)];
  if (to) to.focus({ preventScroll: true });
}

function rectsOf() {
  const out = new Map();
  for (const e of B.content.querySelectorAll(".p99-cards > .p99-card[data-id]")) out.set(e.dataset.id, { e, r: e.getBoundingClientRect(), word: e.parentNode.dataset.word });
  return out;
}

function shown(r, box) {
  return r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
}

function before() {
  const cards = rectsOf();
  if (!cards.size) return null;
  const lists = new Map();
  for (const l of B.content.querySelectorAll(".p99-cards")) {
    if (l.scrollTop <= 0) continue;
    const box = l.getBoundingClientRect();
    const seen = [];
    for (const e of l.querySelectorAll(":scope > .p99-card[data-id]")) {
      const c = cards.get(e.dataset.id);
      if (c.r.bottom > box.top && c.r.top < box.bottom) seen.push(c);
    }
    lists.set(l.dataset.word, { box, seen });
  }
  const boxes = new Map([...B.content.querySelectorAll(".p99-cards")].map((l) => [l.dataset.word, l.getBoundingClientRect()]));
  return { cards, lists, boxes };
}

const FACTS = [".key", ".chip-p", ".p99-tick", ".p99-card-due", ".t", ".talk", ".ago", ".faces", ".f>.who", ".wsay"];

function changedIn(was, now) {
  const said = (e) => (e ? e.textContent + "|" + (e.getAttribute("aria-label") || "") : "");
  return FACTS.map((q) => [was.querySelector(q), now.querySelector(q)]).filter(([a, b]) => b && said(a) !== said(b)).map(([, b]) => b);
}

function after(was) {
  for (const l of B.content.querySelectorAll(".p99-cards")) {
    const old = was.lists.get(l.dataset.word);
    if (!old) continue;
    for (const c of old.seen) {
      const e = l.querySelector(`:scope > .p99-card[data-id="${qs(c.e.dataset.id)}"]`);
      if (!e) continue;
      const shift = e.getBoundingClientRect().top - c.r.top;
      if (Math.abs(shift) > 0.5) l.scrollTop += shift;
      break;
    }
  }
  const now = rectsOf();
  const view = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
  const box = (word) => was.boxes.get(word) || view;
  for (const [id, n] of now) {
    const o = was.cards.get(id);
    if (!shown(n.r, view) && !(o && shown(o.r, box(o.word)))) continue;
    if (!o) {
      motion(n.e, [{ opacity: 0, scale: "0.94" }, { opacity: 1, scale: "1" }], { duration: SHIFT_MS, easing: EASE });
      continue;
    }
    const dx = o.r.left - n.r.left, dy = o.r.top - n.r.top;
    for (const e of changedIn(o.e, n.e)) motion(e, [{ opacity: 0.15 }, { opacity: 1 }], { duration: CHANGE_MS, easing: EASE });
    if (Math.abs(dx) + Math.abs(dy) > 0.5) motion(n.e, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: SHIFT_MS, easing: EASE });
  }
  for (const [id, o] of was.cards) {
    if (now.has(id)) continue;
    const b = box(o.word);
    if (o.r.top < b.top || o.r.bottom > b.bottom) continue;
    const g = o.e.cloneNode(true);
    g.classList.add("p99-leaving");
    g.classList.remove("p99-card");
    g.removeAttribute("tabindex");
    g.removeAttribute("data-id");
    g.setAttribute("aria-hidden", "true");
    Object.assign(g.style, { position: "fixed", left: "0px", top: "0px", margin: "0px", width: o.r.width + "px", height: o.r.height + "px", pointerEvents: "none", zIndex: "5", transition: "none" });
    B.el.append(g);
    const at = g.getBoundingClientRect();
    g.style.transform = `translate(${o.r.left - at.left}px, ${o.r.top - at.top}px)`;
    const done = () => g.remove();
    motion(g, [{ opacity: 1, scale: "1" }, { opacity: 0, scale: "0.94" }], { duration: 200, easing: EASE, fill: "forwards" }).finished.then(done, done);
  }
}

function afterPaint() {
  const L = B.lanesEl;
  if (!L || !L.isConnected) return;
  const shade = 3 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  const hint = () => {
    const at = L.scrollLeft;
    L.classList.toggle("more", at + L.clientWidth < L.scrollWidth - 2);
    const lane = [...L.children].find((c) => c.offsetLeft - L.offsetLeft < at - 2 && c.offsetLeft - L.offsetLeft + c.offsetWidth > at);
    const less = !!lane && !narrow();
    L.classList.toggle("less", less);
    if (!less) return;
    const from = lane.offsetLeft - L.offsetLeft;
    L.style.setProperty("--cut", Math.min(shade, from + lane.offsetWidth - at).toFixed(1) + "px");
    L.style.setProperty("--seen", Math.max(0, 1 - (at - from) / shade).toFixed(2));
  };
  if (narrow()) {
    const i = [...L.children].findIndex((c) => c.dataset.word === B.lane);
    if (i >= 0 && L.clientWidth && Math.round(L.scrollLeft / L.clientWidth) !== i) L.scrollLeft = i * L.clientWidth;
    if (B.noted == null) B.noted = B.lane;
  }
  L.addEventListener("scroll", () => {
    hint();
    pagedTabs();
    if (!narrow()) return;
    B.sliding = true;
    if (!B.glide) B.glide = requestAnimationFrame(() => { B.glide = 0; glideTabs(); });
    clearTimeout(B.settle);
    B.settle = setTimeout(settleLane, 160);
  }, { passive: true });
  hint();
  pagedTabs();
  glideTabs();
}

function glideTabs() {
  const L = B.lanesEl, tb = B.content.querySelector(".lanetabs");
  if (!narrow() || !L || !tb || !L.clientWidth) return;
  const tabs = [...tb.querySelectorAll("[data-lane]")];
  if (!tabs.length) return;
  const f = Math.max(0, Math.min(tabs.length - 1, L.scrollLeft / L.clientWidth));
  const i = Math.floor(f), p = f - i, a = tabs[i], b = tabs[Math.min(tabs.length - 1, i + 1)];
  const x = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * p, w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * p;
  let ink = tb.querySelector(".ink");
  if (!ink) {
    ink = h("span", { class: "ink", "aria-hidden": "true" });
    tb.prepend(ink);
    tb.setAttribute("data-ink", "");
  }
  ink.style.width = w + "px";
  ink.style.transform = "translateX(" + x + "px)";
  tb.scrollLeft = x + w / 2 - tb.clientWidth / 2;
  const word = tabs[Math.round(f)].dataset.lane;
  B.lane = word;
  for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.lane === word));
  for (const col of L.children) col.classList.toggle("cur", col.dataset.word === word);
}

function flush() {
  if (!B.later || B.touching || B.sliding || B.rolling || (B.drag && B.drag.up)) return;
  const L = B.lanesEl, w = L && L.clientWidth;
  if (narrow() && w && L.isConnected && Math.abs(L.scrollLeft - Math.round(L.scrollLeft / w) * w) > 1 && performance.now() - (B.slid || performance.now()) < 3000) {
    if (!B.slid) B.slid = performance.now();
    clearTimeout(B.settle);
    B.settle = setTimeout(settleLane, 160);
    return;
  }
  B.slid = 0;
  B.later = false;
  paint();
}

function rolled() {
  clearTimeout(B.rolling);
  B.rolling = setTimeout(() => { B.rolling = 0; flush(); }, ROLL_MS);
}

function settleLane() {
  B.sliding = false;
  flush();
  if (!narrow() || B.lane === B.noted) return;
  B.noted = B.lane;
  noteView(false);
}

function pagedTabs() {
  if (cls() !== "medium" || !B.lanesEl) return;
  const L = B.lanesEl.scrollLeft, R = L + B.lanesEl.clientWidth;
  for (const tab of B.content.querySelectorAll(".lanetabs [data-lane]")) {
    const col = B.lanesEl.querySelector(`.p99-col[data-word="${tab.dataset.lane}"]`);
    if (!col) continue;
    const seen = Math.min(R, col.offsetLeft + col.offsetWidth) - Math.max(L, col.offsetLeft);
    tab.setAttribute("aria-pressed", String(seen >= col.offsetWidth / 4));
  }
}

export function go(view) {
  if (view === "search" && B.view !== "search") { B.q = ""; B.find.value = B.find2.value = ""; }
  B.view = view;
  noteView(true, view !== "board");
  paint();
  if (view === "search") requestAnimationFrame(() => (narrow() ? B.find2 : B.find).focus({ preventScroll: true }));
}

function chosen() {
  const s = B.strip;
  if (!s || !s.now.length) return [];
  const all = [...s.list, ...(s.forgotten || []), ...(s.archived || [])];
  return s.now.map((n) => all.find((x) => x.name === n)).filter(Boolean);
}

function titleNow() {
  if (B.view === "waiting") return [t("waiting_on_you"), ""];
  if (B.view === "me") return [t("me"), ""];
  if (B.view === "search") return [t("search"), ""];
  const w = spacesNow();
  const cur = w && w.pick ? w.spaces.find((x) => x.handle === w.pick) : null;
  const some = chosen();
  const title = some.length ? some.map((p) => p.label).join(", ") : t("all_projects");
  const where = some.length ? (c) => kept(c) : live;
  if (awaited()) return [title, cur ? cur.name : t("all_spaces"), ""];
  const n = shortNum(openCount(where));
  const bugs = openCount((c) => where(c) && kindOf(c) === "bug");
  const b = bugs === 1 ? t("one_bug") : t("n_bugs", { n: shortNum(bugs) });
  const joined = w ? Math.max(1, w.spaces.filter((x) => x.joined).length) : 1;
  const sp = joined === 1 ? t("one_space") : t("n_spaces", { n: shortNum(joined) });
  return [title, cur || !w ? t("of_space", { name: cur ? cur.name : t("all_spaces"), n, b }) : t("of_spaces", { s: sp, n, b }), cur || !w ? t("of_open", { n, b }) : t("of_spaces", { s: sp, n, b })];
}

function listed() { return cls() === "wide" && B.view === "board" && !railFolded(); }

function kindsHere() {
  const seen = new Set((B.data ? B.data.cards : []).filter(kept).map(kindOf));
  return KINDS.filter((k) => seen.has(k) || k === B.kind);
}

function kindGlyph(k, size) {
  return h("span", { class: "kg", style: { "--k": KIND_TINT[k] }, role: "img", "aria-label": KIND_NAME[k], title: KIND_NAME[k] }, icon("kind-" + k, size));
}

function filterCount() { return (B.kind ? 1 : 0) + (B.mark ? 1 : 0) + (B.who ? 1 : 0); }

function clearFilters() {
  B.kind = B.who = B.mark = "";
  noteView(true);
  paint();
}

function setWho(name) {
  B.who = name || "";
  B.kind = "";
  if (B.view !== "board") B.view = "board";
  noteView(true);
  paint();
}

function ableHere() {
  const some = chosen();
  if (!some.length || !B.folk.size) return null;
  const able = new Set();
  for (const p of some) {
    const name = p.short ?? p.name;
    const here = [...B.folk.values()].filter((f) => !f.space || !p.space || f.space === p.space);
    if (!here.length) return null;
    for (const f of here) if (f.projects == null || f.projects.includes(name)) able.add(String(f.username).toLowerCase());
  }
  return able;
}

function dropStranger() {
  if (!B.who || B.view !== "board") return;
  const able = ableHere();
  if (!able || able.has(B.who)) return;
  B.who = "";
  noteView(false);
}

function holders() {
  const by = new Map();
  const able = ableHere();
  for (const c of B.data ? B.data.cards : []) {
    const a = person(c.assignee);
    if (!real(a) || closes(lanes()[laneAt(c)]) || !inSpace(c) || !kept(c)) continue;
    const key = String(a.username).toLowerCase();
    if (able && !able.has(key)) continue;
    const at = by.get(key) || { key, who: { ...a, space: c.space }, n: 0 };
    at.n++;
    by.set(key, at);
  }
  if (B.who && !by.has(B.who)) by.set(B.who, { key: B.who, who: { username: B.who }, n: 0 });
  return [...by.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

function holderRows(list) {
  return list.map((x, i) => ({ heading: i ? null : t("assigned_to"), value: "who:" + x.key, label: x.who.username, mark: disc(x.who, 22), note: t("open_n", { n: x.n }), current: B.who === x.key }));
}

function filterPicked(e) {
  const [what, v] = [e.value.slice(0, e.value.indexOf(":")), e.value.slice(e.value.indexOf(":") + 1)];
  if (what === "kind") setKind(v);
  else if (what === "mark") setMarkFilter(B.mark === v ? "" : v);
  else setWho(B.who === v ? "" : v);
}

function filterMenu(anchor) {
  const entries = [
    { heading: t("kind"), value: "kind:", label: t("all_kinds"), icon: "all", current: !B.kind },
    ...kindsHere().map((k) => ({ value: "kind:" + k, label: KIND_NAME[k], mark: kindGlyph(k, 18), current: B.kind === k })),
    ...MARK_FILTER.map(([m, word], i) => ({ heading: i ? null : t("mark_filter"), value: "mark:" + m, label: "", aria: t(word), mark: markGlyph(m), current: B.mark === m })),
    ...holderRows(holders()),
  ];
  picker({ title: t("filters"), entries, cursor: Math.max(0, entries.findIndex((e) => e.current)), anchor, actions: filterCount() ? [{ id: "clear", label: t("clear_filters"), icon: "close", run: clearFilters }] : null, pick: filterPicked });
}

function holderMenu(anchor) {
  const entries = holderRows(holders());
  picker({ title: t("assigned_to"), entries, search: entries.length > 8, cursor: Math.max(0, entries.findIndex((e) => e.current)), anchor, pick: filterPicked });
}

function filterButton(bare) {
  const n = filterCount();
  const said = n ? t("filters_on", { n }) : t("filters");
  return h("button", { type: "button", class: "btn filters" + (bare ? " ghost icon" : ""), "data-keep": "filters", "data-on": n ? String(n) : null, "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": said, title: bare ? said : null, onclick: (e) => filterMenu(e.currentTarget) },
    icon("filters", bare ? 20 : 16), bare ? null : h("span", { class: "fword", text: t("filters") }), n ? h("span", { class: "fcount", "aria-hidden": "true", text: String(n) }) : null);
}

function filterChips() {
  const chip = (id, name, body, off) => h("button", { type: "button", class: "chip on fchip", "data-filter": id, title: id === "who" ? t("clear_who") : t("take_off", { name }), "aria-label": t("take_off", { name }), onclick: off }, body, icon("close", 12));
  return [
    B.kind ? chip("kind", KIND_NAME[B.kind], [kindGlyph(B.kind, 14), KIND_NAME[B.kind]], () => setKind("")) : null,
    B.mark ? chip("mark", t(MARK_FILTER.find(([m]) => m === B.mark)[1]), markGlyph(B.mark), () => setMarkFilter("")) : null,
    B.who ? chip("who", "@" + B.who, "@" + B.who, () => setWho("")) : null,
  ].filter(Boolean);
}

function headFaces() {
  const all = holders();
  if (!all.length) return null;
  const at = all.findIndex((x) => x.key === B.who);
  const shown = all.slice(0, HEAD_FACES);
  if (at >= HEAD_FACES) shown[HEAD_FACES - 1] = all[at];
  const rest = all.length - shown.length;
  return h("div", { class: "hfaces", role: "group", "aria-label": t("assigned_to") },
    shown.map((x) => { const said = t("open_of", { who: x.who.username, n: x.n }); return h("button", { type: "button", class: "hface", "data-keep": "who:" + x.key, "data-user": x.who.username, "aria-pressed": String(B.who === x.key), "aria-label": said, title: said, onclick: () => setWho(B.who === x.key ? "" : x.key) }, disc(x.who, 26)); }),
    rest > 0 ? h("button", { type: "button", class: "hface hmore", "data-keep": "who+", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": t("everyone_n", { n: rest }), title: t("everyone_n", { n: rest }), onclick: (e) => holderMenu(e.currentTarget) }, "+" + rest) : null);
}

function setMarkFilter(m) {
  B.mark = m || "";
  if (B.view !== "board") B.view = "board";
  noteView(true);
  paint();
}

function setKind(k) {
  B.kind = k || "";
  B.who = "";
  if (B.view !== "board") B.view = "board";
  noteView(true);
  paint();
}

function adding() { return typeof B.ctx.add === "function" && mine(); }

function projectButton(title, dot) {
  return h("button", { type: "button", class: "pick", "data-keep": "project", "aria-haspopup": "listbox", "aria-expanded": "false", title, onclick: (e) => projects(e.currentTarget) }, dot, h("span", { class: "el", text: title }), icon("down", 18));
}

function projectDot() {
  const [p, more] = chosen();
  return p && !more ? projectIcon(h("span", { class: "pdot", style: { "--pi": projectColour(p.tint, p.space) } }), p.tint, p.space) : null;
}

const STRIP_MOST = 7;

function spaceStrip(w, within) {
  const joined = w ? w.spaces.filter((s) => s.joined) : [];
  if (joined.length < 2) {
    const own = joined[0] || (typeof B.ctx.phone === "function" ? { handle: "here", name: B.ctx.phone().space } : null);
    return own && own.name ? h("span", { class: "sone" }, spaceBadge(own.handle, own.name, 28), h("b", { class: "el", text: own.name })) : null;
  }
  const most = within ? 4 : STRIP_MOST;
  const shown = joined.slice(0, joined.length > most ? most - 1 : most);
  const at = joined.findIndex((s) => s.handle === w.pick);
  if (at >= shown.length) shown[shown.length - 1] = joined[at];
  const rest = joined.length - shown.length;
  return h("div", { class: "sstrip", role: "group", "aria-label": t("spaces"), "data-one": w.pick ? "" : null },
    shown.map((s) => { const on = w.pick === s.handle; return h("button", { type: "button", class: "sspot", "data-keep": "space:" + s.handle, "data-space": s.handle, "aria-pressed": String(on), "aria-label": s.name, title: on ? s.name + " · " + t("all_spaces") : s.name, onclick: () => B.ctx.only(on ? null : s.handle) }, bareBadge(s)); }),
    rest > 0 ? h("button", { type: "button", class: "sspot smore", "data-keep": "space+", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": t("spaces_more", { n: rest }), title: t("spaces_more", { n: rest }), onclick: (e) => B.ctx.pick(e.currentTarget) }, "+" + rest) : null);
}

function bareBadge(s) {
  const e = spaceBadge(s.handle, s.name, 28);
  e.removeAttribute("title");
  return e;
}

function paintTop() {
  if (cls() === "narrow") return B.top.replaceChildren();
  const [title, sub] = titleNow();
  const w = spacesNow();
  const board = B.view === "board";
  const within = listed() && chosen().length > 0;
  const name = board && cls() === "medium"
    ? h("div", { class: "title", title: sub }, projectButton(title, projectDot()))
    : h("div", { class: "title crumbs" }, cls() === "wide" ? spaceStrip(w, within) : null, within ? projectDot() : null, within || !board ? h("span", { class: "t el", title: within ? title : null, text: title }) : null);
  const add = adding() ? h("button", { type: "button", class: "btn primary p99-board-new", "aria-label": t("new_card"), title: cls() === "medium" ? t("new_card") : null, onclick: (e) => addCard(e.currentTarget) }, icon("plus", 18), h("span", { text: t("new_card") })) : null;
  if (cls() === "medium") put(B.top, name, B.findBox, board ? [filterChips(), filterButton()] : null, B.liveBox, add);
  else put(B.top, name, h("span", { class: "spacer" }), B.liveBox, B.findBox, add);
}

function paintHead() {
  if (cls() !== "wide" || B.view !== "board") return put(B.bhead, );
  const [title, sub, open] = titleNow();
  put(B.bhead, listed() ? h("div", { class: "htitle" }, h("h1", { class: "sums el" }, open || waitBar(len(170), 20))) : h("div", { class: "htitle" }, h("h1", null, projectButton(title, projectDot())), h("p", { class: "sub el", text: sub })), h("span", { class: "spacer" }), filterChips(), headFaces(), filterButton());
}

function paintNtitle() {
  if (!narrow()) return put(B.ntitle, );
  const me = meNow();
  B.ntitle.classList.toggle("ruled", B.view !== "board");
  if (B.view !== "board") {
    put(B.ntitle, h("h1", { text: B.view === "waiting" ? t("waiting_on_you") : B.view === "search" ? t("search") : t("me") }), h("span", { class: "spacer" }), B.liveBox);
    return;
  }
  const w = spacesNow();
  const cur = w && w.pick ? w.spaces.find((x) => x.handle === w.pick) : null;
  const [title] = titleNow();
  if (cur) B.fans.title = false;
  const space = cur ? cur.name : t("all_spaces");
  put(B.ntitle,
    h("div", { class: "nrow" },
      h("button", { type: "button", class: "nspace p99-bar-space", "data-keep": "space", "aria-haspopup": "dialog", "aria-label": space, title: space, onclick: () => (B.ctx.pick || B.ctx.spaces || (() => {}))() },
        h("span", { class: "nbadge" }, cur ? spaceBadge(cur.handle, cur.name, 30) : fanOf("title", 30, 3)), h("span", { class: "el nname", text: space }), icon("down", 16), inviteBadge("badge")),
      B.liveBox,
      h("span", { class: "spacer" }),
      h("button", { type: "button", class: "btn ghost icon round", "data-keep": "nsearch", "aria-label": t("search"), title: t("search"), onclick: () => go("search") }, icon("search", 20)),
      h("button", { type: "button", class: "btn ghost icon round nme", "data-keep": "nme", "aria-label": t("me"), title: t("me"), onclick: () => go("me") }, disc(me, 30))),
    h("div", { class: "nrow" }, h("h1", null, projectButton(title, projectDot())), filterChips(), h("span", { class: "spacer" }), filterButton(true)));
}

function boardView() {
  const list = lanes();
  const n = list.map((l, i) => laneCards(i));
  if (narrow() && !list.some((l) => l.word === B.lane)) {
    const first = list.findIndex((l, i) => n[i].length && !closes(l));
    B.lane = (list[first >= 0 ? first : 0] || {}).word || "";
  }
  const tabs = h("nav", { class: "lanetabs p99-lanes", "aria-label": t("lanes") }, list.map((l, i) =>
    h("button", { type: "button", class: "chip", "data-lane": l.word, "data-word": l.word, "aria-pressed": String(narrow() ? B.lane === l.word : false), onclick: () => laneTab(l.word) }, l.label, awaited() ? null : h("small", { class: "p99-count", "aria-label": String(closes(l) ? doneCount(n[i]) : n[i].length), text: shortNum(closes(l) ? doneCount(n[i]) : n[i].length) }))));
  const away = (B.data.away || []).map((a) => {
    const at = a.read || B.seen[a.space];
    if (a.paused) return h("p", { class: "away", role: "status", text: a.name + ": " + a.why });
    return h("p", { class: "away", role: "status", text: a.kept && at ? t("away_kept", { name: a.name, why: a.why, ago: ago(new Date(at).toISOString()) === "now" ? "just now" : ago(new Date(at).toISOString()) + " ago" }) : t("away_none", { name: a.name, why: a.why }) });
  });
  const solo = !narrow() && B.solo && list.some((l) => l.word === B.solo) ? B.solo : "";
  B.lanesEl = h("div", { class: "lanes p99-cols" + (solo ? " solo" : ""), style: laneRoom(list, n, solo) }, list.map((l, i) => (solo && l.word !== solo ? null : column(l, i, n[i], !!solo))));
  return h("div", { class: "board" }, away, tabs, B.lanesEl);
}

function folds(l, i, cards) {
  if (markable(l) && B.marks[l.word] && B.marks[l.word] !== "all") return false;
  return !awaited() && !narrow() && !cards.length && !(closes(l) && doneCount(cards));
}

function laneRoom(list, n, solo) {
  const thin = solo ? 0 : list.filter((l, i) => folds(l, i, n[i])).length;
  const all = solo ? 1 : list.length;
  return { "--open": Math.max(1, all - thin), "--thin": thin, "--gaps": Math.max(0, all - 1) };
}

function laneTab(word) {
  if (narrow()) {
    const L = B.lanesEl, i = L ? [...L.children].findIndex((c) => c.dataset.word === word) : -1;
    if (i >= 0 && L.clientWidth) return L.scrollTo({ left: i * L.clientWidth, behavior: scrolling() });
    B.lane = word;
    noteView(false);
    paint();
    return;
  }
  const col = B.lanesEl && B.lanesEl.querySelector(`.p99-col[data-word="${word}"]`);
  if (col) B.lanesEl.scrollTo({ left: col.offsetLeft - parseFloat(getComputedStyle(B.lanesEl).paddingLeft), behavior: scrolling() });
}

function lanesWas() {
  const out = new Map();
  if (!B.lanesEl || !B.lanesEl.isConnected || narrow()) return out;
  for (const c of B.lanesEl.querySelectorAll(":scope > .p99-col")) {
    const rib = c.querySelector(":scope > .rib");
    out.set(c.dataset.word, { w: c.getBoundingClientRect().width, thin: c.matches(".thin:not(.is-target,.held)"), rib: rib ? Number(getComputedStyle(rib).opacity) : 0, busy: c.classList.contains("morph") });
  }
  return out;
}

function morphLanes(was) {
  if (!was.size || !B.lanesEl || narrow()) return;
  const cols = [...B.lanesEl.querySelectorAll(":scope > .p99-col")];
  if (cols.length !== was.size) return;
  if (!cols.some((c) => { const o = was.get(c.dataset.word); return o && (o.busy || o.thin !== c.classList.contains("thin")); })) return;
  const now = cols.map((c) => c.getBoundingClientRect().width);
  const run = { duration: MORPH_MS, easing: EASE };
  cols.forEach((c, i) => {
    const o = was.get(c.dataset.word);
    if (!o) return;
    const to = c.classList.contains("thin") ? 1 : 0;
    const wide = Math.abs(o.w - now[i]) > 0.5, fade = Math.abs(o.rib - to) > 0.01;
    if (!wide && !fade) return;
    c.classList.add("morph");
    const all = [];
    const size = (w) => ({ flexGrow: 0, flexShrink: 0, flexBasis: w + "px", minWidth: w + "px", maxWidth: w + "px" });
    if (wide) all.push(motion(c, [size(o.w), size(now[i])], run));
    if (fade) {
      for (const e of c.querySelectorAll(":scope > :is(h2,.spans,.cards)")) all.push(motion(e, [{ opacity: 1 - o.rib, visibility: "visible" }, { opacity: 1 - to, visibility: "visible" }], run));
      const rib = c.querySelector(":scope > .rib");
      if (rib) all.push(motion(rib, [{ opacity: o.rib, visibility: "visible" }, { opacity: to, visibility: "visible" }], run));
    }
    const done = () => c.classList.remove("morph");
    Promise.all(all.map((a) => a.finished)).then(done, done);
  });
}

function column(l, i, list, solo) {
  const f = B.marks[l.word] || "all";
  const n = closes(l) ? doneCount(list) : list.length;
  const more = awaited();
  const thin = !solo && folds(l, i, list);
  const add = !i && norm(l.word) === "new" && adding() && !narrow() ? h("button", { type: "button", class: "btn ghost icon lane-add", "data-keep": "lane-add", "aria-label": t("new_card"), title: t("new_card"), onclick: (e) => addCard(e.currentTarget) }, icon("plus", 16)) : null;
  const head = h("h2", { class: "p99-col-head" }, h("span", { class: "lstate" }, laneIcon(i, 16)), h("button", { type: "button", class: "lname el", title: l.label, onclick: () => { if (narrow()) return; B.solo = B.solo === l.word ? "" : l.word; paint(); } }, l.label), more ? null : h("span", { class: "pill p99-count", title: String(n), "aria-label": String(n), text: shortNum(n) }),
    markable(l) ? h("span", { class: "marks", role: "group", "aria-label": l.label }, MARKS.map((m) => h("button", { type: "button", class: m === "all" ? null : "p99-seat", "data-f": m, "data-keep": "lane:" + l.word + ":" + m, "aria-pressed": String(f === m), title: t("mark_tip_" + m), "aria-label": t("mark_tip_" + m), onclick: () => { B.marks[l.word] = m; paint(); } }, m === "all" ? t("mark_all") : markGlyph(m)))) : null,
    markable(l) ? h("button", { type: "button", class: "btn ghost icon mark1", "data-keep": "lane:" + l.word + ":one", "data-f": f, title: t("mark_tip_" + f), "aria-label": l.label + ": " + t("mark_tip_" + f), onclick: () => { B.marks[l.word] = MARKS[(MARKS.indexOf(B.marks[l.word] || "all") + 1) % MARKS.length]; paint(); } }, f === "all" ? icon("filters", 16) : markGlyph(f)) : null, add);
  const cards = h("div", { class: "p99-cards cards", "data-word": l.word }, list.map((c) => tile(c)));
  if (more) cards.append(...Array.from({ length: list.length ? 1 : 2 }, (_, at) => waitCard(i + at)));
  else if (!list.length) cards.append(h("p", { class: "empty", text: closes(l) ? emptyDone() : t("no_cards") }));
  const extra = [];
  if (closes(l)) {
    extra.push(h("div", { class: "spans" }, dropdown(h("select", { "aria-label": l.label, onchange: (e) => { B.span = e.target.value; paint(); } }, SPANS.map((k) => h("option", { value: k, text: t("span_" + k + (narrow() ? "_short" : "")), selected: B.span === k }))))));
    if (doneCount(list) > list.length) {
      cards.append(h("button", { type: "button", class: "btn ghost more", text: t("show_more"), onclick: (e) => { B.need += DONE_PAGE; pressing(e.currentTarget, () => load()); } }));
    }
  }
  if (closes(l) && narrow()) head.insertBefore(extra.pop(), head.querySelector(".marks"));
  const rib = h("button", { type: "button", class: "rib", title: l.label, "aria-label": t("lane_cards", { lane: l.label, n }), onclick: () => { if (narrow()) return; B.solo = l.word; paint(); } },
    h("span", { class: "lstate" }, laneIcon(i, 16)), h("span", { class: "pill rcount", "aria-hidden": "true", text: shortNum(n) }), h("span", { class: "vname", "aria-hidden": "true", text: l.label }));
  return h("section", { class: "lane p99-col" + (narrow() && B.lane === l.word ? " cur" : "") + (thin ? " thin" : ""), "data-word": l.word, "data-label": l.label, "data-closes": closes(l) ? "" : null, "aria-label": l.label, style: { "--li": laneInk(i) } }, head, extra, cards, rib);
}

function doneCount(list) {
  const d = B.data && B.data.done;
  if (B.span !== "year" || !d || !Array.isArray(d.groups) || B.kind || B.who || B.q) return list.length;
  const year = new Date(clock()).getUTCFullYear();
  const f = B.marks[(lanes().find(closes) || {}).word] || "all";
  const keeps = (m) => f === "all" || (f === "none" ? m !== "check" && m !== "cross" : m === f);
  const counted = d.groups.filter((g) => g.year === year && keeps(g.mark) && kept(g)).reduce((a, g) => a + (g.n || 0), 0);
  const brought = (B.data.cards || []).filter((c) => closes(lanes()[laneAt(c)]) && filtered(c) && keeps(c.mark) && new Date(doneAt(c)).getUTCFullYear() === year).length;
  return Math.max(list.length, counted + list.length - brought);
}

function emptyDone() {
  return t("empty_period", { period: t("span_" + B.span).toLowerCase() });
}

const WORKING_MS = 30 * 60 * 1000;

function handling(c) {
  const s = c.handling;
  if (!s) return "";
  if (s.state === "waiting" && s.on) return t("waiting_on", { who: s.on });
  if (s.state === "working" && clock() - Date.parse(s.at) < WORKING_MS) return t("working_on_it");
  return "";
}

function footOf(c) {
  const s = c.handling;
  const turn = c.turn;
  if (turn && !(s && s.state === "waiting" && s.on) && !closes(lanes()[laneAt(c)])) {
    const unseen = !!turn.unseen_at && clock() >= Date.parse(turn.unseen_at);
    return { s: unseen ? "waiting" : "working", text: t(unseen ? "turn_unseen" : "turn_of", { agent: agentOf(turn.to).name }), by: { ...(B.ctx.me || {}), agent: true, via: turn.to } };
  }
  const text = handling(c);
  return text ? { s: s.state, text, by: c.changed_by && c.changed_by.agent ? c.changed_by : null } : null;
}

function watchTurns() {
  clearTimeout(B.turning);
  if (!B.open || !B.data) return;
  const now = clock();
  const next = Math.min(...B.data.cards.map((c) => (c.turn && c.turn.unseen_at ? Date.parse(c.turn.unseen_at) : NaN)).filter((at) => at > now));
  if (Number.isFinite(next)) B.turning = setTimeout(() => { paint(); watchTurns(); }, Math.min(next - now + 50, 2 ** 31 - 1));
}

function stir(seed) {
  let n = 7;
  for (let i = 0; i < seed.length; i++) n = (n * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(n);
}

function shimmer(text, seed) {
  const n = stir(seed + "|" + text.length);
  const period = 2100 + (n % 520);
  const now = document.timeline && document.timeline.currentTime != null ? document.timeline.currentTime : performance.now();
  const late = (now + ((n % 997) / 997) * period) % period;
  return h("span", { class: "shim", text, style: { "--sp": period + "ms", "--sd": -Math.round(late) + "ms" } });
}

function sayOf(id, c, state) {
  const was = B.said ? B.said.get(id) : undefined;
  if (B.sayNext) B.sayNext.set(id, state);
  const now = state || was;
  if (!now) return null;
  const how = !state ? "out" : B.said && B.said.has(id) && !was ? "in" : "on";
  return h("div", { class: "say", "data-handling": now.s, "data-said": how, "aria-hidden": state ? null : "true" }, spark(now.by), shimmer(now.text, c.key));
}

const ROOMS = "abcdef";
const ROOM_FACES = [4, 3, 2, 1, 1, 1];
const ROOM_FROM = [16.6, 14.7, 12.8, 10.9, 9.7, 7.5];
const FOOT_MORE = 2;
const ROOM_CSS = [0, 1, 2, 3, 4].flatMap((more) => {
  const from = (n) => (ROOM_FROM[n] + more * FOOT_MORE).toFixed(1);
  const at = (n) => `@container foot${more} ${n < ROOMS.length ? `(min-width:${from(n)}em)` : ""}${n && n < ROOMS.length ? " and " : ""}${n ? `(max-width:${(from(n - 1) - 0.001).toFixed(3)}em)` : ""}`;
  return [...ROOMS].map((r, n) => `${at(n)}{.faces>:not([data-room~=${r}]){display:none!important}}`).concat(`${at(ROOMS.length)}{.faces{display:none}}`);
}).join("\n");

function roomFor(n, room) {
  if (room === 0) return Math.min(n, ROOM_FACES[0]);
  return room < 4 && n <= ROOM_FACES[room] + 1 ? n : ROOM_FACES[room];
}

function tookPart(c) {
  const all = Array.isArray(c.people) && c.people.length ? c.people : c.changed_by ? [{ ...c.changed_by, at: c.changed_at }] : [];
  return all.filter(real);
}

function peopleRow(c) {
  const all = tookPart(c);
  const said = all.map((p) => {
    const k = known({ ...p, space: c.space });
    const name = k.name || k.username;
    return (p.agent ? agentFor(p.via, name) : name) + ", " + ago(p.at || c.changed_at);
  });
  const rooms = [...ROOMS];
  const faces = all.slice(0, ROOM_FACES[0]).map((p, i) => {
    const e = composed(disc({ ...p, space: c.space }, 24), said[i], p.agent && agentOf(p.via).id, agentSvg(p.via));
    e.dataset.room = rooms.filter((r, n) => i < roomFor(all.length, n)).join(" ");
    e.dataset.user = p.username;
    e.style.zIndex = ROOM_FACES[0] - i;
    return e;
  });
  const left = new Map();
  rooms.slice(0, -2).forEach((r, n) => {
    const rest = all.length - roomFor(all.length, n);
    if (rest > 0) left.set(rest, [...(left.get(rest) || []), r]);
  });
  const more = [...left].map(([rest, at]) => h("span", { class: "plus", "data-room": at.join(" "), title: said.slice(-rest).join("; "), text: "+" + rest }));
  return h("div", { class: "act" }, all.length ? h("span", { class: "faces", role: "img", "aria-label": t("took_part", { who: said.join("; ") }) }, faces, more) : null, talkCount(c), h("span", { class: "faint ago", text: ago(c.changed_at) }));
}

function dueWord(c) {
  if (!c.due) return null;
  const open = !closes(lanes()[laneAt(c)]);
  const d = dueShown(c.due, false, open, B.today, c.due_from || null);
  if (!d) return null;
  const from = c.due_from && c.due_from !== c.due ? dueShown(c.due_from, false, false, B.today) : null;
  const said = from ? t("due_span", { from: from.long, when: d.long }) : t("due_said", { when: d.long });
  const eve = d.tone === "late" && B.today && Date.parse(B.today) - Date.parse(c.due) === 864e5;
  const word = eve ? t("yesterday") : open && d.tone !== "late" ? d.word : d.long.replace(/^[^,]*, /, "");
  return h("span", { class: "p99-card-due" + (d.tone === "late" ? " bad" : d.tone === "soon" ? " warn" : ""), title: said }, icon("calendar", 13), h("span", { class: "sr", text: said }), h("span", { class: "el", "aria-hidden": "true", text: word[0].toUpperCase() + word.slice(1) }));
}

function talkCount(c) {
  if (!(c.comments > 0)) return null;
  const said = c.comments === 1 ? t("comments_one") : t("comments_n", { n: c.comments.toLocaleString("en-US") });
  return h("span", { class: "talk", role: "img", "aria-label": said, title: said }, icon("comment", 14), h("span", { text: shortNum(c.comments) }));
}

function sending(ids, asked) {
  let shown = false;
  const mine = new Map();
  for (const c of ids.map(find)) if (c) mine.set(idOf(c), { status: c.status, label: c.label, order: c.order, done_at: c.done_at, mark: c.mark });
  for (const [id, now] of mine) flying.set(id, now);
  const timer = setTimeout(() => { shown = true; for (const id of ids) unsent.set(id, (unsent.get(id) || 0) + 1); paint(); }, SLOW_MS);
  const done = () => {
    clearTimeout(timer);
    for (const [id, now] of mine) if (flying.get(id) === now) flying.delete(id);
    if (!shown) return;
    for (const id of ids) if (unsent.get(id) > 1) unsent.set(id, unsent.get(id) - 1); else unsent.delete(id);
    paint();
  };
  asked.then(done, done);
  return asked;
}

function seatOf(c) {
  const e = who(c.assignee ? { ...person(c.assignee), space: c.space } : null, 24, { quiet: !c.assignee, bare: true });
  if (e.classList.contains("nobody")) e.firstChild.append(icon("nobody", 24));
  return e;
}

function tile(c, plain) {
  const id = idOf(c);
  const l = lanes()[laneAt(c)];
  const say = plain ? null : sayOf(id, c, footOf(c));
  const act = peopleRow(c);
  const edged = mixed() && !!c.space;
  const away = unsent.has(id) || c.unsent;
  const more = h("button", { type: "button", class: "more", "aria-label": t("card_menu", { key: c.key }), "aria-haspopup": "menu", "aria-expanded": "false", title: t("card_menu", { key: c.key }), onclick: (e) => { e.stopPropagation(); cardMenu(c, e.currentTarget); } }, icon("more", 18));
  const sign = (cl, glyph, word, size) => h("span", { class: cl, role: "img", "aria-label": t(word), title: t(word) }, icon(glyph, size));
  const e = h("article", {
    class: "tile p99-card", tabindex: "0", role: "button", "data-id": id, "data-key": c.key, "data-word": l ? l.word : "", "data-label": l ? l.label : "", "data-project": c.project || null, "data-order": c.order != null ? String(c.order) : null,
    "aria-current": "false", "data-picked": B.picked.has(id) ? "" : null, "data-pinned": c.pinned ? "" : null, "data-said": say ? say.dataset.said : null, "data-kind": kindOf(c), "data-space": edged ? c.space : null, style: { "--k": KIND_TINT[kindOf(c)], "--se": edged ? spaceEdge(c.space) : null },
  },
  h("div", { class: "h" }, kindGlyph(kindOf(c), 16), h("span", { class: "key p99-key", text: c.key }), projectChip(c, true), h("span", { class: "spacer" }), markDot(c.mark), dueWord(c), more),
  h("div", { class: "t p99-card-title", title: c.title, text: c.title }),
  h("div", { class: "f", "data-more": String((c.comments > 0 ? 2 : 0) + (away ? 1 : 0) + (c.pinned ? 1 : 0)) }, act, h("span", { class: "signs" }, sign("pk", "tick", "picked_word", 12), away ? sign("cloud", "cloud", "not_sent", 16) : null, c.pinned ? sign("pinmark", "pin", "pinned_word", 14) : null), seatOf(c)), say);
  e.p99Row = c;
  if (c.away) e.dataset.away = "";
  return e;
}

function foundTile(c) {
  const e = tile(c, true);
  const l = lanes()[laneAt(c)];
  e.classList.add("wrow", "found");
  if (l) e.append(h("div", { class: "wact" }, h("span", { class: "wsay el", text: l.label })));
  return e;
}

function mixedAll() {
  const w = spacesNow();
  return !!w && w.spaces.filter((s) => s.joined).length > 1;
}

const WAIT_ORDER = "p99:waiting-order";

function waitOrder() {
  try { return localStorage.getItem(WAIT_ORDER) === "new" ? "new" : "old"; } catch (e) { return "old"; }
}

function setWaitOrder(v) {
  if (v === waitOrder()) return;
  try { localStorage.setItem(WAIT_ORDER, v); } catch (e) {}
  B.ease = true;
  paint();
}

function waitedSince(c) {
  const why = waitsOf(c);
  const from = (why === "ask" || why === "mention") && c.waitAt ? c.waitAt : c.changed_at;
  return Date.parse(from || c.changed_at || "") || 0;
}

function byDue(a, b) {
  return !!b.due - !!a.due || String(a.due || "").localeCompare(String(b.due || ""));
}

function waitingList() {
  const way = waitOrder() === "new" ? -1 : 1;
  const byKey = (a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true });
  return waitingCards().sort((a, b) => !!b.pinned - !!a.pinned || (a.pinned ? String(a.pinnedAt).localeCompare(String(b.pinnedAt)) || byKey(a, b) : byDue(a, b) || way * (waitedSince(a) - waitedSince(b) || byKey(a, b))));
}

function marksHere(c) {
  if (!mine()) return false;
  const w = spacesNow();
  const s = w && c.space ? w.spaces.find((x) => x.handle === c.space) : null;
  return !s || s.role !== "viewer";
}

function whyWaits(c) {
  const why = waitsOf(c);
  if (why === "ask") return h("button", { type: "button", class: "wsay accent askline", "data-act": "ask", "aria-haspopup": "dialog", "aria-label": t("ask_label", { key: c.key }) + ": " + c.ask, title: c.ask, onclick: () => readAsk(c) }, c.settled ? pair(c.settled) : spark(c.changed_by && c.changed_by.agent ? c.changed_by : null), h("span", { class: "el asktext", text: c.settled ? settledSaid(c) : c.ask }));
  const l = lanes()[laneAt(c)];
  const d = why === "due" ? dueShown(c.due, false, true, B.today, c.due_from || null) : null;
  const [text, tone] = why === "mention" ? [t(c.waitWhy === "reply" ? "replied_to_you" : "mentioned_you"), "accent"] : why === "due" ? [t("due_word", { when: d ? d.word : c.due }), "warn"] : why === "check" ? [l.label, ""] : [t("pinned_word"), ""];
  return h("span", { class: "wsay el " + tone, title: text, text });
}

function readAsk(c, noting) {
  const by = { ...(c.changed_by && c.changed_by.agent ? c.changed_by : B.ctx.me || {}), space: c.space };
  if (!c.settled) return overlay(c.key + " · " + c.title, h("div", { class: "askfull" }, h("div", { class: "askby" }, who(by, 24, { agent: true })), h("p", { text: c.ask })), null, { centre: true });
  const input = h("input", { type: "text", class: "field", name: "note", maxlength: "2000", autocomplete: "off", placeholder: t("answer_note"), "aria-label": t("answer_note") });
  const [first, second] = goFirst(c.settled);
  const send = (go, agent) => { shutOver(); answerCard(c, go, input.value.trim(), agent); };
  const form = h("form", { class: "why", novalidate: true }, input, h("div", { class: "row" },
    h("button", { type: "button", class: "btn ghost askopen", text: t("open_card"), onclick: () => { shutOver(); enter(c); } }),
    h("button", { type: "button", class: "btn ghost", "data-act": "no", text: t("no"), onclick: () => send(false) }),
    second ? h("button", { type: "button", class: "btn", "data-act": "go", "data-with": second, "aria-label": goSaid(second), onclick: () => send(true, second) }, goFace(second)) : null,
    h("button", { type: "submit", class: "btn primary", "data-act": "go", "data-with": first, "aria-label": goSaid(first) }, goFace(first))));
  form.addEventListener("submit", (e) => { e.preventDefault(); send(true, first); });
  overlay(c.key + " · " + c.title, h("div", { class: "askfull" }, h("div", { class: "askby" }, pair(c.settled), h("b", { text: joinNames(pairOf(c.settled)) })), askWhole(c).split("\n").filter(Boolean).map((line) => h("p", { text: line })), form), noting ? input : null, { centre: true });
}

function whyOf(line) { return line.slice(line.indexOf(": ") + 2); }

function askWhole(c) {
  const [first, ...rest] = c.ask.split("\n");
  if (c.settled.state === "agreed" || !first.includes(": ")) return c.ask;
  return [t("stopped_whole", { who: joinNames(pairOf(c.settled)), why: whyOf(first) }), ...rest].join("\n");
}

function settledSaid(c) {
  const [first, ...rest] = c.ask.split("\n");
  if (c.settled.state === "agreed") return rest.length ? t("agreed_on", { plan: rest.join(" ").trim() }) : c.ask;
  return first.includes(": ") ? t("stopped_on", { why: whyOf(first) }) : c.ask;
}

function pairOf(talk) {
  return [talk.agent, talk.other].filter(Boolean).map((via) => agentOf(via).name);
}

function pair(talk) {
  return h("span", { class: "pair" }, [talk.agent, talk.other].filter(Boolean).map((via) => spark({ ...(B.ctx.me || {}), agent: true, via })));
}

function goSaid(agent) {
  return agent ? t("go_with", { agent: agentOf(agent).name }) : t("go");
}

function goFace(agent) {
  return agent ? h("span", { class: "goface" }, t("go"), h("span", { class: "gomark", "data-agent": agentOf(agent).id, "aria-hidden": "true", html: agentSvg(agent) })) : t("go");
}

const answering = new Map();

function answerCard(c, go, said, agent) {
  const id = idOf(c);
  if (answering.has(id)) return answering.get(id).sent;
  const show = () => { B.ease = true; paint(); };
  const sent = inTime(B.ctx.call("POST", "/cards/" + encodeURIComponent(id) + "/answer", answerBody(go, agent, c.settled, said))).then(() => {
    answering.delete(id);
    goPicked(agent);
    Object.assign(find(id) || c, { ask: null, settled: null });
    show();
    note(t(agent ? "said_go_with" : go ? "said_go" : "said_no", { key: c.key, agent: agent ? agentOf(agent).name : "" }));
    soon();
  }, (err) => {
    answering.delete(id);
    failed(err && err.status ? err : new Error(t(navigator.onLine ? "not_said" : "not_said_offline")), show);
    if (err && err.status === 409) soon();
  });
  answering.set(id, { act: go ? "go" : "no", agent: agent || null, sent });
  show();
  return sent;
}

function waitTile(c) {
  const e = tile(c, true);
  const seat = (act, label, glyph, press) => h("button", { type: "button", class: "mseat p99-seat", "data-act": act, "aria-label": label, title: label, onclick: press }, glyph);
  const acts = awaitsMark(c) && marksHere(c) ? [
    seat("check", t("check") + ": " + c.key, markGlyph("check"), () => setMark(c, "check", "")),
    seat("cross", t("cross") + ": " + c.key, markGlyph("cross"), () => askWhy([c], false)),
    seat("drop", t("drop") + " " + c.key, icon("archive", 18), () => askWhy([c], true)),
  ] : c.pinned ? seat("unpin", t("unpin_label", { key: c.key }), icon("unpin", 18), () => pinCard(c, false)) : seat("seen", t("seen_label", { key: c.key }), icon("eye", 18), () => seenCard(c));
  const now = answering.get(idOf(c));
  const sending = (act, agent) => !!now && now.act === act && now.agent === agent;
  const answer = (act, agent, attrs, face) => {
    const b = h("button", { type: "button", "data-act": agent ? act + ":" + agent : act, disabled: !!now && !sending(act, agent), ...attrs }, face);
    if (sending(act, agent)) queueMicrotask(() => pressing(b, () => now.sent));
    return b;
  };
  const gate = c.settled && waitsOf(c) === "ask" ? [
    goFirst(c.settled).map((agent, n) => answer("go", agent, { class: "wgo" + (n ? "" : " go"), "data-with": agent, "aria-label": agent ? t("go_with_label", { agent: agentOf(agent).name, key: c.key }) : t("go_label", { key: c.key }), title: agent ? goSaid(agent) : null, onclick: (e) => pressing(e.currentTarget, () => answerCard(c, true, "", agent)) }, goFace(agent))),
    answer("no", null, { class: "wgo", "aria-label": t("no_label", { key: c.key }), "aria-haspopup": "dialog", onclick: () => readAsk(c, true) }, t("no")),
  ].flat() : [];
  e.classList.add("wrow");
  e.append(h("div", { class: "wact" }, whyWaits(c), h("span", { class: "wbtns", role: "group", "aria-label": t("card_menu", { key: c.key }) }, gate, acts)));
  e.addEventListener("pointerdown", (ev) => swipeRow(ev, e, c, !c.pinned));
  return e;
}

function waitingPage() {
  const list = waitingList();
  const w = spacesNow();
  const n = list.length;
  const now = waitOrder();
  if (!B.waitPage) {
    const b = (v) => h("button", { type: "button", "data-v": v, onclick: () => setWaitOrder(v) }, t(v === "new" ? "newest" : "oldest"));
    B.waitNote = h("div", { class: "note el" });
    B.waitPick = h("span", { class: "worder", role: "group", "aria-label": t("waiting_order") }, b("new"), b("old"));
    B.waitGrid = h("div", { class: "waitgrid p99-cards", "data-word": "waiting" });
    B.waitPage = h("div", { class: "page", "data-view": "waiting" }, h("div", { class: "inner full" }, h("div", { class: "whead" }, B.waitNote, B.waitPick), B.waitGrid));
  }
  const more = awaited();
  B.waitNote.textContent = more ? "" : n ? (n === 1 ? t("waits_one") : t("waits_n", { n })) + (w && !w.pick && mixedAll() && !narrow() ? " · " + t("all_spaces") : "") : t("nothing_waits");
  B.waitPick.hidden = !n;
  B.waitGrid.hidden = !n && !more;
  B.waitPick.dataset.order = now;
  for (const b of B.waitPick.children) b.setAttribute("aria-pressed", String(b.dataset.v === now));
  put(B.waitGrid, list.map(waitTile), more ? Array.from({ length: n ? 1 : 4 }, (_, i) => waitCard(i)) : null);
  return B.waitPage;
}

const FEWEST = 3;

function typed(e) {
  const v = e.target.value;
  if (e.target === B.find) B.find2.value = v; else B.find.value = v;
  const here = B.view === "search";
  if (!here && v.trim().length < FEWEST) return;
  B.q = v;
  if (here && !v && !narrow()) {
    B.typing = true;
    endHunt();
    B.found = null;
    return B.ctx.panelOpen && B.ctx.panelOpen() ? go("board") : leaveView();
  }
  const into = !here;
  if (into) B.view = "search";
  noteView(into, into);
  endHunt();
  B.found = null;
  B.hunting = canHunt() ? setTimeout(hunt, 220) : 0;
  paint();
}

function findKeys(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (B.q) { e.target.value = ""; typed(e); }
    else { e.target.blur(); if (B.view === "search") leaveView(); }
  } else if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
}

function canHunt() { return String(B.q || "").trim().length >= FEWEST && typeof B.ctx.seek === "function"; }

function endHunt() {
  if (B.hunt) B.hunt.abort();
  clearTimeout(B.hunting);
  clearTimeout(B.huntSlow);
  B.hunting = 0;
  B.hunt = null;
  B.slowHunt = false;
}

function hunt() {
  const q = String(B.q || "").trim();
  endHunt();
  if (B.found && B.found.q !== q) B.found = null;
  if (!canHunt()) return;
  const stop = new AbortController();
  B.hunt = stop;
  if (!B.found) B.huntSlow = setTimeout(() => { if (B.hunt === stop) { B.slowHunt = true; paint(); } }, 120);
  const p = new URLSearchParams(query());
  p.set("done", "200");
  p.set("q", q);
  const path = "/board?" + p;
  const got = (d, last) => {
    if (B.hunt !== stop) return;
    if (last) endHunt();
    if (d && Array.isArray(d.cards)) {
      B.found = { q, cards: d.cards };
      B.ease = true;
    }
    paint();
  };
  if (!B.found && typeof B.ctx.sought === "function") Promise.resolve(B.ctx.sought(path)).then((d) => { if (d && !B.found) got(d, false); }, () => {});
  Promise.resolve(B.ctx.seek(path, stop.signal)).then((d) => got(d, true), () => got(null, true));
}

function matches(c, words) {
  const hay = [c.key, c.title, c.project, c.spaceName, person(c.assignee) && person(c.assignee).username, known(c.assignee).name, c.label].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

function searchPage() {
  const q = String(B.q || "").trim();
  const words = q.length < FEWEST ? [] : q.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set();
  const out = [];
  if (words.length) {
    for (const c of B.data.cards) if (inSpace(c) && kept(c) && matches(c, words)) { seen.add(idOf(c)); out.push(c); }
    if (B.found && B.found.q === q) for (const c of B.found.cards) if (!seen.has(idOf(c)) && inSpace(c) && kept(c)) { seen.add(idOf(c)); out.push(c); }
  }
  const more = !!words.length && (awaited() || (!B.found && !!(B.hunting || B.hunt)));
  const ghosts = more && (awaited() || B.slowHunt) ? (out.length ? 1 : 3) : 0;
  if (!B.findPage) {
    B.findField = h("div", { class: "nsearch" }, h("label", { class: "searchwrap" }, h("span", { class: "faint lead" }, icon("search", 18)), B.find2));
    B.findPage = h("div", { class: "page", "data-view": "search" }, h("div", { class: "inner full" }));
  }
  B.findPage.toggleAttribute("data-hunting", !!(B.hunting || B.hunt));
  put(B.findPage.firstChild, narrow() ? B.findField : null,
    h("div", { class: "note", text: !words.length ? q ? t("type_more", { n: FEWEST }) : t("type_to_search") : more ? "" : out.length ? t("found_n", { n: out.length, q }) : t("found_none", { q }) }),
    out.length || ghosts ? h("div", { class: "waitgrid p99-cards", "data-word": "found" }, out.slice(0, 300).map(foundTile), Array.from({ length: ghosts }, (_, i) => waitCard(i))) : null,
    words.length ? h("button", { type: "button", class: "btn ghost", text: t("clear_search"), onclick: () => { B.find.value = B.find2.value = ""; B.q = ""; go("board"); } }) : null);
  return B.findPage;
}

function paintPickbar() {
  const n = B.picked.size;
  B.pickbar.hidden = !n;
  if (!n) return put(B.pickbar, );
  put(B.pickbar, h("span", { class: "strong", text: t("selected", { n }) }),
    h("button", { type: "button", class: "btn primary", text: t("move_picked"), onclick: () => lanePicker([...B.picked]) }),
    mine() ? h("span", { class: "pickmarks", role: "group" }, ["check", "cross", "none"].map((m) => h("button", { type: "button", class: "btn ghost icon pickmark p99-seat", "data-mark": m, "aria-label": t(m === "none" ? "clear_mark" : m), onclick: () => markPicked(m === "none" ? null : m) }, markGlyph(m)))) : null,
    mine() ? h("button", { type: "button", class: "btn ghost", text: t("drop"), onclick: () => markPicked("drop") }) : null,
    h("button", { type: "button", class: "btn ghost", text: t("clear_pick"), onclick: () => { B.picked.clear(); paint(); } }));
}

function addCard(from) {
  if (typeof B.ctx.add === "function") B.ctx.add(from);
}

function find(id) { return B.data ? B.data.cards.find((c) => idOf(c) === id) || null : null; }

function enter(c, from) {
  if (!c) return;
  const id = idOf(c);
  B.opened = typeof B.ctx.cardId === "function" ? B.ctx.cardId(c.key) && id : id;
  if (typeof B.ctx.item === "function") B.ctx.item(id, from || null);
}

function tap(e) {
  if (B.downAt && e.detail !== 0 && e.timeStamp - B.downAt >= PICK_MS) B.swallow = true;
  B.downAt = 0;
  if (B.swallow && e.detail !== 0) { B.swallow = false; e.preventDefault(); e.stopPropagation(); return; }
  B.swallow = false;
  const card = e.target.closest(".p99-card");
  if (!card) {
    if (B.picked.size && e.target.closest(".lanes") && !e.target.closest("button,a,input,select,label")) { B.picked.clear(); paint(); }
    return;
  }
  if (e.target.closest("button,a,input,select")) return;
  const id = card.dataset.id;
  if (e.ctrlKey || e.metaKey || e.shiftKey || (B.picked.size && !e.target.closest(".waitgrid"))) {
    if (!mine()) return;
    pickCard(card);
    return;
  }
  const c = card.p99Row || find(id);
  if (c) enter(c, card);
}

function pickCard(card, on) {
  const id = card.dataset.id;
  const now = on == null ? !B.picked.has(id) : on;
  if (now) B.picked.add(id); else B.picked.delete(id);
  card.toggleAttribute("data-picked", now);
  if (now && navigator.vibrate) navigator.vibrate(10);
  if (B.say) B.say.textContent = t(now ? "picked_one" : "unpicked", { card: card.dataset.key || id });
  paintPickbar();
}

function tileKeys(e) {
  const card = e.target.closest && e.target.closest(".p99-card");
  if (!card || e.target !== card) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const c = card.p99Row || find(card.dataset.id);
    if (c) enter(c, card);
  }
}

function press(e) {
  if (e.button !== 0 || !mine()) return;
  const card = e.target.closest(".tile.p99-card:not(.wrow)");
  if (card && !e.target.closest("button,a,input,select")) {
    return startDrag(e, card);
  }
  const row = e.target.closest(".rlist .rrow[data-project]");
  if (row && B.strip && B.strip.move && !B.strip.auto) return startSort(e, row);
}

function startDrag(e, card) {
  const touch = e.pointerType !== "mouse";
  const d = { card, id: card.dataset.id, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, pointer: e.pointerId, touch, up: false, lift: 0, pick: 0, p0: e.pressure || 0 };
  B.drag = d;
  const move = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    const far = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
    if (d.pick && far > (touch ? 8 : 4)) { clearTimeout(d.pick); d.pick = 0; }
    if (d.pick && touch && ev.pressure >= 0.8 && ev.pressure - d.p0 >= 0.3) { clearTimeout(d.pick); d.pick = 0; return held(d); }
    if (!d.up) {
      d.px = ev.clientX;
      d.py = ev.clientY;
      if (far <= (touch ? 10 : 5)) return;
      if (touch) return cleanup();
      lift(d, ev);
    }
    ev.preventDefault();
    follow(d, ev);
  };
  const up = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    if (d.up) {
      ev.preventDefault();
      if (d.moved || !d.touch) drop(d);
      else endDrag(false);
    } else if (B.drag === d && !B.picked.size && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && typeof B.ctx.ahead === "function") B.ctx.ahead(d.id, d.card);
    cleanup();
  };
  const cleanup = () => {
    clearTimeout(d.lift);
    clearTimeout(d.pick);
    d.lift = d.pick = 0;
    removeEventListener("pointermove", move, true);
    removeEventListener("pointerup", up, true);
    removeEventListener("pointercancel", cancel, true);
    if (B.drag === d && !d.up) B.drag = null;
  };
  const cancel = (ev) => { if (ev.pointerId !== d.pointer) return; if (d.up) endDrag(true); cleanup(); };
  d.cleanup = cleanup;
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", up, true);
  addEventListener("pointercancel", cancel, true);
  if (touch) d.lift = setTimeout(() => { d.lift = 0; if (B.drag === d) lift(d, { clientX: d.px, clientY: d.py }); }, LIFT_MS);
  d.pick = setTimeout(() => { d.pick = 0; if (B.drag === d) held(d); }, PICK_MS);
}

function held(d) {
  if (d.up) endDrag(false);
  else d.cleanup();
  B.held = true;
  B.swallow = true;
  if (!B.picked.has(d.id)) pickCard(d.card, true);
}

function lift(d, ev) {
  if (d.up) return;
  d.up = true;
  clearTimeout(d.lift);
  const r = d.card.getBoundingClientRect();
  d.dx = d.x - r.left;
  d.dy = d.y - r.top;
  d.many = B.picked.has(d.id) && B.picked.size > 1 ? [...B.picked] : null;
  d.carried = d.many ? d.many.map((id) => B.content.querySelector(`.p99-card[data-id="${qs(id)}"]`)).filter(Boolean) : [d.card];
  const list = d.card.parentNode;
  const sibs = [...list.querySelectorAll(":scope > .p99-card")].filter((k) => k === d.card || !d.carried.includes(k));
  const at = sibs.indexOf(d.card);
  d.home = { word: d.card.closest(".p99-col") ? d.card.closest(".p99-col").dataset.word : null, prev: at > 0 ? sibs[at - 1].dataset.id : null, next: sibs[at + 1] ? sibs[at + 1].dataset.id : null };
  const ghost = d.card.cloneNode(true);
  ghost.classList.add("ghost", "p99-ghost");
  if (d.many) ghost.classList.add("stack");
  ghost.removeAttribute("tabindex");
  ghost.removeAttribute("data-picked");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.width = r.width + "px";
  if (d.many) ghost.append(h("span", { class: "count", text: shortNum(d.many.length) }));
  d.gw = r.width;
  B.el.append(ghost);
  d.ghost = ghost;
  motion(ghost, [{ scale: "1" }, { scale: "1.03" }], { duration: 160, easing: EASE, fill: "forwards" });
  for (const k of d.carried) k.classList.add("lifted");
  const shade = d.card.cloneNode(true);
  shade.classList.add("shade");
  shade.classList.remove("lifted");
  shade.removeAttribute("tabindex");
  shade.removeAttribute("data-picked");
  shade.removeAttribute("data-id");
  shade.setAttribute("aria-hidden", "true");
  d.slot = h("div", { class: "slot", style: { height: r.height + "px" } }, shade);
  B.el.setAttribute("data-dragging", "");
  if (d.touch) {
    try { d.card.releasePointerCapture(d.pointer); } catch (x) {}
    if (navigator.vibrate) navigator.vibrate(8);
  } else for (const sel of [document, B.root]) if (sel.getSelection) { const s = sel.getSelection(); if (s) s.removeAllRanges(); }
  follow(d, ev.clientX != null ? ev : { clientX: d.x, clientY: d.y });
  d.auto = requestAnimationFrame(function step() { autoScroll(d); d.auto = requestAnimationFrame(step); });
}

function targetAt(x, y) {
  const at = B.root.elementFromPoint ? B.root.elementFromPoint(x, y) : document.elementFromPoint(x, y);
  if (!at) return null;
  const tab = at.closest(".lanetabs [data-lane]");
  if (tab) return { tab, word: tab.dataset.lane };
  const col = at.closest(".p99-col");
  if (col) return { col, word: col.dataset.word };
  return null;
}

function follow(d, ev) {
  d.px = ev.clientX;
  d.py = ev.clientY;
  if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10) d.moved = true;
  const pad = d.gw * 0.015 + 3;
  const gx = Math.max(pad, Math.min(ev.clientX - d.dx, innerWidth - d.gw - pad));
  d.ghost.style.transform = `translate(${gx}px, ${ev.clientY - d.dy}px) rotate(1.5deg)`;
  const hit = targetAt(ev.clientX, ev.clientY);
  for (const e of B.root.querySelectorAll(".is-target")) if (!hit || (e !== hit.col && e !== hit.tab)) e.classList.remove("is-target");
  d.word = hit ? hit.word : null;
  for (const b of B.root.querySelectorAll(".lanetabs [data-lane]")) b.toggleAttribute("data-target", b.dataset.lane === d.word);
  if (!hit) return seat(d, d.card.parentNode, d.card.nextSibling);
  (hit.col || hit.tab).classList.add("is-target");
  if (hit.tab) { seat(d, d.card.parentNode, d.card.nextSibling); d.before = null; d.after = null; return; }
  const list = hit.col.querySelector(".p99-cards");
  if (d.many) { seat(d, list, list.firstChild === d.slot ? d.slot.nextSibling : list.firstChild); d.before = null; d.after = null; return; }
  const kids = [...list.querySelectorAll(":scope > .p99-card:not(.lifted)")];
  let next = null;
  const top = list.getBoundingClientRect().top - list.scrollTop;
  for (const k of kids) if (ev.clientY < top + (k.offsetParent === list ? k.offsetTop : k.offsetTop - list.offsetTop) + k.offsetHeight / 2) { next = k; break; }
  const em = next || list.querySelector(":scope > .empty, :scope > .more");
  seat(d, list, em);
  d.before = next ? next.dataset.id : null;
  d.after = !next && kids.length ? kids[kids.length - 1].dataset.id : null;
}

function seat(d, list, before) {
  if (!list || (d.slot.parentNode === list && d.slot.nextSibling === before)) return;
  const near = [...new Set([d.slot.parentNode, list])].filter(Boolean);
  const kids = near.flatMap((l) => [...l.querySelectorAll(":scope > .p99-card:not(.lifted)")]).slice(0, 80);
  const was = kids.map((k) => k.getBoundingClientRect().top);
  for (const a of d.sliding || []) a.cancel();
  list.insertBefore(d.slot, before);
  d.sliding = kids.map((k, i) => {
    const by = was[i] - k.getBoundingClientRect().top;
    return Math.abs(by) < 1 ? null : motion(k, [{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 200, easing: EASE });
  }).filter(Boolean);
}

function autoScroll(d) {
  if (!d.up || d.px == null) return;
  const L = B.lanesEl;
  if (L && L.isConnected) {
    const r = L.getBoundingClientRect();
    if (narrow()) dwell(d, L, r);
    else {
      const zone = 56;
      const v = d.px < r.left + zone ? -(r.left + zone - d.px) / zone : d.px > r.right - zone ? (d.px - r.right + zone) / zone : 0;
      if (v) L.scrollLeft += Math.sign(v) * (3 + 22 * Math.min(1, v * v));
    }
  }
  const hit = targetAt(d.px, d.py);
  const list = hit && hit.col && hit.col.querySelector(".p99-cards");
  if (list) {
    const r = list.getBoundingClientRect(), zone = Math.min(64, r.height / 4);
    const v = d.py < r.top + zone ? -(r.top + zone - d.py) / zone : d.py > r.bottom - zone ? (d.py - r.bottom + zone) / zone : 0;
    if (v) list.scrollTop += Math.sign(v) * (2 + 20 * Math.min(1, v * v));
  }
  const at = (L ? L.scrollLeft : 0) + "," + (list ? list.scrollTop : 0) + "," + (list ? list.dataset.word : "");
  if (at !== d.at) { d.at = at; follow(d, { clientX: d.px, clientY: d.py }); }
}

function dwell(d, L, r) {
  const w = L.clientWidth;
  const side = d.px < r.left + SIDE ? -1 : d.px > r.right - SIDE ? 1 : 0;
  const to = Math.round(L.scrollLeft / (w || 1)) + side;
  const board = L.parentNode;
  if (!side || !w || to < 0 || to >= L.children.length) {
    d.dwell = 0;
    if (board) board.removeAttribute("data-edge");
    return;
  }
  const now = performance.now();
  if (!d.dwell) d.dwell = now;
  if (board) board.setAttribute("data-edge", side < 0 ? "left" : "right");
  if (now - d.dwell < DWELL_MS) return;
  d.dwell = now + 400;
  L.scrollTo({ left: to * w, behavior: scrolling() });
}

function endDrag(cancelled) {
  const d = B.drag;
  if (!d) return;
  B.drag = null;
  cancelAnimationFrame(d.auto);
  if (d.cleanup) d.cleanup();
  if (d.ghost) d.ghost.remove();
  if (d.slot) d.slot.remove();
  for (const k of d.carried || [d.card]) k.classList.remove("lifted");
  for (const e of B.root.querySelectorAll(".is-target")) e.classList.remove("is-target");
  for (const e of B.root.querySelectorAll("[data-target]")) e.removeAttribute("data-target");
  for (const e of B.root.querySelectorAll("[data-edge]")) e.removeAttribute("data-edge");
  B.el.removeAttribute("data-dragging");
  if (d.up) B.swallow = true;
  if (cancelled || B.later) { B.later = false; paint(); }
}

function drop(d) {
  const { word, before, after, many, home } = d;
  const g = d.ghost;
  const lanes = d.slot && d.slot.closest(".p99-col");
  const at = lanes && (!word || lanes.dataset.word === word) ? d.slot.getBoundingClientRect() : null;
  d.ghost = null;
  const opened = word && B.lanesEl ? B.lanesEl.querySelector(".p99-col.thin.is-target") : null;
  endDrag(false);
  if (opened) opened.classList.add("held");
  if (g) land(g, at);
  if (!word) return paint();
  if (many) return moveMany(many, word);
  if (home && word === home.word && (before ? before === home.next : after ? after === home.prev && !home.next : true)) return paint();
  moveCard(d.id, word, before, after);
}

function land(g, at) {
  const done = () => g.remove();
  const from = g.style.transform;
  const to = at ? `translate(${at.left}px, ${at.top}px) rotate(0deg)` : from;
  const a = motion(g, [{ transform: from, scale: "1.03", opacity: 1 }, { transform: to, scale: at ? "1" : "0.92", opacity: at ? 1 : 0 }], { duration: 170, easing: EASE, fill: "forwards" });
  a.finished.then(done, done);
}

function keyBetween(lo, hi) {
  if (lo != null) return String(lo) + "\u0001";
  if (hi != null) return "\u0001";
  return "a0";
}

function moveCard(id, word, before, after) {
  const c = find(id);
  const to = laneOfWord(word);
  if (!c || !to) return paint();
  const from = lanes()[laneAt(c)];
  const was = { status: c.status, label: c.label, order: c.order, done_at: c.done_at };
  const peers = B.data.cards.filter((x) => x !== c && laneAt(x) === lanes().indexOf(to)).sort(laneOrder);
  if (from === to && !before && !after && peers.length) after = idOf(peers[peers.length - 1]);
  if (from !== to && !before && !after) before = peers.length ? idOf(peers[0]) : null;
  const bi = before ? peers.findIndex((x) => idOf(x) === before) : -1;
  const ai = after ? peers.findIndex((x) => idOf(x) === after) : -1;
  const near = bi >= 0 ? [peers[bi - 1], peers[bi]] : ai >= 0 ? [peers[ai], peers[ai + 1]] : [peers[peers.length - 1], null];
  c.status = to.word;
  c.label = to.label;
  c.order = keyBetween(near[0] ? near[0].order : null, near[1] ? near[1].order : null);
  if (closes(to) && !closes(from)) c.done_at = new Date(clock()).toISOString();
  B.data.cards.sort(laneOrder);
  paint();
  const body = { key: id, from: from ? from.label : to.label, to: to.word };
  if (before) body.before = before; else if (after) body.after = after;
  const beside = near.filter(Boolean);
  if (beside.some((x) => x.space !== c.space) && beside.every((x) => x.order != null)) {
    if (near[0]) body.over = near[0].order;
    if (near[1]) body.under = near[1].order;
  }
  sending([id], B.ctx.call("POST", "/move", JSON.stringify(body))).then((r) => {
    if (r && r.card && "order" in r.card) { (find(id) || c).order = r.card.order; B.data.cards.sort(laneOrder); paint(); }
    if (from !== to) note(t("moved_to", { card: c.key, lane: to.label }));
  }, (err) => {
    if (err && err.status === 401) return close();
    Object.assign(find(id) || c, was);
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 409) { note(err.message || t("moved"), true); return refresh(); }
    note(t("move_failed", { card: c.key }) + (err && err.status && err.message ? " " + err.message : ""), true);
  });
}

function moveMany(ids, word) {
  const to = laneOfWord(word);
  if (!to) return paint();
  const was = new Map();
  ids.forEach((id, i) => {
    const c = find(id);
    if (!c) return;
    was.set(id, { status: c.status, label: c.label, order: c.order, done_at: c.done_at });
    if (closes(to) && !closes(lanes()[laneAt(c)])) c.done_at = new Date(clock()).toISOString();
    c.status = to.word;
    c.label = to.label;
    c.order = "\u0001" + String(i).padStart(4, "0");
  });
  B.picked.clear();
  B.data.cards.sort(laneOrder);
  paint();
  const back = (list) => { for (const id of list) { const c = find(id), w = was.get(id); if (c && w) Object.assign(c, w); } };
  const parts = [];
  for (let i = 0; i < ids.length; i += MOVE_KEYS) parts.unshift(ids.slice(i, i + MOVE_KEYS));
  const got = [];
  sending(ids, parts.reduce((p, keys) => p.then(() => B.ctx.call("POST", "/move", JSON.stringify({ keys, lane: to.word })).then((r) => { got.push(...((r && r.cards) || [])); })), Promise.resolve())).then(() => {
    const ok = new Set();
    for (const x of got) if (x && !x.error) { ok.add(x.key); const c = find(x.key); if (c && "order" in x) c.order = x.order; }
    const bad = ids.filter((id) => !ok.has(id));
    back(bad);
    B.data.cards.sort(laneOrder);
    paint();
    note(bad.length ? t("moved_some", { n: ids.length - bad.length, all: ids.length }) : t("moved_all", { n: ids.length, lane: to.label }), !!bad.length);
  }, (err) => {
    if (err && err.status === 401) return close();
    const ok = new Set(got.filter((x) => x && !x.error).map((x) => x.key));
    back(ids.filter((id) => !ok.has(id)));
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 409) { note(err.message || t("moved"), true); return refresh(); }
    note((err && err.message) || t("move_failed", { card: ids.length }), true);
  });
}

function lanePicker(ids, anchor) {
  const one = ids.length === 1 ? find(ids[0]) : null;
  const here = one ? laneAt(one) : -1;
  picker({
    title: one ? t("move_to", { key: one.key }) : t("move_picked"),
    cursor: Math.max(0, here),
    entries: lanes().map((l, i) => ({ value: l.word, label: l.label, key: String(i + 1), current: i === here, tint: laneInk(i) })),
    anchor: anchor && anchor.isConnected ? anchor : null,
    pick: (entry) => {
      if (one) { if (laneAt(one) !== lanes().findIndex((l) => l.word === entry.value)) moveCard(ids[0], entry.value, null, null); }
      else moveMany(ids, entry.value);
    },
  });
}

function cardMenu(c, anchor) {
  const l = lanes()[laneAt(c)];
  const entries = [];
  if (mine()) entries.push({ value: "move", label: t("move_lane"), icon: "lanes" });
  if (mine() && !closes(l)) entries.push({ value: "drop", label: t("drop"), icon: "archive" });
  if (mine() && markable(l)) {
    if (c.mark !== "check") entries.push({ value: "check", label: "", aria: t("check"), mark: markGlyph("check") });
    if (c.mark !== "cross") entries.push({ value: "cross", label: "", aria: t("cross"), mark: markGlyph("cross") });
    if (c.mark === "check" || c.mark === "cross") entries.push({ value: "clear", label: "", aria: t("clear_mark"), mark: markGlyph("none") });
  }
  if (B.view === "waiting" ? waitsOf(c) && !c.pinned : c.mention) entries.push({ value: "seen", label: t("seen"), icon: "eye" });
  entries.push({ value: c.pinned ? "unpin" : "pin", label: t(c.pinned ? "unpin" : "pin"), icon: c.pinned ? "unpin" : "pin" });
  entries.push({ value: "copy", label: t("copy_link"), icon: "link" });
  picker({ title: c.key + " · " + c.title, entries, cursor: 0, anchor: anchor && anchor.isConnected ? anchor : null, pick: (e) => {
    if (e.value === "move") return lanePicker([idOf(c)], anchor);
    if (e.value === "check") return setMark(c, "check", "");
    if (e.value === "clear") return setMark(c, null, "");
    if (e.value === "cross") return askWhy([c], false);
    if (e.value === "drop") return askWhy([c], true);
    if (e.value === "seen") return seenCard(c);
    if (e.value === "pin" || e.value === "unpin") return pinCard(c, e.value === "pin");
    if (e.value === "copy") {
      const url = typeof B.ctx.link === "function" ? B.ctx.link(c) : location.origin + "/" + (c.space ? c.space + "/" : "") + c.key;
      Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(url)).then(() => note(t("copied")), () => {});
    }
  } });
}

function askWhy(list, dropping) {
  const input = h("input", { type: "text", class: "field", name: "why", maxlength: "2000", autocomplete: "off", placeholder: t("cross_why"), "aria-label": t("cross_why") });
  const form = h("form", { class: "why", novalidate: true }, input, h("div", { class: "row" }, h("button", { type: "button", class: "btn ghost", text: t("cancel"), onclick: () => shutOver() }), dropping ? h("button", { type: "submit", class: "btn primary", text: t("drop_send") }) : h("button", { type: "submit", class: "btn primary", text: t("cross_send") })));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const said = input.value.trim();
    if (!said) { input.setAttribute("aria-invalid", "true"); input.focus(); return; }
    shutOver();
    if (list.length > 1) { B.picked.clear(); paint(); }
    list.forEach((c) => (dropping ? dropCard(c, said) : setMark(c, "cross", said)));
  });
  const what = list.length === 1 ? list[0].key : t("selected", { n: list.length });
  if (dropping) form.prepend(h("p", { class: "faint small", text: t("drop_says") }));
  overlay(dropping ? t("drop_title", { what }) : t("cross_why") + " · " + what, form, input, { mark: "cross" });
}

function easeWaiting() {
  if (B.view === "waiting") B.ease = true;
}

function dropCard(c, why) {
  const mark = "cross";
  const to = lanes().find(closes);
  if (!to) return;
  const id = idOf(c);
  const was = { status: c.status, label: c.label, order: c.order, done_at: c.done_at, mark: c.mark };
  c.status = to.word;
  c.label = to.label;
  c.order = "\u0001";
  c.done_at = new Date(clock()).toISOString();
  c.mark = mark;
  B.data.cards.sort(laneOrder);
  easeWaiting();
  paint();
  const body = { status: to.word, mark, client_uid: crypto.randomUUID() };
  if (why) body.note = why;
  return sending([id], B.ctx.call("POST", "/cards/" + encodeURIComponent(id) + "/status", JSON.stringify(body))).then(() => soon(), (err) => {
    Object.assign(find(id) || c, was);
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 401) return close();
    note(err && err.message ? err.message : t("mark_failed", { key: c.key }), true);
  });
}

function markPicked(mark) {
  const list = [...B.picked].map(find).filter(Boolean);
  if (mark === "cross" || mark === "drop") return askWhy(list, mark === "drop");
  B.picked.clear();
  paint();
  list.forEach((c) => setMark(c, mark, ""));
}

function setMark(c, mark, why, undo = B.view === "waiting" && !!mark) {
  const id = idOf(c);
  const was = c.mark === "check" || c.mark === "cross" ? c.mark : null;
  c.mark = mark;
  easeWaiting();
  paint();
  sending([id], B.ctx.call("PATCH", "/issues/" + encodeURIComponent(id), JSON.stringify(why ? { mark, note: why } : { mark }))).then(() => {
    soon();
    if (!undo) return;
    const said = t(mark) + " · " + c.key;
    if (was === "cross") note(said);
    else undoNote(said, () => setMark(find(id) || c, was, "", false));
  }, (err) => {
    (find(id) || c).mark = was;
    easeWaiting();
    paint();
    if (err && err.status === 401) return close();
    note(err && err.message ? err.message : t("mark_failed", { key: c.key }), true);
  });
}

function swipeRow(ev, row, c, seeable) {
  if (ev.pointerType === "mouse" || !ev.isPrimary || ev.clientX < 20) return;
  const s = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, dir: 0, dx: 0, block: null, kids: [] };
  const width = row.getBoundingClientRect().width;
  const full = Math.max(56, width / 5);
  const lock = (dx) => {
    s.dir = dx > 0 ? 1 : -1;
    if (s.dir > 0 && !seeable) return false;
    const seen = s.dir > 0;
    s.block = h("div", { class: "swipeact " + (seen ? "seen" : "pin"), "aria-hidden": "true", style: { [seen ? "left" : "right"]: "0" } }, icon(seen ? "eye" : c.pinned ? "unpin" : "pin", 24));
    s.kids = Array.from(row.children);
    row.classList.add("swiping");
    row.append(s.block);
    return true;
  };
  const place = (dx, eased) => {
    const ease = eased ? `transform .22s ${EASE}, width .22s ${EASE}` : "none";
    for (const k of s.kids) { k.style.transition = ease; k.style.transform = dx ? `translateX(${dx}px)` : ""; }
    s.block.style.transition = ease;
    s.block.style.width = Math.max(Math.abs(dx), 0) + "px";
  };
  const move = (e) => {
    if (e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx) || !lock(dx)) return cleanup();
    }
    e.preventDefault();
    s.dx = s.dir > 0 ? Math.max(0, dx) : Math.min(0, dx);
    place(s.dx, false);
  };
  const up = (e) => {
    if (e.pointerId !== s.id) return;
    cleanup();
    if (!s.dir) return;
    B.swallow = true;
    setTimeout(() => { B.swallow = false; }, 0);
    if (Math.abs(s.dx) >= full) {
      place(s.dir * width, true);
      return setTimeout(() => (s.dir > 0 ? seenCard(c) : pinCard(c, !c.pinned)), 200);
    }
    place(0, true);
    setTimeout(() => { if (s.block) s.block.remove(); row.classList.remove("swiping"); for (const k of s.kids) { k.style.transition = ""; k.style.transform = ""; } }, 240);
  };
  const cleanup = () => { removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); };
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", up, true);
  addEventListener("pointercancel", up, true);
}

function undoNote(text, undo) {
  if (!B.notes) return;
  const n = h("p", { class: "toast undo", role: "status" }, h("span", { text }));
  const gone = () => { n.classList.add("out"); setTimeout(() => n.remove(), 220); };
  n.append(h("button", { type: "button", class: "btn ghost small", text: t("undo"), onclick: () => { gone(); undo(); } }));
  B.notes.append(n);
  while (B.notes.children.length > 3) B.notes.firstChild.remove();
  setTimeout(gone, 5000);
}

function seenCard(c) {
  const id = idOf(c);
  const show = (seen) => { (find(id) || c).seen = seen; B.ease = true; paint(); };
  show(true);
  B.ctx.call("POST", "/cards/" + encodeURIComponent(id) + "/dismiss", "{}").then(() => undoNote(t("seen") + " · " + c.key, () => {
    show(false);
    B.ctx.call("DELETE", "/cards/" + encodeURIComponent(id) + "/dismiss", null).then(() => soon(), (err) => failed(err, () => show(true)));
  }), (err) => failed(err, () => show(false)));
}

function pinCard(c, on) {
  const id = idOf(c);
  const was = [c.pinned, c.pinnedAt];
  c.pinned = on;
  c.pinnedAt = on ? new Date().toISOString() : null;
  B.ease = true;
  paint();
  B.ctx.call(on ? "PUT" : "DELETE", "/cards/" + encodeURIComponent(id) + "/pin", null).then((d) => {
    if (on && d && typeof d.pinned_at === "string") c.pinnedAt = d.pinned_at;
  }, (err) => failed(err, () => { [c.pinned, c.pinnedAt] = was; paint(); }));
}

function failed(err, back) {
  back();
  if (err && err.status === 401) return close();
  note(err && err.message ? err.message : t("load_failed"), true);
}

function edgeStart(e) {
  B.edge = null;
  if (e.touches.length !== 1 || !narrow() || B.view !== "board") return;
  const p = e.touches[0];
  if (p.clientX < EDGE || p.clientX > innerWidth - EDGE) B.edge = { x: p.clientX, y: p.clientY, way: "" };
}

function edgeMove(e) {
  if (B.drag && B.drag.up) { if (e.cancelable) e.preventDefault(); return; }
  const g = B.edge;
  if (!g || e.touches.length !== 1) return;
  const p = e.touches[0], dx = Math.abs(p.clientX - g.x), dy = Math.abs(p.clientY - g.y);
  if (!g.way) { if (dx + dy < 3) return; g.way = dx > dy ? "x" : "y"; }
  if (g.way === "x" && e.cancelable) e.preventDefault();
}

function state(s, away) {
  const names = (away || []).join(", ");
  if (s === "live") B.wasLive = true;
  const again = s !== "live" && s !== "off" && B.wasLive;
  const word = t(s === "live" ? "live" : s === "off" ? "offline_live" : again ? "reconnecting" : "connecting");
  const said = names ? word + " · " + t(away.length > 1 ? "live_away_many" : "live_away", { names }) : word;
  const tip = t(s === "live" ? "live_tip" : s === "off" ? "offline_tip" : again ? "reconnecting_tip" : "connecting_tip") + (names ? " " + t(away.length > 1 ? "live_away_many" : "live_away", { names }) + "." : "");
  if (B.live.dataset.state === s && B.live.getAttribute("data-tip") === tip) return;
  B.live.dataset.state = s;
  B.live.setAttribute("data-tip", tip);
  B.live.lastChild.textContent = word;
  B.retry.hidden = s !== "off";
  if (B.ctx.live) B.ctx.live(s, said);
}

function listen() {
  if (B.ws || !B.open || typeof B.ctx.listen !== "function") return;
  B.ws = B.ctx.listen({ event, state, back: () => { folks(); soon(); }, version: () => soon() });
}

function hang() {
  const ws = B.ws;
  B.ws = null;
  if (ws) ws.close();
  clearTimeout(B.reload);
  clearTimeout(B.turning);
  if (B.live) state("off");
}

function refresh() {
  B.stale = false;
  B.easeNext = true;
  clearTimeout(B.reload);
  return load();
}

function soon() {
  B.stale = true;
  clearTimeout(B.reload);
  B.reload = setTimeout(() => { if (B.open && !(B.drag && B.drag.up)) refresh(); else soon(); }, LIVE_QUIET);
}

function event(ev) {
  if (!ev || !B.data) return;
  if (ev.type === "comment") heard(ev);
  if (ev.host && B.ctx.host && ev.host !== B.ctx.host) return;
  if (ev.type === "label") return relabel(ev.key, ev.to);
  if (ev.type === "order") return reorder(ev.key, ev.order, ev.rebalanced);
  if (ev.type === "delete") return gone(ev.key);
  if (ev.type === "people") { clearTimeout(B.folkAt); B.folkAt = setTimeout(folks, LIVE_QUIET); return; }
  soon();
}

function relabel(id, to) {
  const c = find(id);
  const l = laneOfWord(to);
  if (!c || !l) return soon();
  if (laneAt(c) === lanes().indexOf(l)) return;
  c.status = l.word;
  c.label = l.label;
  if (closes(l)) c.done_at = new Date(clock()).toISOString();
  B.data.cards.sort(laneOrder);
  B.ease = true;
  paint();
  soon();
}

function reorder(id, order, again) {
  const c = find(id);
  if (!c || again) return soon();
  c.order = order;
  B.data.cards.sort(laneOrder);
  B.ease = true;
  paint();
}

function gone(id) {
  B.data.cards = B.data.cards.filter((c) => idOf(c) !== id);
  B.picked.delete(id);
  B.ease = true;
  paint();
}

function folks() {
  const ctx = B.ctx;
  if (!ctx || typeof ctx.call !== "function") return;
  const got = (r) => {
    const sig = JSON.stringify(r.people);
    if (B.folkSig === sig) return false;
    B.folkSig = sig;
    B.folk = new Map(r.people.filter((p) => p && p.username).map((p) => [folkKey(p), p]));
    return true;
  };
  const kept = typeof ctx.folks === "function" && ctx.folks();
  if (kept && Array.isArray(kept.people)) got(kept);
  Promise.resolve().then(() => ctx.call("GET", "/people")).then((r) => {
    if (B.ctx !== ctx || !r || !Array.isArray(r.people)) return;
    if (got(r) && B.data && B.open) paint();
  }, () => {});
}

function datedOf(list, d) {
  const dated = new Set(Array.isArray(d.dated) ? d.dated : []), soon = new Set(Array.isArray(d.due) ? d.due : []);
  for (const x of list) { x.dated = dated.has(idOf(x)); x.soon = soon.has(idOf(x)); }
}

function seenOf(list, seen) {
  const set = new Set(Array.isArray(seen) ? seen : []);
  for (const x of list) x.seen = set.has(idOf(x)) || set.has(x.key);
}

function pinsOf(list, pins) {
  const at = pins && typeof pins === "object" ? pins : {};
  for (const x of list) {
    const v = at[idOf(x)] ?? at[x.key];
    x.pinned = typeof v === "string";
    x.pinnedAt = x.pinned ? v : null;
  }
}

function marked(list, keys, asks, waits) {
  if (!Array.isArray(keys)) return;
  const set = new Set(keys);
  const asked = asks && typeof asks === "object" ? asks : {};
  for (const x of list) {
    x.mention = set.has(idOf(x));
    const said = asked[idOf(x)] ?? asked[x.key];
    x.ask = typeof said === "string" ? said : null;
    const w = (waits && (waits[idOf(x)] ?? waits[x.key])) || {};
    x.waitWhy = w.reason || null;
    x.waitAt = w.at || null;
  }
}

function settledOf(list, settled, turns) {
  const of = (map, c) => (map && typeof map === "object" ? map[idOf(c)] ?? map[c.key] : null) || null;
  for (const c of list) {
    c.settled = c.ask == null ? null : of(settled, c);
    c.turn = of(turns, c);
  }
}

function byHand(c, me) {
  const by = c.changed_by;
  return !!by && !by.agent && by.username === me.username;
}

function waitNow(c) {
  const awaits = awaitsMark(c) && onMe(c), said = c.mention ? { why: c.waitWhy || "mention", ask: c.ask } : null;
  return { said, at: (c.mention && c.waitAt) || "", awaits, soon: !!c.soon, due: c.due || "", loud: !!said || !c.seen && (awaits || !!c.soon) };
}

function begun(c, now, was, me) {
  const asks = now.said && now.said.why === "ask";
  if (now.said && now.at > was.at && !was.live && !(asks && was.said && was.said.why === "ask" && was.said.ask === now.said.ask)) return asks ? "ask" : now.said.why;
  if (!now.loud || was.loud) return "";
  if (now.awaits && !was.awaits && !byHand(c, me)) return "check";
  return now.soon && (was.due === now.due ? !was.soon : !byHand(c, me)) ? "due" : "";
}

function waitedBy(me) {
  if (B.waitedBy !== me.username) Object.assign(B, { waitedBy: me.username, waited: new Map(), waitedIn: new Set() });
  return B.waited;
}

const UNWAITED = { said: null, at: "", awaits: false, soon: false, due: "", loud: false, live: 0, told: "" };

function news(list, missing, asked) {
  const me = B.ctx && B.ctx.me;
  if (B.cold || !me || !me.username) return;
  const waited = waitedBy(me), fresh = [], here = new Map();
  for (const c of list) {
    const id = idOf(c), now = waitNow(c), at = c.space || "";
    const known = B.waitedIn.has(at), was = waited.get(id) || UNWAITED;
    const why = known ? begun(c, now, was, me) : now.soon && !now.said && !now.awaits ? "due" : "";
    here.set(id, now);
    now.told = why && why !== "due" && why !== "check" ? now.at : was.told;
    if (now.at < was.at) now.at = was.at;
    if (was.live && was.live >= (asked[at] || 0)) Object.assign(now, { live: was.live, loud: true });
    if (why === "due") fresh.push(c);
    else if (why === "ask") tell(t("asked", { key: shownKey(id) }), c.ask || "", { key: id });
    else if (why === "check") tell(t("to_check", { key: shownKey(id) }), c.title || "", { key: id });
    else if (why) tell(t(why === "reply" ? "replied" : "mentioned", { who: nameOf(c), key: shownKey(id) }), c.title || "", { key: id });
  }
  for (const [id, now] of here) waited.set(id, now);
  for (const c of list) B.waitedIn.add(c.space || "");
  if (!missing) B.waitedIn.add("");
  toldDue(list.filter((c) => c.soon), fresh);
  for (const [id, n] of B.shown || []) if (here.has(id) ? !here.get(id).loud : !missing) { try { n.close(); } catch (e) {} B.shown.delete(id); }
}

function nameOf(c) { const by = c.changed_by || {}; return by.username || by.name || t("someone"); }

function heard(ev) {
  const me = B.ctx && B.ctx.me;
  if (!me || !me.username || !ev || !ev.key) return;
  const at = ev.key + "#" + String(ev.comment ?? "");
  const why = Array.isArray(ev.mentions) && ev.mentions.includes(me.username) ? "mention" : ev.reply_to === me.username && ev.from !== me.username ? "reply" : null;
  if (!B.heard) B.heard = new Set();
  if (!why || B.heard.has(at)) return;
  B.heard.add(at);
  const by = (ev.by && (ev.by.username || ev.by.name)) || t("someone"), x = find(ev.key);
  if (x && !x.mention) { Object.assign(x, { mention: true, waitWhy: why, waitAt: new Date(clock()).toISOString() }); paint(); }
  const waited = waitedBy(me), id = x ? idOf(x) : ev.key, was = waited.get(id) || UNWAITED;
  waited.set(id, { ...was, live: performance.now(), loud: true });
  if (ev.at && was.told >= ev.at) return;
  tell(t(why === "mention" ? "mentioned" : "replied", { who: by, key: shownKey(ev.key) }), ev.said ? ev.said + (ev.said.length >= 120 ? "…" : "") : "", ev);
}

function toldDue(soon, fresh) {
  let told = {};
  try { told = JSON.parse(localStorage.getItem(DUE_TOLD) || "{}") || {}; } catch (e) {}
  const again = (c) => String(told[idOf(c)] || "").split("|").pop() === c.due;
  const list = fresh.filter((c) => !again(c));
  if (soon.every(again)) return;
  for (const c of soon) { delete told[idOf(c)]; told[idOf(c)] = c.due; }
  try { localStorage.setItem(DUE_TOLD, JSON.stringify(Object.fromEntries(Object.entries(told).slice(-DUE_KEPT)))); } catch (e) { return; }
  if (!list.length) return;
  const one = list[0];
  if (list.length > 1) return tell(t("due_many", { n: list.length }), list.map((c) => shownKey(c.key)).join(", "), { key: idOf(one) }, "p99-due-many");
  tell(t(one.due < B.today ? "due_over" : one.due === B.today ? "due_today" : "due_tomorrow", { key: shownKey(one.key) }), one.title || "", { key: idOf(one) });
}

function tell(title, body, ev, many) {
  const N = globalThis.Notification;
  if (!N) return;
  const show = () => notice(title, body, ev, many);
  if (N.permission === "granted") return show();
  if (N.permission !== "default") return;
  try { if (localStorage.getItem(ASKED)) return; localStorage.setItem(ASKED, "1"); } catch (e) { return; }
  const box = h("div", { class: "toast ask", role: "status" }, h("span", { text: t("notice_ask", { what: title }) }),
    h("button", { type: "button", class: "btn primary", text: t("notices_on"), onclick: () => { box.remove(); Promise.resolve(N.requestPermission()).then((p) => { if (p === "granted") show(); }, () => {}); } }),
    h("button", { type: "button", class: "btn ghost", text: t("not_now"), onclick: () => box.remove() }));
  B.notes.append(box);
}

function notice(title, body, ev, many) {
  const N = globalThis.Notification;
  let n;
  try { n = new N(title, { body, tag: many || "p99-" + ev.key, renotify: true }); } catch (e) { return; }
  if (!many) (B.shown ??= new Map()).set(ev.key, n);
  n.onclick = () => {
    try { globalThis.focus(); } catch (e) {}
    try { n.close(); } catch (e) {}
    openAt(ev.key, ev.comment);
  };
}

function openAt(id, comment) {
  if (!B.open) return;
  const c = find(id);
  if (c) enter(c);
  else if (B.ctx.item) B.ctx.item(id, null);
  if (B.ctx.comment) B.ctx.comment(id, comment);
}

function focusedCard() {
  const at = deepFocus(B.root);
  return at && at.closest && at.closest(".p99-card") ? at.closest(".p99-card") : null;
}

function columnOf(e) { return Number(e.style.gridColumnStart); }

function inColumn(cards, at) { return cards.filter((e) => columnOf(e) === at); }

function nearest(cards, to) {
  const top = to.getBoundingClientRect().top;
  const off = (e) => Math.abs(e.getBoundingClientRect().top - top);
  return cards.sort((a, b) => off(a) - off(b))[0];
}

function stepFocus(dx, dy, flow) {
  const cards = [...B.content.querySelectorAll(".p99-card")].filter((e) => e.offsetParent !== null);
  if (!cards.length) return false;
  const cur = focusedCard();
  if (!cur) { cards[0].focus(); return true; }
  if (B.view === "waiting" || B.view === "search") {
    const run = flow ? cards : inColumn(cards, columnOf(cur) + dx);
    const n = dy ? run[run.indexOf(cur) + dy] : nearest(run, cur);
    if (n) { n.focus(); n.scrollIntoView({ block: "nearest" }); }
    return true;
  }
  if (dy) {
    const sibs = [...cur.parentNode.querySelectorAll(":scope > .p99-card")];
    const n = sibs[sibs.indexOf(cur) + dy];
    if (n) { n.focus(); n.scrollIntoView({ block: "nearest" }); }
    return true;
  }
  const cols = [...B.content.querySelectorAll(".p99-col")].filter((c) => c.offsetParent !== null);
  const col = cur.closest(".p99-col");
  let i = cols.indexOf(col) + dx;
  while (cols[i] && !cols[i].querySelector(".p99-card")) i += dx;
  const into = cols[i];
  if (!into) return true;
  const best = nearest([...into.querySelectorAll(".p99-card")], cur);
  if (best) { best.focus(); best.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  if (narrow() && into.dataset.word) laneTab(into.dataset.word);
  return true;
}

let chord = null;

function hotkeys(e) {
  if (!B.open || !B.el || !B.el.isConnected || over || (B.drag && B.drag.up) || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (typing(e)) return;
  const opened = B.drawer || (B.ctx.panelOpen && B.ctx.panelOpen());
  const act = (fn) => { if (fn) { e.preventDefault(); fn(); } };
  if (chord) {
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
    const c = chord;
    chord = null;
    clearTimeout(c.timer);
    if (e.key === "a" && B.ctx.jump) return act(() => B.ctx.jump(0));
    if (/^[1-9]$/.test(e.key) && B.ctx.jump) return act(() => B.ctx.jump(Number(e.key)));
    if (e.key === "s") return act(B.ctx.pick || B.ctx.spaces);
    c.go();
  }
  if (e.key === "s" && (B.ctx.next || B.ctx.pick || B.ctx.spaces)) {
    e.preventDefault();
    const c = { go: B.ctx.next || B.ctx.pick || B.ctx.spaces };
    c.timer = setTimeout(() => { if (chord !== c) return; chord = null; c.go(); }, 400);
    chord = c;
    return;
  }
  if (e.key === "S") return act(B.ctx.prev || B.ctx.spaces);
  if (e.key === "?") return act(keysSheet);
  if (e.key === look.keys.rail[0] && cls() === "wide") return act(() => foldRail(false));
  if (e.key === "L" && B.view === "board" && !narrow()) {
    const c = focusedCard();
    const w = B.solo ? "" : (c && c.closest(".p99-col") && c.closest(".p99-col").dataset.word) || (lanes()[0] || {}).word || "";
    return act(() => { B.solo = w; paint(); });
  }
  if (e.key === "/") return act(() => { if (narrow()) go("search"); else B.find.focus(); });
  if (e.key === "w" && !opened) return act(() => go(B.view === "waiting" ? "board" : "waiting"));
  if (e.key === "p") return act(projects);
  if (e.key === ",") return act(() => go("me"));
  if (e.key === "m") {
    const c = focusedCard();
    const id = c ? c.dataset.id : opened ? openedId() : "";
    return act(id && mine() && find(id) ? () => lanePicker(B.picked.has(id) ? [...B.picked] : [id]) : null);
  }
  if (e.key === ".") {
    const c = focusedCard();
    const x = c ? find(c.dataset.id) : opened ? find(openedId()) : null;
    return act(x ? () => cardMenu(x) : null);
  }
  if (e.key === "y") return act(opened ? B.ctx.copy : null);
  if (e.key === look.keys.leap[0]) return act(opened ? B.ctx.leap : null);
  if (e.key === "d") return act(opened && B.ctx.due ? () => B.ctx.due(openedId()) : null);
  const tool = opened && TOOLS.find((id) => look.keys[id] && look.keys[id][0] === e.key);
  if (tool) return act(B.ctx.tool ? () => B.ctx.tool(tool) : null);
  if (e.key === look.keys.comment[0]) {
    if (opened) return act(B.ctx.comment ? () => B.ctx.comment(openedId()) : null);
    const c = focusedCard();
    return act(c && B.ctx.comment ? () => { enter(find(c.dataset.id), c); B.ctx.comment(c.dataset.id); } : null);
  }
  if (e.key === look.keys.new_card[0]) return act(typeof B.ctx.add === "function" ? () => addCard(null) : null);
  if (opened) return e.key === "Escape" && B.ctx.shut && B.ctx.panelOpen && B.ctx.panelOpen() ? act(B.ctx.shut) : undefined;
  if (e.key === "Escape") {
    if (B.picked.size) return act(() => { B.picked.clear(); paint(); });
    if (B.view !== "board") return act(leaveView);
    if (B.solo) return act(() => { B.solo = ""; paint(); });
    if (B.kind || B.who || B.mark) return act(clearFilters);
    if (B.strip && B.strip.now.length && B.ctx.every) return act(B.ctx.every);
    return;
  }
  if (e.key === "f") {
    const c = focusedCard();
    const col = c ? c.closest(".p99-col") : null;
    const l = col ? laneOfWord(col.dataset.word) : lanes().find((x) => norm(x.word) === "validating");
    return act(l && markable(l) ? () => { B.marks[l.word] = MARKS[(MARKS.indexOf(B.marks[l.word] || "all") + 1) % MARKS.length]; paint(); } : null);
  }
  if (/^[1-6]$/.test(e.key) && B.view === "board" && narrow()) {
    const l = lanes()[Number(e.key) - 1];
    return act(l ? () => laneTab(l.word) : null);
  }
  if ((e.key === "Home" || e.key === "g" || e.key === "End" || e.key === "G") && B.view !== "me") {
    const all = [...B.content.querySelectorAll(".p99-card")].filter((x) => x.offsetParent !== null);
    const cur = focusedCard();
    const list = cur ? [...cur.parentNode.querySelectorAll(":scope > .p99-card")] : all;
    const to = e.key === "Home" || e.key === "g" ? list[0] : list[list.length - 1];
    return act(to ? () => { to.focus(); to.scrollIntoView({ block: "nearest" }); } : null);
  }
  if ((e.key === "PageDown" || e.key === "PageUp") && B.view === "board") {
    const cur = focusedCard();
    const box = cur ? cur.closest(".p99-cards") : null;
    if (!box) return;
    return act(() => {
      box.scrollBy({ top: (e.key === "PageDown" ? 1 : -1) * box.clientHeight * 0.9 });
      const r = box.getBoundingClientRect();
      const kids = [...box.querySelectorAll(":scope > .p99-card")];
      const next = e.key === "PageDown" ? kids.find((k) => k.getBoundingClientRect().top >= r.top + box.clientHeight * 0.9 - 4) || kids[kids.length - 1] : [...kids].reverse().find((k) => k.getBoundingClientRect().bottom <= r.bottom - box.clientHeight * 0.9 + 4) || kids[0];
      if (next) next.focus({ preventScroll: true });
    });
  }
  const steps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], k: [0, -1, true], j: [0, 1, true], h: [-1, 0], l: [1, 0] };
  if (steps[e.key] && B.view !== "me") return act(() => stepFocus(...steps[e.key]));
  if (e.key === "Enter") {
    const at = deepFocus(B.root);
    if (at && at.closest && at.closest("button,a")) return;
    const c = focusedCard();
    return act(c ? () => enter(find(c.dataset.id) || c.p99Row, c) : null);
  }
}

const CSS = BASE_CSS + FRAME_CSS + `
.searchwrap{position:relative;display:flex;min-width:0}
.searchwrap .lead{position:absolute;left:calc(10*var(--u));top:50%;transform:translateY(-50%);display:flex;pointer-events:none}
.top{flex:none;display:flex;align-items:center;gap:calc(14*var(--u));height:calc(56*var(--u));padding:0 calc(22*var(--u));border-bottom:1px solid var(--d-hair)}
.top .title{flex:0 1 auto;min-width:calc(120*var(--u));max-width:calc(420*var(--u))}
.top .title .t{font-size:calc(14*var(--u));font-weight:600}
.crumbs{display:flex;align-items:center;gap:calc(10*var(--u))}
.sone{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0;font-size:calc(14*var(--u))}
.sstrip{flex:none;display:flex;align-items:center;gap:calc(12*var(--u));padding:0 calc(4*var(--u)) 0 0}
.sstrip+*{margin-left:calc(4*var(--u))}
.sspot{position:relative;flex:none;display:grid;place-items:center;width:calc(28*var(--u));height:calc(28*var(--u));padding:0;border:0;border-radius:var(--space-corner);background:transparent;color:var(--d-ink);cursor:pointer}
.sspot::before{content:"";position:absolute;inset:calc(-6*var(--u))}
.sspot .sbadge{transition:opacity .16s ${EASE}}
.sspot::after{content:"";position:absolute;inset:calc(-4*var(--u));border:calc(2*var(--u)) solid var(--d-accent);border-radius:var(--space-corner);opacity:0;transition:opacity .16s ${EASE};pointer-events:none}
.sspot[aria-pressed=true]::after{opacity:1}
.sstrip[data-one] .sspot[aria-pressed=false] .sbadge{opacity:.45}
.sstrip[data-one] .sspot[aria-pressed=false]:is(:hover,:focus-visible) .sbadge{opacity:.85}
.smore{background:var(--d-raised);color:var(--d-soft);font-size:calc(12*var(--u));font-weight:600}
@media (pointer:coarse){.sstrip{gap:calc(var(--touch) - 28*var(--u))}.sspot::before{inset:calc((28*var(--u) - var(--touch))/2)}}
.crumbs .t{flex:0 1 auto;min-width:0}
.top .searchwrap{flex:0 1 calc(280*var(--u));min-width:calc(160*var(--u))}
.slash{position:absolute;right:calc(9*var(--u));top:50%;transform:translateY(-50%);display:grid;place-items:center;min-width:calc(18*var(--u));height:calc(18*var(--u));border:1px solid var(--d-edge);border-radius:var(--d-r-mark);color:var(--d-soft);font-size:calc(11*var(--u));font-family:var(--font-mono,"P99 Mono",ui-monospace,monospace);line-height:1;pointer-events:none}
.searchwrap:has(.field:is(:focus,:not(:placeholder-shown))) .slash{display:none}
@media (pointer:coarse){.slash{display:none}}
.bhead{flex:none;display:none;align-items:center;gap:calc(12*var(--u));padding:calc(10*var(--u)) calc(22*var(--u)) 0;min-width:0}
.bhead:empty{display:none!important}
.htitle{min-width:0}
.pick{display:inline-flex;align-items:center;gap:calc(8*var(--u));min-width:0;max-width:100%;border:0;background:transparent;color:var(--d-ink);text-align:left}
.pick .i{flex:none;color:var(--d-soft);transition:rotate .16s ${EASE}}
.pick[aria-expanded=true] .i{rotate:180deg}
.htitle h1,.nrow h1{margin:0 0 0 calc(-6*var(--u));min-width:0;display:flex}
.htitle .pick{padding:0 calc(6*var(--u));font-size:calc(24*var(--u));font-weight:600;line-height:calc(30*var(--u));letter-spacing:-.015em}
.pick:hover{background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.htitle .sums{display:block;margin:0;font-size:calc(24*var(--u));font-weight:600;line-height:calc(36*var(--u));letter-spacing:-.015em}
.htitle .sub{margin:calc(1*var(--u)) 0 0;font-size:calc(13*var(--u));line-height:calc(18*var(--u));color:var(--d-soft)}
.top .title:has(>.pick){margin-left:calc(-6*var(--u))}
.top .title>.pick{height:var(--ctl);padding:0 calc(6*var(--u));font-size:calc(17*var(--u));font-weight:600}
.hfaces{flex:none;display:flex;align-items:center;isolation:isolate}
.hface{position:relative;isolation:isolate;display:grid;place-items:center;width:calc(30*var(--u));height:calc(30*var(--u));padding:0;border:0;background:var(--d-ground);cursor:pointer;transition:translate .16s ${EASE},box-shadow .16s ${EASE}}
.hface+.hface{margin-left:calc(-5*var(--u))}
.hface:hover{z-index:2;translate:0 calc(-1*var(--u))}
.hface[aria-pressed=true]{z-index:3;box-shadow:0 0 0 calc(2*var(--u)) var(--d-accent)}
.hfaces:has([aria-pressed=true]) .hface[aria-pressed=false] .av{opacity:.55}
.hmore{color:var(--d-ink);font-size:calc(11*var(--u));font-weight:600}
.hmore::after{content:"";position:absolute;inset:calc(2*var(--u));z-index:-1;border-radius:50%;background:var(--d-lifted)}
@media (pointer:coarse){.hface+.hface{margin-left:calc(var(--touch) - 30*var(--u))}}
.filters{position:relative;color:var(--d-ink);border-color:var(--d-edge)}
.filters .i{color:var(--d-soft)}
.filters[data-on]{border-color:var(--d-accent)}
.filters[data-on] .i{color:var(--d-accent)}
.fcount{display:grid;place-items:center;min-width:calc(18*var(--u));height:calc(18*var(--u));padding:0 calc(5*var(--u));box-sizing:border-box;border-radius:var(--d-r-pill);background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700;line-height:1}
.filters.icon .fcount{position:absolute;right:calc(-4*var(--u));top:calc(-4*var(--u));min-width:calc(16*var(--u));height:calc(16*var(--u));padding:0 calc(4*var(--u))}
.fchip{padding:0 calc(8*var(--u));gap:calc(6*var(--u))}
.wact .mseat{display:grid;place-items:center;min-height:0;padding:0;border:0;border-radius:var(--d-r-pill);background:transparent;transition:background-color .14s ${EASE}}
.wact .mseat:hover{background-color:var(--d-panel-on)}
.prow .kg .i{color:inherit}
.kg{flex:none;display:inline-grid;place-items:center;color:var(--k)}
.ntitle{flex:none;display:none;align-items:center;gap:calc(4*var(--u));min-height:calc(56*var(--u));padding:0 calc(14*var(--u));background:var(--d-ground)}
.ntitle.ruled{border-bottom:1px solid var(--d-hair);padding-left:calc(16*var(--u))}
.ntitle h1{font-size:calc(20*var(--u));margin:0}
.nrow{display:flex;align-items:center;gap:calc(6*var(--u));min-width:0;width:100%}
.nspace{position:relative;flex:0 1 auto;display:inline-flex;align-items:center;gap:calc(8*var(--u));min-width:0;min-height:var(--touch);padding:0 calc(6*var(--u)) 0 calc(2*var(--u));border:0;background:transparent;color:var(--d-ink);font-size:calc(16*var(--u));font-weight:600;text-align:left}
.nrow>.nspace{flex:0 1 auto!important;min-width:calc(76*var(--u))!important}
.nrow>h1{flex:0 1 auto}
.nrow .pick{flex:0 1 auto!important;min-width:0!important}
@media (pointer:coarse){.nrow{gap:calc(2*var(--u))}.nrow .btn.icon{margin-inline:calc((var(--touch) - var(--ctl)) / 2)}}
.nspace .nbadge{flex:none;display:grid;place-items:center}
.nspace>.i{color:var(--d-soft)}
.nspace .badge{flex:none;min-width:calc(18*var(--u));height:calc(18*var(--u));padding:0 calc(5*var(--u));display:grid;place-items:center;background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700}
.ntitle .btn.icon>.i{width:calc(20*var(--u))!important;height:calc(20*var(--u))!important}
.ntitle .pick{min-height:var(--touch);padding:0 calc(6*var(--u));font-size:calc(22*var(--u));font-weight:600;letter-spacing:-.015em}
.pdot{flex:none;width:calc(10*var(--u));height:calc(10*var(--u));border-radius:var(--space-corner);background:var(--pt)}
.board{position:absolute;inset:0;display:flex;flex-direction:column;container:lanes/inline-size}
.away{flex:none;margin:calc(8*var(--u)) calc(16*var(--u)) 0;padding:calc(8*var(--u)) calc(12*var(--u));border-radius:var(--d-r-card);background:color-mix(in srgb,var(--d-warn) 14%,var(--d-panel));color:var(--d-ink);font-size:calc(13*var(--u))}
.lanetabs{position:relative;flex:none;display:none;gap:calc(6*var(--u));overflow-x:auto;scrollbar-width:none;padding:0 calc(16*var(--u));height:calc(48*var(--u));align-items:center}
.lanetabs::-webkit-scrollbar{display:none}
.lanetabs .ink{display:none}
.lanetabs .chip[data-target],.lanetabs .chip.is-target{background:color-mix(in srgb,var(--d-accent) 22%,transparent);border-color:var(--d-accent);color:var(--d-accent)}
.lanes{--rib:calc(40*var(--u));--gut:calc(22*var(--u));--gap:calc(13*var(--u));flex:1;min-height:0;display:flex;gap:var(--gap);padding:calc(12*var(--u)) var(--gut) calc(14*var(--u));scroll-padding-inline:var(--gut);overflow-x:auto;overflow-y:hidden;scroll-snap-type:x proximity;scrollbar-width:thin}
.lanes.more{--right:linear-gradient(270deg,transparent,#000 calc(48*var(--u)))}
.lanes.less{--left:linear-gradient(90deg,rgb(0 0 0/var(--seen)),#000 var(--cut))}
.lanes:is(.more,.less){--sides:var(--left,linear-gradient(#000 0 0)),var(--right,linear-gradient(#000 0 0));-webkit-mask-image:var(--sides);mask-image:var(--sides);-webkit-mask-composite:source-in;mask-composite:intersect}
.waitgrid{--col:calc(300*var(--u))}
.lanes{--share:calc((100cqw - 2*var(--gut) - var(--gaps)*var(--gap) - var(--thin)*var(--rib) - .5px)/var(--open));--col:min(360*var(--u),max(var(--share),300*var(--u) - clamp(0px,(var(--share) - 260*var(--u))*9999,300*var(--u))))}
@container p99 (min-width:164.2857em){.lanes,.waitgrid{--col:calc(360*var(--u))}}
@media (pointer:coarse) and (max-height:37.4988em){.lanes,.waitgrid{--col:calc(244*var(--u))}}
.lane{position:relative;flex:0 0 var(--col);min-width:var(--col);display:flex;flex-direction:column;background:var(--d-lane);box-shadow:inset 0 0 0 1px var(--d-hair);border-radius:var(--d-r-lane);min-height:0;scroll-snap-align:start;transition:background-color .14s ${EASE},box-shadow .14s ${EASE}}
.rib{display:none}
.lstate{flex:none;display:grid;place-items:center;color:var(--li)}
.p99-count{background:color-mix(in srgb,var(--li) 18%,transparent);color:var(--d-ink)}
@media (pointer:coarse){.lanes{--rib:var(--touch)}}
.lane.is-target{background:color-mix(in srgb,var(--d-accent) 14%,var(--d-lane));box-shadow:inset 0 0 0 calc(1.5*var(--u)) var(--d-accent)}
.lane h2{display:flex;align-items:center;gap:calc(8*var(--u));margin:0;min-height:var(--touch);padding:0 calc(9*var(--u)) 0 calc(14*var(--u));font-size:calc(14*var(--u));font-weight:600;flex:none}
.lane h2 .lname{border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left;min-height:calc(28*var(--u))}
@media (pointer:coarse){.lane h2{position:relative;z-index:1;flex-wrap:wrap;row-gap:0}.lane h2 .lname{min-width:var(--touch);min-height:var(--touch)}}
.lane-add{margin-left:auto}
.lane .marks{flex:none;margin-left:auto;display:flex;gap:calc(1*var(--u))}
.lane .mark1{display:none;margin-left:auto}
.lane .mark1:not([data-f=all]){background:var(--d-raised)}
.lane .marks button{border:0;background:transparent;color:var(--d-soft);min-width:calc(24*var(--u));height:calc(24*var(--u));border-radius:var(--d-r-pill);font-size:calc(12*var(--u));font-weight:600;padding:0 calc(4*var(--u))}
.lane .marks .p99-seat{width:calc(24*var(--u));padding:0}
.lane .marks button[aria-pressed=true]:not(.p99-seat){background:var(--d-accent);color:var(--d-on-accent)}
@media (pointer:coarse){.lane .marks{--side:calc(28*var(--u));gap:max(1px,var(--touch) - var(--side));align-items:center;min-height:var(--touch);margin-right:calc((var(--touch) - var(--side))/2)}.lane .marks button{min-width:var(--side)}}
@media (pointer:coarse) and (max-height:37.4988em){.lane .marks{display:none}.lane .mark1{display:inline-grid}}
.spans{flex:none;display:flex;flex-wrap:wrap;gap:calc(6*var(--u));padding:0 calc(9*var(--u)) calc(8*var(--u))}
.spans .p99-dd-btn{font-size:calc(12*var(--u));background:var(--d-panel)}
@media (pointer:coarse){.spans{padding-top:calc(8*var(--u))}}
.cards{flex:1;min-height:0;overflow-y:auto;margin-top:calc(-4*var(--u));padding:calc(4*var(--u)) calc(9*var(--u)) calc(9*var(--u));display:flex;flex-direction:column;gap:calc(8*var(--u));scrollbar-width:thin;overscroll-behavior:auto contain;border-radius:0 0 var(--d-r-lane) var(--d-r-lane)}
.empty{margin:calc(4*var(--u)) calc(6*var(--u));color:var(--d-faint);font-size:calc(13*var(--u))}
.cards .more{flex:none}
.tile{--line:calc(20*var(--u));--low:calc(10*var(--u));--foot:calc(24*var(--u));container:tile/inline-size;position:relative;display:flex;flex-direction:column;padding:calc(9*var(--u)) calc(12*var(--u)) var(--low);border-radius:var(--d-r-card);--face:var(--d-panel);--face-end:var(--d-panel-end);--face-ground:color-mix(in srgb,var(--face) 30%,var(--face-end));background:linear-gradient(170deg,var(--face),var(--face-end));border:1px solid var(--d-hair);border-left-width:calc(4*var(--u));cursor:pointer;text-align:left;flex:none;font-size:calc(14*var(--u));touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;transition:border-color .14s ${EASE}}
.tile::after{content:"";position:absolute;inset:0;border-radius:calc(var(--d-r-card) - 4*var(--u)) calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 4*var(--u));box-shadow:inset 0 0 0 calc(1.5*var(--u)) var(--d-accent);opacity:0;pointer-events:none;transition:opacity .14s ${EASE}}
.tile[data-space]{border-color:var(--se)}
.tile:hover{border-color:color-mix(in srgb,var(--d-soft) 40%,var(--d-hair));--face:var(--d-panel-hover);--face-end:var(--d-panel-hover)}
.tile[data-space]:where(:hover){border-color:color-mix(in srgb,var(--d-soft) 25%,var(--se))}
.tile:is([aria-current=true],[data-picked]){--face:var(--d-panel-on);--face-end:var(--d-panel-on)}
.tile:is([aria-current=true],[data-picked]):not([data-space]){border-color:var(--d-accent)}
.tile:is([aria-current=true],[data-picked])::after{opacity:1}
.tile[data-kind][data-kind]{border-left-color:var(--k)}
.tile[data-away]{opacity:.75}
.tile[data-said]{padding-bottom:calc(var(--low) + var(--foot))}
.tile[data-said=in]{animation:foot-in .28s ${EASE}}
.tile[data-said=out]{padding-bottom:var(--low);animation:foot-out .28s ${EASE}}
.tile .h{flex:none;display:flex;align-items:center;gap:calc(4*var(--u)) calc(6*var(--u));min-height:calc(22*var(--u));min-width:0}
.tile .key{flex:none;font-family:var(--font-mono,"P99 Mono",ui-monospace,monospace);font-size:calc(12*var(--u));font-weight:500;color:var(--d-soft);font-variant-numeric:tabular-nums}
.tile .more{-webkit-mask-image:none;mask-image:none;flex:none;border:0;background:transparent;color:var(--d-soft);width:calc(24*var(--u));height:calc(24*var(--u));margin:0 calc(-6*var(--u)) 0 calc(-2*var(--u));padding:0;display:grid;place-items:center}
.tile .more:hover{background:var(--d-raised);color:var(--d-ink)}
.tile .t{flex:none;margin-top:calc(4*var(--u));font-size:calc(15*var(--u));font-weight:600;line-height:var(--line);letter-spacing:-.005em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.tile .h .spacer{flex:1 0 0;margin-left:calc(-6*var(--u))}
.tile .h .chip-p{display:block;flex:0 1 auto!important;min-width:calc(19*var(--u));max-width:none;line-height:calc(20*var(--u));padding-top:calc(1*var(--u));margin-bottom:calc(-1*var(--u));padding-left:calc(18*var(--u));background-image:radial-gradient(circle at calc(10*var(--u)) 50%,var(--pt) calc(2.6*var(--u)),transparent calc(3.1*var(--u)))}
.tile .h .chip-p[data-pic]{padding-left:calc(8*var(--u));background-image:none}
.p99-card-due,.talk{flex:none;display:inline-flex;align-items:center;gap:calc(4*var(--u));min-width:0;color:var(--d-soft);font-size:calc(12*var(--u));font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
.p99-card-due{position:relative}
.p99-card-due.warn{color:var(--d-warn)}
.p99-card-due.bad{color:var(--d-bad)}
.pk{display:none;flex:none;place-items:center;width:calc(16*var(--u));height:calc(16*var(--u));border-radius:var(--d-r-mark);background:var(--d-accent);color:var(--d-on-accent)}
.pk .i{stroke-width:2.8}
.tile[data-picked] .pk{display:grid}
.cloud{flex:none;display:grid;place-items:center;color:var(--d-warn)}
.tile .act{display:flex;align-items:center;gap:calc(9*var(--u));font-size:calc(12*var(--u));flex:none;color:var(--d-soft)}
.tile .act .faint{color:var(--d-soft)}
.tile .signs{flex:none;display:flex;align-items:center;gap:calc(5*var(--u));margin-left:auto}
@container tile (max-width:15.3em){.tile .h:has(>.chip-p):has(>.p99-card-due){flex-wrap:wrap}.tile .h:has(>.p99-card-due)>.chip-p{order:2;max-width:calc(100% - 90*var(--u))}.tile .h:has(>.p99-card-due)>.p99-card-due{order:3;margin-left:auto}.tile .h:has(>.chip-p):has(>.p99-card-due)::after{content:"";order:1;flex:0 0 100%;height:0;margin-top:calc(-4*var(--u))}}
@container tile (max-width:17.2em){.tile .h:has(>.p99-tick):has(>.chip-p):has(>.p99-card-due){flex-wrap:wrap}.tile .h:has(>.p99-tick):has(>.p99-card-due)>.chip-p{order:2;max-width:calc(100% - 90*var(--u))}.tile .h:has(>.p99-tick):has(>.p99-card-due)>.p99-card-due{order:3;margin-left:auto}.tile .h:has(>.p99-tick):has(>.chip-p):has(>.p99-card-due)::after{content:"";order:1;flex:0 0 100%;height:0;margin-top:calc(-4*var(--u))}}
.faces{display:flex;align-items:center;isolation:isolate}
.faces .p99-face::before{content:"";position:absolute;inset:-7.15%;z-index:-1;border-radius:50%;background:var(--face-under)}
.faces .p99-face+.p99-face{margin-left:calc(-1*var(--u))}
.faces .plus{box-sizing:border-box;display:grid;place-items:center;height:var(--fa,calc(24*var(--u)));min-width:var(--fa,calc(24*var(--u)));margin-left:calc(7*var(--u));padding:0 calc(4*var(--u));border-radius:var(--d-r-pill);background:var(--d-hair);color:var(--d-soft);font-size:calc(11*var(--u));font-weight:600;line-height:1;white-space:nowrap}
.tile .ago{white-space:nowrap}
${ROOM_CSS}
.tile .f{container:foot0/inline-size;flex:none;display:flex;align-items:center;gap:calc(8*var(--u));margin-top:calc(8*var(--u));font-size:calc(13*var(--u));min-width:0;height:var(--fa,calc(24*var(--u)))}
${[1, 2, 3, 4].map((n) => `.tile .f[data-more="${n}"]{container-name:foot${n}}`).join("")}
.tile .f>.who{flex:none}
.tile .f .av{--a:var(--fa,calc(24*var(--u)))!important}
.tile .av.none{border:0;background:none;overflow:visible;color:var(--d-soft)}
.tile .av.none .i{width:100%!important;height:100%!important;stroke-width:1.2}
[data-single] .tile .chip-p{display:none}
.tile.lifted{position:absolute;opacity:0;pointer-events:none}
.tile.ghost{position:fixed;left:0;top:0;z-index:30;pointer-events:none;box-shadow:0 14px 34px var(--d-shadow);opacity:.97;margin:0;transition:none}
.tile.ghost .count{position:absolute;right:calc(10*var(--u));top:calc(-10*var(--u));min-width:calc(24*var(--u));height:calc(24*var(--u));border-radius:var(--d-r-pill);background:var(--d-accent);color:var(--d-on-accent);font-weight:700;display:grid;place-items:center;font-size:calc(12*var(--u))}
.slot{position:relative;flex:none;border-radius:var(--d-r-card);background:color-mix(in srgb,var(--d-accent) 14%,transparent)}
.slot::after{content:"";position:absolute;inset:0;border-radius:inherit;border:calc(2*var(--u)) solid var(--d-accent);pointer-events:none}
.slot>.shade{height:100%;margin:0;opacity:.45;pointer-events:none}
.tile.ghost.stack{box-shadow:0 6px 0 -3px var(--d-panel),0 6px 0 -2px var(--d-hair),0 12px 0 -6px var(--d-panel),0 12px 0 -5px var(--d-hair),0 14px 34px var(--d-shadow)}
[data-dragging] .lanes{scroll-snap-type:none}
[data-dragging] .tile,[data-dragging] .lanes,[data-dragging] .cards{touch-action:none}
.board::after{content:"";position:absolute;top:0;bottom:0;left:0;width:var(--touch);z-index:3;pointer-events:none;opacity:0;background:linear-gradient(90deg,color-mix(in srgb,var(--d-accent) 32%,transparent),transparent);transition:opacity .2s ${EASE}}
.board[data-edge]::after{opacity:1}
.board[data-edge=right]::after{left:auto;right:0;transform:scaleX(-1)}
[data-dragging]{cursor:grabbing}
[data-dragging] .tile{cursor:grabbing}
@container p99 (max-width:20em){.nrow:has(>.nspace)>.btn{display:none!important}.nrow:has(>h1){flex-wrap:wrap}}
.page:is([data-view=waiting],[data-view=search]){padding:calc(12*var(--u)) calc(16*var(--u)) calc(24*var(--u))}
@container p99 (min-width:85.71em){.page[data-view=waiting],.page[data-view=search]{padding:calc(20*var(--u)) calc(22*var(--u))}}
.tile.waits{pointer-events:none;--k:var(--d-hair);border-left-color:var(--d-hair)}
.tile.waits .t{display:grid;gap:0}
.tile.waits .t>.wb{margin:calc(4*var(--u)) 0}
.cold{pointer-events:none}
.cold .waitgrid>.tile{grid-row:auto}
.cold .wt{height:calc(36*var(--u));display:flex;align-items:center}
.cold .nrow{min-height:var(--touch)}
.cold .wn{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(6*var(--u))}
.cold .wb.wc{border-radius:var(--d-r-pill)}
.cold .top .searchwrap .wb{border-radius:var(--d-r-pill)}
.whead{display:flex;align-items:center;gap:calc(12*var(--u));min-height:var(--touch);margin-bottom:calc(8*var(--u))}
.whead .note{flex:1;display:block;min-height:0}
.worder{position:relative;flex:none;display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:calc(2*var(--u));background:color-mix(in srgb,var(--d-ink) 7%,transparent)}
.worder::before{content:"";position:absolute;top:calc(2*var(--u));bottom:calc(2*var(--u));left:calc(2*var(--u));width:calc(50% - 2*var(--u));border-radius:var(--d-r-pill);background:var(--d-accent);transition:translate .32s ${EASE}}
.worder[data-order=old]::before{translate:100% 0}
.worder button{position:relative;z-index:1;height:calc(28*var(--u));padding:0 calc(12*var(--u));border:0;background:none;color:var(--d-soft);font-size:calc(13*var(--u));font-weight:600;white-space:nowrap;transition:color .32s ${EASE}}
.worder button[aria-pressed=true]{color:var(--d-on-accent)}
.waitgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,calc(var(--col) - 24*var(--u))),1fr));align-items:start;gap:calc(8*var(--u))}
.waitgrid>.tile{grid-row:1;min-width:0}
.tile.wrow{--pl:calc(12*var(--u));--pr:calc(12*var(--u));--wh:calc(36*var(--u));padding-bottom:0;animation:none}
.tile.wrow .f{margin-bottom:var(--low)}
.wact{display:flex;align-items:center;gap:calc(8*var(--u));height:var(--wh);flex:none;margin:0 calc(-1*var(--pr)) 0 calc(-1*var(--pl));padding:0 calc(4*var(--u)) 0 var(--pl);box-sizing:border-box;border-top:1px solid var(--d-hair);border-radius:0 0 calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 4*var(--u))/0 0 calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 1*var(--u));background:color-mix(in srgb,var(--d-raised) 45%,transparent);font-size:calc(12*var(--u))}
.wact>.wsay{display:block;flex:1;padding:0;color:var(--d-soft);font-weight:600;line-height:calc(20*var(--u))}
.wact>.wsay.accent{color:var(--d-accent)}
.wact>.wsay.warn{color:var(--d-warn)}
.wact>.askline{display:flex;min-width:0;align-items:center;gap:calc(6*var(--u));align-self:stretch;border:0;background:none;text-align:left}
.askline .spark{flex:none;width:calc(14*var(--u));height:calc(14*var(--u))}
.pair{flex:none;display:inline-flex;align-items:center;gap:calc(3*var(--u))}
.pair .spark{width:calc(14*var(--u));height:calc(14*var(--u))}
.askfull .why{padding:calc(16*var(--u)) 0 0}
.askfull .askopen{margin-right:auto}
.wgo{position:relative;height:calc(24*var(--u));min-width:calc(34*var(--u));align-self:center;padding:0 calc(9*var(--u));border:1px solid var(--d-hair);border-radius:var(--d-r-pill);background:var(--d-raised);color:var(--d-ink);font-weight:600;line-height:1;transition:background-color .14s ${EASE}}
@media (pointer:coarse){.wgo{height:calc(30*var(--u));min-width:var(--touch);font-size:calc(13*var(--u))}.wgo::after{content:"";position:absolute;inset:calc((30*var(--u) - 44px)/2) 0}.wbtns .wgo+.wgo{margin-left:calc(6*var(--u))}}
.wgo:hover{background-color:var(--d-panel-on)}
.wgo:disabled:not([data-busy]){opacity:.55;cursor:default}
.wgo[data-with]~[data-act=no]{border-color:transparent;background:none;color:var(--d-soft)}
.goface{display:inline-flex;align-items:center;gap:calc(5*var(--u));white-space:nowrap}
.gomark{flex:none;display:inline-flex;box-sizing:border-box;width:calc(18*var(--u));height:calc(18*var(--u));padding:calc(2*var(--u));border-radius:50%;color:var(--d-ink)}
:is(.wgo.go,.btn.primary) .gomark{background:var(--d-panel)}
@container tile (max-width:30em){.wact:has([data-with]) .pair{display:none}}
@container tile (max-width:17em){.wact:has([data-with]){flex-wrap:wrap;height:auto;gap:calc(4*var(--u));padding-top:calc(6*var(--u));padding-bottom:calc(6*var(--u))}.wact:has([data-with])>.askline{flex:1 1 calc(100% - var(--touch) - 16*var(--u))}.wact:has([data-with])>.wbtns{display:contents}.wact:has([data-with]) .mseat{order:1}.wact:has([data-with]) .wgo{order:2;min-width:44px;margin-left:0;padding:0 calc(6*var(--u))}}
@container p99 (max-width:32em){.askfull .row:has([data-with]){flex-wrap:wrap}.askfull .row:has([data-with]) .askopen{order:1;margin-left:auto;margin-right:0}}
.wgo.go{border-color:transparent;background:var(--d-accent);color:var(--d-on-accent)}
.wgo.go:hover{background-color:color-mix(in srgb,var(--d-accent) 88%,var(--d-ink))}
.wbtns{flex:none;display:flex;gap:calc(4*var(--u))}
.wact .mseat{width:calc(28*var(--u));height:calc(28*var(--u));color:var(--d-soft)}
@media (pointer:coarse){.tile.wrow{--wh:max(45px,calc(45*var(--u)))}.wbtns{gap:0}.wact{padding-right:0}.wact .mseat{width:var(--touch);height:var(--touch);padding:calc(8*var(--u));background-clip:content-box}}
.page[data-view=search] .inner>.nsearch{padding:calc(4*var(--u)) 0}
.page[data-view=search] .inner>.note{padding:0 calc(4*var(--u))}
.page[data-view=search] .inner>.btn{margin-top:calc(8*var(--u))}
.tile.wrow.found{--wh:calc(30*var(--u))}
.askfull{padding:calc(14*var(--u)) calc(16*var(--u)) calc(18*var(--u));overflow-y:auto;scrollbar-width:thin}
.askfull p{margin:calc(10*var(--u)) 0 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45}
.page .note{min-height:calc(36*var(--u));display:flex;align-items:center;color:var(--d-faint)}
.askby{display:flex;align-items:center;gap:calc(6*var(--u));min-width:0}
.tile .say{--sc:var(--d-work-ink);position:absolute;left:0;right:0;bottom:0;height:var(--foot);box-sizing:border-box;display:flex;align-items:center;gap:calc(6*var(--u));padding:0 calc(12*var(--u));font-size:calc(12*var(--u));font-weight:600;line-height:1;white-space:nowrap;overflow:hidden;pointer-events:none;background:var(--d-work);border-top:1px solid color-mix(in srgb,var(--sc) 30%,transparent);border-radius:0 0 calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 4*var(--u))/0 0 calc(var(--d-r-card) - 1*var(--u)) calc(var(--d-r-card) - 1*var(--u))}
.tile .say[data-handling=waiting]{--sc:var(--d-wait-ink);background:var(--d-wait)}
.tile .say .spark{width:calc(14*var(--u));height:calc(14*var(--u))}
.tile .say .shim{min-width:0;overflow:hidden;text-overflow:ellipsis;padding:calc(2*var(--u)) 0;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(90deg,var(--sc) 38.9%,color-mix(in srgb,var(--d-ink) 10%,var(--sc)) 41.7%,color-mix(in srgb,var(--d-ink) 33%,var(--sc)) 44.4%,color-mix(in srgb,var(--d-ink) 56%,var(--sc)) 47.2%,color-mix(in srgb,var(--d-ink) 66%,var(--sc)) 50%,color-mix(in srgb,var(--d-ink) 56%,var(--sc)) 52.8%,color-mix(in srgb,var(--d-ink) 33%,var(--sc)) 55.6%,color-mix(in srgb,var(--d-ink) 10%,var(--sc)) 58.3%,var(--sc) 61.1%);background-size:300% 100%;background-repeat:no-repeat;background-position:100% 0;animation:shim var(--sp,2300ms) cubic-bezier(.37,0,.63,1) var(--sd,0ms) infinite}
.tile .say[data-said=in]{animation:say-in .28s ${EASE} both}
.tile .say[data-said=out]{animation:say-out .28s ${EASE} both}
@keyframes shim{from{background-position:100% 0}to{background-position:0 0}}
@keyframes say-in{from{opacity:0}}
@keyframes say-out{to{opacity:0}}
@keyframes foot-in{from{padding-bottom:var(--low)}}
@keyframes foot-out{from{padding-bottom:calc(var(--low) + var(--foot))}}
.pinmark{display:inline-grid;place-items:center;color:var(--d-accent);flex:none}
.wrow{touch-action:pan-y}
.wrow.swiping{overflow:hidden}
.swipeact{position:absolute;top:0;bottom:0;width:0;display:grid;place-items:center;overflow:hidden;color:var(--d-on-accent);z-index:2;border-radius:0}
.swipeact.seen{background:var(--d-seen);color:var(--d-on-seen)}
.swipeact.pin{background:var(--d-accent)}
.swipeact .i{stroke-width:2.2}
.pickbar{position:absolute;left:50%;bottom:calc(20*var(--u));transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:calc(10*var(--u));padding:calc(8*var(--u)) calc(8*var(--u)) calc(8*var(--u)) calc(16*var(--u));border-radius:var(--d-r-pill);background:var(--d-panel);border:1px solid var(--d-hair);box-shadow:0 8px 28px var(--d-shadow);color:var(--d-ink);max-width:calc(100% - 24*var(--u));box-sizing:border-box;white-space:nowrap}
.pickmarks{display:flex;gap:calc(2*var(--u))}
.pickbar .pickmark{width:var(--tap);height:var(--tap);min-width:var(--tap);min-height:var(--tap)}
.pickbar .pickmark .p99-tick{width:calc(22*var(--u));height:calc(22*var(--u));font-size:calc(13*var(--u))}
@media (pointer:coarse){.pickbar .pickmark{width:var(--touch);height:var(--touch);min-width:var(--touch);min-height:var(--touch)}}
.p99-board:has(.pickbar:not([hidden])) .notes{bottom:calc(92*var(--u) + var(--sb))}
.nsearch{padding:calc(12*var(--u)) calc(12*var(--u)) calc(4*var(--u))}
@container p99 (min-width:50em){
  .lane.thin{transition:background-color .14s ${EASE},box-shadow .14s ${EASE},flex-basis ${MORPH_MS}ms ${EASE},min-width ${MORPH_MS}ms ${EASE}}
  .lane.thin,.lane.morph{overflow:hidden}
  .lane>:is(h2,.spans,.cards){min-width:var(--col);transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s}
  .lane .rib{display:flex;position:absolute;left:0;top:0;bottom:0;width:var(--rib);flex-direction:column;align-items:center;padding:0;border:0;border-radius:var(--d-r-lane);background:transparent;color:inherit;font:inherit;font-size:calc(14*var(--u));font-weight:600;opacity:0;visibility:hidden;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s ${MORPH_MS}ms}
  .rib .lstate{margin-top:calc(14*var(--u))}
  .rib .rcount{margin-top:calc(9*var(--u));background:color-mix(in srgb,var(--li) 18%,transparent);color:var(--d-ink)}
  .rib .vname{writing-mode:vertical-rl;margin-top:calc(11*var(--u));margin-bottom:calc(12*var(--u));min-height:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lane.thin:not(.is-target,.held){flex:0 0 var(--rib);min-width:var(--rib)}
  .lane.thin:not(.is-target,.held)>:is(h2,.spans,.cards){opacity:0;visibility:hidden;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s ${MORPH_MS}ms}
  .lane.thin:not(.is-target,.held) .rib{opacity:1;visibility:visible;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s}
}
@container p99 (min-width:85.7142em){
  .bhead{display:flex}
}
@container p99 (min-width:50em) and (max-width:85.7128em){
  .top{height:calc(56*var(--u));padding:0 calc(16*var(--u));border-bottom:0;gap:calc(10*var(--u))}
  .top .title{max-width:calc(220*var(--u))}
  .top .searchwrap{flex:1;width:auto;min-width:calc(140*var(--u))}
  .top .btn.primary span{display:none}
  .top .btn.primary{width:var(--tap);min-width:var(--tap);padding:0;aspect-ratio:1}
  .lanetabs{display:flex;height:calc(44*var(--u))}
  .lanes{--gut:calc(16*var(--u));--gap:calc(8*var(--u));padding:calc(4*var(--u)) var(--gut) calc(12*var(--u));scroll-snap-type:x mandatory}
}
@container p99 (min-width:50em) and (max-width:60em){
  .filters .fword{display:none}
  .top .fchip{display:none}
}
@container p99 (max-width:49.9984em){
  .ntitle{display:flex}
  .p99-board[data-view=board] .ntitle{flex-direction:column;align-items:stretch;gap:0;padding-block:calc(4*var(--u)) calc(2*var(--u))}
  .top{display:none}
  .lanetabs{display:flex;height:calc(48*var(--u));padding:0 calc(12*var(--u));border-bottom:1px solid var(--d-hair)}
  .lanetabs .ink{display:block;position:absolute;left:0;top:50%;height:calc(28*var(--u));margin-top:calc(-14*var(--u));box-sizing:border-box;border-radius:var(--d-r-pill);background:var(--d-accent);pointer-events:none;will-change:transform,width}
  .lanetabs .chip[aria-pressed=true]{background:var(--d-accent);border-color:transparent;color:var(--d-on-accent)}
  .lanetabs[data-ink] .chip[aria-pressed=true]{background:transparent}
  .lanetabs .chip small{opacity:1}
  .lanes{padding:0;gap:0;scroll-padding-inline:0;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none}
  .lanes::-webkit-scrollbar{display:none}
  .lanes:is(.more,.less){-webkit-mask-image:none;mask-image:none}
  .lane{flex:0 0 100%;min-width:0;display:flex;background:transparent;box-shadow:none;border-radius:var(--d-r-lane);scroll-snap-align:start;scroll-snap-stop:always}
  .lane h2{min-height:var(--touch);padding:0 calc(8*var(--u)) 0 calc(16*var(--u));color:var(--d-faint);font-size:calc(12*var(--u))}
  .lane h2>.lname,.lane h2>.p99-count,.lane h2>.lstate{display:none}
  .lane h2:not(:has(.marks)){display:none}
  .lane .marks{display:none}
  .lane .mark1{display:inline-grid}
  .lane h2 .spans{padding:0;flex:1}
  .cards{margin-top:0;border-radius:0;padding:calc(8*var(--u)) calc(8*var(--u)) calc(28*var(--u));gap:calc(8*var(--u))}
  .tile{--line:calc(21*var(--u));--fa:calc(28*var(--u))}
  .tile .t{font-size:calc(16*var(--u))}
  .tile .f{font-size:calc(14*var(--u))}
  .page:is([data-view=waiting],[data-view=search]){padding:calc(4*var(--u)) calc(8*var(--u)) calc(24*var(--u))}
  .whead .note{padding:0 0 0 calc(8*var(--u))}
  .empty{margin:calc(16*var(--u))}
  .page .note{padding:0 calc(16*var(--u))}
  .pickbar{bottom:calc(58*var(--u) + var(--sb) + 18*var(--u));flex-wrap:wrap;justify-content:space-between;width:calc(100% - 24*var(--u));gap:calc(8*var(--u));padding-left:calc(14*var(--u))}
  .p99-board:has(.pickbar:not([hidden])) .notes{bottom:calc(196*var(--u) + var(--sb))}
  .p99-board[data-cls=narrow] .fab{display:none;right:auto;left:50%;margin-left:calc(-24*var(--u));bottom:calc(22*var(--u) + var(--sb));box-shadow:0 0 0 calc(4*var(--u)) var(--d-panel),0 calc(6*var(--u)) calc(18*var(--u)) var(--d-shadow)}
  .p99-board[data-cls=narrow][data-add] .fab{display:grid}
  [data-add] .tabs button:nth-child(2){margin-right:calc(68*var(--u))}
  .spans{padding:calc(8*var(--u)) calc(16*var(--u))}
}
@media (max-height:26em) and (min-width:34em){
  .p99-board[data-cls=narrow][data-view=board] .ntitle{flex-direction:row;align-items:center;gap:calc(2*var(--u));padding-block:0}
  .p99-board[data-cls=narrow] .nrow{display:contents}
  .p99-board[data-cls=narrow] .nrow>:is(h1,.fchip){order:1}
  .p99-board[data-cls=narrow] .nrow+.nrow>.spacer{display:none}
  .p99-board[data-cls=narrow] .nrow>.livebox{order:2}
  .p99-board[data-cls=narrow] .nrow>.spacer{order:3}
  .p99-board[data-cls=narrow] .nrow>.btn.icon{order:4}
}
@container p99 (max-width:22.8em){
  .ntitle .p99-live .lword{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .tile .t{-webkit-line-clamp:4}
  .tile .h{flex-wrap:wrap}
}
@container p99 (max-width:17em){
  .nrow{gap:0}
  .ntitle{padding-block:calc(4*var(--u))}
  .p99-board:has(.pickbar:not([hidden])) .notes{bottom:calc(216*var(--u) + var(--sb))}
  [data-add] .tabs button:nth-child(2){margin-right:calc(52*var(--u))}
}
` + SHAPES_CSS;

export { note, PILLS, ICONS, TALL, ROWS, PICTURES, SQUARES, ROUNDS } from "/_p99/board-kit.js?v=__P99_VERSION__";
export { projects, picker, people, pickerOrder, KEY_GROUPS } from "/_p99/board-frame.js?v=__P99_VERSION__";
