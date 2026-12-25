import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch, repo } from "./sheet-stage.mjs";

const SHOTS = join(repo, "tmp", "shots");
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const PROJECTS = ["Checkout", "Catalog", "Storefront"];
const SPACES = [["northwind", "Northwind", "https://99.example.com/_p99/"], ["analytical", "Analytical Engine", "https://98.example.com/_p99/"]].map(([handle, name, url]) => ({ handle, name, url, slug: handle }));
const ASK = "Grace wants the export as CSV; I propose adding --csv to the export and leaving the old format as it is.";
const TITLES = ["The total keeps the old price", "The checkout total keeps the old shipping price after the address changes on the last step of the order", "Export"];
const day = (n) => new Date(Date.UTC(2026, 11, n)).toISOString();

const DUE = { 2: "2026-12-10", 9: "2026-12-16", 12: "2026-12-16", 14: "2027-01-20" };

const CARDS = Array.from({ length: 14 }, (_, i) => {
  const n = i + 1;
  const lane = LANES[n <= 9 ? 3 : n % 2 ? 2 : 0];
  return {
    key: `TSK-${n}`, kind: ["bug", "feature", "task", "video", "question"][n % 5], project: PROJECTS[n % 3], mark: n === 4 ? "check" : n === 5 ? "cross" : null, status: lane.word, label: lane.label, lane: n, title: TITLES[n % 3],
    host: "shop.example.com", assignee: (n <= 9 ? ADA : [ADA, GRACE, null][n % 3])?.username ?? null, order: String(n / 1000).padEnd(6, "0"), changed_at: day(1 + ((n * 5) % 14)), created_at: day(1), done_at: null,
    due: DUE[n] ?? null, due_from: DUE[n] ? "2026-12-02" : null,
    changed_by: { name: GRACE.name, username: GRACE.username, agent: n % 4 === 0 || n === 10, via: n % 4 === 0 || n === 10 ? "claude-code" : null },
    handling: n === 10 ? { state: "waiting", on: ADA.username, at: day(8) } : null,
  };
});
const WAITS = { "TSK-10": { reason: "ask", at: day(3) }, "TSK-11": { reason: "mention", at: day(20) }, "TSK-13": { reason: "reply", at: "2026-12-01T01:00:00.000Z" } };

function answer(method, path, o, second) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/me") return { ...ADA, role: o.role || "owner", manager: !o.role, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: second ? [{ ...CARDS[0], key: "TSK-90", changed_at: day(9) }] : o.cards || CARDS, projects: PROJECTS, tints: [null, null, null], actives: [true, true, true], cursor: "c1", today: "2026-12-15", mentioned: second ? [] : Object.keys(o.waits || WAITS), asks: second || o.waits ? {} : { "TSK-10": ASK }, waits: second ? {} : o.waits || WAITS, due: second ? [] : ["TSK-12"], ...(second ? {} : { dated: o.dated || ["TSK-12", "TSK-14"] }), pins: second ? {} : o.pins || {}, seen: [] };
  if (route === "/people") return { people: [ADA, GRACE] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 1 })) };
  if (route.startsWith("/issues/") && method === "GET") return { issue: { ...CARDS[0], markable: true, body: "" }, comments: [], events: [] };
  return method === "GET" ? {} : { ok: true };
}

let browser;
before(async () => { browser = await launch(); mkdirSync(SHOTS, { recursive: true }); });
after(() => browser && browser.close());

