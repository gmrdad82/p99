import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { openSpaces, inBoard } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const LABELS = ["OS", "PM", "2P", "P9", "IN", "PF", "KI", "FE", "JA", "BU", "CR"];
const SPACE_SIZES = [16, 18, 24, 28, 30, 32, 36];
const MEASURE_SLACK = 0.15;

async function fold(page) {
  await inBoard(page, (r) => r.querySelector(".rail .fold-rail").click());
  await page.waitForFunction(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".irail .spot .pi")].some((e) => e.offsetWidth > 0));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

const lay = (page) => inBoard(page, async (r, [labels, sizes]) => {
  const { chipLetters } = await import("/_p99/avatar.js?v=draft");
  const board = r.querySelector(".p99-board");
  const old = r.querySelector(".chip-bench");
  if (old) old.remove();
  const bench = document.createElement("div");
  bench.className = "chip-bench";
  bench.style.cssText = "position:fixed;left:0;top:0;z-index:999;display:grid;gap:6px;padding:6px;background:var(--d-rail);transform:none";
  const rows = [];
  const lead = r.querySelector(".sbadge");
  const spot = r.querySelector(".irail .spot .pi").closest(".spot");
  const fixes = { pgroup: 16, strip: 28 };
  for (const size of sizes) {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:6px";
    for (const label of labels) {
      const chip = lead.cloneNode(false);
      chip.style.setProperty("--s", size + "px");
      if (size === fixes.pgroup) chip.style.fontSize = "8px";
      if (size === fixes.strip) chip.style.fontSize = "11px";
      chip.dataset.label = label;
      chip.dataset.kind = "space";
      chip.append(chipLetters(label));
      row.append(chip);
    }
    rows.push(row);
  }
  const prow = document.createElement("div");
  prow.className = "irail";
  prow.style.cssText = "display:flex;gap:6px;position:static;width:auto;height:auto;padding:0;border:0;background:transparent";
  for (const label of labels) {
    const b = spot.cloneNode(false);
    b.style.margin = "0";
    b.removeAttribute("aria-current");
    const pi = spot.querySelector(".pi").cloneNode(false);
    pi.append(chipLetters(label));
    pi.dataset.label = label;
    pi.dataset.kind = "project";
    b.append(pi);
    prow.append(b);
  }
  rows.push(prow);
  bench.append(...rows);
  board.append(bench);
  await document.fonts.ready;
  const c = document.createElement("canvas").getContext("2d");
  c.font = '700 1000px "P99 Sans"';
  const cap = c.measureText("H").actualBoundingBoxAscent / 1000;
  const glyphs = Object.fromEntries(labels.map((l) => { const m = c.measureText(l); return [l, { up: m.actualBoundingBoxAscent / 1000, down: m.actualBoundingBoxDescent / 1000 }]; }));
  const b0 = bench.getBoundingClientRect();
  return {
    cap, glyphs, box: { x: b0.left, y: b0.top, w: b0.width, h: b0.height },
    chips: [...bench.querySelectorAll("[data-label]")].map((e) => {
      const b = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return { label: e.dataset.label, kind: e.dataset.kind, x: b.left - b0.left, y: b.top - b0.top, w: b.width, h: b.height, font: parseFloat(s.fontSize), radius: s.borderTopLeftRadius };
    }),
  };
}, [LABELS, SPACE_SIZES]);

const measure = (page, png, laid, k) => page.evaluate(async ([src, laid, k]) => {
  const img = new Image();
  img.src = "data:image/png;base64," + src;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, img.width, img.height).data;
  const px = (x, y) => { const i = (y * img.width + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  return laid.chips.map((c) => {
    const x0 = Math.round(c.x * k), y0 = Math.round(c.y * k), side = Math.round(c.w * k);
    const a = x0 + Math.round(side * 0.16), b = x0 + Math.round(side * 0.84), top = y0 + Math.round(side * 0.14), bottom = y0 + Math.round(side * 0.86);
    const bg = px(x0 + Math.round(side / 2), y0 + Math.round(side * 0.08));
    let ink = bg, most = -1;
    for (let y = top; y < bottom; y++) for (let x = a; x < b; x++) { const p = px(x, y); const d = Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]); if (d > most) { most = d; ink = p; } }
    const v = [ink[0] - bg[0], ink[1] - bg[1], ink[2] - bg[2]];
    const n = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    const cover = (p) => Math.max(0, Math.min(1, ((p[0] - bg[0]) * v[0] + (p[1] - bg[1]) * v[1] + (p[2] - bg[2]) * v[2]) / n));
    const cols = {}, rows = {};
    for (let y = top; y < bottom; y++) for (let x = a; x < b; x++) { const q = cover(px(x, y)); if (q > (cols[x] || 0)) cols[x] = q; if (q > (rows[y] || 0)) rows[y] = q; }
    const edges = (m, lo, hi) => { let f = lo; while (f < hi && !((m[f] || 0) > 0.02)) f++; let l = hi - 1; while (l > f && !((m[l] || 0) > 0.02)) l--; return [f + 1 - m[f], l + m[l]]; };
    const [left, right] = edges(cols, a, b);
    const [up, down] = edges(rows, top, bottom);
    const em = c.font * k;
    const gl = laid.glyphs[c.label];
    const baseline = (up + gl.up * em + down - gl.down * em) / 2;
    return { label: c.label, kind: c.kind, size: c.w, dx: (left + right) / 2 - (x0 + side / 2), dy: baseline - laid.cap * em / 2 - (y0 + side / 2), tall: down - up, drawn: (gl.up + gl.down) * em };
  });
}, [png.toString("base64"), laid, k]);

