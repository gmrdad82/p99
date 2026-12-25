import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { doorModule } from "./web-text.mjs";
import { still } from "./frames.mjs";
import { launch, stage } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

const door = await doorModule();
const own = await import(pathToFileURL(fileURLToPath(new URL("../src/standalone.js", import.meta.url))).href);
const NOW = "2026-12-24T09:00:00.000Z";
const DOOR = "p99.example.com";
const OWN = "northwind.example.com";
const SCALES = [0.8, 1, 1.3, 2];

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function served(host, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, ...opts });
  const page = await ctx.newPage();
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const req = new Request(url, { method: "GET" });
    if (url.pathname.includes("/api/") || url.pathname.startsWith("/_p99/app/")) return route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
    const answer = host === DOOR ? await door.serve(req, { VERSION: "9.0.0", DOOR_HOST: DOOR }, NOW) : await own.appRequest(req, { VERSION: "9.0.0", APP_HOST: OWN }, {}, url);
    const headers = Object.fromEntries(answer.headers);
    delete headers["strict-transport-security"];
    return route.fulfill({ status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) });
  });
  return { ctx, page, open: () => page.goto(`https://${host}/`).then(() => page.waitForSelector(".app-signin")) };
}

const osText = async (ctx, page, scale) => {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setEmulatedOSTextScale", { scale });
  await page.waitForTimeout(350);
};
const ground = (page) => page.evaluate(() => {
  const s = getComputedStyle(document.documentElement);
  const card = getComputedStyle(document.querySelector(".app-signin"));
  return { scheme: s.colorScheme, card: card.backgroundColor, ink: card.color, logo: getComputedStyle(document.querySelector(".app-logo")).content.includes("p99-dark") };
});
const LIGHT = { scheme: "light", card: "rgb(255, 255, 255)", ink: "rgb(13, 32, 60)", logo: false };
const DARK = { scheme: "dark", card: "rgb(29, 45, 69)", ink: "rgb(244, 247, 255)", logo: true };

