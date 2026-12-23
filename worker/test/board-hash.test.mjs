import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const hashAsTheBoardOpens = () => {
  const attach = Element.prototype.attachShadow;
  const sheets = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "adoptedStyleSheets");
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    Object.defineProperty(root, "adoptedStyleSheets", {
      configurable: true,
      get() { return sheets.get.call(this); },
      set(list) {
        if (window.__arm) {
          window.__arm = false;
          window.__opening = location.pathname;
          location.hash = "#spaces";
        }
        sheets.set.call(this, list);
      },
    });
    return root;
  };
};

test("#spaces put in the address while a board is still opening shows the spaces, not that board", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 3, init: hashAsTheBoardOpens });
  try {
    await page.evaluate(() => { location.hash = "#spaces"; });
    await page.locator(".front-spaces a.front-go").waitFor();
    await page.evaluate(() => { window.__arm = true; });
    await page.locator(".front-spaces a.front-go").click();
    await page.waitForFunction(() => window.__arm === false);
    assert.equal(await page.evaluate(() => window.__opening), "/", "the hash arrived while the board was opening");
    await page.locator(".front-spaces").waitFor({ timeout: 5000 });
    assert.equal(await page.evaluate(() => location.pathname + location.hash), "/#spaces");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