async function open(width, height, o = {}) {
  const phone = !!o.touch;
  const spaces = o.two ? SPACES : SPACES.slice(0, 1);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: o.look || "light", hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(([look, names]) => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:look", look);
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    for (const n of names) localStorage.setItem("p99:door:" + n, "space-token-" + n);
    localStorage.setItem("p99:drag-hint", "1");
    localStorage.setItem("p99:ribbon", "off");
    localStorage.setItem("p99:notice-asked", "1");
  }, [o.look || "light", spaces.map((s) => s.handle)]);
  const page = await ctx.newPage();
  const errors = [], sent = [], lines = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { lines.push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    const space = SPACES.find((s) => req.url().startsWith(s.url));
    if (space) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (req.method() !== "GET" && !url.pathname.endsWith("/stream-ticket")) sent.push([req.method() + " " + url.pathname.replace(/^\/_p99\/api/, ""), JSON.parse(req.postData() || "null")]);
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(req.method(), url.pathname + url.search, o, space !== SPACES[0])) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  const start = async () => {
    await page.goto(DOOR + "/?pick=waiting");
    await until(page, (r, none) => r.querySelector(none ? ".whead" : ".waitgrid > .tile"), !!o.none);
    await settle(page);
  };
  await start();
  return { ctx, page, errors, sent, lines, start };
}

