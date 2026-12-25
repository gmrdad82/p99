import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";

const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const WORDS = LANES.map((l) => l.word);
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const AT = "2026-12-01T09:00:00.000Z";
const share = (page, open, thin) => inBoard(page, (r, [open, thin]) => {
  const L = r.querySelector(".lanes"), s = getComputedStyle(L);
  const room = (L.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.columnGap) * (open + thin - 1) - 40 * thin) / open;
  return innerWidth >= 2300 ? 360 : room >= 260 ? Math.min(360, room) : 300;
}, [open, thin]);
const SHOTS = process.env.P99_RIBBON_SHOTS || "";

function cards(skip = [], per = 3) {
  const out = [];
  let n = 0;
  for (const lane of LANES) {
    if (skip.includes(lane.word)) continue;
    for (let i = 0; i < per; i++) {
      n += 1;
      out.push({
        key: `TSK-${n}`, kind: lane.word === "planned" ? "feature" : ["bug", "feature", "task"][n % 3], project: ["Checkout", "Catalog"][n % 2], mark: lane.closes ? "check" : null, status: lane.word, label: lane.label, lane: n,
        title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: [ADA, GRACE, null][n % 3]?.username ?? null,
        order: "a" + String(n).padStart(2, "0"), changed_at: AT, done_at: lane.closes ? new Date().toISOString() : null, changed_by: { name: GRACE.name, username: GRACE.username, agent: false, via: null },
      });
    }
  }
  return out;
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(width, height, o = {}) {
  const list = cards(o.skip || [], o.per);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: o.look || "light", hasTouch: !!o.touch, isMobile: !!o.touch });
  await ctx.addInitScript((look) => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:drag-hint", "1");
    localStorage.setItem("p99:ribbon", "off");
    if (look) localStorage.setItem("p99:look", look);
  }, o.look || "");
  const page = await ctx.newPage();
  const errors = [];
  const calls = [];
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
      if (path === "/me") return json(200, { ...ADA, role: "owner", manager: true, version: "draft" });
      if (path === "/board") return json(200, { board: { lanes: LANES }, cards: list, projects: ["Checkout", "Catalog"], tints: [null, null], actives: [true, true], cursor: "c1" });
      if (path === "/people") return json(200, { people: [{ ...ADA, role: "owner", avatar: null, projects: null }, { ...GRACE, role: "editor", avatar: null, projects: null }] });
      if (path === "/stream-ticket") return json(200, { ticket: "live-ticket" });
      if (path === "/space") return json(200, { space: { slug: "northwind", name: "Northwind" }, projects: ["Checkout", "Catalog"].map((name) => ({ name, open: 6, closed: 1 })) });
      if (path === "/move") return json(200, { card: { key: body.key, order: "a50" } });
      return json(200, req.method() === "GET" ? {} : { ok: true });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/prefs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prefs: {} }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/" + (o.query || ""));
  await page.waitForFunction((want) => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-col[data-label]").length === 6 && r.querySelectorAll(".p99-board.is-open .p99-card").length >= want;
  }, o.shown ?? list.length, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  return { ctx, page, errors, moves: () => calls.filter((c) => c[1] === "/move") };
}

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg], { timeout: 10000 });
const settled = (page) => page.waitForFunction(() => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  return !r.querySelector(".p99-col.morph") && r.getAnimations().every((a) => a.playState !== "running") && document.getAnimations().every((a) => a.playState !== "running");
}, null, { timeout: 10000 });