describe("device-settings", { concurrency: 4 }, () => {
for (const [name, host] of [["the shared board", DOOR], ["a space's own address", OWN]]) {
  test(`${name}: sign-in shows the device's look at start, live, after two quick changes, after a freeze and back on Match system; a look picked by hand stays`, async () => {
    const { ctx, page, open } = await served(host, { colorScheme: "dark" });
    try {
      await open();
      assert.deepEqual(await ground(page), DARK, "at start");
      await page.emulateMedia({ colorScheme: "light" });
      assert.deepEqual(await ground(page), LIGHT, "live");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.emulateMedia({ colorScheme: "light" });
      await page.emulateMedia({ colorScheme: "dark" });
      assert.deepEqual(await ground(page), DARK, "after quick changes");
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
      await cdp.send("Page.setWebLifecycleState", { state: "active" });
      assert.deepEqual(await ground(page), LIGHT, "changed while frozen");
      await cdp.send("Emulation.setEmulatedMedia", { features: [] });
      for (const [kept, device, want] of [["light", "dark", LIGHT], ["dark", "light", DARK]]) {
        await page.evaluate((v) => localStorage.setItem("p99:look", v), kept);
        await page.emulateMedia({ colorScheme: device });
        await open();
        assert.deepEqual(await ground(page), want, `${kept} by hand on a ${device} device`);
        await page.evaluate(() => { localStorage.removeItem("p99:look"); dispatchEvent(new StorageEvent("storage", { key: "p99:look" })); });
        assert.deepEqual(await ground(page), device === "dark" ? DARK : LIGHT, "back on Match system");
      }
    } finally {
      await ctx.close();
    }
  });

  test(`${name}: the font kept is on the page before its first frame, on sign-in too`, async () => {
    const { ctx, page, open } = await served(host);
    try {
      await ctx.addInitScript(() => {
        window.frames1 = [];
        const look = () => {
          const h = document.querySelector(".app-brand span");
          if (h) window.frames1.push(getComputedStyle(h).fontFamily.split(",")[0] + "/" + document.documentElement.dataset.font);
          if (window.frames1.length < 6) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      const seen = async () => { await page.waitForFunction(() => window.frames1.length > 5); return page.evaluate(() => [...new Set(window.frames1)]); };
      await open();
      assert.deepEqual(await seen(), ['"P99 Sans"/default']);
      await page.evaluate(() => localStorage.setItem("p99:font", "system"));
      await open();
      assert.deepEqual(await seen(), ["system-ui/system"]);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".app-primary")).fontFamily.split(",")[0]), "system-ui");
    } finally {
      await ctx.close();
    }
  });

  test(`${name}: sign-in follows the device's text size and stays inside a phone at 0.8, 1, 1.3 and 2`, async () => {
    const { ctx, page, open } = await served(host, { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    try {
      await open();
      let note = 0;
      for (const scale of [1, ...SCALES]) {
        await osText(ctx, page, scale);
        const got = await page.evaluate(() => {
          const u = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
          const b = document.querySelector(".app-primary").getBoundingClientRect();
          return { u, note: parseFloat(getComputedStyle(document.querySelector(".app-note")).fontSize) / u, high: b.height, out: [...document.querySelectorAll(".app-signin *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName) };
        });
        assert.ok(Math.abs(got.u - scale) < 0.08, `${scale}: the page draws at ${got.u}`);
        note ||= got.note;
        assert.ok(Math.abs(got.note - note) < 0.1, `${scale}: the note is ${got.note} units, ${note} at 1`);
        assert.ok(got.high >= 44, `${scale}: the button is ${got.high} px tall`);
        assert.deepEqual(got.out, [], `${scale}: nothing leaves the screen`);
      }
    } finally {
      await ctx.close();
    }
  });
}

const boardNow = (page) => inBoard(page, (r) => {
  const q = (s) => r.querySelector(s), size = (s) => parseFloat(getComputedStyle(q(s)).fontSize);
  return { cls: q(".p99-board").dataset.cls, title: size(".tile .t"), key: size(".tile .key"), tile: q(".tile").getBoundingClientRect().height - q(".tile .t").getBoundingClientRect().height, disc: q(".tile .av").getBoundingClientRect().width };
});

test("the board's text, rows and pictures grow and shrink with the device's text size, live, and the layout takes the room it has left", async () => {
  const { ctx, page } = await openSpaces(browser, { width: 1680, height: 1000 });
  try {
    const at = {};
    for (const scale of [1, 0.8, 1.3, 2, 1]) {
      await osText(ctx, page, scale);
      const u = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
      const got = await boardNow(page);
      if (at[scale]) assert.deepEqual(got, at[scale], "back at 1 it is the same board");
      at[scale] = got;
      if (at[1]) for (const k of ["title", "key", "disc", "tile"]) assert.ok(Math.abs(got[k] / at[1][k] - u) < 0.03, `${scale}: ${k} is ${got[k]} against ${at[1][k]} at ${u}`);
    }
    assert.deepEqual([at[1].cls, at[1].title, at[1].key], ["wide", 15, 12], "today's sizes at 1");
    assert.deepEqual([at[0.8].cls, at[2].cls], ["wide", "medium"]);
  } finally {
    await ctx.close();
  }
});

test("the browser's own font size setting moves the board and the card sheet", async () => {
  const board = await openSpaces(browser, { width: 1680, height: 1000 });
  const sheet = await stage(browser, { width: 1680, height: 1000 });
  try {
    for (const [ctx, page] of [[board.ctx, board.page], [sheet.context, sheet.page]]) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 20 } });
      await still(page);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), "20px");
    }
    assert.equal((await boardNow(board.page)).title, 18.75);
    const key = await sheet.page.evaluate(() => {
      const find = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches(".p99-labels .p99-key")) return e; const x = e.shadowRoot && find(e.shadowRoot); if (x) return x; } return null; };
      return parseFloat(getComputedStyle(find(document)).fontSize);
    });
    assert.equal(key % 1.25, 0);
    assert.ok(key >= 17.5, `the card's key is ${key} px`);
  } finally {
    await board.ctx.close();
    await sheet.context.close();
  }
});

for (const [zoom, cls] of [[1, "wide"], [1.25, "wide"], [1.5, "medium"], [2, "medium"], [3, "narrow"]]) {
  test(`zoom ${zoom}: page zoom gives the same layout as a window with that much room, at any pixel ratio`, async () => {
    const { ctx, page } = await openSpaces(browser, { width: Math.round(1680 / zoom), height: Math.round(1000 / zoom), scale: zoom });
    try {
      assert.equal((await boardNow(page)).cls, cls, `zoom ${zoom}`);
    } finally {
      await ctx.close();
    }
  });
}

