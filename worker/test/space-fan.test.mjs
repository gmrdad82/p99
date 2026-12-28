import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { SPACES, MORE_SPACES, openSpaces, inBoard } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const ALL = SPACES.concat(MORE_SPACES).map((s) => s.handle);

const fans = (page) => inBoard(page, (r) => {
  const read = (sel) => {
    const f = r.querySelector(sel);
    if (!f) return null;
    const box = f.getBoundingClientRect();
    const chips = [...f.querySelectorAll("i")];
    return {
      order: chips.slice().sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((c) => c.dataset.space),
      front: chips.map((c) => Number(getComputedStyle(c).zIndex)),
      squares: chips.every((c) => getComputedStyle(c).borderRadius === "28%"),
      letters: chips.map((c) => c.textContent),
      more: f.querySelector("b") ? f.querySelector("b").textContent : "",
      w: box.width, h: f.offsetHeight,
      fits: !f.querySelector("b") || f.querySelector("b").scrollWidth <= f.querySelector("b").clientWidth + 0.5,
    };
  };
  return {
    panel: read(".rail .space .sfan"), strip: read(".irail .space-spot .sfan"), title: read(".p99-bar-space .sfan"), sheet: read(".plist .prow .sfan"),
    lanes: r.querySelectorAll(".sbadge.all").length,
  };
});

const want = (n, most) => ({ order: ALL.slice(0, Math.min(n, most)), more: n > most ? "+" + (n - most) : "" });

for (const count of [2, 3, 5, 7]) {
  test(`${count} spaces: All spaces draws the person's chips fanned, 5 in the panel and the picker, 3 in the strip and the phone header`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count });
    try {
      let f = await fans(page);
      assert.equal(f.lanes, 0, "no glyph stands for All spaces");
      assert.deepEqual({ order: f.panel.order, more: f.panel.more }, want(count, 5));
      assert.deepEqual({ order: f.strip.order, more: f.strip.more }, want(count, 3));
      assert.equal(f.strip.h, 36);
      assert.ok(f.strip.w <= 36.5, `the strip keeps its box: ${f.strip.w}`);
      assert.equal(f.panel.h, 32);
      assert.ok(f.panel.front.every((z, i) => i === 0 || z < f.panel.front[i - 1]), "the first space is in front");
      assert.equal(f.panel.letters[0], "NO");
      assert.ok(f.panel.letters.slice(1).every((x) => x === ""), "the chips behind show their colour");
      assert.ok(f.panel.fits && f.strip.fits);
      assert.ok(f.panel.squares && f.strip.squares, "the fan's chips are rounded squares, as in the app");
      const label = await inBoard(page, (r) => { return [".n", ".small"].every((x) => { const n = r.querySelector(".rail .space " + x); const c = n.cloneNode(true); c.style.cssText = "position:absolute;visibility:hidden;width:auto;max-width:none;white-space:nowrap"; n.parentNode.append(c); const w = c.getBoundingClientRect().width; c.remove(); return w <= n.getBoundingClientRect().width + 0.5; }); });
      assert.ok(label, "All spaces and its line are not cut off beside the fan");
      await inBoard(page, (r) => r.querySelector(".rail .space").click());
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".plist .prow .sfan"));
      f = await fans(page);
      assert.deepEqual({ order: f.sheet.order, more: f.sheet.more }, want(count, 5));
      assert.equal(f.sheet.h, 24);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("phone: the header's badge is a fan of up to 3 chips with +N", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 393, height: 852, phone: true, count: 7 });
  try {
    const f = await fans(page);
    assert.deepEqual({ order: f.title.order, more: f.title.more }, want(7, 3));
    assert.equal(f.title.h, 30);
    assert.ok(f.title.w <= 30.5, `the header keeps its box: ${f.title.w}`);
    assert.ok(f.title.squares);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const firstFan = () => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    new MutationObserver(() => {
      if (window.__firstFan) return;
      const i = root.querySelector(".rail .space .sfan i");
      if (!i) return;
      const s = getComputedStyle(i);
      window.__firstFan = { ease: s.transitionTimingFunction, dur: s.transitionDuration, open: s.animationName };
    }).observe(root, { childList: true, subtree: true });
    return root;
  };
};