const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => { const r = document.querySelector("p99-root.app-board")?.shadowRoot; return !!r && !!(0, eval)(src)(r, arg); }, [String(fn), arg], { timeout: 10000 });
const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const settle = (page) => page.evaluate(() => Promise.all(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
const order = (page) => inBoard(page, (r) => [...r.querySelectorAll(".waitgrid > .tile")].map((e) => Number(e.dataset.key.slice(4))));
const click = (page, key, act) => page.locator(`.waitgrid > .tile[data-key="${key}"] [data-act="${act}"]`).click();
const sentAre = async (sent, want) => {
  for (const end = Date.now() + 5000; sent.length < want.length && Date.now() < end; ) await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(sent, want);
};
async function run(opened, fn) {
  try {
    await fn(opened);
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.ctx.close();
  }
}

const SHARED = JSON.parse(readFileSync(join(repo, "worker", "test", "waiting-order.json"), "utf8"));
const OLDEST = [2, 9, 12, 14, 13, 3, 6, 10, 1, 7, 8, 11];
const NEWEST = [2, 12, 9, 14, 11, 8, 7, 1, 10, 6, 3, 13];
const GAP = 8;
const boxes = (page) => inBoard(page, (r) => [...r.querySelectorAll(".waitgrid > .tile")].map((e) => { const b = e.getBoundingClientRect(); return { key: e.dataset.key, x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }));

function packed(c, cols, unit = 1) {
  const lefts = [...new Set(c.map((x) => Math.round(x.x)))].sort((a, b) => a - b);
  assert.equal(lefts.length, Math.min(cols, c.length), "columns");
  const gap = GAP * unit, ends = Array(cols).fill(c[0].y);
  for (const x of c) {
    const at = ends.reduce((low, end, n) => (end < ends[low] - 0.5 ? n : low), 0);
    assert.ok(Math.abs(x.x - lefts[at]) <= 1 && Math.abs(x.y - ends[at]) < 0.6, `${x.key} goes to the shortest column: ${JSON.stringify([x.x, x.y, lefts, ends])}`);
    ends[at] = x.b + gap;
  }
}

function toward(c, from, key) {
  const cols = [...new Set(c.map((x) => Math.round(x.x)))].sort((a, b) => a - b);
  const me = c[from], at = cols.indexOf(Math.round(me.x)) + (key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0);
  const col = c.filter((x) => Math.round(x.x) === cols[at]);
  const to = /Up|Down/.test(key) ? col[col.indexOf(me) + (key === "ArrowUp" ? -1 : 1)] : col.sort((a, b) => Math.abs(a.y - me.y) - Math.abs(b.y - me.y))[0];
  return c.indexOf(to ?? me);
}

for (const [w, hgt, cols, touch, name] of [[1428, 1257, 4, false, "desktop"], [1032, 1376, 3, true, "tablet"], [852, 393, 3, true, "phone-wide"], [390, 844, 1, true, "phone"]]) {
  for (const look of ["light", "dark"]) {
    test(`${w}x${hgt} ${look}: ${cols} column${cols > 1 ? "s" : ""} of the board's own cards, each as tall as what it holds, laid to the shortest column, nothing over another`, async () => {
      await run(await open(w, hgt, { touch, look, two: true, pins: { "TSK-7": day(2) } }), async ({ page }) => {
        const got = await inBoard(page, (r) => {
          const b = (e) => { const x = e.getBoundingClientRect(); return { x: x.left, y: x.top, r: x.right, b: x.bottom, w: x.width, h: x.height }; };
          const page = r.querySelector(".page");
          const tiles = [...r.querySelectorAll(".waitgrid > .tile")];
          return {
            grid: b(r.querySelector(".waitgrid")), page: b(page), across: page.scrollWidth - page.clientWidth,
            cards: tiles.map((e) => ({ ...b(e), key: e.dataset.key, say: !!e.querySelector(".say"), stripe: getComputedStyle(e).borderLeftWidth, strip: b(e.querySelector(".wact")), foot: b(e.querySelector(".f")), title: b(e.querySelector(".t")), line: parseFloat(getComputedStyle(e.querySelector(".t")).lineHeight), text: e.querySelector(".t").textContent, faces: [...e.querySelectorAll(".f .av")].map(b), seats: [...e.querySelectorAll(".mseat")].map((s) => ({ ...b(s), name: s.getAttribute("aria-label"), tag: s.tagName })), why: b(e.querySelector(".wsay")) })),
          };
        });
        await page.screenshot({ path: join(SHOTS, `waiting-${name}-${look}.png`) });
        const c = got.cards;
        assert.equal(c.length, 13);
        packed(c, cols);
        assert.ok(new Set(c.map((x) => Math.round(x.h))).size > 1, "a one-line title takes one line");
        for (const x of c.filter((x) => x.text === "Export")) assert.ok(Math.abs(x.title.h - x.line) < 1, "no blank line is kept");
        assert.equal(new Set(c.map((x) => x.w.toFixed(1))).size, 1, "one width");
        c.forEach((x, i) => {
          for (const y of c.slice(i + 1)) assert.ok(x.r <= y.x || y.r <= x.x || x.b <= y.y || y.b <= x.y, `${x.key} and ${y.key} overlap`);
          assert.equal(x.stripe, "4px");
          assert.ok(!x.say, "no status strip lies over the avatars");
          assert.ok(x.faces.length && x.faces.every((f) => f.b <= x.strip.y), "the strip is clear of the avatars");
          assert.ok(x.b - x.strip.b < 3 && x.strip.b <= x.b && x.strip.x >= x.x && x.strip.r <= x.r, "the strip is inside the card");
          assert.ok(x.seats.every((s) => s.name && s.tag === "BUTTON" && s.r <= x.r && s.x >= x.why.r));
          if (touch) assert.ok(x.seats.every((s) => s.w >= 44 && s.h >= 44), "44 px to touch");
        });
        assert.ok(got.grid.r - Math.max(...c.map((x) => x.r)) < 1, "the columns fill the grid");
        assert.ok(got.page.r - got.grid.r < 32 && got.grid.x - got.page.x < 32, "the grid fills the view");
        assert.ok(got.across <= 0, "nothing to scroll sideways");
        assert.equal(c[0].key, "TSK-7", "the pinned card stays first");
      });
    });
  }
}

test("a waiting card is the board's own tile: the same box, stripe, outline, chip and title", async () => {
  await run(await open(1428, 1257, { two: true }), async ({ page }) => {
    const look = (r, sel) => {
      const e = r.querySelector(sel + ' .tile[data-key="TSK-2"]');
      const of = (x, names) => names.map((n) => getComputedStyle(x)[n]).join("|");
      return [of(e, ["borderLeftColor", "borderLeftWidth", "borderTopColor", "borderRadius", "backgroundColor", "paddingTop", "paddingLeft"]), of(e.querySelector(".chip-p"), ["color", "backgroundColor", "fontSize"]), of(e.querySelector(".t"), ["fontSize", "fontWeight", "minHeight", "webkitLineClamp"]), e.querySelector(".f").innerHTML.replace(/p99m\w+/g, "ball"), e.querySelector(".h").innerHTML];
    };
    const here = await inBoard(page, look, ".waitgrid");
    await inBoard(page, (r) => r.querySelector(".rail [data-project='']").click());
    await until(page, (r) => r.querySelector(".lanes .tile"));
    await settle(page);
    assert.deepEqual(here, await inBoard(page, look, ".lanes"));
  });
});

test("the dated cards come first, soonest first; the rest oldest first by when each began to wait; Newest first turns it round and is remembered apart from the comments", async () => {
  await run(await open(1428, 1257), async ({ page, start }) => {
    assert.deepEqual(await order(page), OLDEST);
    const pressed = () => inBoard(page, (r) => r.querySelector(".worder [aria-pressed=true]").textContent);
    assert.equal(await pressed(), "Oldest first");
    await page.locator('.worder [data-v="new"]').click();
    await until(page, (r) => r.querySelectorAll(".waitgrid > .tile")[1].dataset.key === "TSK-12");
    assert.deepEqual(await order(page), NEWEST);
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem("p99:waiting-order"), localStorage.getItem("p99:order")]), ["new", null]);
    await start();
    assert.equal(await pressed(), "Newest first");
    assert.deepEqual(await order(page), NEWEST);
  });
});