test("on a phone the board and the card keep every header control apart, on screen and at least 44 tall at 0.8, 1, 1.3 and 2", async () => {
  const board = await openSpaces(browser, { width: 411, height: 891, phone: true });
  const card = await openSpaces(browser, { width: 411, height: 891, phone: true, path: "/northwind/TSK-2" });
  try {
    for (const scale of SCALES) {
      await osText(board.ctx, board.page, scale);
      const got = await inBoard(board.page, (r) => {
        const all = [...r.querySelectorAll(".ntitle button, .ntitle .ldot")].map((e) => { const b = e.getBoundingClientRect(); return { n: e.className, l: b.left, r: b.right, t: b.top, b: b.bottom }; }).filter((b) => b.r > b.l);
        const over = [];
        for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) over.push(a.n + " on " + b.n);
        const name = r.querySelector(".ntitle .pick .el:not(.small)");
        return { over, out: all.filter((b) => b.r > innerWidth + 1 || b.l < -1).map((b) => b.n), tabs: [...r.querySelectorAll(".tabs button")].map((b) => b.getBoundingClientRect().height), name: name.getBoundingClientRect().width };
      });
      assert.deepEqual([got.over, got.out], [[], []], `${scale}: the header`);
      assert.ok(got.name > 60, `${scale}: the project's name has ${got.name} px`);
      assert.ok(got.tabs.every((h) => h >= 44), `${scale}: tabs ${got.tabs}`);
      await osText(card.ctx, card.page, scale);
      const out = await card.page.evaluate(() => {
        const bad = [];
        const walk = (r) => { for (const e of r.querySelectorAll("*")) { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches(".p99-panel :is(button,.p99-key,time)") && e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1) bad.push(e.className || e.textContent); } };
        walk(document);
        return bad;
      });
      assert.deepEqual(out, [], `${scale}: the card's controls stay on the screen`);
    }
  } finally {
    await board.ctx.close();
    await card.ctx.close();
  }
});

const famOf = (page, sel) => page.evaluate((sel) => {
  const find = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches(sel)) return e; const x = e.shadowRoot && find(e.shadowRoot); if (x) return x; } return null; };
  const e = find(document);
  return e && getComputedStyle(e).fontFamily.split(",")[0];
}, sel);
const toSettings = async (page) => {
  await inBoard(page, (r) => { if (!r.querySelector(".looks-list")) [...r.querySelectorAll(".cog,.tabs button:last-child,.irail button")].filter((e) => e.checkVisibility()).sort((x, y) => y.matches(".cog") - x.matches(".cog")).filter((e, i, all) => e.matches(".cog") || i === all.length - 1)[0].click(); });
  await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".looks-list"));
};
const menuOf = (page, pick) => inBoard(page, (r, pick) => {
  const box = r.querySelector(`[data-pick="${pick}"]`), btn = box.querySelector("button"), list = box.querySelector("[role=listbox]"), b = list.getBoundingClientRect();
  return {
    title: btn.querySelector(".p99-dd-title").textContent, now: btn.querySelector(".p99-dd-lab").textContent, open: list.matches(":popover-open"), name: list.getAttribute("aria-label"),
    rows: [...list.querySelectorAll("[role=option]")].map((e) => [e.textContent.trim(), e.getAttribute("aria-selected"), getComputedStyle(e.querySelector(".p99-dd-tick")).visibility, e.querySelector(".p99-dd-icon")?.dataset.icon || "", getComputedStyle(e.querySelector(".p99-dd-lab")).fontFamily.split(",")[0]]),
    box: [b.left, b.top, b.right, b.bottom], cut: [...box.querySelectorAll(".p99-dd-title,.p99-dd-lab")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), high: btn.getBoundingClientRect().height,
  };
}, pick);
const press = (page, pick) => inBoard(page, (r, pick) => r.querySelector(`[data-pick="${pick}"] button`).click(), pick);
const choose = (page, pick, text) => inBoard(page, (r, [pick, text]) => [...r.querySelectorAll(`[data-pick="${pick}"] [role=option]`)].find((e) => e.textContent.trim() === text).click(), [pick, text]);

