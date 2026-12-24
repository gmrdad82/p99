import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";
import { lookCss, lookModule } from "../src/look.js";

const web = fileURLToPath(new URL("../src/web", import.meta.url));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const SPACES = [["northwind", "Northwind"], ["contoso", "Contoso"], ["fabrikam", "Fabrikam"]];
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const PROJECTS = ["Checkout", "Catalog"];
const AT = "2026-12-01T09:00:00.000Z";
const PNG = readFileSync(join(web, "art", "p99-64.png"));

const cardsOf = (n0) => Array.from({ length: 6 }, (_, i) => {
  const n = n0 + i, lane = LANES[i % 5];
  return { key: `TSK-${n}`, kind: "task", project: PROJECTS[n % 2], mark: null, status: lane.word, label: lane.label, lane: n, title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: ADA.username, order: String(n / 1000).padEnd(6, "0"), changed_at: AT, done_at: null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null } };
});

function spaceAnswer(handle, path) {
  const route = path.replace(/^\/_p99\/api/, "");
  const i = SPACES.findIndex((s) => s[0] === handle);
  if (route === "/me") return { ...ADA, role: "owner", manager: true, version: "draft" };
  if (route === "/board") return { board: { lanes: LANES }, cards: cardsOf(i * 10 + 1), projects: PROJECTS, tints: [0, 1], actives: [AT, AT], cursor: "c1" };
  if (route === "/people") return { people: [ADA, GRACE] };
  if (route === "/stream-ticket") return { ticket: "live-ticket" };
  if (route === "/space") return { space: { slug: handle, name: SPACES[i][1] }, projects: PROJECTS.map((name) => ({ name, open: 3, closed: 1 })) };
  return {};
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function front(width, height, o = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    for (const h of ["northwind", "contoso", "fabrikam"]) localStorage.setItem("p99:door:" + h, "tok-" + h);
    localStorage.setItem("p99:ribbon", "off");
  });
  const page = await ctx.newPage();
  const errors = [];
  const sent = [];
  const st = { sockets: 0, live: o.live !== false, avatar: !!o.avatar };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => {
    st.sockets++;
    if (!st.live) return ws.close();
    ws.onMessage((m) => { if (m === "ping") ws.send("pong"); });
  });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = /^https:\/\/([a-z]+)\.example\.com$/.exec(url.origin);
    if (m && m[1] !== "p99") {
      const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(spaceAnswer(m[1], url.pathname)) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (req.method() !== "GET" && url.pathname.startsWith("/id/api/")) {
      const body = req.method() === "PUT" ? { type: req.headers()["content-type"], bytes: (req.postDataBuffer() || Buffer.alloc(0)).length } : JSON.parse(req.postData() || "null");
      sent.push([req.method(), url.pathname, body]);
      if (url.pathname === "/id/api/avatar") st.avatar = req.method() === "PUT";
      if (url.pathname === "/id/api/profile") return json({ profile: { ...ADA, ...body, avatar: st.avatar ? "a.webp" : null, chosen: true } });
      if (url.pathname === "/id/api/avatar") return json({ profile: { ...ADA, avatar: st.avatar ? "a.webp" : null, chosen: true } });
      if (url.pathname === "/id/api/prefs") return json({ prefs: { sort_spaces: "manual", sort_projects: "manual", space_order: body.space_order || [], space_colours: {} } });
      return json({ ok: true });
    }
    if (url.pathname === "/id/api/spaces") return json({ email: ADA.email, spaces: SPACES.map(([handle, name]) => ({ handle, name, slug: handle, url: `https://${handle}.example.com/_p99/` })) });
    if (url.pathname === "/id/api/profile") return json({ profile: { ...ADA, avatar: st.avatar ? "a.webp" : null, chosen: true } });
    if (url.pathname === "/id/api/prefs") return json({ prefs: { sort_spaces: "manual", sort_projects: "manual", space_order: SPACES.map((s) => s[0]), space_colours: { northwind: 0, contoso: 1, fabrikam: 2 } } });
    if (url.pathname === "/id/api/avatar") return route.fulfill({ status: 404, body: "" });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-card").length >= 5;
  }, null, { timeout: 30000 });
  return { ctx, page, errors, sent, st };
}

