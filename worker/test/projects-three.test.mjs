import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { still } from "./frames.mjs";
import { launch, stage } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOW = new Date().toISOString();
const YEAR = new Date().getUTCFullYear();
const MOST = "You can show at most 3 projects at the same time.";
const own = { projects: ["Checkout", "Catalog"], tints: [null, null], actives: [NOW, NOW] };
const BOARDS = { northwind: own, lab: own, docs: own };
const wide = { width: 1440, height: 900, boards: BOARDS };
const address = (page) => page.evaluate(() => decodeURIComponent(location.pathname + location.search));
const until = (page, at) => page.waitForFunction((at) => decodeURIComponent(location.pathname + location.search) === at, at, { timeout: 5000 });
const row = (page, id) => page.locator(`p99-root.app-board .rail .rrow[data-project="${id}"]`);
const seen = (page) => inBoard(page, (r) => ({
  ids: [...r.querySelectorAll(".lane .tile.p99-card")].map((e) => e.dataset.id),
  pressed: [...r.querySelectorAll(".rail .rrow[data-project][aria-pressed=true]")].map((e) => e.dataset.project),
  faces: [...new Set([...r.querySelectorAll(".rail .rrow[data-project][aria-pressed=true]")].map((e) => getComputedStyle(e).backgroundColor + getComputedStyle(e).fontWeight))].length,
  all: r.querySelector('.rail .rrow[data-project=""]').getAttribute("aria-current"),
  title: r.querySelector(".top .title .t")?.textContent ?? null,
  sums: r.querySelector(".bhead .sums").textContent,
  lanes: [...r.querySelectorAll(".lane")].reduce((n, l) => n + Number(l.querySelector(".p99-count").getAttribute("aria-label")), 0),
  rows: r.querySelectorAll(".rail .rlist .rrow[data-project]").length,
  notes: [...r.querySelectorAll(".notes .toast")].map((e) => e.textContent),
}));
const toggle = async (page, id, at) => {
  await row(page, id).click();
  await until(page, at);
  await still(page);
  return seen(page);
};

