import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { DOOR, calm, inBoard, inSheet, launch, shown, stand, until, world } from "./instant-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const all = () => {
  const found = [];
  const walk = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches("textarea, input:not([type=checkbox], [type=radio], [type=file], [type=hidden])") && !e.matches("[inert] *") && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) found.push(e); if (e.shadowRoot) walk(e.shadowRoot); } };
  const over = document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".over:not(.out)");
  const sheet = over || document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open");
  walk(sheet || document);
  return found;
};

const ink = (page, png) => page.evaluate(async (src) => {
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
  c.drawImage(img, 0, 0);
  const d = c.getImageData(0, 0, img.width, img.height).data, k = devicePixelRatio, base = (5 * k * img.width + img.width - 1) * 4;
  let top = -1, low = -1;
  for (let row = Math.ceil(4 * k); row < img.height - 5 * k; row++) for (let col = 0; col < img.width; col++) {
    const p = (row * img.width + col) * 4;
    if (Math.abs(d[p] - d[base]) + Math.abs(d[p + 1] - d[base + 1]) + Math.abs(d[p + 2] - d[base + 2]) > 90) { if (top < 0) top = row; low = row + 1; }
  }
  return top < 0 ? null : (top + low) / 2 / k;
}, "data:image/png;base64," + png.toString("base64"));

async function middle(page, i, left) {
  const box = await page.evaluate((i) => { const e = window.__fields[i]; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, h: b.height }; }, i);
  const y = Math.floor(box.y);
  const mid = await ink(page, await page.screenshot({ clip: { x: Math.floor(box.x + left), y, width: 26, height: Math.ceil(box.h) + 1 } }));
  return { h: box.h, at: mid === null ? null : y + mid - (box.y + box.h / 2), from: mid === null ? null : y + mid - box.y };
}

async function off(page, typed, least = 1) {
  await until("the fields to measure", () => page.evaluate(([src, least]) => (0, eval)("(" + src + ")")().length >= least, [String(all), least]));
  const list = await page.evaluate(([src, typed]) => {
    window.__fields = (0, eval)("(" + src + ")")();
    for (const e of document.querySelectorAll(".field-line")) e.remove();
    const list = window.__fields.map((e, i) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, typed ? "HHHH" : "");
      if (!typed) e.placeholder = "HHHH";
      e.style.transition = "none";
      if (e.offsetHeight > 200) Object.assign(e.style, { minHeight: "0", height: "160px" });
      const s = getComputedStyle(e);
      return { i, name: e.tagName + " " + (e.name || e.getAttribute("role") || e.className), left: parseFloat(s.paddingLeft), font: s.font, tall: e.matches("textarea") && e.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) >= 2 * parseFloat(s.lineHeight), first: parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop) + parseFloat(s.lineHeight) / 2 };
    });
    for (const f of list) {
      const line = document.createElement("div");
      line.className = "field-line";
      line.textContent = "HHHH";
      line.style.cssText = "position:fixed;left:0;top:0;width:60px;padding:20px 8px;background:#fff;color:#333;z-index:2147483647;visibility:hidden";
      line.style.font = f.font;
      document.body.append(line);
      window.__fields.push(line);
    }
    return list;
  }, [String(all), typed]);
  const out = [];
  for (const f of list) {
    const show = (v) => page.evaluate(([i, v]) => { window.__fields[i].style.visibility = v; }, [f.i + list.length, v]);
    await show("visible");
    const line = await middle(page, f.i + list.length, 8);
    await show("hidden");
    const field = await middle(page, f.i, f.left + 6);
    const at = f.tall ? field.from - f.first : field.at;
    out.push({ name: f.name, high: Math.round(field.h), tall: f.tall, off: field.at === null ? null : Math.round(Math.min(Math.abs(at), Math.abs(at - line.at)) * 100) / 100 });
  }
  return out;
}

const right = (list, said, least) => {
  assert.ok(list.length >= least, `${said}: only ${list.length} fields`);
  for (const f of list) assert.ok(f.off !== null && f.off <= 1, `${said}: ${f.name}, ${f.high} px high, sits ${f.off} px off the ${f.tall ? "first line" : "middle"}`);
};

for (const phone of [false, true]) for (const [font, root] of [["default", 16], ["system", 16], ["default", 22], ["system", 13]]) {
  test(`one line sits in the middle of a field and at the top of a tall box of a card: ${phone ? "phone" : "wide"}, ${font} font, text at ${root}px`, async () => {
    const { ctx, page, errors } = await stand(browser, world(), { ...(phone ? { width: 393, height: 852 } : {}), font, root, scale: 2, reduce: true });
    try {
      const said = `${font} ${root}`;
      await page.goto(DOOR + "/northwind/TSK-1");
      await until("the card", () => inSheet(page, (r) => !!r.querySelector(".p99-panel.is-open [data-view=item] .p99-thread")));
      await until("the pencil", () => inSheet(page, (r) => { const b = r.querySelector(".p99-details-edit"); if (b) b.click(); return !!r.querySelector(".p99-body-edit textarea"); }));
      await calm(page);
      right(await off(page, false, 2), said + ", a card, empty", 2);
      await inSheet(page, (r) => r.querySelector(".p99-compose textarea").focus());
      right(await off(page, true, 2), said + ", a card, typed", 2);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  test(`one line sits in the middle of the search, a picker and a new card: ${phone ? "phone" : "wide"}, ${font} font, text at ${root}px`, async () => {
    const { ctx, page, errors } = await stand(browser, world(), { ...(phone ? { width: 393, height: 852 } : {}), font, root, scale: 2, reduce: true });
    try {
      const said = `${font} ${root}`;
      await page.goto(DOOR + "/");
      await shown(page, 3);
      if (!phone && root < 20) right(await off(page, false), said + ", the search", 1);
      if (phone) await inBoard(page, (r) => [...r.querySelectorAll("button")].find((b) => b.matches(".p99-board-new, .fab") && b.checkVisibility()).click());
      else await page.keyboard.press("n");
      await until("the picker", () => inBoard(page, (r) => !!r.querySelector(".over input")));
      await calm(page);
      right(await off(page, false), said + ", a picker", 1);
      await page.keyboard.press("Enter");
      await until("the new card", () => inSheet(page, (r) => !!r.querySelector(".p99-panel.is-open .p99-new textarea")));
      await calm(page);
      right((await off(page, false)).filter((f) => f.name.startsWith("TEXTAREA") || /title/.test(f.name)), said + ", a new card", 2);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test("a comment that grows stays at the top of its box", async () => {
  const { ctx, page } = await stand(browser, world(), { reduce: true });
  try {
    await page.goto(DOOR + "/northwind/TSK-1");
    await until("the comment box", () => inSheet(page, (r) => { const f = r.querySelector(".p99-panel.is-open .p99-compose textarea"); if (!f) return false; f.focus(); return r.activeElement === f; }));
    for (const n of [1, 3, 6]) {
      const [top, first] = await inSheet(page, (r, n) => { const f = r.querySelector(".p99-compose textarea"); f.value = Array(n).fill("One more line").join("\n"); const s = getComputedStyle(f); return [parseFloat(s.paddingTop), s.alignContent]; }, n);
      assert.ok(top <= 14, `${top} px above the first line`);
      assert.equal(first, "normal");
    }
  } finally { await ctx.close(); }
});