const laid = (page) => inBoard(page, (r) => {
  const L = r.querySelector(".lanes");
  const lb = L.getBoundingClientRect(), cs = getComputedStyle(L);
  return {
    left: lb.left + parseFloat(cs.paddingLeft), right: lb.right - parseFloat(cs.paddingRight), top: lb.top + parseFloat(cs.paddingTop), bottom: lb.bottom - parseFloat(cs.paddingBottom), gap: parseFloat(cs.columnGap), scroll: L.scrollWidth - L.clientWidth,
    lanes: [...r.querySelectorAll(".p99-col")].map((c) => {
      const b = c.getBoundingClientRect(), s = getComputedStyle(c);
      const rib = c.querySelector(".rib"), name = c.querySelector(".vname"), count = c.querySelector(".rcount"), head = c.querySelector("h2"), list = c.querySelector(".p99-cards");
      const rb = rib.getBoundingClientRect(), nb = name.getBoundingClientRect(), pb = count.getBoundingClientRect(), rs = getComputedStyle(rib);
      return {
        word: c.dataset.word, thin: c.classList.contains("thin"), x: b.left, r: b.right, y: b.top, b: b.bottom, w: b.width, bg: s.backgroundColor, radius: s.borderTopLeftRadius, label: c.getAttribute("aria-label"), tag: c.tagName,
        rib: { shown: rs.display !== "none" && rs.visibility === "visible" && Number(rs.opacity) === 1, w: rb.width, h: rb.height, label: rib.getAttribute("aria-label"), tag: rib.tagName },
        name: { text: name.textContent, mode: getComputedStyle(name).writingMode, x: nb.left, r: nb.right, y: nb.top, b: nb.bottom, w: nb.width, h: nb.height, cut: name.scrollHeight > name.clientHeight + 1 },
        count: { text: count.textContent, x: pb.left, r: pb.right, y: pb.top, b: pb.bottom },
        head: getComputedStyle(head).visibility, list: getComputedStyle(list).visibility, cards: list.querySelectorAll(".p99-card").length,
      };
    }),
  };
});

const near = (a, b, by = 0.6) => Math.abs(a - b) <= by;
const byWord = (got) => Object.fromEntries(got.lanes.map((l) => [l.word, l]));
const cardSpot = (page, key) => inBoard(page, (r, key) => { const b = r.querySelector(`.p99-card[data-key="${key}"]`).getBoundingClientRect(); return [b.left + 60, b.top + b.height / 2]; }, key);
const laneSpot = (page, word, dy = 300) => inBoard(page, (r, [word, dy]) => { const b = r.querySelector(`.p99-col[data-word="${word}"]`).getBoundingClientRect(); return [b.left + Math.min(20, b.width / 2), b.top + dy]; }, [word, dy]);
const widthOf = (page, word) => inBoard(page, (r, word) => r.querySelector(`.p99-col[data-word="${word}"]`).getBoundingClientRect().width, word);
const watch = (page, word) => inBoard(page, (r, word) => {
  const seen = (window.__seen = []);
  const step = () => {
    const c = r.querySelector(`.p99-col[data-word="${word}"]`);
    if (c) seen.push(c.getBoundingClientRect().width);
    if (seen.length < 600 && window.__seen === seen) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}, word);
const watched = (page) => page.evaluate(() => { const s = window.__seen || []; window.__seen = null; return s; });

async function carry(page, from, to) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12);
}