test("the sidebar adds a second and a third project from other spaces, refuses a fourth, and takes each off again", async () => {
  const { ctx, page, errors } = await openSpaces(browser, wide);
  try {
    const one = await toggle(page, "northwind/Checkout", "/?project=northwind/Checkout");
    assert.deepEqual([one.ids.length, one.lanes, one.title, one.all], [3, 3, "Checkout · Northwind", "false"]);
    const two = await toggle(page, "lab/Checkout", "/?project=northwind/Checkout&project=lab/Checkout");
    assert.deepEqual([two.ids.length, two.lanes, two.title], [6, 6, "Checkout · Northwind, Checkout · Ada Lab"]);
    assert.deepEqual([...new Set(two.ids.map((id) => id.split("/")[0]))].sort(), ["lab", "northwind"], "a same name in two spaces is two choices");
    const at = "/?project=northwind/Checkout&project=lab/Checkout&project=lab/Catalog";
    const three = await toggle(page, "lab/Catalog", at);
    assert.deepEqual([three.ids.length, three.lanes, three.faces, three.rows], [9, 9, 1, 6]);
    assert.deepEqual(three.pressed, ["northwind/Checkout", "lab/Checkout", "lab/Catalog"]);
    assert.match(three.sums, /\b9 open/);
    await row(page, "docs/Checkout").click();
    await still(page);
    const four = await seen(page);
    assert.deepEqual([four.notes, four.pressed, four.ids], [[MOST], three.pressed, three.ids]);
    assert.equal(await address(page), at);
    await toggle(page, "lab/Checkout", "/?project=northwind/Checkout&project=lab/Catalog");
    await toggle(page, "northwind/Checkout", "/?project=lab/Catalog");
    const none = await toggle(page, "lab/Catalog", "/");
    assert.deepEqual([none.ids.length, none.pressed, none.title, none.all], [18, [], null, "true"]);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("All projects clears the choice, back and forward walk through it, and a change of space drops only what is out of view", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { ...wide, path: "/?project=lab/Checkout&project=docs/Catalog" });
  try {
    await still(page);
    assert.equal((await seen(page)).ids.length, 6);
    const all = await toggle(page, "", "/");
    assert.equal(all.ids.length, 18);
    await page.goBack();
    await until(page, "/?project=lab/Checkout&project=docs/Catalog");
    await still(page);
    assert.deepEqual((await seen(page)).pressed, ["lab/Checkout", "docs/Catalog"]);
    await page.goForward();
    await until(page, "/");
    await still(page);
    assert.deepEqual((await seen(page)).pressed, []);
    await page.goBack();
    await until(page, "/?project=lab/Checkout&project=docs/Catalog");
    await still(page);
    const space = async (value, at) => {
      await page.locator("p99-root.app-board .rail .app-space-pick").click();
      await page.locator(`p99-root.app-board .over:not(.out) .prow[data-value="${value}"]`).click();
      await until(page, at);
      await still(page);
      return seen(page);
    };
    assert.deepEqual((await space("lab", "/lab?project=Checkout")).pressed, ["lab/Checkout"]);
    assert.deepEqual((await space("", "/?project=lab/Checkout")).pressed, ["lab/Checkout"]);
    assert.deepEqual((await space("docs", "/docs")).pressed, []);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("an address with a project that is gone keeps the others, and one with four shows the first three", async () => {
  const { ctx, page } = await openSpaces(browser, { ...wide, path: "/?project=lab/Checkout&project=lab/Gone&project=docs/Catalog" });
  try {
    await until(page, "/?project=lab/Checkout&project=docs/Catalog");
    await still(page);
    assert.deepEqual((await seen(page)).pressed, ["lab/Checkout", "docs/Catalog"]);
    await page.goto(new URL("/?project=northwind/Checkout&project=northwind/Catalog&project=lab/Checkout&project=lab/Catalog", page.url()).href);
    await page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot.querySelectorAll(".rail .rrow[data-project][aria-pressed=true]").length === 3);
  } finally { await ctx.close(); }
});

test("the year's Done count adds up the chosen projects only", async () => {
  const lanes = [["new", "New"], ["done", "Done"]].map(([word, label], n) => ({ word, label, closes: n === 1 }));
  const card = (key, project, status) => ({ key, kind: "task", project, status, label: status, title: key, order: key, changed_at: NOW, done_at: status === "done" ? NOW : null });
  const board = (at) => ({ ...own, board: { lanes }, cards: [card("TSK-1", "Checkout", "new"), card("TSK-2", "Catalog", "new"), card("TSK-3", "Checkout", "done")], done: { count: 30, q: "", groups: [{ project: "Checkout", mark: null, year: YEAR, n: 10 + at }, { project: "Catalog", mark: null, year: YEAR, n: 20 }] } });
  const { ctx, page } = await openSpaces(browser, { ...wide, boards: { northwind: board(0), lab: board(1), docs: board(2) }, path: "/?project=northwind/Checkout&project=lab/Checkout" });
  try {
    await still(page);
    const done = () => inBoard(page, (r) => {
      const s = r.querySelector('.lane[data-word="done"] .spans select');
      if (s.value !== "year") { s.value = "year"; s.dispatchEvent(new Event("change", { bubbles: true })); }
      return r.querySelector('.lane[data-word="done"] .p99-count').getAttribute("aria-label");
    });
    await done();
    await still(page);
    assert.equal(await done(), "21");
  } finally { await ctx.close(); }
});

test("the p key's picker stays open while projects are toggled, ticks each, says no to a fourth, and closes on Escape", async () => {
  const { ctx, page, errors } = await openSpaces(browser, wide);
  try {
    await page.keyboard.press("p");
    const prow = (id) => page.locator(`p99-root.app-board .over:not(.out) .prow[data-value="${id}"]`);
    const ticks = () => inBoard(page, (r) => [...r.querySelectorAll(".over:not(.out) .prow[aria-selected=true]")].map((e) => [e.dataset.value, !!e.querySelector(".tick")]));
    assert.deepEqual(await ticks(), [["", true]]);
    for (const id of ["northwind/Checkout", "lab/Checkout", "docs/Catalog"]) await prow(id).click();
    assert.deepEqual(await ticks(), [["northwind/Checkout", true], ["lab/Checkout", true], ["docs/Catalog", true]]);
    await prow("docs/Checkout").click();
    await page.waitForFunction((said) => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".notes .toast")].some((e) => e.textContent === said), MOST);
    assert.equal((await ticks()).length, 3);
    await prow("lab/Checkout").click();
    assert.deepEqual(await ticks(), [["northwind/Checkout", true], ["docs/Catalog", true]]);
    await page.keyboard.press("Escape");
    await until(page, "/?project=northwind/Checkout&project=docs/Catalog");
    await still(page);
    assert.equal((await seen(page)).ids.length, 6);
    await page.keyboard.press("p");
    await prow("").click();
    await until(page, "/");
    await still(page);
    assert.equal(await inBoard(page, (r) => r.querySelectorAll(".over:not(.out)").length), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("a new card on the shared board starts on the first chosen project", async () => {
  const { ctx, page } = await openSpaces(browser, { ...wide, path: "/?project=lab/Catalog&project=docs/Checkout" });
  try {
    await still(page);
    await page.locator("p99-root.app-board .top .p99-board-new").click();
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".over .prow[data-cursor]")?.dataset.value === "lab/Catalog");
  } finally { await ctx.close(); }
});

const NAMES = ["Watcher", "P99", "Apocalypse", "Bufinda"];
const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const world = (path) => ({
  path,
  ready: ".tile.p99-card",
  board: (d) => ({ ...d, cards: NAMES.flatMap((project, n) => [1, 2].map((k) => ({ ...d.cards[0], key: `TSK-${n * 2 + k}`, project, title: `${project} ${k}` }))), projects: NAMES, tints: [0, 1, 2, 3], actives: NAMES.map(() => NOW) }),
  file: (at) => (at === "/_p99/api/space" ? json({ space: { slug: "shop", name: "Example Shop" }, projects: NAMES.map((name, tint) => ({ name, tint, open: 2, active: NOW })) }) : at === "/_p99/api/projects" ? json({ projects: NAMES.map((name) => ({ name })) }) : null),
});
const boardOf = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)([...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s?.querySelector(".frame")), arg), [String(fn), arg]);
const facts = (page) => boardOf(page, (r) => ({ titles: [...r.querySelectorAll(".lane .tile.p99-card .p99-card-title")].map((e) => e.textContent.split(" ")[0]), title: r.querySelector(".top .title .t").textContent, pills: [...r.querySelectorAll(".rail .rlist .rrow[data-project] .pill")].map((e) => e.textContent) }));
const settled = async (page) => { await page.waitForTimeout(150); await still(page); };

test("one space's own board shows the chosen projects without a request, names them in the title, keeps the choice and reads an old one", async () => {
  const { page, context, errors } = await stage(browser, { width: 1440, height: 900, world: world("/?project=Watcher") });
  try {
    let asked = 0;
    page.on("request", (q) => { if (new URL(q.url()).pathname === "/_p99/api/board") asked++; });
    const click = (id) => boardOf(page, (r, id) => r.querySelector(`.rail .rrow[data-project="${id}"]`).click(), id);
    assert.deepEqual((await facts(page)).titles, ["Watcher", "Watcher"]);
    for (const id of ["P99", "Apocalypse"]) { await click(id); await settled(page); }
    const three = await facts(page);
    assert.deepEqual([three.title, three.titles.length, three.pills], ["Watcher, P99, Apocalypse", 6, ["2", "2", "2", "2"]]);
    assert.equal(await address(page), "/?project=Watcher&project=P99&project=Apocalypse");
    assert.equal(asked, 0, "a choice filters what the page has");
    await click("Bufinda");
    await settled(page);
    assert.deepEqual(await boardOf(page, (r) => [...r.querySelectorAll(".notes .toast")].map((e) => e.textContent)), [MOST]);
    await page.goBack();
    await settled(page);
    assert.equal((await facts(page)).title, "Watcher, P99");
    const again = async (kept) => {
      await page.evaluate((v) => { if (v) localStorage.setItem("p99:page-project", v); }, kept);
      await page.goto(new URL("/", page.url()).href);
      await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector(".tile.p99-card")));
      await settled(page);
      return (await facts(page)).title;
    };
    assert.equal(await again(null), "Watcher, P99", "the choice is kept");
    assert.equal(await again("Apocalypse"), "Apocalypse", "a choice an older page saved is read");
    assert.deepEqual(errors.filter((e) => !e.includes("404")), []);
  } finally { await context.close(); }
});

