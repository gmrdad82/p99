import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { DOOR, calm, inBoard, launch, shown, stand, world } from "./instant-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const at = (page, to) => inBoard(page, async (r, to) => {
  const L = r.querySelector(".lanes");
  L.style.scrollSnapType = "none";
  L.scrollLeft = to === "end" ? L.scrollWidth : to;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const s = getComputedStyle(L);
  const lanes = [...L.children].map((c) => ({ x: c.offsetLeft - L.offsetLeft, w: c.offsetWidth }));
  return { over: L.scrollWidth - L.clientWidth, less: L.classList.contains("less"), more: L.classList.contains("more"), mask: s.maskImage, cut: parseFloat(L.style.getPropertyValue("--cut")), seen: Number(L.style.getPropertyValue("--seen")), lanes };
}, to);

for (const [width, height, phone, look] of [[1300, 1268, false, "dark"], [1300, 900, false, "light"], [1032, 1376, true, "dark"], [852, 393, true, "dark"]]) test(`${width}x${height} ${look}: a column cut by an edge of the board fades on that side, a whole one never does`, async () => {
  const { ctx, page, errors } = await stand(browser, world(), { width, height, phone, look, reduce: true });
  try {
    await page.goto(DOOR + "/");
    await shown(page, 3);
    await calm(page);
    const start = await at(page, 0);
    assert.ok(start.over > 60, `the board overflows by ${start.over}`);
    assert.deepEqual([start.less, start.more], [false, true]);
    const one = start.lanes[0];
    const half = await at(page, Math.min(start.over, one.x + one.w / 2));
    assert.equal(half.less, true);
    assert.ok(half.cut > 40 && half.seen < 0.3, `${half.cut} px, ${half.seen}`);
    assert.match(half.mask, /90deg/);
    if (process.env.P99_SIDE_SHOTS) await page.screenshot({ path: `${process.env.P99_SIDE_SHOTS}/web-${width}x${height}-${look}.png` });
    if (one.x + one.w - 12 <= start.over) {
      const last = await at(page, one.x + one.w - 12);
      assert.ok(last.cut <= 12.5, `only the cut column fades: ${last.cut} px`);
    }
    const end = await at(page, "end");
    assert.equal(end.more, false);
    assert.equal(end.less, true);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("390x844: one column a page has no fade on either side", async () => {
  const { ctx, page } = await stand(browser, world(), { width: 390, height: 844, phone: true, reduce: true });
  try {
    await page.goto(DOOR + "/");
    await shown(page, 1);
    const now = await at(page, 120);
    assert.equal(now.less, false);
    assert.equal(now.mask, "none");
  } finally { await ctx.close(); }
});
