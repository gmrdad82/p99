import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";

const BASE = "https://99.example.com/_p99/";
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const VIEWER_REFUSED = "a Viewer sees cards and comments on them; only an Editor or an Owner changes a card";

const CARDS = [1, 2, 3, 4].map((n) => ({
  key: `TSK-${n}`, kind: "task", project: n % 2 ? "Checkout" : "Catalog", mark: null, status: LANES[n - 1].word, label: LANES[n - 1].label, lane: n, title: `Card ${n} on the sample shop`,
  host: "shop.example.com", assignee: null, order: String(n / 1000).padEnd(6, "0"), changed_at: `2026-12-01T0${n}:00:00.000Z`, done_at: null,
  changed_by: { name: GRACE.name, username: GRACE.username, agent: false, via: null },
}));

function answer(st, method, path, body) {
  const route = new URL(path, "https://stub").pathname.replace(/^\/_p99\/api/, "");
  if (route === "/projects" && method === "POST") {
    if (st.role === "viewer") return [403, { error: "forbidden", message: VIEWER_REFUSED, said: "You can read cards and comment on them. Only an Editor or an Owner can change a card." }];
    st.projects.push(body.name);
    return [201, { project: { name: body.name, open: 0, closed: 0 } }];
  }
  if (route === "/me") return [200, { ...ADA, role: st.role, manager: st.role === "owner", version: "draft" }];
  if (route === "/board") return [200, { board: { lanes: LANES }, cards: CARDS, projects: st.projects, tints: st.projects.map((_, i) => i), actives: st.projects.map(() => null), cursor: "c" + st.projects.length, mentioned: [], pins: {} }];
  if (route === "/people") return [200, { people: [ADA, GRACE] }];
  if (route === "/stream-ticket") return [200, { ticket: "live-ticket" }];
  if (route === "/space") return [200, { space: { slug: "northwind", name: "Northwind" }, projects: st.projects.map((name) => ({ name, open: 2, closed: 0 })) }];
  if (route === "/cards/waiting") return [200, { count: 0, cards: [] }];
  if (route === "/projects") return [200, { projects: st.projects.map((name) => ({ name, open: 2, done: 0 })) }];
  return [200, method === "GET" ? {} : { ok: true }];
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(b, width, height, role) {
  const phone = width < 600;
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "space-token-northwind");
    localStorage.setItem("p99:drag-hint", "1");
    localStorage.setItem("p99:ribbon", "off");
  });
  const page = await ctx.newPage();
  const errors = [];
  const sent = [];
  const st = { role, projects: ["Checkout", "Catalog"] };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      if (req.method() !== "GET" && !url.pathname.endsWith("/stream-ticket")) sent.push([req.method(), url.pathname.replace(/^\/_p99\/api/, ""), body]);
      const [status, data] = answer(st, req.method(), url.pathname + url.search, body);
      return route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(data) });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    if (url.pathname === "/id/api/spaces") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] }) });
    if (url.pathname === "/id/api/profile") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: { ...ADA, chosen: true } }) });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/?mark=none");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-card").length >= 3;
  }, null, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").dataset.cls, null, { timeout: 5000 });
  await settle(page);
  return { ctx, page, errors, sent };
}