test("one space's new card is preset to the first chosen project and can be changed", async () => {
  for (const [path, want] of [["/?project=P99", "P99"], ["/?project=Bufinda&project=P99", "Bufinda"]]) {
    const { page, context } = await stage(browser, { width: 1440, height: 900, world: world(path) });
    try {
      await boardOf(page, (r) => r.querySelector(".top .p99-board-new").click());
      await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector(".p99-new select[name=project]")?.options.length));
      const got = await page.evaluate(() => { const s = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot?.querySelector(".p99-new select[name=project]")).find(Boolean); return [s.value, s.options.length, s.disabled]; });
      assert.deepEqual(got, [want, 4, false]);
    } finally { await context.close(); }
  }
});

test("one space's archived project stays off the board and out of the count until it is chosen", async () => {
  const at = world("/");
  const { page, context } = await stage(browser, { width: 1440, height: 900, world: { ...at, board: (d) => ({ ...at.board(d), archived: ["Bufinda"] }) } });
  try {
    const all = () => boardOf(page, (r) => [r.querySelectorAll(".lane .tile.p99-card").length, r.querySelector('.rail .rrow[data-project=""] .pill').textContent]);
    assert.deepEqual(await all(), [6, "6"]);
    await boardOf(page, (r) => r.querySelector('.rail [data-fold="archived"]').click());
    await settled(page);
    await boardOf(page, (r) => r.querySelector('.rail .rrow[data-project="Bufinda"]').click());
    await settled(page);
    assert.deepEqual((await facts(page)).titles, ["Bufinda", "Bufinda"]);
  } finally { await context.close(); }
});
