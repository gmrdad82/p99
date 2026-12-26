import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { DOOR, calm, inBoard, launch, shown, stand, until, world } from "./instant-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const seen = (page) => inBoard(page, (r) => ["validating", "done"].map((w) => {
  const l = r.querySelector(`.p99-col[data-word="${w}"]`), on = (s) => { const e = l.querySelector(s); return !!e && e.checkVisibility() && e.getBoundingClientRect().width > 0; };
  return { word: w, one: on(".mark1"), three: on(".marks") };
}));

for (const [width, height, phone, one] of [[390, 844, true, true], [852, 393, true, true], [1032, 1376, true, false], [1280, 1300, false, false], [2560, 1300, false, false]]) test(`${width}x${height}: Validating and Done show their marks the same way, ${one ? "one button" : "all of them"}`, async () => {
  const { ctx, page, errors } = await stand(browser, world(), { width, height, phone, look: "dark", reduce: true });
  try {
    await page.goto(DOOR + "/");
    await shown(page, 1);
    await calm(page);
    assert.deepEqual(await seen(page), ["validating", "done"].map((word) => ({ word, one, three: !one })));
    const lane = width > height && phone ? "validating" : "done";
    await inBoard(page, (r, w) => { const L = r.querySelector(".lanes"), l = r.querySelector(`.p99-col[data-word="${w}"]`); L.style.scrollSnapType = "none"; L.scrollLeft = l.offsetLeft - L.offsetLeft; }, lane);
    await page.waitForTimeout(400);
    if (process.env.P99_SIDE_SHOTS) await page.screenshot({ path: `${process.env.P99_SIDE_SHOTS}/marks-web-${width}x${height}.png` });
    if (one) {
      const said = [];
      for (let i = 0; i < 4; i += 1) {
        const face = () => inBoard(page, (r, w) => r.querySelector(`.p99-col[data-word="${w}"] .mark1`).dataset.f, lane);
        const was = await face();
        await inBoard(page, (r, w) => r.querySelector(`.p99-col[data-word="${w}"] .mark1`).click(), lane);
        said.push(await until("another face", async () => { const now = await face(); return now !== was && now; }));
      }
      assert.deepEqual(said, ["check", "cross", "none", "all"]);
      const left = () => inBoard(page, (r, w) => { const c = r.querySelector(`.p99-col[data-word="${w}"]`); return [Math.round(c.getBoundingClientRect().left), c.classList.contains("thin")]; }, "validating");
      const before = await left();
      await inBoard(page, (r) => r.querySelector('.p99-col[data-word="validating"] .mark1').click());
      await page.waitForTimeout(400);
      assert.deepEqual(await left(), before, "a column a mark leaves empty stays open and in its place");
      for (let i = 0; i < 3; i += 1) { await inBoard(page, (r) => r.querySelector('.p99-col[data-word="validating"] .mark1').click()); await page.waitForTimeout(300); }
      const reach = await inBoard(page, (r, w) => {
        const e = r.querySelector(`.p99-col[data-word="${w}"] .mark1`), b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        return [[0, 0], [-20, 0], [0, -20], [0, 20]].map(([dx, dy]) => { const at = r.elementFromPoint(x + dx, y + dy); return !!at && (at === e || e.contains(at)); });
      }, lane);
      assert.deepEqual(reach, [true, true, true, true], "a finger's width of reach");
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