const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const settled = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect.getComputedTiming().iterations === Infinity));

async function settingsOpen(page) {
  await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".rail .lookbar .cog, .tabs [data-go=me]"));
  await inBoard(page, (r) => (r.querySelector(".rail .lookbar .cog") || r.querySelector(".tabs [data-go=me]")).click());
  await page.waitForSelector(".front-profile .p99-face-btn:not([disabled])");
  await settled(page);
}

test("the look switch is three icons in a radio group with names and tips, a thin separator, then a cogwheel that opens the one Settings page", async () => {
  const { ctx, page, errors } = await front(1440, 900);
  try {
    const bar = await inBoard(page, (r) => {
      const g = r.querySelector(".rail .lookbar .looks");
      const radios = [...g.querySelectorAll("button")];
      return {
        role: g.getAttribute("role"),
        names: radios.map((b) => [b.getAttribute("role"), b.getAttribute("aria-label"), b.getAttribute("data-tip"), b.textContent.trim(), !!b.querySelector("svg")]),
        checked: radios.map((b) => b.getAttribute("aria-checked")),
        tabs: radios.map((b) => b.tabIndex),
        sep: !!r.querySelector(".rail .lookbar .vsep"),
        cog: [r.querySelector(".rail .lookbar .cog").getAttribute("aria-label"), r.querySelector(".rail .lookbar .cog").textContent.trim()],
        words: [...r.querySelectorAll(".rail .seg")].length,
      };
    });
    assert.equal(bar.role, "radiogroup");
    assert.deepEqual(bar.names, [["radio", "Light", "Light", "", true], ["radio", "Dark", "Dark", "", true], ["radio", "Match system", "Match system", "", true]], "icons only, each named and with a tip");
    assert.equal(bar.checked.filter((c) => c === "true").length, 1, "one look is chosen");
    assert.equal(bar.tabs.filter((n) => n === 0).length, 1, "the group is one tab stop");
    assert.equal(bar.sep, true, "a thin separator before the cogwheel");
    assert.deepEqual(bar.cog, ["Settings", ""], "the cogwheel has a name and no word");
    assert.equal(bar.words, 0, "no worded Light / Dark / Auto switch is left");
    await inBoard(page, (r) => { window.__clicked = r.querySelector('.rail .looks [data-look="dark"]'); window.__clicked.click(); });
    await page.waitForFunction(() => document.documentElement.dataset.look === "dark" && !window.__clicked.isConnected);
    await inBoard(page, (r) => r.querySelector('.rail .looks [aria-checked="true"]').focus());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.activeElement?.dataset.look === "dark");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.documentElement.dataset.look === "auto");
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; return r.activeElement && r.activeElement.closest(".rail .looks") && r.activeElement.dataset.look === "auto"; }, null, { timeout: 3000 });
    await settingsOpen(page);
    assert.equal(await page.evaluate(() => !!document.querySelector(".front-menu, .front-over")), false, "no settings dialog over the board");
    const me = await inBoard(page, (r) => {
      const p = r.querySelector('.page[data-view="me"]');
      return {
        looks: [...p.querySelectorAll(".looks [role=radio]")].map((b) => [b.getAttribute("aria-label"), b.textContent.trim()]),
        labels: [...p.querySelectorAll(".section > .lbl")].map((e) => e.textContent),
        slots: [...p.querySelectorAll("slot")].map((e) => [e.name, e.assignedElements().map((x) => x.className).join(" ")]),
        cog: r.querySelector(".rail .lookbar .cog").getAttribute("aria-current"),
      };
    });
    assert.deepEqual(me.looks, [["Light", ""], ["Dark", ""], ["Match system", ""]], "the Settings page's Appearance is the same three icons");
    assert.deepEqual(me.labels.slice(0, 3), ["Profile", "Appearance", "Notifications"], "the profile is on top, the settings below");
    assert.ok(me.labels.indexOf("Order") > me.labels.indexOf("Spaces"), "Order follows Spaces " + JSON.stringify(me.labels));
    assert.deepEqual(me.slots, [["me-profile", "front-profile"], ["me-order", "front-order"], ["me-more", "front-held"]], "the profile, the sort rows and the sign-ins live on the Settings page");
    assert.equal(me.cog, "true", "the cogwheel marks the Settings page as where you are");
    await inBoard(page, (r) => r.querySelector(".me-row").click());
    assert.equal(await inBoard(page, (r) => !!r.querySelector('.page[data-view="me"]')), true, "the avatar opens the same page");
    await inBoard(page, (r) => r.querySelector('.rrow[data-go="waiting"]').click());
    await page.keyboard.press(",");
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.page[data-view="me"]'));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const SWITCHES = String(() => {
  const parse = (s) => {
    let m = /rgba?\(([^)]+)\)/.exec(s);
    if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1]; }
    m = /color\(srgb ([^)]+)\)/.exec(s);
    if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    return [0, 0, 0, 0];
  };
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])).concat(1);
  const up = (e) => e.assignedSlot || e.parentElement || e.getRootNode().host || null;
  const behind = (e) => {
    const stack = [];
    for (let x = e; x; x = up(x)) { const c = parse(getComputedStyle(x).backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] >= 1) break; }
    return stack.reduceRight((c, top) => over(top, c), [1, 1, 1, 1]);
  };
  const lum = (c) => c.slice(0, 3).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const root = document.querySelector("p99-root.app-board").shadowRoot;
  const page = root.querySelector('.page[data-view="me"]');
  const segs = [...page.querySelectorAll(".looks"), ...[...page.querySelectorAll("slot")].flatMap((s) => s.assignedElements()).flatMap((e) => [...e.querySelectorAll(".app-seg")])];
  return segs.flatMap((seg) => {
    const track = behind(seg);
    const thumb = seg.matches("[data-pill]") ? getComputedStyle(seg, "::before") : null;
    return [...seg.querySelectorAll("button")].map((b) => {
      const chosen = b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-checked") === "true";
      const own = getComputedStyle(b);
      const face = chosen && thumb ? thumb : own;
      const bg = over(parse(face.backgroundColor), track);
      return { name: seg.className.split(" ")[0] + " " + (b.textContent.trim() || b.getAttribute("aria-label")), chosen, text: Math.round(ratio(over(parse(own.color), bg), bg) * 100) / 100, side: Math.round(ratio(bg, track) * 100) / 100 };
    });
  });
});