test("an empty lane is a 40 px ribbon with its name written down it, and the next lane sits right after it", async () => {
  const { ctx, page, errors } = await open(1920, 1080, { skip: ["releasing"], look: "dark" });
  try {
    const got = await laid(page);
    const l = byWord(got);
    const thin = l.releasing;
    assert.ok(thin.thin && near(thin.w, 40), `Releasing is 40 px wide: ${thin.w}`);
    assert.ok(near(thin.y, got.top) && near(thin.b, got.bottom) && near(thin.b - thin.y, l.validating.b - l.validating.y), "it is as tall as the board's lanes");
    assert.equal(thin.bg, l.validating.bg, "the lane's surface");
    assert.equal(thin.radius, l.validating.radius, "the lane's corners");
    assert.equal(thin.radius, "16px");
    assert.ok(near(l.done.x, thin.r + got.gap) && near(thin.x, l.validating.r + got.gap), `Done starts one gap after the ribbon: ${l.done.x} ${thin.r}`);
    const full = await share(page, 5, 1);
    assert.ok(full > 300 && full < 360, `the five lanes share the room: ${full}`);
    for (const w of ["new", "planned", "in-progress", "validating", "done"]) {
      assert.ok(!l[w].thin && near(l[w].w, full, 1), `${w} takes its share: ${l[w].w} of ${full}`);
      assert.ok(!l[w].rib.shown && l[w].head === "visible", `${w} keeps its header`);
    }
    assert.ok(l.done.r <= got.right + 1 && got.scroll === 0, "the lanes fill the board and nothing scrolls");
    assert.ok(thin.rib.shown && near(thin.rib.w, 40), "the ribbon shows");
    assert.equal(thin.name.text, "Releasing");
    assert.equal(thin.name.mode, "vertical-rl", "the name reads from the top down");
    assert.ok(thin.name.h > thin.name.w * 2 && !thin.name.cut, `the name stands upright and whole: ${thin.name.w}x${thin.name.h}`);
    assert.ok(thin.name.x >= thin.x && thin.name.r <= thin.r, "the name stays inside the ribbon");
    assert.ok(near((thin.name.x + thin.name.r) / 2, (thin.x + thin.r) / 2, 1), "the name is centred across it");
    assert.equal(thin.count.text, "0");
    assert.ok(thin.count.b <= thin.name.y && thin.count.x >= thin.x && thin.count.r <= thin.r && near(thin.count.y - thin.y, 39, 1), "the count sits under the lane's sign, above the name");
    assert.ok(near(thin.name.y - thin.y, 72, 1), "the name starts under the count");
    assert.equal(thin.head, "hidden");
    assert.equal(thin.list, "hidden");
    assert.equal(thin.tag, "SECTION");
    assert.equal(thin.label, "Releasing", "the lane keeps its name");
    assert.equal(thin.rib.tag, "BUTTON");
    assert.equal(thin.rib.label, "Releasing, 0 cards");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/web-dark-one-empty-lane.png` });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("three empty lanes are three ribbons and the lanes with cards share the room", async () => {
  const { ctx, page, errors } = await open(1920, 1080, { skip: ["planned", "validating", "releasing"], look: "dark" });
  try {
    const got = await laid(page);
    const l = byWord(got);
    const full = await share(page, 3, 3);
    assert.equal(full, 360, "a lane never grows past 360 px");
    for (const w of ["planned", "validating", "releasing"]) assert.ok(l[w].thin && near(l[w].w, 40) && l[w].rib.shown && l[w].name.text === l[w].label, `${w} is a ribbon: ${l[w].w}`);
    for (const w of ["new", "in-progress", "done"]) assert.ok(!l[w].thin && near(l[w].w, full, 1), `${w} takes its share: ${l[w].w} of ${full}`);
    assert.ok(near(l.releasing.x, l.validating.r + got.gap) && near(l.done.x, l.releasing.r + got.gap), "two ribbons side by side keep one gap");
    assert.equal(got.scroll, 0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/web-dark-three-empty-lanes.png` });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a board with no cards is six ribbons", async () => {
  const { ctx, page, errors } = await open(1440, 900, { skip: WORDS });
  try {
    const got = await laid(page);
    got.lanes.forEach((c, i) => {
      assert.ok(c.thin && near(c.w, 40) && c.rib.shown, `${c.word} is a ribbon`);
      assert.ok(near(c.x, got.left + i * (40 + got.gap)), `${c.word} is the ${i + 1}. ribbon from the left: ${c.x}`);
      assert.ok(near(c.y, got.top) && near(c.b, got.bottom) && c.b - c.y > 500, `${c.word} is as tall as the board`);
      assert.equal(c.name.text, LANES[i].label);
      assert.ok(!c.name.cut && c.name.h > c.name.w);
      assert.equal(c.rib.label, LANES[i].label + ", 0 cards");
    });
    assert.equal(got.scroll, 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a card dragged over a ribbon lights it and opens it, the drop lands there, and the lane stays open", async () => {
  const { ctx, page, errors, moves } = await open(1920, 1080, { skip: ["releasing"] });
  try {
    const first = await laid(page);
    const full6 = await share(page, 5, 1), after = await share(page, 6, 0);
    assert.ok(after >= 260 && after < full6);
    const key = await inBoard(page, (r) => r.querySelector('.p99-col[data-word="validating"] .p99-card').dataset.key);
    await carry(page, await cardSpot(page, key), await laneSpot(page, "releasing"));
    await until(page, (r) => r.querySelector(".p99-col.is-target")?.dataset.word === "releasing");
    await until(page, (r, w) => Math.abs(r.querySelector('.p99-col[data-word="releasing"]').getBoundingClientRect().width - w) < 1, full6);
    const over = byWord(await laid(page)).releasing;
    assert.ok(over.thin && !over.rib.shown && over.head === "visible" && over.list === "visible", "under the card it is a whole lane");
    assert.notEqual(over.bg, byWord(first).releasing.bg, "it lights like a lane under a card");
    assert.ok(await inBoard(page, (r) => !!r.querySelector('.p99-col[data-word="releasing"] .p99-cards > .slot')), "the drop slot shows in it");
    const at = await laneSpot(page, "releasing");
    await watch(page, "releasing");
    await page.mouse.move(at[0] + 60, at[1]);
    await page.mouse.up();
    await until(page, (r, key) => r.querySelector(`.p99-card[data-key="${key}"]`)?.closest(".p99-col")?.dataset.word === "releasing" && !r.querySelector("[data-dragging]"), key);
    await settled(page);
    const seen = await watched(page);
    assert.ok(seen.length > 3 && seen.every((w) => w > after - 2), `the lane never jumps back to a ribbon after the drop: ${Math.min(...seen)}`);
    assert.deepEqual(moves().map((m) => [m[2].key, m[2].to]), [[key, "releasing"]]);
    const got = await laid(page);
    for (const c of got.lanes) assert.ok(!c.thin && near(c.w, after, 1) && !c.rib.shown, `${c.word} takes its share: ${c.w}`);
    assert.equal(byWord(got).releasing.cards, 1);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a lane keeps its width while its last card is carried out, then eases down to a ribbon; a first card eases it open", async () => {
  const { ctx, page, errors } = await open(1920, 1080, { skip: ["releasing"], per: 1 });
  try {
    const first = await laid(page);
    const full5 = await share(page, 5, 1);
    const key = await inBoard(page, (r) => r.querySelector('.p99-col[data-word="validating"] .p99-card').dataset.key);
    await carry(page, await cardSpot(page, key), await laneSpot(page, "new", 400));
    await until(page, (r) => r.querySelector(".p99-col.is-target")?.dataset.word === "new");
    await page.waitForTimeout(300);
    const held = byWord(await laid(page)).validating;
    assert.ok(!held.thin && near(held.w, full5, 1), `Validating keeps its width while its card is in the air: ${held.w}`);
    await watch(page, "validating");
    await page.mouse.up();
    await until(page, (r) => r.querySelector('.p99-col[data-word="validating"]').classList.contains("thin") && Math.abs(r.querySelector('.p99-col[data-word="validating"]').getBoundingClientRect().width - 40) < 0.5);
    await settled(page);
    const down = await watched(page);
    const mid = down.filter((w) => w > 42 && w < full5 - 2);
    assert.ok(mid.length >= 3, `the width passes through the middle, never in one step: ${down.map(Math.round).join(" ")}`);
    const fall = down.slice(down.findIndex((w) => w < full5 - 2));
    assert.ok(fall.every((w, i) => i === 0 || w <= fall[i - 1] + 0.01), "it only shrinks");
    const steps = fall.slice(1).map((w, i) => fall[i] - w).filter((s) => s > 0.01);
    assert.ok(steps.length >= 3 && steps[0] > steps[steps.length - 1], `it eases out, fast first and slow last: ${steps.map((s) => s.toFixed(1)).join(" ")}`);
    const got = byWord(await laid(page));
    const full4 = await share(page, 4, 2);
    assert.ok(got.validating.rib.shown && got.validating.head === "hidden" && got.releasing.thin);
    for (const w of ["new", "planned", "in-progress", "done"]) assert.ok(near(got[w].w, full4, 1), `${w} shares the freed room: ${got[w].w}`);
    assert.equal(got.new.cards, 2);

    const back = await inBoard(page, (r) => r.querySelector('.p99-col[data-word="new"] .p99-card').dataset.key);
    await inBoard(page, (r, key) => { const c = r.querySelector(`.p99-card[data-key="${key}"]`); c.focus(); }, back);
    await watch(page, "releasing");
    await page.keyboard.press("m");
    await until(page, (r) => !!r.querySelector(".plist[role=listbox]"));
    await page.keyboard.press("5");
    await until(page, (r, key) => r.querySelector(`.p99-card[data-key="${key}"]`)?.closest(".p99-col")?.dataset.word === "releasing", back);
    await until(page, (r, w) => Math.abs(r.querySelector('.p99-col[data-word="releasing"]').getBoundingClientRect().width - w) < 1, full5);
    await settled(page);
    const up = await watched(page);
    assert.ok(up.filter((w) => w > 42 && w < full5 - 2).length >= 3, `it grows through the middle: ${up.map(Math.round).join(" ")}`);
    const after = byWord(await laid(page));
    assert.ok(!after.releasing.thin && !after.releasing.rib.shown && after.releasing.head === "visible" && after.releasing.cards === 1);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a kind filter that empties a lane folds it, and clearing the filter opens it again", async () => {
  const { ctx, page, errors } = await open(1920, 1080, { query: "?pick=bugs", shown: 1 });
  try {
    const got = byWord(await laid(page));
    assert.ok(got.planned.thin && near(got.planned.w, 40) && got.planned.count.text === "0" && got.planned.rib.label === "Planned, 0 cards", "Planned holds no bug and is a ribbon");
    assert.ok(!got.new.thin && got.new.cards > 0);
    await inBoard(page, (r) => r.querySelector('.bhead .fchip[data-filter="kind"]').click());
    await until(page, (r) => !r.querySelector('.p99-col[data-word="planned"]').classList.contains("thin") && r.querySelectorAll('.p99-col[data-word="planned"] .p99-card').length === 3);
    await settled(page);
    const all = await laid(page);
    assert.ok(all.lanes.every((c) => !c.thin && c.w >= 260), "every lane is whole again");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a click on a ribbon shows that lane alone, as a click on a lane's name does", async () => {
  const { ctx, page, errors } = await open(1920, 1080, { skip: ["releasing"] });
  try {
    await inBoard(page, (r) => r.querySelector('.p99-col[data-word="releasing"] .rib').click());
    await until(page, (r) => r.querySelectorAll(".p99-col").length === 1 && !!r.querySelector(".lanes.solo"));
    await settled(page);
    const got = await laid(page);
    assert.equal(got.lanes.length, 1);
    const only = got.lanes[0];
    assert.ok(only.word === "releasing" && !only.thin && !only.rib.shown && only.head === "visible" && near(only.w, 360, 1), `the lane alone is as wide as a lane gets: ${only.w}`);
    await inBoard(page, (r) => r.querySelector(".p99-col .lname").click());
    await until(page, (r) => r.querySelectorAll(".p99-col").length === 6);
    await settled(page);
    assert.ok(byWord(await laid(page)).releasing.thin);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a medium board ribbons sit among the 300 px lanes and pull the next ones closer", async () => {
  const { ctx, page, errors } = await open(1000, 800, { skip: ["planned", "releasing"] });
  try {
    const got = await laid(page);
    const l = byWord(got);
    assert.equal(got.gap, 8);
    for (const w of ["planned", "releasing"]) assert.ok(l[w].thin && near(l[w].w, 40) && l[w].rib.shown, `${w} is a ribbon: ${l[w].w}`);
    for (const w of ["new", "in-progress", "validating", "done"]) assert.ok(near(l[w].w, 300), `${w} keeps 300 px: ${l[w].w}`);
    assert.ok(near(l.planned.x, l.new.r + 8) && near(l["in-progress"].x, l.planned.r + 8), "In progress starts right after the Planned ribbon");
    assert.ok(near(l.done.x - l.new.x, 3 * 308 + 2 * 48), "the six lanes are two ribbons shorter");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone on its side three whole columns fit and every lane in view is marked at the top", async () => {
  const { ctx, page, errors } = await open(891, 412, { skip: ["releasing"], touch: true });
  try {
    const look = () => inBoard(page, (r) => {
      const L = r.querySelector(".lanes"), box = L.getBoundingClientRect();
      const cols = [...r.querySelectorAll(".p99-col")].map((c) => ({ word: c.dataset.word, b: c.getBoundingClientRect() }));
      const seen = cols.filter((c) => Math.min(box.right, c.b.right) - Math.max(box.left, c.b.left) >= c.b.width / 4).map((c) => c.word);
      const marked = [...r.querySelectorAll('.lanetabs [data-lane][aria-pressed="true"]')].map((t) => t.dataset.lane);
      const whole = cols.filter((c) => c.b.left >= box.left - 1 && c.b.right <= box.right + 1).map((c) => c.word);
      return { seen, marked, whole, wide: cols[0].b.width };
    });
    const first = await look();
    assert.equal(first.wide, 244);
    assert.ok(first.whole.length >= 3, `whole columns: ${first.whole}`);
    assert.deepEqual(first.marked, first.seen);
    await inBoard(page, (r) => { const L = r.querySelector(".lanes"); L.scrollLeft = L.scrollWidth; });
    await until(page, (r) => r.querySelector('.lanetabs [data-lane="done"]').getAttribute("aria-pressed") === "true");
    await page.waitForTimeout(400);
    const end = await look();
    assert.deepEqual(end.marked, end.seen);
    assert.ok(end.marked.includes("done") && end.marked.includes("releasing"), `${end.marked}`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a touch screen a ribbon is 44 px wide", async () => {
  const { ctx, page, errors } = await open(1024, 1366, { skip: ["releasing"], touch: true });
  try {
    assert.equal(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), true, "the stage has a coarse pointer");
    const l = byWord(await laid(page));
    assert.ok(l.releasing.thin && near(l.releasing.w, 44) && near(l.releasing.rib.w, 44), `Releasing is 44 px wide: ${l.releasing.w}`);
    assert.ok(near((l.releasing.name.x + l.releasing.name.r) / 2, (l.releasing.x + l.releasing.r) / 2, 1));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone an empty lane keeps its page and its empty line", async () => {
  const { ctx, page, errors } = await open(390, 844, { skip: ["releasing"], touch: true });
  try {
    const got = await inBoard(page, (r) => {
      const L = r.querySelector(".lanes");
      const c = r.querySelector('.p99-col[data-word="releasing"]');
      return { thin: c.classList.contains("thin"), w: c.getBoundingClientRect().width, page: L.clientWidth, rib: getComputedStyle(c.querySelector(".rib")).display, empty: c.querySelector(".empty")?.textContent, all: [...r.querySelectorAll(".p99-col")].every((x) => Math.abs(x.getBoundingClientRect().width - L.clientWidth) < 0.5) };
    });
    assert.ok(!got.thin && near(got.w, got.page) && got.all, `every lane is one page wide: ${got.w} of ${got.page}`);
    assert.equal(got.rib, "none");
    assert.equal(got.empty, "No cards");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("six lanes with cards share the board from 260 px each, and keep 300 px and scroll where they would be narrower", async () => {
  for (const [width, fits] of [[1950, true], [1920, true], [1700, false], [1440, false]]) {
    const { ctx, page, errors } = await open(width, 1080);
    try {
      const got = await laid(page);
      const want = await share(page, 6, 0);
      assert.ok(got.lanes.every((l) => near(l.w, want, 1)), `${width}: ${got.lanes.map((l) => l.w)} of ${want}`);
      assert.equal(want === 300, !fits, `${width}: ${want}`);
      assert.equal(got.scroll > 0, !fits, `${width}: ${got.scroll}`);
      if (fits) assert.ok(want >= 260 && near(got.lanes[5].r, got.right, 1.5), "the last lane ends at the board's edge");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});
