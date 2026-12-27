import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launch, repo, stage } from "./sheet-stage.mjs";

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 400, height: 860, touch: true };
const LONG = readFileSync(`${repo}/core/demo/files/cart-total.png`);
const EVEN = readFileSync(`${repo}/core/demo/faces/jun.png`);
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const src = (id) => `/_p99/view/${id}/0/1893456000/${"0".repeat(32)}`;

async function lens(size, many, at, more = {}) {
  const asked = [];
  const files = Array.from({ length: many }, (_, n) => ({ id: 100 + n, name: `picture-${n + 1}.png`, type: "image/png", bytes: 48213, role: "file", comment_id: null, created_at: "2026-12-01T10:00:00Z", src: src(100 + n) }));
  const s = await stage(browser, { ...size, body: "The total.", ...more, world: {
    issue: (base) => ({ ...base, attachments: files }),
    file: (path) => {
      const id = Number(/^\/_p99\/view\/(\d+)/.exec(path)?.[1]);
      if (!id) return null;
      asked.push(id);
      return { status: 200, contentType: "image/png", body: id % 2 ? EVEN : LONG };
    },
  } });
  const tile = s.page.locator(`[data-file='${100 + at}'] .p99-tile`);
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
  await s.page.locator(".p99-lens-row img").first().waitFor({ state: "attached" });
  await s.page.waitForTimeout(350);
  const facts = () => s.page.evaluate(() => {
    const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-lens"));
    if (!r) return null;
    const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, mid: b.x + b.width / 2 }; };
    const seen = [...r.querySelectorAll(".p99-lens-row img")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => ({ name: e.alt, ...box(e) }));
    const frame = r.querySelector(".p99-lens-frame");
    return {
      name: r.querySelector(".p99-lens-name").textContent.split(" ")[0],
      seen, loaded: r.querySelectorAll(".p99-lens-row img").length,
      frame: frame && box(frame), tiles: [...r.querySelectorAll(".p99-lens-track button")].map(box),
      labels: [...r.querySelectorAll(".p99-lens-track button")].map((b) => b.getAttribute("aria-label")),
      strip: r.querySelector(".p99-lens-strip")?.getAttribute("aria-label"),
      go: [...r.querySelectorAll(".p99-lens-go")].map((b) => ({ ...box(b), label: b.getAttribute("aria-label"), ground: getComputedStyle(b).backgroundColor, edge: getComputedStyle(b).borderTopColor, opacity: Number(getComputedStyle(b).opacity) })),
    };
  });
  const rest = async (n) => {
    await s.page.waitForTimeout(450);
    const f = await facts();
    assert.equal(f.name, `picture-${n + 1}.png`);
    assert.deepEqual(f.seen.map((p) => p.name), [`picture-${n + 1}.png`]);
    assert.ok(Math.abs(f.seen[0].mid - size.width / 2) < 1.5, "it stands in the middle");
    return f;
  };
  const pull = async (dx, { y = 300, pause = 0, x = size.width / 2, look } = {}) => {
    await s.page.mouse.move(x, y);
    await s.page.mouse.down();
    for (let n = 1; n <= 10; n++) { await s.page.mouse.move(x + dx * n / 10, y); if (!pause) await s.page.waitForTimeout(6); }
    if (pause) await s.page.waitForTimeout(pause);
    if (look) await look(await facts());
    await s.page.mouse.up();
  };
  return { s, asked, facts, rest, pull, end: async () => { assert.deepEqual(s.errors.filter((e) => !e.startsWith("Failed to load resource")), []); await s.context.close(); } };
}

test("a swipe follows the pointer with the next picture beside it, and goes back under a third", async () => {
  const v = await lens(WIDE, 10, 4);
  await v.pull(-400, { pause: 150, look: (f) => {
    const [a, b] = f.seen;
    assert.deepEqual([a.name, b.name], ["picture-5.png", "picture-6.png"]);
    assert.ok(Math.abs(a.mid - (720 - 400)) < 160, `it went with the pointer: ${a.mid}`);
    assert.ok(Math.abs(b.mid - a.mid - 1458) < 2, "one width and a gap between them");
    assert.ok(f.frame.mid > f.tiles[4].mid && f.frame.mid < f.tiles[5].mid, "the frame goes with it");
  } });
  await v.rest(4);
  await v.pull(-640, { pause: 150 });
  await v.rest(5);
  await v.pull(140);
  await v.rest(4);
  await v.end();
});