for (const look of ["light", "dark"]) {
  for (const k of [1, 2, 3]) {
    test(`${look} ${k}x: a chip's letters sit in its middle, across by their ink and down by the capital height, at every size the board uses`, async () => {
      const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, look, scale: k });
      try {
        await fold(page);
        const laid = await lay(page);
        const png = await page.screenshot({ clip: { x: laid.box.x, y: laid.box.y, width: laid.box.w, height: laid.box.h } });
        const got = await measure(page, png, laid, k);
        assert.equal(got.length, LABELS.length * (SPACE_SIZES.length + 1));
        const bad = got.filter((o) => Math.abs(o.tall - o.drawn) > 1.5 || Math.abs(o.dx) > 0.5 + MEASURE_SLACK || Math.abs(o.dy) > 0.5 + MEASURE_SLACK)
          .map((o) => `${o.kind} ${o.size} ${o.label}: dx ${o.dx.toFixed(2)} dy ${o.dy.toFixed(2)} ink ${o.tall.toFixed(2)}/${o.drawn.toFixed(2)}`);
        assert.deepEqual(bad, []);
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    });
  }
}

test("a space chip is a rounded square with the one corner token and a project chip a disc, in the strip, the panel and the fan", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 5 });
  try {
    await fold(page);
    const shapes = await inBoard(page, (r) => {
      const corner = parseFloat(getComputedStyle(r.querySelector(".p99-board")).getPropertyValue("--space-corner"));
      const radius = (e) => { const raw = getComputedStyle(e).borderTopLeftRadius; return raw.endsWith("%") ? parseFloat(raw) / 100 * e.offsetWidth : parseFloat(raw); };
      const read = (sel) => [...r.querySelectorAll(sel)].filter((e) => e.offsetWidth).map((e) => ({ w: e.offsetWidth, h: e.offsetHeight, r: radius(e) }));
      return { corner, spaces: read(".sbadge"), fans: read(".sfan i"), projects: read(".spot .pi") };
    });
    assert.equal(shapes.corner, 28, "one corner token, 28 percent of the side, as in the app");
    assert.ok(shapes.spaces.length > 2 && shapes.fans.length > 2 && shapes.projects.length > 2, JSON.stringify(shapes));
    for (const s of shapes.spaces.concat(shapes.fans)) {
      assert.equal(s.w, s.h);
      assert.ok(Math.abs(s.r - s.w * 0.28) < 0.01, `space chip ${s.w}px has radius ${s.r}`);
    }
    for (const p of shapes.projects) assert.ok(p.w === p.h && Math.abs(p.r - p.w / 2) < 0.01, `project chip ${JSON.stringify(p)} is a disc`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("in the open panel a space heading's square is its projects' dot, bare, on the dots' centre line, with the name where the project names start; in the strip a space chip is a project chip's box on the same axis", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 3 });
  try {
    const box = "(" + String((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height, cx: b.left + b.width / 2, x: b.left }; }) + ")";
    const panel = await inBoard(page, (r, box) => {
      const at = (0, eval)(box);
      return [...r.querySelectorAll(".rail .rgroup")].filter((g) => g.offsetWidth).map((g) => {
        let row = g.nextElementSibling;
        while (row && !row.matches(".rrow[data-project]")) row = row.nextElementSibling;
        return { group: g.dataset.group, square: at(g.querySelector(".sbadge")), letters: g.querySelector(".sbadge").textContent, dot: at(row.querySelector(".dot")), heading: at(g.querySelector(".el")), name: at(row.querySelector(".el")) };
      });
    }, box);
    assert.ok(panel.length >= 2, JSON.stringify(panel));
    for (const p of panel) {
      assert.equal(p.letters, "", `${p.group}: the panel's space square has no initials`);
      assert.ok(Math.abs(p.square.w - p.dot.w) <= 0.5 && Math.abs(p.square.h - p.dot.h) <= 0.5, `${p.group}: square ${p.square.w}x${p.square.h}, dot ${p.dot.w}x${p.dot.h}`);
      assert.ok(Math.abs(p.square.cx - p.dot.cx) <= 0.5, `${p.group}: centres ${p.square.cx} and ${p.dot.cx}`);
      assert.ok(Math.abs(p.heading.x - p.name.x) <= 0.5, `${p.group}: heading at ${p.heading.x}, names at ${p.name.x}`);
    }
    await fold(page);
    const strip = await inBoard(page, (r, box) => {
      const at = (0, eval)(box);
      return [...r.querySelectorAll(".irail .sgroup")].filter((g) => g.offsetWidth).map((g) => {
        let row = g.nextElementSibling;
        while (row && !row.querySelector(".pi")) row = row.nextElementSibling;
        return { group: g.dataset.group, chip: at(g.querySelector(".sbadge")), letters: g.querySelector(".sbadge").textContent, project: at(row.querySelector(".pi")) };
      });
    }, box);
    assert.ok(strip.length >= 2, JSON.stringify(strip));
    for (const p of strip) {
      assert.ok(p.letters.length > 0, `${p.group}: the strip's space chip shows its initials`);
      assert.ok(Math.abs(p.chip.w - p.project.w) <= 0.5 && Math.abs(p.chip.h - p.project.h) <= 0.5, `${p.group}: chip ${p.chip.w}x${p.chip.h}, project ${p.project.w}x${p.project.h}`);
      assert.ok(Math.abs(p.chip.cx - p.project.cx) <= 0.5, `${p.group}: centres ${p.chip.cx} and ${p.project.cx}`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