test("the order is the one of the app and the command", async () => {
  const cards = SHARED.cards.map((c) => { const l = LANES[c.due || c.waits_at ? 0 : 3]; return { ...CARDS[0], ...c, status: l.word, label: l.label }; });
  const kept = (field) => Object.fromEntries(SHARED.cards.filter((c) => c[field]).map((c) => [c.key, c[field]]));
  const waits = Object.fromEntries(Object.entries(kept("waits_at")).map(([key, at]) => [key, { reason: "mention", at }]));
  await run(await open(1428, 1257, { cards, waits, dated: Object.keys(kept("due")), pins: kept("pinned_at") }), async ({ page }) => {
    const keys = () => inBoard(page, (r) => [...r.querySelectorAll(".waitgrid > .tile")].map((e) => e.dataset.key));
    assert.deepEqual(await keys(), SHARED.oldest);
    await page.locator('.worder [data-v="new"]').click();
    await until(page, (r, last) => [...r.querySelectorAll(".waitgrid > .tile")].pop().dataset.key === last, SHARED.newest.at(-1));
    assert.deepEqual(await keys(), SHARED.newest);
  });
});

test("each reason is said in a line; a card in Validating offers the marks and Drop until it carries a mark, the rest Seen", async () => {
  await run(await open(1428, 1257), async ({ page }) => {
    const got = await inBoard(page, (r) => Object.fromEntries([...r.querySelectorAll(".waitgrid > .tile")].map((e) => [e.dataset.key, [e.querySelector(".wsay").textContent, [...e.querySelectorAll(".wbtns button")].map((b) => b.dataset.act).join(" ")]])));
    assert.deepEqual(got["TSK-1"], ["Validating", "check cross drop"]);
    assert.ok(!got["TSK-4"] && !got["TSK-5"], "a marked card has its answer");
    assert.deepEqual(got["TSK-10"], [ASK, "seen"]);
    assert.deepEqual(got["TSK-11"], ["mentioned you", "seen"]);
    assert.deepEqual(got["TSK-12"], ["due tomorrow", "seen"]);
    assert.deepEqual([got["TSK-14"][0].slice(0, 4), got["TSK-14"][1]], ["due ", "seen"], "a day weeks away waits too");
    assert.deepEqual(got["TSK-9"], ["Validating", "check cross drop"], "a dated card in Validating still asks for its check");
    assert.equal(await inBoard(page, (r) => r.querySelector(".whead .note").textContent), "12 cards wait on you");
    assert.equal(await inBoard(page, (r) => r.querySelector(".rail [data-go=waiting] .pill").textContent), "12");
    assert.deepEqual(got["TSK-13"], ["replied to you", "seen"]);
  });
});