test("the fan opens eased from a closed stack, spreads on hover and follows a reorder at once", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 5, init: firstFan });
  try {
    const shape = await page.evaluate(() => window.__firstFan);
    assert.ok(shape, "the fan was seen the moment All spaces first drew it");
    assert.match(shape.ease, /cubic-bezier/);
    assert.equal(shape.dur, "0.2s");
    assert.equal(shape.open, "sfan-open", "the fan opens from a closed stack the first time All spaces shows");
    const at = await inBoard(page, (r) => [...r.querySelectorAll(".rail .space .sfan i")].map((i) => i.getBoundingClientRect().left));
    const b = await inBoard(page, (r) => { const x = r.querySelector(".rail .space").getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; });
    await page.mouse.move(b[0], b[1]);
    const span = at[4] - at[0];
    await page.waitForFunction((span) => {
      const x = [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".rail .space .sfan i")].map((i) => i.getBoundingClientRect().left);
      return x[4] - x[0] > span + 2;
    }, span, { timeout: 5000 });
    await page.mouse.move(700, 600);
    await inBoard(page, (r) => r.querySelector(".rail .space").click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.plist .prow[data-value="northwind"]'));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    await page.waitForTimeout(100);
    await inBoard(page, (r) => r.querySelector('.plist .prow[data-value="northwind"]').focus());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.activeElement?.dataset.value === "northwind");
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForFunction(() => {
      const r = document.querySelector("p99-root.app-board").shadowRoot;
      return [...r.querySelectorAll(".rail .space .sfan i")].map((i) => i.dataset.space).join() === "lab,northwind,docs,harbor,moss";
    }, null, { timeout: 5000 });
    const sheet = await inBoard(page, (r) => [...r.querySelectorAll(".plist .prow .sfan i")].map((i) => i.dataset.space).join());
    assert.equal(sheet, "lab,northwind,docs,harbor,moss", "the picker's fan follows too");
    const again = await inBoard(page, (r) => getComputedStyle(r.querySelector(".rail .space .sfan i")).animationName);
    assert.equal(again, "none", "a repaint while All spaces stays doesn't open it again");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const redrawnFan = () => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    window.__fans = [];
    window.__began = null;
    let last = null;
    let pressed = false;
    const follow = () => {
      const runs = [...root.querySelectorAll(".rail .space .sfan :is(i,b)")].flatMap((i) => i.getAnimations()).filter((x) => x.animationName === "sfan-open");
      if (runs.length && !pressed) {
        for (const a of runs) a.currentTime = 80;
        window.__began = performance.now() - 80;
        pressed = true;
        root.querySelector('.rail .rrow[data-project=""]').click();
      }
      if (!pressed) requestAnimationFrame(follow);
    };
    new MutationObserver(() => {
      const f = root.querySelector(".rail .space .sfan");
      if (!f || f === last) return;
      if (!last) follow();
      last = f;
      const s = getComputedStyle(f.querySelector("i"));
      window.__fans.push({ at: performance.now(), opening: f.classList.contains("opening"), name: s.animationName, delay: parseFloat(s.animationDelay) * 1000, dur: parseFloat(s.animationDuration) * 1000 });
    }).observe(root, { childList: true, subtree: true });
    return root;
  };
};

