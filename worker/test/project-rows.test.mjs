import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { still } from "./frames.mjs";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOW = new Date().toISOString();
const BOARDS = { northwind: { projects: ["Checkout", "Catalog"], tints: [null, null], actives: [NOW, NOW] }, lab: { projects: ["Checkout", "Catalog"], tints: [null, null], actives: [NOW, NOW] } };
const shown = (page) => page.evaluate(() => {
  const r = document.querySelector("p99-root.app-board").shadowRoot;
  return { at: decodeURIComponent(location.pathname + location.search), cards: [...r.querySelectorAll(".tile.p99-card")].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.dataset.id) };
});
const until = (page, at) => page.waitForFunction((at) => decodeURIComponent(location.pathname + location.search) === at, at, { timeout: 5000 });
const row = (page, id) => page.locator(`p99-root.app-board :is(.rrow,.spot)[data-project="${id}"]:visible`);

for (const [name, width] of [["wide", 1440], ["narrow", 1100]]) {
  test(`${name}: a click on each project in the left column shows that project's cards, a second click takes it off, and All projects shows every card`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width, height: 860, count: 2, boards: BOARDS });
    try {
      for (const id of ["northwind/Checkout", "northwind/Catalog", "lab/Checkout", "lab/Catalog"]) {
        await row(page, id).click();
        await until(page, "/?project=" + id);
        await still(page);
        const now = await shown(page);
        assert.equal(now.cards.length, 3, id + " " + JSON.stringify(now));
        assert.ok(now.cards.every((c) => c.startsWith(id.split("/")[0] + "/")), JSON.stringify(now));
        assert.equal(await row(page, id).getAttribute("aria-pressed"), "true");
        await row(page, id).click();
        await until(page, "/");
      }
      await row(page, "lab/Catalog").click();
      await until(page, "/?project=lab/Catalog");
      await row(page, "").click();
      await until(page, "/");
      await still(page);
      assert.equal((await shown(page)).cards.length, 12);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test("choosing All spaces keeps the chosen project, and All projects then shows every card", async () => {
  const { ctx, page } = await openSpaces(browser, { width: 1440, height: 860, count: 2, boards: BOARDS });
  try {
    await row(page, "lab/Checkout").click();
    await until(page, "/?project=lab/Checkout");
    await page.locator("p99-root.app-board .app-space-pick:visible").click();
    await page.locator('p99-root.app-board .over:not(.out) .prow[data-value=""]').click();
    await still(page);
    assert.deepEqual([(await shown(page)).at, (await shown(page)).cards.length], ["/?project=lab/Checkout", 3]);
    await row(page, "").click();
    await until(page, "/");
    await still(page);
    assert.equal((await shown(page)).cards.length, 12);
  } finally { await ctx.close(); }
});

test("dragging a project to a new place does not choose it", async () => {
  const { ctx, page } = await openSpaces(browser, { width: 1440, height: 860, count: 2, boards: BOARDS, prefs: { sort_projects: "manual" } });
  try {
    const a = await row(page, "northwind/Checkout").boundingBox();
    const b = await row(page, "northwind/Catalog").boundingBox();
    await page.mouse.move(a.x + 40, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, (a.y + b.y) / 2 + a.height / 2, { steps: 5 });
    await page.mouse.move(b.x + 40, b.y + b.height * 0.7, { steps: 5 });
    await page.mouse.up();
    await still(page);
    assert.equal((await shown(page)).at, "/");
  } finally { await ctx.close(); }
});