test("one press on the check marks the card without opening it and takes it off; Undo clears the mark and brings it back", async () => {
  await run(await open(1428, 1257), async ({ page, sent }) => {
    await click(page, "TSK-3", "check");
    await sentAre(sent, [["PATCH /issues/TSK-3", { mark: "check" }]]);
    await until(page, (r) => r.querySelector(".toast.undo") && !r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
    assert.equal(await inBoard(page, (r) => r.querySelector(".toast.undo span").textContent), "Worked · TSK-3");
    await inBoard(page, (r) => r.querySelector(".toast.undo button").click());
    await until(page, (r) => r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
    await sentAre(sent, [["PATCH /issues/TSK-3", { mark: "check" }], ["PATCH /issues/TSK-3", { mark: null }]]);
    assert.ok(!/TSK-3/.test(page.url()), "the card stayed shut");
  });
});

test("the cross asks why in place, then marks the card with that comment", async () => {
  await run(await open(390, 844, { touch: true }), async ({ page, sent }) => {
    await click(page, "TSK-3", "cross");
    await page.locator('.dialog input[name="why"]').fill("The total is still wrong");
    await page.locator('.dialog button[type="submit"]').click();
    await sentAre(sent, [["PATCH /issues/TSK-3", { mark: "cross", note: "The total is still wrong" }]]);
    await until(page, (r) => r.querySelector(".toast.undo") && !r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
  });
});

test("Drop opens the board's own drop box, then moves the card to Done with a cross and the reason", async () => {
  await run(await open(1428, 1257), async ({ page, sent }) => {
    await click(page, "TSK-3", "drop");
    assert.equal(await inBoard(page, (r) => r.querySelector(".dialog h3 span:last-child").textContent), "Drop TSK-3?");
    assert.deepEqual(sent, []);
    await page.locator('.dialog input[name="why"]').fill("Not needed any more");
    await page.locator('.dialog button[type="submit"]').click();
    await until(page, (r) => !r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
    await sentAre(sent.map(([route, body]) => [route, { ...body, client_uid: "" }]), [["POST /cards/TSK-3/status", { status: "done", mark: "cross", note: "Not needed any more", client_uid: "" }]]);
  });
});

test("the card's menu holds Seen for a Validating card and Drop for a mention", async () => {
  await run(await open(1428, 1257), async ({ page, sent }) => {
    const menu = async (key) => {
      await inBoard(page, (r, k) => r.querySelector(`.waitgrid > .tile[data-key="${k}"] .more`).click(), key);
      return inBoard(page, (r) => [...r.querySelectorAll(".over:not(.out) [role=option]")].map((x) => x.textContent.trim()));
    };
    assert.ok((await menu("TSK-11")).includes("Drop…"));
    await page.keyboard.press("Escape");
    assert.ok((await menu("TSK-3")).includes("Seen"));
    await inBoard(page, (r) => [...r.querySelectorAll(".over:not(.out) [role=option]")].find((x) => x.textContent.trim() === "Seen").click());
    await until(page, (r) => !r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
    await sentAre(sent, [["POST /cards/TSK-3/dismiss", {}]]);
  });
});

test("Seen takes the card off for you alone, the rest move up, the keyboard goes on to the next card, and Undo brings it back", async () => {
  await run(await open(1428, 1257), async ({ page, sent }) => {
    await page.locator('.waitgrid > .tile[data-key="TSK-13"] [data-act="seen"]').focus();
    await page.keyboard.press("Enter");
    await until(page, (r) => !r.querySelector('.waitgrid > .tile[data-key="TSK-13"]'));
    await sentAre(sent, [["POST /cards/TSK-13/dismiss", {}]]);
    assert.equal(await inBoard(page, (r) => r.activeElement.dataset.key), "TSK-3");
    await settle(page);
    assert.equal(await inBoard(page, (r) => r.querySelectorAll(".p99-leaving").length), 0);
    await until(page, (r) => r.querySelector(".toast.undo"));
    await inBoard(page, (r) => r.querySelector(".toast.undo button").click());
    await until(page, (r) => r.querySelector('.waitgrid > .tile[data-key="TSK-13"]'));
    await sentAre(sent, [["POST /cards/TSK-13/dismiss", {}], ["DELETE /cards/TSK-13/dismiss", null]]);
    assert.deepEqual(await order(page), OLDEST);
  });
});

test("the arrows walk a column and across to the nearest card, j and k read on, and Enter opens the card", async () => {
  await run(await open(1428, 1257), async ({ page }) => {
    const at = () => inBoard(page, (r) => Number(r.activeElement.dataset.key.slice(4)));
    const c = await boxes(page);
    await page.keyboard.press("ArrowRight");
    assert.equal(await at(), OLDEST[0]);
    let i = 0;
    for (const key of ["ArrowRight", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "ArrowLeft", "ArrowLeft", "ArrowUp", "ArrowUp"]) {
      await page.keyboard.press(key);
      i = toward(c, i, key);
      assert.equal(await at(), OLDEST[i], key);
    }
    for (const [key, i] of [["Home", 0], ["j", 1], ["j", 2], ["j", 3], ["j", 4], ["k", 3], ["End", 11], ["j", 11], ["Home", 0], ["k", 0]]) {
      await page.keyboard.press(key);
      assert.equal(await at(), OLDEST[i], key);
    }
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => /TSK-2$/.test(location.pathname));
  });
});

test("the columns follow the window and a card that grows, and a card that leaves eases the rest into place", async () => {
  await run(await open(1428, 1257), async ({ page }) => {
    packed(await boxes(page), 4);
    await page.setViewportSize({ width: 1000, height: 900 });
    await until(page, (r) => getComputedStyle(r.querySelector(".waitgrid")).gridTemplateColumns.split(" ").length < 4);
    const cols = await inBoard(page, (r) => getComputedStyle(r.querySelector(".waitgrid")).gridTemplateColumns.split(" ").length);
    packed(await boxes(page), cols);
    await inBoard(page, (r) => { r.querySelector('.waitgrid > .tile[data-key="TSK-9"] .t').textContent = "A title that grows to a second line once its card is written again by someone else"; });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    packed(await boxes(page), cols);
    await page.locator('.waitgrid > .tile[data-key="TSK-12"] [data-act="seen"]').click();
    await until(page, (r) => !r.querySelector('.waitgrid > .tile[data-key="TSK-12"]'));
    assert.ok(await inBoard(page, (r) => [...r.querySelectorAll(".waitgrid > .tile")].some((e) => e.getAnimations().some((a) => a.effect.getTiming().easing !== "linear" && a.effect.getTiming().duration === 220))), "the rest move, eased");
    await settle(page);
    packed(await boxes(page), cols);
  });
});

test("a viewer gets no marks but may still take a card off", async () => {
  await run(await open(1428, 1257, { role: "viewer" }), async ({ page, sent }) => {
    assert.deepEqual(await inBoard(page, (r) => [...new Set([...r.querySelectorAll(".wbtns button")].map((b) => b.dataset.act))]), ["seen"]);
    await click(page, "TSK-1", "seen");
    await sentAre(sent, [["POST /cards/TSK-1/dismiss", {}]]);
  });
});

test("a card that leaves Validating elsewhere leaves the grid live", async () => {
  await run(await open(1428, 1257), async ({ page, lines }) => {
    await until(page, (r) => r.querySelector('.p99-live[data-state="on"], .p99-live[data-state="live"]'));
    lines.at(-1).send(JSON.stringify({ type: "label", key: "TSK-3", from: "Validating", to: "Releasing" }));
    await until(page, (r) => !r.querySelector('.waitgrid > .tile[data-key="TSK-3"]'));
  });
});

test("with nothing waiting the page says so, with no order to pick", async () => {
  await run(await open(390, 844, { touch: true, none: true, cards: CARDS.slice(3, 4) }), async ({ page }) => {
    const got = await inBoard(page, (r) => ({ note: r.querySelector(".whead .note").textContent, pick: getComputedStyle(r.querySelector(".worder")).display, cards: r.querySelectorAll(".waitgrid > .tile").length }));
    assert.deepEqual(got, { note: "Nothing waits on you", pick: "none", cards: 0 });
  });
});

for (const [w, hgt, cols, touch, name] of [[1428, 1257, 4, false, "desktop"], [1032, 1376, 3, true, "tablet"], [390, 844, 1, true, "phone"]]) {
  for (const look of ["light", "dark"]) {
    test(`${w}x${hgt} ${look}: a search lists the board's own cards in the same grid as Waiting, each with its lane`, async () => {
      await run(await open(w, hgt, { touch, look, two: true }), async ({ page }) => {
        const box = (r) => { const e = r.querySelector(".waitgrid > .tile").getBoundingClientRect(); return [e.left, e.width]; };
        const waiting = await inBoard(page, box);
        if (name === "phone") {
          await inBoard(page, (r) => [...r.querySelectorAll('[data-go="search"]')].find((e) => e.checkVisibility()).click());
          await page.locator('input[name="p99-find-n"]').fill("price");
        } else await page.locator('input[name="p99-find"]').fill("price");
        await until(page, (r) => r.querySelector('.page[data-view="search"]:not([data-hunting]) .p99-card'));
        await settle(page);
        await page.screenshot({ path: join(SHOTS, `found-${name}-${look}.png`) });
        const got = await inBoard(page, (r) => ({
          across: r.querySelector(".page").scrollWidth - r.querySelector(".page").clientWidth,
          cards: [...r.querySelectorAll('.page[data-view="search"] .p99-card')].map((e) => {
            const b = e.getBoundingClientRect(), s = getComputedStyle(e);
            return { tile: e.classList.contains("tile"), x: Math.round(b.left), left: b.left, w: b.width, h: b.height.toFixed(1), stripe: s.borderLeftWidth, lane: e.querySelector(".wsay")?.textContent, faces: e.querySelectorAll(".f .av").length, space: e.dataset.space };
          }),
        }));
        assert.ok(got.cards.length >= 8 && got.cards.every((c) => c.tile), "ordinary cards");
        assert.equal(new Set(got.cards.map((c) => c.x)).size, Math.min(cols, got.cards.length));
        packed(await boxes(page), cols);
        assert.ok(got.cards.every((c) => c.stripe === "4px" && c.faces && c.space && LANES.some((l) => l.label === c.lane)));
        assert.deepEqual([got.cards[0].left, got.cards[0].w], waiting, "the first card sits where Waiting's does");
        assert.ok(got.across <= 0);
      });
    });
  }
}

test("the arrows walk the found cards and Enter opens one", async () => {
  await run(await open(1428, 1257), async ({ page }) => {
    await page.locator('input[name="p99-find"]').fill("price");
    await until(page, (r) => r.querySelector('.page[data-view="search"] .waitgrid > .tile'));
    await page.locator('input[name="p99-find"]').press("Enter");
    const at = () => inBoard(page, (r) => { const all = [...r.querySelectorAll(".waitgrid > .tile")]; return all.indexOf(r.activeElement); });
    await page.keyboard.press("ArrowDown");
    assert.equal(await at(), 0);
    const c = await boxes(page);
    await page.keyboard.press("ArrowDown");
    const down = toward(c, 0, "ArrowDown");
    assert.equal(await at(), down);
    await page.keyboard.press("ArrowRight");
    assert.equal(await at(), toward(c, down, "ArrowRight"));
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => /TSK-\d+/.test(location.pathname), null, { timeout: 5000 });
  });
});