test("Settings, Appearance: Font style and Code font are two rows, each with a small menu, chosen apart, applied at once on the board and the card and kept for the next load", async () => {
  const { ctx, page } = await openSpaces(browser, { width: 1680, height: 1000 });
  try {
    assert.equal(await famOf(page, ".tile .t"), '"P99 Sans"');
    await toSettings(page);
    await inBoard(page, (r) => r.querySelector(".looks-list").scrollIntoView({ block: "center" }));
    let font = await menuOf(page, "font"), code = await menuOf(page, "code-font");
    assert.deepEqual([font.title, font.now, font.open, code.title, code.now, code.open], ["Font style", "Default", false, "Code font", "JetBrains Mono", false]);
    await press(page, "code-font");
    code = await menuOf(page, "code-font");
    assert.deepEqual([code.open, code.name], [true, "Code font"]);
    assert.deepEqual(code.rows, [["JetBrains Mono", "true", "visible", "", '"P99 Mono"'], ["System", "false", "hidden", "", '"P99 Sans"']], "JetBrains Mono is written in its own letters");
    await press(page, "code-font");
    await press(page, "font");
    font = await menuOf(page, "font");
    assert.deepEqual(font.rows, [["Default", "true", "visible", "p99", '"P99 Sans"'], ["System", "false", "hidden", "display", '"P99 Sans"']], "the P99 mark and a small device");
    await choose(page, "font", "System");
    await still(page);
    font = await menuOf(page, "font");
    assert.deepEqual([font.now, font.open], ["System", false]);
    assert.equal((await menuOf(page, "code-font")).now, "JetBrains Mono", "the code font stays as it was");
    assert.equal(await famOf(page, ".page .lbl"), "system-ui");
    assert.equal(await inBoard(page, (r) => r.activeElement.closest("[data-pick]")?.dataset.pick), "font", "the row keeps the focus");
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem("p99:font"), localStorage.getItem("p99:code-font"), document.documentElement.dataset.font, document.documentElement.dataset.codeFont]), ["system", null, "system", "jetbrains-mono"]);
    const mono = () => inBoard(page, (r) => {
      const k = document.createElement("kbd");
      r.querySelector(".p99-board").append(k);
      const out = getComputedStyle(k).fontFamily.split(",")[0];
      k.remove();
      return out;
    });
    assert.equal(await mono(), '"P99 Mono"');
    await press(page, "code-font");
    await choose(page, "code-font", "System");
    await still(page);
    assert.equal(await mono(), "ui-monospace");
    await press(page, "font");
    await choose(page, "font", "Default");
    await still(page);
    assert.deepEqual([await famOf(page, ".page .lbl"), await mono()], ['"P99 Sans"', "ui-monospace"], "each is chosen apart");
    await press(page, "font");
    await choose(page, "font", "System");
    await page.goto(`https://${DOOR}/northwind/TSK-2`);
    await page.waitForFunction(() => {
      const has = (r) => [...r.querySelectorAll("*")].some((e) => e.matches(".p99-panel.is-open .p99-body, .p99-panel .p99-body") || (e.shadowRoot && has(e.shadowRoot)));
      return has(document);
    }, null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".tile .t"), null, { timeout: 15000 });
    await still(page);
    for (const sel of [".tile .t", ".p99-panel .p99-key", ".p99-panel .p99-body", ".p99-panel button"]) assert.equal(await famOf(page, sel), "system-ui", sel);
    assert.equal(await mono(), "ui-monospace", "kept for the next load");
    const codeInCard = () => page.evaluate(() => {
      const find = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches(".p99-panel .p99-body")) return e; const x = e.shadowRoot && find(e.shadowRoot); if (x) return x; } return null; };
      const c = find(document).appendChild(document.createElement("code"));
      const out = getComputedStyle(c).fontFamily.split(",")[0];
      c.remove();
      return out;
    });
    assert.equal(await codeInCard(), "ui-monospace");
    assert.equal(await inBoard(page, (r) => getComputedStyle(r.querySelector(".tile .key")).fontVariantNumeric), "tabular-nums");
    await page.evaluate(() => { localStorage.removeItem("p99:font"); localStorage.removeItem("p99:code-font"); dispatchEvent(new StorageEvent("storage", { key: null })); });
    assert.deepEqual([await famOf(page, ".tile .t"), await mono()], ['"P99 Sans"', '"P99 Mono"'], "another tab's choices arrive here");
    assert.equal(await codeInCard(), '"P99 Mono"');
  } finally {
    await ctx.close();
  }
});

test("the connector's address and command follow the Code font", async () => {
  const connect = { name: "P99", address: "https://p99.example.com/mcp", shared: true, ways: [{ client: "Claude Code", via: null, note: null, steps: ["Run this."], command: "claude mcp add --transport http p99 https://p99.example.com/mcp" }] };
  const { ctx, page } = await openSpaces(browser, { width: 1680, height: 1000, door: (method, path) => (path === "/id/api/connections" ? { connect, spaces: [], connections: [] } : null), reply: (space, method, path) => (path === "/connections" ? { everyone: true, connect, connections: [] } : null) });
  try {
    await toSettings(page);
    await page.locator('[data-how="p99/Claude Code"]').click();
    await page.waitForSelector(".connhow");
    const drawn = () => inBoard(page, (r) => [...r.querySelectorAll(".connline code")].map((e) => [e.textContent, getComputedStyle(e).fontFamily.split(",")[0]]));
    const both = (font) => [[connect.address, font], [connect.ways[0].command, font]];
    assert.deepEqual(await drawn(), both('"P99 Mono"'));
    for (const [text, font] of [["System", "ui-monospace"], ["JetBrains Mono", '"P99 Mono"']]) {
      await press(page, "code-font");
      await choose(page, "code-font", text);
      await page.waitForSelector(".connhow");
      await still(page);
      assert.deepEqual(await drawn(), both(font), text);
    }
  } finally {
    await ctx.close();
  }
});