test("a rail drawn again while the fan opens leaves it opening from where it was, and one drawn after it opened doesn't open it again", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 5, init: redrawnFan });
  try {
    await page.waitForFunction(() => window.__began !== null && window.__fans.some((f, i) => i > 0 && f.delay <= -60));
    const began = await page.evaluate(() => window.__began);
    const drawn = (await page.evaluate(() => window.__fans)).map((f) => ({ ...f, age: f.at - began }));
    assert.deepEqual([drawn[0].opening, drawn[0].name, drawn[0].delay, drawn[0].dur], [true, "sfan-open", 0, 200]);
    let before = 0;
    for (const f of drawn.slice(1)) {
      if (!f.opening) {
        assert.ok(f.age >= 190, `a fan is drawn open only once it has opened: ${f.age} ms in`);
        continue;
      }
      assert.deepEqual([f.name, f.dur], ["sfan-open", 200], `the fan drawn again ${f.age} ms in is still opening`);
      assert.ok(-f.delay >= before && -f.delay <= f.age + 40, `it goes on from where it was: drawn again ${f.age} ms in after one that started ${before} ms in, it starts ${-f.delay} ms in`);
      before = -f.delay;
    }
    assert.ok(before >= 60 && before < 200, `a draw 60 ms or more into the opening went on from there: ${before}`);
    await page.waitForFunction((t) => {
      const chips = [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".rail .space .sfan i")];
      return performance.now() - t > 250 && chips.length > 0 && !chips.some((i) => i.getAnimations().some((a) => a.animationName === "sfan-open" && a.playState !== "finished"));
    }, began);
    const n = await page.evaluate(() => window.__fans.length);
    await inBoard(page, (r) => r.querySelector('.rail .rrow[data-project=""]').click());
    await page.waitForFunction((n) => window.__fans.length > n, n);
    const settled = (await page.evaluate(() => window.__fans)).at(-1);
    assert.deepEqual([settled.opening, settled.name], [false, "none"], "a fan that has opened is drawn open");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const chipShapes = (page) => inBoard(page, (r) => [...r.querySelectorAll(".sbadge, .sfan i")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => {
  const s = getComputedStyle(e);
  const b = e.getBoundingClientRect();
  return { where: (e.closest("[class]:not(.sbadge)") || e).className.split(" ")[0], square: s.borderRadius === "28%" && Math.abs(e.offsetWidth - e.offsetHeight) < 0.5, outlined: getComputedStyle(e, "::after").borderTopWidth === "1px" };
}));

for (const [label, size] of [["wide", { width: 1400, height: 900 }], ["phone", { width: 393, height: 852, phone: true }]]) {
  test(`${label}: every space chip on the board is a rounded square, in All spaces and in one space, and in the picker and Settings`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { ...size, count: 3 });
    try {
      const seen = [];
      const look = async () => { const s = await chipShapes(page); seen.push(...s); assert.deepEqual(s.filter((x) => !x.square), [], "space chips that are not rounded squares"); assert.deepEqual(s.filter((x) => !x.outlined), [], "space chips without an outline"); };
      await look();
      await inBoard(page, (r) => (r.querySelector(".rail .space") || r.querySelector(".p99-bar-space")).click());
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.plist .prow[data-value="lab"]'));
      await look();
      await inBoard(page, (r) => r.querySelector('.plist .prow[data-value="lab"]').click());
      await page.waitForTimeout(300);
      await look();
      await inBoard(page, (r) => (r.querySelector(".tabs [data-go=me]") || r.querySelector(".rail [data-go=me]") || r.querySelector("[data-go=me]")).click());
      await page.waitForTimeout(300);
      await look();
      assert.ok(seen.length >= 6, `chips seen: ${seen.length}`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("an order of spaces written by handle is followed when the shared sign-in lists a space under another slug", async () => {
  const slugs = Object.fromEntries(ALL.slice(0, 3).map((h) => [h, "s-" + h]));
  const order = [ALL[2], ALL[0], ALL[1]];
  const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, count: 3, slugs, prefs: { sort_spaces: "manual", space_order: order } });
  try {
    const f = await fans(page);
    assert.deepEqual(f.panel.order, order);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