test("the profile-and-settings page is called Settings, as in the app, and its switches read in light and dark: text at 4.5:1 or more, the chosen side filled at 3:1 or more against the track", async () => {
  const { ctx, page, errors } = await front(1440, 900);
  try {
    await settingsOpen(page);
    const names = await inBoard(page, (r) => ({
      title: r.querySelector(".top .title .t").textContent,
      avatar: r.querySelector(".me-row .small").textContent,
      cog: r.querySelector(".rail .lookbar .cog").getAttribute("aria-label"),
      keys: [...r.querySelectorAll("*")].some((e) => e.textContent === "Me"),
    }));
    assert.deepEqual(names, { title: "Settings", avatar: "Settings", cog: "Settings", keys: false });
    for (const look of ["light", "dark"]) {
      await page.evaluate((v) => { document.documentElement.dataset.look = v; }, look);
      await settled(page);
      const got = await page.evaluate((src) => (0, eval)(src)(), SWITCHES);
      assert.ok(got.length >= 7 && got.some((s) => s.name.startsWith("app-seg")) && got.some((s) => s.name.startsWith("looks")), `${look}: the Appearance and Order switches are measured ${JSON.stringify(got)}`);
      for (const s of got) assert.ok(s.text >= 4.5, `${look}: ${s.name} text ${s.text}:1`);
      for (const s of got.filter((x) => x.chosen)) assert.ok(s.side >= 3, `${look}: ${s.name} chosen side ${s.side}:1 against its track`);
      assert.equal(got.filter((x) => x.chosen).length, got.filter((x) => x.name.startsWith("app-seg")).length / 2 + 1, `${look}: one side chosen in each switch`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
  const phone = await front(390, 844);
  try {
    await settingsOpen(phone.page);
    assert.deepEqual(await inBoard(phone.page, (r) => [r.querySelector(".ntitle h1").textContent, r.querySelector(".tabs [data-go=me]").textContent.trim()]), ["Settings", "Settings"]);
  } finally {
    await phone.ctx.close();
  }
});

test("the profile is one box: the avatar is the control, its menu chooses or removes a picture, and Save shows only when the name or username changed", async () => {
  const { ctx, page, errors, sent } = await front(1440, 900);
  try {
    await settingsOpen(page);
    const shape = await page.evaluate(() => {
      const box = document.querySelector(".front-profile");
      const b = (e) => e.getBoundingClientRect();
      const face = box.querySelector(".p99-face-btn"), name = box.querySelector("input[name=name]");
      return {
        words: [...box.querySelectorAll("button:not(.p99-face-btn)")].map((x) => x.textContent.trim()).filter(Boolean),
        face: [face.getAttribute("aria-haspopup"), face.getAttribute("aria-label")],
        left: b(face).right <= b(name).left,
        mail: box.querySelector(".front-mail").textContent,
        save: box.querySelector(".front-save").hidden,
      };
    });
    assert.deepEqual(shape.words.filter((w) => !/^(Choose|Remove)/.test(w)), ["Save"], "no Choose or Remove buttons in a row; only the hidden Save");
    assert.deepEqual(shape.face, ["menu", "Change your picture"]);
    assert.equal(shape.left, true, "the avatar sits left of the fields");
    assert.equal(shape.mail, "ada@example.com");
    assert.equal(shape.save, true, "Save is hidden while nothing changed");
    await page.focus(".front-profile .p99-face-btn");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".p99-face-menu:not([hidden])");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".p99-face-menu [role=menuitem]")].map((b) => b.textContent)), ["Choose a picture…"], "no Remove picture while there is no picture");
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Choose a picture…", "the menu takes the focus");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.querySelector(".p99-face-menu").hidden && document.activeElement.classList.contains("p99-face-btn") && !!document.querySelector(".front-profile").isConnected), true, "Escape closes only the menu and gives the focus back");
    await page.setInputFiles(".front-profile input[type=file]", { name: "me.png", mimeType: "image/png", buffer: PNG });
    await page.waitForFunction(() => /Picture saved/.test(document.querySelector(".front-said").textContent));
    const put = sent.find(([m, p]) => m === "PUT" && p === "/id/api/avatar");
    assert.ok(put && put[2].bytes > 0 && /^image\/(webp|jpeg)$/.test(put[2].type), "the picture goes up squared");
    await page.click(".front-profile .p99-face-btn");
    await page.waitForSelector(".p99-face-menu:not([hidden])");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".p99-face-menu [role=menuitem]")].map((b) => b.textContent)), ["Choose a picture…", "Remove picture"], "Remove picture once a picture is set");
    await page.click(".p99-face-menu [role=menuitem]:nth-child(2)");
    await page.waitForFunction(() => /Picture removed/.test(document.querySelector(".front-said").textContent));
    assert.ok(sent.some(([m, p]) => m === "DELETE" && p === "/id/api/avatar"));
    await page.fill(".front-profile input[name=name]", "Ada King");
    assert.equal(await page.evaluate(() => document.querySelector(".front-save").hidden), false, "Save shows once the name changed");
    const save = await page.evaluate(() => { const s = document.querySelector(".front-save").getBoundingClientRect(), field = document.querySelector(".front-profile input[name=name]").getBoundingClientRect(); return Math.abs(field.right - s.right) < 2 && s.bottom > document.querySelector(".front-mail").getBoundingClientRect().bottom; });
    assert.equal(save, true, "Save sits bottom right");
    await page.fill(".front-profile input[name=name]", "Ada Lovelace");
    assert.equal(await page.evaluate(() => document.querySelector(".front-save").hidden), true, "back to the saved name hides Save again");
    await page.fill(".front-profile input[name=username]", "ada.king");
    await page.click(".front-save");
    await page.waitForFunction(() => document.querySelector(".front-save").hidden);
    assert.deepEqual(sent.filter(([m, p]) => m === "PATCH" && p === "/id/api/profile").map((x) => x[2]), [{ username: "ada.king" }], "only what changed is sent, once");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on a phone the avatar sits centred above full-width fields, with a visible edit badge and 44 px targets", async () => {
  const { ctx, page, errors } = await front(390, 844);
  try {
    await inBoard(page, (r) => r.querySelector(".tabs [data-go=me]").click());
    await settingsOpen(page);
    const got = await page.evaluate(() => {
      const box = document.querySelector(".front-profile"), b = (e) => e.getBoundingClientRect();
      const face = b(box.querySelector(".p99-face-btn")), name = b(box.querySelector("input[name=name]")), who = b(box);
      return {
        above: face.bottom <= name.top,
        centred: Math.abs(face.left + face.width / 2 - (who.left + who.width / 2)) < 2,
        wide: name.width > who.width - 34,
        badge: getComputedStyle(box.querySelector(".p99-face-edit")).opacity,
      };
    });
    got.looks = await inBoard(page, (r) => [...r.querySelectorAll('.page[data-view="me"] .looks button')].map((e) => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
    assert.deepEqual([got.above, got.centred, got.wide, got.badge], [true, true, true, "1"]);
    assert.ok(got.looks.every(([w, h]) => w >= 44 && h >= 44), "each look is a 44 px target " + JSON.stringify(got.looks));
    await page.tap(".front-profile .p99-face-btn");
    await page.waitForSelector(".p99-face-menu:not([hidden])");
    await page.evaluate(() => Promise.all(document.querySelector(".p99-face-menu").getAnimations({ subtree: true }).map((a) => a.finished)));
    const items = await page.evaluate(() => [...document.querySelectorAll(".p99-face-menu [role=menuitem]")].map((e) => e.getBoundingClientRect().height));
    assert.ok(items.every((h) => h >= 44), "menu items are 44 px tall");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Live is a plain status label with a tip, never a button, and only Offline offers a quiet Retry", async () => {
  const { ctx, page, errors, st } = await front(1440, 900, { live: false });
  try {
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-live").dataset.state === "off", null, { timeout: 30000 });
    const off = await inBoard(page, (r) => {
      const l = r.querySelector(".top .p99-live"), retry = r.querySelector(".top .live-retry");
      return { role: l.getAttribute("role"), tab: l.tabIndex, tag: l.tagName, cursor: getComputedStyle(l).cursor, bg: getComputedStyle(l).backgroundColor, word: l.textContent, tip: l.getAttribute("data-tip"), retry: !retry.hidden && retry.textContent };
    });
    assert.deepEqual(off, { role: "status", tab: -1, tag: "SPAN", cursor: "default", bg: "rgba(0, 0, 0, 0)", word: "Offline", tip: off.tip, retry: "Retry" });
    assert.match(off.tip, /^No connection\./, "the tip explains the state");
    const before = st.sockets;
    st.live = true;
    await inBoard(page, (r) => r.querySelector(".top .live-retry").click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-live").dataset.state === "live", null, { timeout: 15000 });
    assert.ok(st.sockets > before, "Retry opens the live line again");
    const live = await inBoard(page, (r) => ({ word: r.querySelector(".top .p99-live").textContent, retry: r.querySelector(".top .live-retry").hidden, tip: r.querySelector(".top .p99-live").getAttribute("data-tip") }));
    assert.equal(live.word, "Live");
    assert.equal(live.retry, true, "no Retry while live");
    assert.equal(live.tip, "Realtime events");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const order = (sent) => sent.filter(([m, p, b]) => m === "PATCH" && p === "/id/api/prefs" && b && b.space_order).map((x) => x[2].space_order);
async function lastOrder(sent, want, said) {
  for (const end = Date.now() + 5000; JSON.stringify(order(sent).at(-1)) !== JSON.stringify(want) && Date.now() < end; ) await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual(order(sent).at(-1), want, said);
}

test("the space picker has a grip on each space and one help line; Alt+↓ and a drag by the grip reorder and save, a plain click still switches", async () => {
  const { ctx, page, errors, sent } = await front(1440, 900);
  try {
    const openPicker = async () => {
      await inBoard(page, (r) => r.querySelector(".rail .app-space-pick").click());
      await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".plist li[data-movable]").length === 3);
      await settled(page);
    };
    await openPicker();
    const shape = await inBoard(page, (r) => ({ grips: r.querySelectorAll(".plist li[data-movable] .p99-drag-grip").length, help: r.querySelector(".phelp").textContent, arrows: /↑|↓/.test(r.querySelector(".pbody").textContent) }));
    assert.deepEqual(shape, { grips: 3, help: "Drag to set the order of your spaces.", arrows: false });
    await inBoard(page, (r) => r.querySelector('.plist .prow[data-value="northwind"]').focus());
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(200);
    await lastOrder(sent, ["contoso", "northwind", "fabrikam"]);
    assert.equal(await inBoard(page, (r) => r.activeElement && r.activeElement.dataset.value), "northwind", "the moved row keeps the focus " + await inBoard(page, (r) => [!!r.querySelector(".p99-pickbox"), document.activeElement && document.activeElement.tagName, r.activeElement && r.activeElement.outerHTML.slice(0, 80)].join(" ")));
    const grip = await inBoard(page, (r) => { const b = r.querySelector('.plist li[data-movable]:last-child .p99-drag-grip').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const top = await inBoard(page, (r) => { const b = r.querySelector(".plist li[data-movable]").getBoundingClientRect(); return b.top + 4; });
    await page.mouse.move(grip[0], grip[1]);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(grip[0], grip[1] + ((top - grip[1]) * i) / 8);
    assert.equal(await inBoard(page, (r) => !!r.querySelector(".plist li.sorting")), true, "the row lifts while dragged");
    await page.mouse.up();
    await page.waitForTimeout(200);
    await lastOrder(sent, ["fabrikam", "contoso", "northwind"], "the drop saves the new order");
    assert.equal(await inBoard(page, (r) => !!r.querySelector(".p99-pickbox")), true, "dragging does not pick a space");
    await inBoard(page, (r) => r.querySelector('.plist .prow[data-value="contoso"]').click());
    await page.waitForFunction(() => /Contoso/.test(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".rail .app-space-pick").textContent));
    assert.equal(order(sent).length, 2, "a plain click switches and saves no order");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Settings lists the spaces with grips and the help line, and Alt+↑ on a row saves the new order", async () => {
  const { ctx, page, errors, sent } = await front(390, 844);
  try {
    await inBoard(page, (r) => r.querySelector(".tabs [data-go=me]").click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".srow[data-movable]").length === 3);
    const shape = await inBoard(page, (r) => ({ grips: r.querySelectorAll(".srow[data-movable] .p99-drag-grip").length, help: r.querySelector(".shelp").textContent, name: r.querySelector(".srow[data-movable]").getAttribute("aria-label") }));
    assert.deepEqual(shape, { grips: 3, help: "Drag to set the order of your spaces.", name: "Northwind: drag, or Alt+↑ and Alt+↓, to move" });
    await inBoard(page, (r) => r.querySelector('.srow[data-space="fabrikam"]').focus());
    await page.keyboard.press("Alt+ArrowUp");
    await page.waitForTimeout(200);
    assert.deepEqual(order(sent).at(-1), ["northwind", "fabrikam", "contoso"]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

const SOLO = "https://northwind.example.com";
function soloFiles() {
  const read = (n) => readFileSync(join(web, n), "utf8");
  const look = read("look.json");
  const css = lookCss(look) + read("p99.css");
  const tokens = css.slice(0, css.indexOf("[hidden]")).split(":host").join(":root");
  const stamp = (s) => s.split("__P99_VERSION__").join("4.1.0");
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P99</title><style>${stamp(tokens + read("app-first.css"))}</style><link rel="stylesheet" href="/_p99/app.css?v=4.1.0"><script type="module" src="/_p99/app.js?v=4.1.0"></script></head><body><main id="app" class="app" data-screen="spaces"><div class="app-wait"></div></main></body></html>`;
  return { page, look: stamp(lookModule(look)), css: stamp(css), stamp };
}

async function solo(width, height, o = {}) {
  const f = soloFiles();
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light" });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    window.WebSocket = class { constructor() { this.readyState = 3; } close() {} send() {} };
  });
  const page = await ctx.newPage();
  const errors = [], sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const me = { ...ADA, avatar: null, role: "owner", manager: true, email_me: false, sort_spaces: "manual", sort_projects: "manual", space_order: ["northwind", "contoso", "fabrikam"], space_colours: { northwind: 0, contoso: 1, fabrikam: 2 } };
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== SOLO) return route.fulfill({ status: 404, body: "" });
    const path = url.pathname;
    const json = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (path === "/") return route.fulfill({ status: 200, contentType: "text/html", body: f.page });
    if (o.gone && o.gone() && path.startsWith("/_p99/") && !/\.(js|css|svg|png|webp|woff2)$/.test(path)) return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "sign in again" }) });
    if (req.method() !== "GET" && path.startsWith("/_p99/")) {
      const body = JSON.parse(req.postData() || "null");
      sent.push([req.method(), path, body]);
      if (path === "/_p99/api/me") { Object.assign(me, body); return json(me); }
      return json({ ticket: "t" });
    }
    if (path === "/_p99/app/spaces") return json({ name: ADA.name, space: { slug: "northwind", name: "Northwind" }, switch: SPACES.map(([slug, name]) => ({ slug, name, url: `https://${slug}.example.com/` })), projects: PROJECTS, spaces: [], today: "2026-12-11" });
    if (path === "/_p99/api/space") return json({ space: { slug: "northwind", name: "Northwind" }, projects: PROJECTS.map((name, tint) => ({ name, hosts: [], tint })) });
    if (path === "/_p99/api/me" || path === "/_p99/api/me/profile") return json(me);
    if (path === "/_p99/api/board") return json({ board: { lanes: LANES }, cards: cardsOf(1), projects: PROJECTS, tints: [0, 1], actives: [AT, AT], mentioned: [], today: "2026-12-11", due: [], cursor: "||0" });
    if (path === "/_p99/api/people") return json({ people: [ADA, GRACE] });
    if (path === "/_p99/api/codes") return json({ codes: [] });
    if (path.startsWith("/_p99/api/") || path.startsWith("/avatars/")) return json({});
    const name = path.replace(/^\/_p99\//, "");
    if (name === "look.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: f.look });
    if (name === "p99.css") return route.fulfill({ status: 200, contentType: "text/css", body: f.css });
    const full = join(web, name);
    if (!full.startsWith(web) || !existsSync(full)) return route.fulfill({ status: 404, body: "" });
    const ext = name.split(".").pop();
    const type = { js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2" }[ext] || "application/octet-stream";
    const raw = readFileSync(full);
    return route.fulfill({ status: 200, contentType: type, body: /^(js|css|svg)$/.test(ext) ? f.stamp(raw.toString("utf8")) : raw });
  });
  return { ctx, page, errors, sent };
}

test("the space's own page: #profile opens the one Settings page, the profile's avatar opens the picture menu, Save shows only on a change, and the space switcher reorders by Alt+↓", async () => {
  const { ctx, page, errors, sent } = await solo(1280, 800);
  try {
    await page.goto(SOLO + "/#profile");
    await page.waitForSelector(".app-profile .p99-face-btn");
    assert.equal(await page.evaluate(() => location.search + location.hash), "?view=me", "the old #profile link lands on the Settings page");
    const me = await page.evaluate(() => {
      const p = document.querySelector("p99-root.app-board").shadowRoot.querySelector('.page[data-view="me"]');
      return { labels: [...p.querySelectorAll(".section > .lbl")].map((e) => e.textContent), slots: [...p.querySelectorAll("slot")].map((e) => [e.name, e.assignedElements().map((x) => x.className.split(" ").slice(0, 2).join(" ")).join(" ")]) };
    });
    assert.equal(me.labels[0], "Profile", "the profile is on top");
    assert.deepEqual(me.slots, [["me-profile", "app-card app-profile"], ["me-order", "app-card app-sort"], ["me-more", "app-mine-more"]], "profile, order, mail and people are on the Settings page");
    const shape = await page.evaluate(() => ({
      unpick: !!document.querySelector(".app-unpick"),
      save: document.querySelector(".app-save-btn").hidden,
      mail: document.querySelector(".app-mail").textContent,
      face: document.querySelector(".p99-face-btn").getAttribute("aria-haspopup"),
    }));
    assert.deepEqual(shape, { unpick: false, save: true, mail: "ada@example.com", face: "menu" });
    await page.click(".p99-face-btn");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".p99-face-menu [role=menuitem]")].map((b) => b.textContent)), ["Choose a picture…"]);
    await page.keyboard.press("Escape");
    await page.fill(".app-profile input[name=name]", "Ada King");
    await page.waitForTimeout(900);
    assert.equal(sent.filter(([m, p]) => m === "PATCH" && p === "/_p99/api/me").length, 0, "typing saves nothing by itself");
    assert.equal(await page.evaluate(() => document.querySelector(".app-save-btn").hidden), false);
    await page.click(".app-save-btn");
    await page.waitForFunction(() => document.querySelector(".app-save-btn").hidden);
    assert.deepEqual(sent.filter(([m, p]) => m === "PATCH" && p === "/_p99/api/me").map((x) => x[2]), [{ name: "Ada King" }]);
    const board = (fn) => page.evaluate((src) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot), String(fn));
    await board((r) => r.querySelector(".rail .app-space-pick").click());
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".plist li[data-movable] .p99-drag-grip").length === 3);
    assert.equal(await board((r) => r.querySelector(".phelp").textContent), "Drag to set the order of your spaces.");
    await board((r) => r.querySelector('.plist .prow[data-value="https://northwind.example.com/"]').focus());
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(200);
    assert.deepEqual(sent.filter(([m, p, b]) => m === "PATCH" && b && b.space_order).map((x) => x[2].space_order), [["contoso", "northwind", "fabrikam"]]);
    assert.equal(await board((r) => !!r.querySelector(".p99-pickbox")), true, "the switcher stays open after a move");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the space's own page: a back-forward restore after its sign-out shows an empty sign-in, and a refused code keeps neither the e-mail nor the code", async () => {
  let gone = false;
  const { ctx, page, errors, sent } = await solo(1280, 800, { gone: () => gone });
  try {
    await page.goto(SOLO + "/");
    await page.waitForFunction(() => document.getElementById("app").dataset.screen === "board");
    gone = true;
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForFunction(() => document.getElementById("app").dataset.screen === "signin" && !!document.querySelector("form#signin input[name=email]"));
    const email = page.locator("form#signin input[name=email]");
    assert.equal(await email.inputValue(), "");
    assert.ok(!(await page.evaluate(() => document.body.innerText)).includes(ADA.name), "nothing of the signed-out person");
    await email.fill("ada@example.com");
    await page.locator("form#signin .app-digit").first().click();
    await page.keyboard.type("123456");
    await page.locator("form#signin .app-error:not([hidden])").waitFor();
    assert.equal(await email.inputValue(), "", "the e-mail after a refused code");
    await page.waitForFunction(() => [...document.querySelectorAll("form#signin .app-digit")].every((c) => c.value === "") && document.querySelector("form#signin input[name=totp]").value === "");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
