import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, stage } from "./sheet-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

for (const [width, height] of [[1400, 900], [1100, 800], [820, 1180], [390, 844]]) {
  test(`at ${width}x${height} the space's board draws its own head and side, with no page bar over it, and names its projects`, async () => {
    const { page, context } = await stage(browser, { width, height });
    try {
      const facts = await page.evaluate(() => {
        const bar = document.querySelector(".app-bar");
        const root = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s?.querySelector(".frame"));
        const rows = [...root.querySelectorAll('.rail [data-project="Checkout"], .irail [data-project="Checkout"]')];
        return {
          bar: bar ? getComputedStyle(bar).display : "none",
          names: rows.map((r) => (r.textContent || "").trim() || r.getAttribute("title") || ""),
        };
      });
      assert.equal(facts.bar, "none");
      for (const name of facts.names) assert.match(name, /Checkout|^CH$/);
      if (width >= 700) assert.ok(facts.names.length > 0, "the side lists the project");
    } finally {
      await context.close();
    }
  });
}