test("the ends give and come back, the arrows and keys go all the way", async () => {
  const v = await lens(WIDE, 10, 0);
  await v.pull(600, { pause: 150, look: (f) => { const gone = f.seen[0].mid - 720; assert.ok(gone > 40 && gone < 400, `resistance: ${gone}`); } });
  await v.rest(0);
  await v.s.page.keyboard.press("End");
  await v.rest(9);
  await v.s.page.keyboard.press("ArrowRight");
  await v.rest(0);
  await v.s.page.locator(".p99-lens-go").nth(1).click();
  await v.rest(1);
  await v.s.page.mouse.move(720, 400);
  await v.s.page.keyboard.press("Home");
  const f = await v.rest(0);
  for (const go of f.go) {
    assert.deepEqual([go.w, go.h, go.opacity], [48, 48, 1]);
    assert.equal(go.ground, "rgba(20, 26, 38, 0.86)");
    assert.equal(go.edge, "rgba(255, 255, 255, 0.55)");
  }
  assert.deepEqual(f.go.map((g) => g.label), ["Previous file", "Next file"]);
  assert.equal(f.strip, "All files");
  assert.equal(f.labels[2], "picture-3.png, 3 / 10");
  await v.end();
});

test("sliding along the strip skims, a tap jumps, the wheel steps", async () => {
  const v = await lens(WIDE, 10, 1);
  const f = await v.facts();
  assert.deepEqual(f.tiles.slice(0, 2).map((t) => [t.w, t.h]), [[108, 72], [72, 72]], "its own shape, one height");
  assert.ok(Math.abs((f.tiles[0].x + f.tiles[9].x + f.tiles[9].w) / 2 - 720) < 1, "centred when all fit");
  const y = f.tiles[0].y + 30;
  await v.s.page.mouse.move(f.tiles[1].mid, y);
  await v.s.page.mouse.down();
  const seen = [];
  for (let n = 1; n <= 24; n++) {
    await v.s.page.mouse.move(f.tiles[1].mid + (f.tiles[7].mid - f.tiles[1].mid) * n / 24, y);
    await v.s.page.waitForTimeout(16);
    const now = (await v.facts()).name;
    if (seen.at(-1) !== now) seen.push(now);
  }
  assert.deepEqual(seen, [2, 3, 4, 5, 6, 7, 8].map((n) => `picture-${n}.png`));
  await v.s.page.mouse.up();
  await v.rest(7);
  await v.s.page.mouse.click(f.tiles[2].mid, y);
  await v.rest(2);
  await v.s.page.mouse.wheel(0, 120);
  await v.rest(3);
  await v.end();
});

test("thirty files slide under a frame in the middle and load only near, on a phone", async () => {
  const v = await lens(PHONE, 30, 12);
  const f = await v.rest(12);
  assert.ok(Math.abs(f.frame.mid - 200) < 1);
  assert.equal(f.tiles[0].h, 46);
  assert.equal(f.loaded, 5);
  await v.pull(-150, { y: f.tiles[0].y + 20, x: 300 });
  await v.s.page.waitForTimeout(450);
  const g = await v.facts();
  assert.ok(Number(/\d+/.exec(g.name)[0]) > 14, `pulled to the left the later ones come: ${g.name}`);
  assert.ok(Math.abs(g.frame.mid - 200) < 1);
  await v.pull(-60);
  await v.end();
});

test("one picture has no strip and no arrows, and a press beside it closes", async () => {
  const v = await lens(WIDE, 1, 0);
  const f = await v.facts();
  assert.deepEqual([f.tiles.length, f.go.length, f.frame], [0, 0, null]);
  await v.pull(-500, { pause: 150 });
  assert.ok(await v.facts(), "a pull is no press");
  await v.s.page.mouse.click(60, 500);
  assert.equal(await v.facts(), null);
  await v.end();
});

test("with less motion it is there at once", async () => {
  const v = await lens(WIDE, 5, 1, { motion: "reduce" });
  await v.s.page.keyboard.press("ArrowRight");
  const f = await v.facts();
  assert.deepEqual([f.name, f.seen.map((p) => p.name).join()], ["picture-3.png", "picture-3.png"]);
  await v.end();
});
