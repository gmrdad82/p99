import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { SPACES, openSpaces, inBoard } from "./spaces-stage.mjs";
import { RAIL_FOLD_D, RAIL_OPEN_D } from "../src/web/sheet.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOW = new Date().toISOString();
const OLD = "2026-01-05T09:00:00.000Z";
const BOARDS = {
  northwind: { projects: ["Checkout", "Catalog", "Old shop"], tints: [null, null, null], actives: [NOW, NOW, OLD], archived: ["Old shop"] },
  lab: { projects: ["Checkout", "Catalog", "Quiet lab"], tints: [null, null, null], actives: [NOW, NOW, OLD] },
  docs: { projects: ["Checkout", "Catalog"], tints: [null, null], actives: [NOW, NOW] },
};
const PREFS = { sort_projects: "activity" };

const state = (page) => inBoard(page, (r) => {
  const box = (e) => { if (!e) return null; const x = e.getBoundingClientRect(); return { x: x.left, r: x.right, y: x.top, b: x.bottom, w: x.width, cy: (x.top + x.bottom) / 2 }; };
  const el = r.querySelector(".p99-board");
  const shown = (e) => !!e && getComputedStyle(e).visibility === "visible" && e.getBoundingClientRect().width > 0;
  return {
    fold: el.hasAttribute("data-fold"),
    stored: localStorage.getItem("p99:rail"),
    rail: box(r.querySelector(".rail")), railShown: shown(r.querySelector(".rail")), railInert: r.querySelector(".rail").inert,
    irail: box(r.querySelector(".irail")), irailShown: shown(r.querySelector(".irail")), irailInert: r.querySelector(".irail").inert,
    main: box(r.querySelector(".main")),
    foldBtn: box(r.querySelector(".rail .fold-rail")), brand: box(r.querySelector(".rail .rhead .brand")), space: box(r.querySelector(".rail > .space")),
    foldD: r.querySelector(".rail .fold-rail path")?.getAttribute("d"), openD: r.querySelector(".irail .unfold-rail path")?.getAttribute("d"),
    unfold: box(r.querySelector(".irail .unfold-rail")),
    ease: getComputedStyle(r.querySelector(".rail")).transitionTimingFunction,
  };
});

const strip = (page) => inBoard(page, (r) => [...r.querySelectorAll(".irail button, .irail .sgroup")].map((e) => {
  const x = e.getBoundingClientRect();
  return { cls: e.className, go: e.dataset.go || "", project: e.dataset.project, space: e.dataset.space || "", group: e.dataset.group || "", fold: e.dataset.fold || "", title: e.getAttribute("data-tip") || e.getAttribute("title") || "", label: e.getAttribute("aria-label") || "", badge: e.querySelector(".badge")?.textContent || "", x: x.left, r: x.right };
}));