test("the JetBrains Mono the web serves holds every weight the page asks for, and code on sign-in is drawn in it from the first frame", async () => {
  for (const host of [DOOR, OWN]) {
    const { ctx, page, open } = await served(host);
    try {
      await open();
      const got = await page.evaluate(async () => {
        await document.fonts.load('700 15px "P99 Mono"', "0123456789 {}=>");
        const face = [...document.fonts].find((f) => f.family.includes("P99 Mono"));
        const wide = (t) => { const c = document.createElement("canvas").getContext("2d"); c.font = '100px "P99 Mono"'; return Math.round(c.measureText(t).width); };
        return [face.status, face.weight, wide("i"), wide("W"), wide("\u2502"), document.documentElement.dataset.codeFont];
      });
      assert.deepEqual(got, ["loaded", "400 700", 60, 60, 60, "jetbrains-mono"], host);
    } finally {
      await ctx.close();
    }
  }
});

for (const [name, o, device] of [["phone", { width: 393, height: 852, phone: true }, "handset"], ["tablet", { width: 1032, height: 1376, phone: true }, "handset"], ["computer", { width: 1680, height: 1000 }, "display"]]) {
  for (const scale of SCALES) {
    test(`both font menus open whole on the screen at text size ${scale} on a ${name}, in either font`, async () => {
      const { ctx, page } = await openSpaces(browser, o);
      try {
        await toSettings(page);
        await osText(ctx, page, scale);
        for (const [pick, text] of [["font", "System"], ["code-font", "System"], ["font", "Default"], ["code-font", "JetBrains Mono"]]) {
          await inBoard(page, (r) => r.querySelector(".looks-list").scrollIntoView({ block: "center" }));
          await press(page, pick);
          await still(page);
          const m = await menuOf(page, pick), at = `${name} at ${scale}, ${pick}`;
          assert.equal(m.open, true, at);
          assert.deepEqual(m.cut, [], `${at}: every word is whole`);
          assert.ok(m.box[0] >= 0 && m.box[1] >= 0 && m.box[2] <= o.width && m.box[3] <= o.height, `${at}: the menu is at ${m.box}`);
          if (o.phone) assert.ok(m.high >= 44, `${at}: the row is ${m.high} tall`);
          if (pick === "font") assert.deepEqual(m.rows.map((r) => r[3]), ["p99", device], at);
          await choose(page, pick, text);
          await still(page);
          assert.equal((await menuOf(page, pick)).now, text, at);
        }
      } finally {
        await ctx.close();
      }
    });
  }
}

test("with Reduce motion on, nothing on the board or the card slides, shimmers or scrolls smoothly, live; with it off nothing changes", async () => {
  const { ctx, page } = await openSpaces(browser, { width: 1680, height: 1000, path: "/northwind/TSK-2" });
  const slow = () => page.evaluate(() => {
    const out = [];
    const time = (v) => Math.max(...v.split(",").map((x) => parseFloat(x) * (x.trim().endsWith("ms") ? 1 : 1000)));
    const walk = (r) => {
      for (const e of r.querySelectorAll("*")) {
        for (const p of [null, "::before", "::after"]) {
          const s = getComputedStyle(e, p);
          if (time(s.transitionDuration) + time(s.transitionDelay) > 20 || (s.animationName !== "none" && (time(s.animationDuration) > 20 || s.animationIterationCount.includes("infinite")))) out.push((e.className.baseVal ?? e.className) + (p || ""));
        }
        if (e.shadowRoot) walk(e.shadowRoot);
      }
    };
    walk(document);
    return out;
  });
  try {
    await page.waitForTimeout(800);
    const moving = (await slow()).length;
    assert.ok(moving > 20, `the page moves as before: ${moving}`);
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.deepEqual(await slow(), []);
    const js = await page.evaluate(async () => {
      const s = await import("/_p99/sheet.js?v=draft");
      const e = document.body.appendChild(document.createElement("i"));
      const a = s.motion(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 80 }).effect.getTiming();
      return [a.duration, a.delay, s.scrolling()];
    });
    assert.deepEqual(js, [1, 0, "instant"]);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.equal((await slow()).length, moving, "and back");
    assert.equal(await page.evaluate(() => import("/_p99/sheet.js?v=draft").then((s) => s.scrolling())), "smooth");
  } finally {
    await ctx.close();
  }
});
});
