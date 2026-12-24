import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

const AT = "2026-12-01T09:00:00.000Z";
const rows = () => [
  { id: "a".repeat(16), device: "Chrome on Linux", at: AT, seen_at: "2026-12-24T08:00:00.000Z", expires_at: AT, current: true },
  { id: "b".repeat(16), device: "P99 on an iPhone or iPad", at: AT, seen_at: "2026-12-20T08:00:00.000Z", expires_at: AT, current: false },
  { id: "c".repeat(16), device: null, at: AT, seen_at: null, expires_at: AT, current: false },
];

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function settings(size) {
  const st = { rows: rows(), calls: [] };
  const door = (method, path) => {
    if (path === "/id/api/signins") return { signins: st.rows };
    if (path !== "/id/api/signins/end") return null;
    st.calls.push(method);
    st.rows = st.calls.length === 1 ? st.rows.filter((s) => s.id[0] !== "b") : st.rows.filter((s) => s.current);
    return { ended: 1 };
  };
  const t = await openSpaces(browser, { ...size, door });
  const sent = [];
  t.page.on("request", (r) => { if (r.url().endsWith("/id/api/signins/end")) sent.push(JSON.parse(r.postData())); });
  await t.page.evaluate(() => { history.pushState(null, "", "/?view=me"); dispatchEvent(new PopStateEvent("popstate")); });
  await t.page.waitForFunction(() => document.querySelectorAll(".front-held-row").length === 3, null, { timeout: 15000 });
  return { ...t, sent };
}

const shown = (page) => page.evaluate(() => [...document.querySelectorAll(".front-held-row")].map((li) => [li.querySelector("b").textContent, li.querySelector("small").textContent, li.querySelector("button")?.textContent ?? li.querySelector(".front-held-here").textContent]));

for (const [name, size] of [["phone", { width: 360, height: 740, phone: true }], ["tablet", { width: 820, height: 1180, look: "dark" }], ["desktop", { width: 1440, height: 900 }]]) {
  test(`Settings lists every sign-in with its device and dates and ends one, on a ${name}`, async () => {
    const { ctx, page, errors, sent } = await settings(size);
    try {
      assert.deepEqual(await shown(page), [
        ["Chrome on Linux", "Signed in Dec 1, 2026, last used Dec 24, 2026", "This device"],
        ["P99 on an iPhone or iPad", "Signed in Dec 1, 2026, last used Dec 20, 2026", "End"],
        ["A device not used lately", "Signed in Dec 1, 2026", "End"],
      ]);
      assert.equal(await inBoard(page, (r) => [...r.querySelectorAll(".section > .lbl")].some((e) => e.textContent === "Signed in on")), true);
      const fits = await page.evaluate(() => {
        const box = document.querySelector(".front-held").getBoundingClientRect();
        const inside = [...document.querySelectorAll(".front-held *")].filter((e) => e.getClientRects().length).every((e) => { const r = e.getBoundingClientRect(); return r.left >= box.left - 1 && r.right <= box.right + 1; });
        return { inside, page: document.documentElement.scrollWidth <= innerWidth, on: box.left >= 0 && box.right <= innerWidth, tall: Math.min(...[...document.querySelectorAll(".front-held .front-end")].map((b) => b.getBoundingClientRect().height)) };
      });
      assert.deepEqual([fits.inside, fits.page, fits.on], [true, true, true]);
      assert.ok(fits.tall >= (size.phone ? 40 : 28), String(fits.tall));
      if (process.env.P99_SHOTS) await page.locator(".front-held").screenshot({ path: `${process.env.P99_SHOTS}/signins-${name}.png` });
      await page.click('.front-held-row[data-id^="b"] button');
      await page.waitForFunction(() => document.querySelectorAll(".front-held-row").length === 2);
      assert.deepEqual(sent, [{ id: "b".repeat(16) }]);
      assert.equal(await page.textContent(".front-held .front-said"), "Ended. That device has to sign in again.");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("one press ends every sign-in but this device's", async () => {
  const { ctx, page, sent } = await settings({ width: 1280, height: 900 });
  try {
    await page.click(".front-held [data-others]");
    await page.waitForFunction(() => document.querySelector(".front-held .front-said").textContent !== "");
    assert.deepEqual(sent, [{ others: true }]);
  } finally {
    await ctx.close();
  }
});
