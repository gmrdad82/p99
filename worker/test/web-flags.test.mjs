import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";

const BASE = "https://northwind.example.com/_p99/";
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const JUN = { name: "Jun Tanaka", email: "jun@example.com", username: "jun" };
const LANES = [["new", "New"], ["planned", "Planned"], ["in-progress", "In progress"], ["validating", "Validating"], ["releasing", "Releasing"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
const AT = "2026-12-01T09:00:00.000Z";
const SAID = "Thanks. The Owners of Northwind will look at it. Only they see that it came from you.";

const card = (n, reporter) => ({ key: `TSK-${n}`, kind: "task", project: "Checkout", mark: null, status: "new", label: "New", lane: n, title: `Card ${n} on the sample shop`, host: "shop.example.com", assignee: null, reporter, order: "a" + String(n).padStart(2, "0"), changed_at: AT, done_at: null, changed_by: null });
const CARDS = [card(1, "ada.lovelace"), card(2, "jun"), card(3, "grace.hopper"), card(4, "jun")];

function issue(key) {
  return {
    issue: { key, id: 1, kind: "task", title: "Card 1 on the sample shop", body: "The coupon field clears itself.", label: "New", status: "new", stage: "new", project: "Checkout", host: "shop.example.com", created_at: AT, updated_at: AT, reporter: ADA, assignee: null, mark: null, markable: true, editable: true, due: null, page: {} },
    comments: [
      { id: 11, body: "Seen it on the second try too.", created_at: AT, author: GRACE, attachments: [], mentions: [] },
      { id: 12, body: "Buy cheap watches at example.com", created_at: AT, author: JUN, attachments: [], mentions: [] },
    ],
    events: [],
    attachments: [],
  };
}

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function front(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, colorScheme: "light" });
  await ctx.addInitScript(() => {
    const s = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return s.call(this, { ...init, mode: "open" }); };
    localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" }));
    localStorage.setItem("p99:door:northwind", "tok-northwind");
    localStorage.setItem("p99:ribbon", "off");
    localStorage.setItem("p99:drag-hint", "1");
  });
  const page = await ctx.newPage();
  const errors = [];
  const sent = [];
  const st = { blocked: new Set(o.blocked || []) };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE" };
    if (req.url().startsWith(BASE)) {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const path = url.pathname.replace(/^\/_p99\/api/, "");
      const body = req.method() === "GET" ? null : JSON.parse(req.postData() || "null");
      if (req.method() !== "GET") sent.push([req.method(), path, body]);
      const json = (status, v) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(v) });
      const role = o.role || "owner";
      if (path === "/me") return json(200, { ...ADA, role, manager: role === "owner", version: "draft" });
      if (path === "/board") return json(200, { board: { lanes: LANES }, cards: CARDS, projects: ["Checkout"], tints: [0], actives: [AT], cursor: "c1" });
      if (path === "/people") return json(200, { people: [ADA, GRACE, JUN] });
      if (path === "/stream-ticket") return json(200, { ticket: "live-ticket" });
      if (path === "/space") return json(200, { space: { slug: "northwind", name: "Northwind" }, projects: [{ name: "Checkout", open: 4, closed: 0 }] });
      if (/^\/issues\/TSK-\d+$/.test(path)) return json(200, issue(path.split("/").pop()));
      if (path === "/blocks") return json(200, { blocked: [...st.blocked].map((u) => ({ username: u, name: u === "jun" ? JUN.name : u, at: AT })) });
      const block = /^\/blocks\/(.+)$/.exec(path);
      if (block && req.method() === "PUT") { st.blocked.add(decodeURIComponent(block[1])); return json(200, { blocked: { username: block[1], name: JUN.name, at: AT } }); }
      if (block && req.method() === "DELETE") { st.blocked.delete(decodeURIComponent(block[1])); return json(200, { unblocked: block[1] }); }
      if (/^\/cards\/TSK-\d+\/report$/.test(path)) return json(201, { report: { id: 7, key: "TSK-1", comment: body.comment, reason: body.reason, note: body.note, state: "open", at: AT }, said: SAID });
      if (/^\/cards\/TSK-\d+\/comments\/\d+$/.test(path)) return json(200, { key: "TSK-1", comment: 12, files: 0, reports: 1 });
      if (path === "/codes") return json(200, { codes: [{ id: 1, ...ADA, role: "owner", self: true }, { id: 2, ...JUN, role: "editor" }], projects: ["Checkout"], space: true });
      if (path === "/reports") return json(200, { reports: st.dismissed ? [] : [{ id: 7, key: "TSK-1", title: "Card 1 on the sample shop", comment: 12, excerpt: "Buy cheap watches at example.com", author: { username: "jun", name: JUN.name }, reason: "spam", note: "Posted twice.", at: AT, state: "open", by: { username: GRACE.username, name: GRACE.name } }] });
      if (/^\/reports\/\d+\/dismiss$/.test(path) && (st.dismissed = true)) return json(200, { report: { id: 7, state: "dismissed" } });
      return json(200, req.method() === "GET" ? {} : { ok: true });
    }
    if (url.origin !== DOOR) return route.fulfill({ status: 404, body: "" });
    const json = (v) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(v) });
    if (req.method() !== "GET" && url.pathname.startsWith("/id/api/")) {
      sent.push([req.method(), url.pathname, null]);
      return json({ ok: true });
    }
    if (url.pathname === "/id/api/spaces") return json({ email: ADA.email, spaces: [{ handle: "northwind", name: "Northwind", url: BASE, slug: "northwind" }] });
    if (url.pathname === "/id/api/profile") return json({ profile: { ...ADA, chosen: true } });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/?mark=none");
  await page.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return document.getElementById("app").dataset.screen === "board" && r && r.querySelectorAll(".p99-board.is-open .p99-card").length >= 2;
  }, null, { timeout: 30000 });
  return { ctx, page, errors, sent, st };
}