const settle = (page) => page.evaluate(() => Promise.all(document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board").getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
const inBoard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg], { timeout: 5000 });
const box = (page, sel) => inBoard(page, (r, sel) => { const e = r.querySelector(sel); if (!e || !e.checkVisibility()) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, sel);

async function addThroughDialog(page, sent, name, tap) {
  await until(page, (r) => !!r.querySelector(".add-project-form input[name=project]"));
  if (tap) await inBoard(page, (r) => r.querySelector(".add-project-form input[name=project]").focus());
  else await until(page, (r) => !!r.activeElement && r.activeElement.name === "project");
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await until(page, (r) => !r.querySelector(".add-project-form"));
  assert.deepEqual(sent.filter(([m, p]) => p === "/projects"), [["POST", "/projects", { name }]]);
}

test("an Editor on a wide window adds a project from the rail, by mouse and by keyboard, and lands on it", async () => {
  const { ctx, page, errors, sent } = await open(browser, 1400, 900, "editor");
  try {
    const add = await box(page, '.rail [data-go="new-project"]');
    assert.ok(add, "the rail offers New project");
    const label = await box(page, ".rail .rlabel");
    assert.ok(add.x > label.x && add.x + add.w <= label.x + label.w && add.y >= label.y && add.y + add.h <= label.y + label.h, "New project sits beside Projects");
    assert.equal(await inBoard(page, (r) => r.querySelector('.rail [data-go="new-project"]').textContent), "New project");
    await inBoard(page, (r) => r.querySelector('.rail [data-go="new-project"]').click());
    await addThroughDialog(page, sent, "Mobile web");
    await until(page, (r) => !!r.querySelector('.rail .rrow[data-project="northwind/Mobile web"][aria-current="true"]'));
    await inBoard(page, (r) => r.querySelector('.rail [data-go="new-project"]').focus());
    await page.keyboard.press("Enter");
    await until(page, (r) => !!r.querySelector(".add-project-form"));
    await page.keyboard.press("Escape");
    await until(page, (r) => !r.querySelector(".add-project-form"));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("an Editor on a phone-width page adds a project from the project picker", async () => {
  const { ctx, page, errors, sent } = await open(browser, 390, 844, "editor");
  try {
    assert.equal(await box(page, '[data-go="new-project"]'), null, "no rail on a phone");
    await inBoard(page, (r) => r.querySelector(".ntitle .pick").click());
    await until(page, (r) => !!r.querySelector('.prow[data-value="~new"]') && !!r.activeElement && r.activeElement.classList.contains("prow"));
    const entry = await box(page, '.prow[data-value="~new"]');
    const first = await box(page, ".plist .prow");
    assert.equal(entry.x, first.x, "New project lines up with the picker's rows");
    assert.equal(entry.w, first.w);
    await inBoard(page, (r) => r.querySelector('.prow[data-value="~new"]').click());
    await addThroughDialog(page, sent, "Mobile web", true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("New project chosen in the frame the project picker opens keeps the keyboard in its form", async () => {
  const { ctx, page, errors, sent } = await open(browser, 390, 844, "editor");
  try {
    await inBoard(page, (r) => {
      r.querySelector(".ntitle .pick").click();
      r.querySelector('.prow[data-value="~new"]').click();
    });
    await until(page, (r) => !!r.querySelector(".add-project-form input[name=project]"));
    await inBoard(page, (r) => r.querySelector(".add-project-form input[name=project]").focus());
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    assert.equal(await inBoard(page, (r) => r.activeElement && r.activeElement.name), "project", "the closed picker takes no focus from the form");
    await addThroughDialog(page, sent, "Mobile web", true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("an Editor on a medium window finds New project in the icon rail", async () => {
  const { ctx, page, errors } = await open(browser, 1032, 900, "editor");
  try {
    assert.ok(await box(page, '.irail [data-go="new-project"]'));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [width, height] of [[390, 844], [1400, 900]]) {
  test(`a Viewer is offered no New project at ${width} wide`, async () => {
    const { ctx, page, errors, sent } = await open(browser, width, height, "viewer");
    try {
      assert.equal(await inBoard(page, (r) => r.querySelectorAll('[data-go="new-project"]').length), 0);
      await page.keyboard.press("p");
      await until(page, (r) => !!r.querySelector(".plist .prow"));
      assert.equal(await inBoard(page, (r) => r.querySelectorAll('.prow[data-value="~new"]').length), 0);
      assert.deepEqual(sent, []);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

for (const [width, height, phone] of [[1400, 900, false], [1032, 900, false], [390, 844, true]]) {
  test(`with All spaces chosen at ${width} wide, New project asks for the space and lists only those that allow it`, async () => {
    const sent = [];
    const roles = { northwind: { role: "viewer" }, lab: { role: "editor", whole: true }, docs: { role: "owner", whole: true }, harbor: { role: "editor", whole: false } };
    const names = ["Checkout", "Catalog"];
    const { ctx, page, errors } = await openSpaces(browser, { width, height, phone, count: 4, reply: (space, method, path, body) => {
      if (path === "/me") return { ...ADA, manager: roles[space.handle].role === "owner", version: "draft", ...roles[space.handle] };
      if (path === "/projects" && method === "POST") {
        const { name } = JSON.parse(body);
        sent.push([space.handle, name]);
        names.push(name);
        return { project: { name, open: 0, closed: 0 } };
      }
      return null;
    } });
    try {
      if (phone) {
        await inBoard(page, (r) => r.querySelector(".ntitle .pick").click());
        await until(page, (r) => !!r.querySelector('.prow[data-value="~new"]'));
        await inBoard(page, (r) => r.querySelector('.prow[data-value="~new"]').click());
      } else {
        await until(page, (r) => [...r.querySelectorAll('[data-go="new-project"]')].some((e) => e.checkVisibility()));
        await inBoard(page, (r) => [...r.querySelectorAll('[data-go="new-project"]')].find((e) => e.checkVisibility()).click());
      }
      await until(page, (r) => !!r.querySelector(".add-project-form select[name=space]"));
      assert.deepEqual((await inBoard(page, (r) => [...r.querySelectorAll(".add-project-form select[name=space] option")].map((o) => o.textContent))).sort(), ["Ada Lab", "Docs Desk"]);
      await inBoard(page, (r) => {
        const sel = r.querySelector(".add-project-form select[name=space]");
        sel.value = "docs";
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        r.querySelector(".add-project-form input[name=project]").focus();
      });
      await page.keyboard.type("Mobile web");
      await page.keyboard.press("Enter");
      await until(page, (r) => !r.querySelector(".add-project-form"));
      assert.deepEqual(sent, [["docs", "Mobile web"]]);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}