const press = (page, sel) => inBoard(page, (r, sel) => r.querySelector(sel).click(), sel);
const settle = async (page) => {
  await page.waitForTimeout(40);
  await inBoard(page, (r) => new Promise((done) => {
    let last = null, still = 0;
    const step = () => {
      const x = r.querySelector(".main").getBoundingClientRect().left;
      still = x === last ? still + 1 : 0;
      last = x;
      if (still >= 3 && r.getAnimations().every((a) => a.playState !== "running")) return done();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
};

test("1400: the rail folds to the icon strip from its header, eased, and opens again from the strip", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, boards: BOARDS, prefs: PREFS });
  try {
    let s = await state(page);
    assert.equal(s.fold, false);
    assert.ok(s.railShown && !s.irailShown, "open: the rail shows and the strip is away");
    assert.equal(s.rail.w, 234);
    assert.equal(s.irail.w, 0);
    assert.equal(s.irailInert, true, "the hidden strip takes no focus");
    assert.equal(s.main.x, 234);
    assert.equal(s.foldD, RAIL_FOLD_D, "the fold control draws the app's glyph");
    assert.ok(Math.abs(s.foldBtn.cy - s.brand.cy) <= 0.5, `the fold control is centred on the P99 icon: ${s.foldBtn.cy} ${s.brand.cy}`);
    assert.ok(s.brand.r <= s.foldBtn.x, "the icon and its name end before the fold control");
    assert.ok(s.space.y >= s.brand.b, "the space switcher sits under the P99 icon");
    assert.equal(s.rail.r - s.foldBtn.r, 15, "the fold control keeps the rail's padding and its line");

    const seen = await inBoard(page, (r) => {
      const main = r.querySelector(".main");
      const left = () => main.getBoundingClientRect().left;
      const out = [{ t: 0, x: left() }];
      r.querySelector(".rail .fold-rail").click();
      const runs = r.getAnimations().filter((a) => a.effect.getComputedTiming().endTime === 200);
      for (const a of runs) a.pause();
      for (let t = 0; t < 200; t += 16) {
        for (const a of runs) a.currentTime = t;
        out.push({ t, x: left() });
      }
      for (const a of runs) a.finish();
      out.push({ t: 200, x: left() });
      return out;
    });
    assert.ok(Math.abs(seen[1].x - 234) <= 1, `the fold starts where the rail stood: ${seen[1].x}`);
    assert.equal(seen.at(-1).x, 64, "and ends at the strip");
    const between = seen.filter((x) => x.x > 64.5 && x.x < 233.5);
    assert.ok(between.length >= 10, `the board passes through ${between.length} widths: ${JSON.stringify(seen)}`);
    for (let i = 2; i < seen.length; ++i) assert.ok(seen[i].x <= seen[i - 1].x + 0.01, "the board only widens");
    assert.ok(between.some((x) => (234 - x.x) / 170 > x.t / 200 + 0.1), `the fold eases out, ahead of a straight line: ${JSON.stringify(seen)}`);
    const mid = await state(page);
    assert.match(mid.ease, /cubic-bezier/);
    await settle(page);
    s = await state(page);
    assert.equal(s.fold, true);
    assert.equal(s.stored, "folded", "the fold is kept in this browser");
    assert.ok(!s.railShown && s.irailShown, "folded: the strip shows and the rail is away");
    assert.equal(s.railInert, true);
    assert.equal(s.irail.w, 64);
    assert.equal(s.main.x, 64, "the board takes the rail's room");
    assert.equal(s.openD, RAIL_OPEN_D);
    assert.ok(s.unfold.x >= s.irail.x && s.unfold.r <= s.irail.r);

    await press(page, ".irail .unfold-rail");
    await settle(page);
    s = await state(page);
    assert.equal(s.fold, false);
    assert.equal(s.stored, null);
    assert.equal(s.main.x, 234);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("1400: the fold is remembered across a reload and shows at once", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, boards: BOARDS, prefs: PREFS });
  try {
    await press(page, ".rail .fold-rail");
    await settle(page);
    await page.reload();
    await page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelectorAll(".p99-board.is-open .tile").length >= 3, null, { timeout: 30000 });
    const s = await state(page);
    assert.equal(s.fold, true);
    assert.equal(s.irail.w, 64);
    assert.equal(s.main.x, 64);
    assert.equal(await inBoard(page, (r) => r.querySelector(".p99-board").hasAttribute("data-fold-ease")), false, "nothing is played at start");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("1400: [ folds and opens; the strip offers every rail entry with its name and the waiting count, in All spaces", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, boards: BOARDS, prefs: PREFS });
  try {
    const rail = await inBoard(page, (r) => ({
      projects: [...r.querySelectorAll(".rail .rlist [data-project]")].map((e) => e.dataset.space + "/" + e.dataset.project),
      folds: [...r.querySelectorAll(".rail [data-fold]")].map((e) => e.dataset.fold),
      groups: [...r.querySelectorAll(".rail .rgroup")].map((e) => e.dataset.group),
      waiting: r.querySelector(".rail [data-go=waiting] .pill").textContent,
      add: !!r.querySelector(".rail .add-project"),
    }));
    assert.deepEqual(rail.groups, SPACES.map((s) => s.handle), "the board opens in All spaces");
    await page.keyboard.press("[");
    await settle(page);
    assert.equal((await state(page)).fold, true, "[ folds");
    const spots = await strip(page);
    const named = (f) => spots.find(f);
    for (const p of rail.projects) {
      const at = p.indexOf("/");
      const space = p.slice(0, at), id = p.slice(at + 1), name = id.slice(id.lastIndexOf("/") + 1);
      const spot = named((x) => x.project === id && x.space === space);
      assert.ok(spot, `${p} is on the strip`);
      assert.ok(spot.title.startsWith(name), `${p} names itself: ${JSON.stringify(spot)}`);
    }
    assert.deepEqual(spots.filter((x) => x.group).map((x) => x.group), rail.groups, "each space heads its projects on the strip");
    for (const g of spots.filter((x) => x.group)) assert.equal(g.title, SPACES.find((s) => s.handle === g.group).name);
    for (const f of rail.folds) assert.ok(named((x) => x.fold === f && x.title.length > 0), `${f} is on the strip`);
    const waiting = named((x) => x.go === "waiting");
    assert.ok(waiting && waiting.title.length > 0);
    assert.equal(waiting.badge || "0", rail.waiting, "the strip shows the waiting count");
    assert.ok(named((x) => x.go === "me" && x.title.length > 0));
    await page.mouse.move(...(await inBoard(page, (r) => { const b = r.querySelector(".irail [data-go=waiting]").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })));
    await page.waitForFunction((want) => { const t = document.querySelector("p99-tip")?.shadowRoot?.querySelector(".tip[data-on]"); return t && t.textContent.includes(want); }, waiting.title, { timeout: 5000 });
    await page.mouse.move(1300, 850);
    assert.equal(!!named((x) => x.go === "new-project"), rail.add);
    assert.ok(named((x) => x.cls.includes("space-spot") && x.title.length > 0), "the space switcher is on the strip");
    for (const x of spots) assert.ok(x.x >= 0 && x.r <= 64.5, `${x.cls} ${x.project || x.go || x.fold} sits inside the strip`);
    await page.keyboard.press("[");
    await settle(page);
    assert.equal((await state(page)).fold, false, "[ opens");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [width, height, phone, cls] of [[1000, 800, false, "medium"], [393, 852, true, "narrow"]]) {
  test(`${width}: ${cls} keeps what it had, with no fold control, and [ does nothing`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width, height, phone, boards: BOARDS, prefs: PREFS });
    try {
      assert.equal(await inBoard(page, (r) => r.querySelector(".p99-board").dataset.cls), cls);
      assert.equal(await inBoard(page, (r) => !!r.querySelector(".fold-rail, .unfold-rail")), false);
      const before = await state(page);
      await page.keyboard.press("[");
      await settle(page);
      const s = await state(page);
      assert.equal(s.stored, null);
      assert.equal(s.main.x, before.main.x);
      assert.equal(s.main.x, cls === "medium" ? 64 : 0);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("the keys sheet and the shared keys name the fold", async () => {
  const look = (await import("../src/web/look.json", { with: { type: "json" } })).default;
  assert.deepEqual(look.keys.rail, ["[", "fold or open the side panel", "["]);
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, boards: BOARDS, prefs: PREFS });
  try {
    await page.keyboard.press("?");
    await page.waitForFunction(() => document.body.innerText.includes("fold or open the side panel") || [...document.querySelectorAll("*")].some((e) => e.shadowRoot && e.shadowRoot.textContent.includes("fold or open the side panel")));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