const keys = (page) => page.evaluate(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-board.is-open .p99-card")].map((c) => c.dataset.key).sort());
const sheet = () => [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((s) => s && s.querySelector('[data-view="item"] .p99-thread'));
const flag = () => document.querySelector("p99-flag")?.shadowRoot;

async function openCard(page, key) {
  await page.evaluate((key) => document.querySelector("p99-root.app-board").shadowRoot.querySelector(`.p99-card[data-key="${key}"]`).click(), key);
  await page.waitForFunction((src) => !!(0, eval)(src)(), String(sheet), { timeout: 15000 });
}

const inSheet = (page, fn, arg) => page.evaluate(([s, f, a]) => (0, eval)(f)((0, eval)(s)(), a), [String(sheet), String(fn), arg]);
const inFlag = (page, fn, arg) => page.evaluate(([s, f, a]) => (0, eval)(f)((0, eval)(s)(), a), [String(flag), String(fn), arg]);
const untilFlag = (page, fn, arg) => page.waitForFunction(([s, f, a]) => { const r = (0, eval)(s)(); return !!r && (0, eval)(f)(r, a); }, [String(flag), String(fn), arg], { timeout: 10000 });
const untilSheet = (page, fn, arg) => page.waitForFunction(([s, f, a]) => { const r = (0, eval)(s)(); return !!r && (0, eval)(f)(r, a); }, [String(sheet), String(fn), arg], { timeout: 10000 });

test("cards filed by a person you blocked leave the board, and come back when you unblock them in Settings", async () => {
  const { ctx, page, errors, sent } = await front({ blocked: ["jun"] });
  try {
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-board.is-open .p99-card").length === 2);
    assert.deepEqual(await keys(page), ["TSK-1", "TSK-3"]);
    await page.evaluate(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".lookbar .cog, .profile .cog").click());
    await page.waitForSelector(".front-menu .front-blocked li[data-username=jun]");
    assert.match(await page.textContent(".front-menu .front-blocked"), /Blocked people.*Jun Tanaka.*@jun.*Northwind/s);
    await page.click(".front-menu .front-blocked [data-act=unblock]");
    await page.waitForSelector(".front-menu .front-blocked li[data-username=jun]", { state: "detached" });
    assert.match(await page.textContent(".front-menu .front-blocked"), /You haven't blocked anyone/);
    assert.deepEqual(sent.filter((s) => s[1].startsWith("/blocks")), [["DELETE", "/blocks/jun", null]]);
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-board.is-open .p99-card").length === 4);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a blocked person's comment folds to one line with Show, and Report… on a comment sends the reason and says thanks", async () => {
  const { ctx, page, errors, sent } = await front({ blocked: ["jun"], role: "editor" });
  try {
    await openCard(page, "TSK-1");
    await untilSheet(page, (r) => !!r.querySelector('[data-entry="c12"].p99-blocked'));
    assert.equal(await inSheet(page, (r) => r.querySelector('[data-entry="c12"]').textContent.trim()), "Comment from a person you blocked Show");
    assert.equal(await inSheet(page, (r) => r.querySelector('[data-entry="c12"]').textContent.includes("watches")), false);
    await inSheet(page, (r) => r.querySelector('[data-entry="c12"] .p99-blocked-show').click());
    await untilSheet(page, (r) => r.querySelector('[data-entry="c12"] .p99-body')?.textContent.includes("watches"));
    assert.equal(await inSheet(page, (r) => !!r.querySelector('[data-entry="c11"] .p99-body')), true, "a comment from anyone else shows whole");
    await inSheet(page, (r) => r.querySelector('[data-entry="c11"] .p99-comment-more').click());
    await untilFlag(page, (r) => !!r.querySelector("button.item"));
    const items = await inFlag(page, (r) => [...r.querySelectorAll("button.item")].map((b) => b.textContent));
    assert.deepEqual(items, ["Report…", "Block Grace…"], "an Editor gets no Delete comment");
    await inFlag(page, (r) => r.querySelector("button.item").click());
    await untilFlag(page, (r) => !!r.querySelector("[data-act=send-report]"));
    assert.deepEqual(await inFlag(page, (r) => [...r.querySelectorAll(".choices label")].map((l) => l.textContent)), ["Spam", "Abuse or harassment", "Something else"]);
    await inFlag(page, (r) => { r.querySelector("input[value=abuse]").click(); r.querySelector("textarea").value = "  Rude to the team.  "; r.querySelector("[data-act=send-report]").click(); });
    await page.waitForFunction(() => !document.querySelector("p99-flag"));
    assert.deepEqual(sent.filter((s) => s[1].endsWith("/report")), [["POST", "/cards/TSK-1/report", { comment: 11, reason: "abuse", note: "Rude to the team." }]]);
    await page.waitForFunction((said) => document.body.innerText.includes(said) || [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot && x.shadowRoot.textContent.includes(said)), SAID, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("blocking from a comment author's name folds their comments, and an Owner deletes a comment for everyone", async () => {
  const { ctx, page, errors, sent } = await front();
  try {
    await openCard(page, "TSK-1");
    await untilSheet(page, (r) => !!r.querySelector('[data-entry="c12"] .p99-who'));
    await inSheet(page, (r) => r.querySelector('[data-entry="c12"] .p99-who').click());
    await untilFlag(page, (r) => !!r.querySelector("button.item"));
    assert.equal(await inFlag(page, (r) => r.querySelector("button.item").textContent), "Block Jun…");
    await inFlag(page, (r) => r.querySelector("button.item").click());
    await untilFlag(page, (r) => !!r.querySelector("[data-act=block]"));
    assert.match(await inFlag(page, (r) => r.textContent), /Block Jun Tanaka\?.*They aren't told/s);
    await inFlag(page, (r) => r.querySelector("[data-act=block]").click());
    await untilSheet(page, (r) => !!r.querySelector('[data-entry="c12"].p99-blocked'));
    assert.deepEqual(sent.filter((s) => s[1].startsWith("/blocks")), [["PUT", "/blocks/jun", null]]);
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-board.is-open .p99-card").length === 2);
    await inSheet(page, (r) => r.querySelector('[data-entry="c11"] .p99-comment-more').click());
    await untilFlag(page, (r) => r.querySelectorAll("button.item").length === 3);
    await inFlag(page, (r) => r.querySelector("button.item.danger").click());
    await untilFlag(page, (r) => !!r.querySelector("[data-act=delete-comment]"));
    assert.match(await inFlag(page, (r) => r.textContent), /It goes for everyone/);
    await inFlag(page, (r) => r.querySelector("[data-act=delete-comment]").click());
    await page.waitForFunction(() => !document.querySelector("p99-flag"));
    assert.deepEqual(sent.filter((s) => s[1].includes("/comments/")), [["DELETE", "/cards/TSK-1/comments/11", null]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Delete my profile says what goes and what stays and waits for the username typed back", async () => {
  const { ctx, page, errors, sent } = await front();
  try {
    await page.evaluate(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".lookbar .cog, .profile .cog").click());
    await page.waitForSelector(".front-menu .front-forget");
    assert.equal(await page.textContent(".front-menu .front-forget"), "Delete my profile…");
    await page.click(".front-menu .front-forget");
    await untilFlag(page, (r) => !!r.querySelector("[data-act=forget]"));
    const text = await inFlag(page, (r) => r.textContent);
    assert.match(text, /This deletes your shared P99 profile: your name, username, picture, sort order and space colours/);
    assert.match(text, /What stays: the cards, comments, reactions and files you wrote stay in each space/);
    assert.match(text, /Type ada\.lovelace to delete it for good\./);
    assert.equal(await inFlag(page, (r) => r.querySelector("[data-act=forget]").disabled), true);
    await page.keyboard.type("ada.lovelac");
    assert.equal(await inFlag(page, (r) => r.querySelector("[data-act=forget]").disabled), true, "a near miss keeps it shut");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("p99-flag"));
    assert.equal(await page.evaluate(() => !!document.querySelector(".front-menu")), true, "Escape closes only the sheet");
    assert.deepEqual(sent.filter((s) => s[1] === "/id/api/profile"), []);
    await page.click(".front-menu .front-forget");
    await untilFlag(page, (r) => !!r.querySelector("input[name=confirm]"));
    await page.keyboard.type("ada.lovelace");
    assert.equal(await inFlag(page, (r) => r.querySelector("[data-act=forget]").disabled), false);
    await inFlag(page, (r) => r.querySelector("[data-act=forget]").click());
    await page.waitForFunction(() => !document.querySelector("p99-flag"));
    assert.deepEqual(sent.filter((s) => s[1] === "/id/api/profile"), [["DELETE", "/id/api/profile", null]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the Owner's people sheet has Block for each person and the open flags with Dismiss and Delete comment", async () => {
  const { ctx, page, errors, sent } = await front();
  try {
    await page.evaluate(() => import("/_p99/board.js?v=draft").then((m) => m.people("northwind")));
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-reports"));
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.team-row[data-code="2"] [data-block]'));
    assert.equal(await page.evaluate(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.team-row[data-code="1"] [data-block]')), false, "no Block on yourself");
    await page.evaluate(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-reports").click());
    await untilFlag(page, (r) => !!r.querySelector("li[data-report='7']"));
    const row = await inFlag(page, (r) => r.querySelector("li[data-report='7']").textContent);
    assert.match(row, /Spam.*TSK-1.*Buy cheap watches at example\.com.*By Jun Tanaka.*Flagged by Grace Hopper.*Posted twice\./s);
    await inFlag(page, (r) => r.querySelector("[data-act=dismiss]").click());
    await untilFlag(page, (r) => /No open reports/.test(r.textContent));
    assert.deepEqual(sent.filter((s) => s[1].startsWith("/reports")), [["POST", "/reports/7/dismiss", {}]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
