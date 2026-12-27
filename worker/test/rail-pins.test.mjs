import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { openSpaces, inBoard } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOW = new Date().toISOString();
const NAMES = ["Atlas", "Beacon", "Cedar", "Delta", "Ember", "Falcon", "Garnet", "Harbor", "Iris", "Juno", "Kestrel", "Lumen", "Meadow", "Nimbus", "Orchid", "Pebble", "Quill", "Raven", "Sierra", "Tundra"];
const many = (names) => ({ projects: names, tints: names.map(() => null), actives: names.map(() => NOW) });
const BOARDS = { northwind: many(NAMES), lab: many(["Checkout", "Catalog"]), docs: many(["Checkout", "Catalog"]) };
const PREFS = { sort_projects: "manual" };

const boxes = (page, rail) => inBoard(page, (r, rail) => {
  const at = (sel) => { const e = r.querySelector(rail + " " + sel); if (!e) return null; const b = e.getBoundingClientRect(); return { y: b.top, b: b.bottom }; };
  const list = r.querySelector(rail + " .rscroll");
  const pane = list.parentNode;
  const inside = (e) => { if (!e) return false; const b = e.getBoundingClientRect(), l = list.getBoundingClientRect(); return b.top >= l.top - 0.5 && b.bottom <= l.bottom + 0.5; };
  const shown = (sel) => inside(r.querySelector(rail + " " + sel));
  const rows = [...list.querySelectorAll("[data-project]")];
  return {
    space: at(rail === ".rail" ? ">.space" : ".space-spot"), waiting: at("[data-go=waiting]"), all: at("[data-project='']"), me: at(rail === ".rail" ? ".me-row" : "[data-go=me]"),
    fold: at(rail === ".rail" ? ".fold-rail" : ".unfold-rail"), hr: rail === ".irail" ? at("hr") : null,
    top: list.scrollTop, most: list.scrollHeight - list.clientHeight, rail: r.querySelector(rail).scrollTop,
    above: pane.hasAttribute("data-above"), below: pane.hasAttribute("data-below"),
    fadeTall: [".fade-up", ".fade-down"].map((q) => pane.querySelector(q).getBoundingClientRect().height),
    last: inside(rows[rows.length - 1]), first: inside(rows[0]), current: shown("[aria-pressed=true][data-project$='Tundra']"),
    wheel: getComputedStyle(list).overflowY,
  };
}, rail);

const quiet = (page) => page.waitForTimeout(400);

for (const rail of [".rail", ".irail"]) {
  test(`1400×560 ${rail}: only the project list scrolls; the top group and the avatar stay put`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 560, boards: BOARDS, prefs: PREFS });
    try {
      if (rail === ".irail") {
        await page.keyboard.press("[");
        await quiet(page);
      }
      const a = await boxes(page, rail);
      assert.ok(a.most > 100, `the list overflows: ${a.most}`);
      assert.equal(a.wheel, "auto");
      assert.equal(a.top, 0);
      assert.ok(a.first && !a.last, "the list opens at its top");
      assert.ok(!a.above && a.below, "only the bottom edge hints at more");
      assert.deepEqual(a.fadeTall, [28, 28], "each fade is a soft 28px edge");
      await page.waitForFunction((rail) => getComputedStyle(document.querySelector("p99-root.app-board").shadowRoot.querySelector(rail + " .fade-down")).opacity === "1", rail);
      const at = await inBoard(page, (r, rail) => { const b = r.querySelector(rail + " .rscroll").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, rail);
      await page.mouse.move(...at);
      await page.mouse.wheel(0, 4000);
      await page.waitForFunction((rail) => { const l = document.querySelector("p99-root.app-board").shadowRoot.querySelector(rail + " .rscroll"); return l.scrollTop >= l.scrollHeight - l.clientHeight - 1; }, rail);
      await quiet(page);
      const b = await boxes(page, rail);
      assert.ok(b.last, "the last project is reachable");
      assert.ok(b.above && !b.below, "at the end only the top edge hints at more");
      assert.equal(b.rail, 0, "the rail itself never scrolls");
      for (const k of ["space", "waiting", "all", "me", "fold", "hr"]) assert.deepEqual(b[k], a[k], `${k} stays where it was`);
      assert.ok(a.all.b <= (await inBoard(page, (r, rail) => r.querySelector(rail + " .rscroll").getBoundingClientRect().top, rail)) + 0.5, "the All projects button sits above the list");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("1400×560: a project picked by keyboard is scrolled into view on the rail and on the strip", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 560, boards: BOARDS, prefs: PREFS });
  try {
    assert.equal((await boxes(page, ".rail")).last, false);
    await page.keyboard.press("p");
    await page.waitForFunction(() => [...document.querySelectorAll("*")].some((e) => e.shadowRoot && e.shadowRoot.querySelector(".plist")));
    await page.keyboard.type("Tundra");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; return r.querySelector(".rail [aria-pressed=true][data-project$='Tundra']"); });
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; const l = r.querySelector(".rail .rscroll"), e = l.querySelector("[aria-pressed=true]"); const b = e.getBoundingClientRect(), x = l.getBoundingClientRect(); return b.top >= x.top && b.bottom <= x.bottom; });
    const open = await boxes(page, ".rail");
    assert.ok(open.current, "the picked project shows on the rail");
    await page.keyboard.press("Escape");
    await page.keyboard.press("[");
    await quiet(page);
    const strip = await boxes(page, ".irail");
    assert.ok(strip.current, "the picked project shows on the strip");
    await page.setViewportSize({ width: 1400, height: 620 });
    await quiet(page);
    const grown = await boxes(page, ".irail");
    assert.deepEqual(grown.space, strip.space, "a taller window leaves the top group in place");
    assert.ok(grown.current, "the picked project stays in view");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("1000×560: the medium strip pins its top group and the avatar too", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1000, height: 560, boards: BOARDS, prefs: PREFS });
  try {
    const a = await boxes(page, ".irail");
    assert.ok(a.most > 100);
    await inBoard(page, (r) => { const l = r.querySelector(".irail .rscroll"); l.scrollTop = l.scrollHeight; });
    await quiet(page);
    const b = await boxes(page, ".irail");
    assert.ok(b.last && b.above && !b.below);
    for (const k of ["space", "waiting", "all", "me", "hr"]) assert.deepEqual(b[k], a[k], `${k} stays where it was`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
