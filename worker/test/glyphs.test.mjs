import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, stage } from "./sheet-stage.mjs";
import { CHAIN_D, PEN_D } from "../src/web/sheet.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const inks = (page) => page.evaluate(async () => {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s?.querySelector(".p99-panel.is-open"));
  const ink = async (svg) => {
    const box = svg.getBoundingClientRect();
    const side = Math.round(box.width);
    const copy = svg.cloneNode(true);
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", side);
    copy.setAttribute("height", side);
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(copy.outerHTML.split("currentColor").join("#000"));
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
    const c = document.createElement("canvas");
    c.width = c.height = side;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, side, side);
    const px = g.getImageData(0, 0, side, side).data;
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 128) n++;
    return { side, share: n / (side * side), d: svg.querySelector("path")?.getAttribute("d"), fill: svg.querySelector("path")?.getAttribute("fill") };
  };
  return { link: await ink(r.querySelector(".p99-labels .p99-copy svg")), pen: await ink(r.querySelector(".p99-details-edit svg")) };
});

for (const [width, height] of [[390, 844], [1400, 900]]) {
  test(`${width}: the card's copy-link draws two fat chain rings and its edit button a solid pen, both inked at header size`, async () => {
    const { page, context } = await stage(browser, { width, height });
    try {
      const { link, pen } = await inks(page);
      assert.equal(link.d, CHAIN_D);
      assert.equal(pen.d, PEN_D);
      assert.equal(pen.fill, "currentColor", "the pen is filled, not outlined");
      assert.ok(link.side >= 16 && link.side <= 20, `the chain keeps its neighbours' size, ${link.side}px`);
      assert.ok(pen.side >= 14 && pen.side <= 20, `the pen keeps its size, ${pen.side}px`);
      assert.ok(link.share >= 0.2, `the chain inks ${Math.round(link.share * 100)}% of its box`);
      assert.ok(pen.share >= 0.2, `the pen inks ${Math.round(pen.share * 100)}% of its box`);
    } finally {
      await context.close();
    }
  });
}
