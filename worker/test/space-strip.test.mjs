import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const ADA = { username: "ada.lovelace", name: "Ada Lovelace", role: "owner", avatar: null };
const GRACE = { username: "grace.hopper", name: "Grace Hopper", role: "editor", avatar: null };

async function run(options, fn) {
  const o = await openSpaces(browser, { width: 1600, height: 900, ...options });
  try {
    await fn(o.page);
    assert.deepEqual(o.errors, []);
  } finally {
    await o.ctx.close();
  }
}

const strip = (page) => inBoard(page, (r) => [...r.querySelectorAll(".top .sspot")].map((e) => { const b = e.getBoundingClientRect(); return { space: e.dataset.space || "", on: e.getAttribute("aria-pressed"), said: e.getAttribute("aria-label"), x: b.left, r: b.right, faint: e.querySelector(".sbadge") ? Number(getComputedStyle(e.querySelector(".sbadge")).opacity) < 0.6 : null, text: e.textContent }; }));
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), [String(fn), arg]);
const press = (page, sel) => inBoard(page, (r, sel) => r.querySelector(sel).click(), sel);
const faces = (page) => inBoard(page, (r) => [...r.querySelectorAll(".hface[data-user]")].map((e) => e.dataset.user).sort());

test("the bar holds each space's logo side by side; one press shows that space, a second shows them all", async () => {
  await run({}, async (page) => {
    let got = await strip(page);
    assert.deepEqual(got.map((x) => [x.space, x.said, x.on]), [["northwind", "Northwind", "false"], ["lab", "Ada Lab", "false"], ["docs", "Docs Desk", "false"]]);
    assert.ok(got.every((x, i) => !i || x.x - got[i - 1].r >= 11), "none touches another");
    assert.ok(got.every((x) => !x.faint));
    assert.equal(await inBoard(page, (r) => r.querySelector(".top .crumbs .t")), null, "no Board and no All spaces");
    await press(page, '.sspot[data-space="lab"]');
    await until(page, (r) => r.querySelector('.sspot[data-space="lab"]').getAttribute("aria-pressed") === "true" && [...r.querySelectorAll(".tile")].every((e) => e.dataset.key.includes("LAB-")));
    await page.waitForTimeout(250);
    got = await strip(page);
    assert.deepEqual(got.map((x) => x.faint), [true, false, true]);
    assert.equal(new URL(page.url()).pathname, "/lab");
    await press(page, '.sspot[data-space="lab"]');
    await until(page, (r) => [...r.querySelectorAll(".sspot")].every((e) => e.getAttribute("aria-pressed") === "false") && [...r.querySelectorAll(".tile")].some((e) => e.dataset.key.includes("TSK-")));
    assert.equal(new URL(page.url()).pathname, "/");
  });
});

test("one space is its logo and its name, with nothing to press", async () => {
  await run({ count: 1 }, async (page) => {
    assert.deepEqual(await strip(page), []);
    assert.equal(await inBoard(page, (r) => r.querySelector(".top .sone .el").textContent), "Northwind");
  });
});

test("beside a project fewer logos fit, the rest stand behind a count that opens the spaces, and the one in use shows", async () => {
  await run({ count: 7 }, async (page) => {
    assert.equal((await strip(page)).length, 7);
    await press(page, '.rail .rrow[data-project]:not([data-project=""])');
    await until(page, (r) => r.querySelector(".smore"));
    const got = await strip(page);
    assert.deepEqual([got.length, got[3].text, got[3].said], [4, "+4", "4 more spaces"]);
    assert.ok(await inBoard(page, (r) => r.querySelector(".top .crumbs .t").textContent.startsWith("Checkout") || r.querySelector(".top .crumbs .t").textContent.startsWith("Catalog")));
    await press(page, ".smore");
    await until(page, (r) => [...r.querySelectorAll(".over .prow")].some((e) => e.dataset.value === "quarry"));
    await inBoard(page, (r) => [...r.querySelectorAll(".over .prow")].find((e) => e.dataset.value === "quarry").click());
    await until(page, (r) => r.querySelector('.sspot[data-space="quarry"][aria-pressed=true]'));
  });
});

test("the people of a project are those who can open it, and a filter on anyone else goes", async () => {
  const all = [{ ...ADA, projects: null }, { ...GRACE, projects: ["Checkout"] }];
  const lanes = [["new", "New"], ["done", "Done", true]].map(([word, label, closes = false]) => ({ word, label, closes }));
  const card = (n, project, who) => ({ key: `TSK-${n}`, kind: "task", project, mark: null, status: "new", label: "New", lane: n, title: `Card ${n}`, assignee: who, order: String(n / 1000).padEnd(6, "0"), changed_at: "2026-12-01T09:00:00.000Z", done_at: null, changed_by: { name: ADA.name, username: ADA.username, agent: false, via: null } });
  const board = { board: { lanes }, cards: [card(1, "Checkout", ADA.username), card(2, "Checkout", GRACE.username), card(3, "Catalog", ADA.username), card(4, "Catalog", GRACE.username)], projects: ["Checkout", "Catalog"], tints: [null, null], actives: [true, true], cursor: "c1" };
  await run({ count: 1, reply: (space, method, path) => (path === "/people" ? { people: all } : path === "/board" ? board : null) }, async (page) => {
    await until(page, (r) => r.querySelectorAll(".hface[data-user]").length === 2);
    await press(page, '.hface[data-user="grace.hopper"]');
    await until(page, (r) => r.querySelectorAll(".tile").length === 2);
    await press(page, '.rail .rrow[data-name^="Checkout"], .rail .rrow[data-project$="Checkout"]');
    await until(page, (r) => r.querySelectorAll(".tile").length === 1);
    assert.deepEqual(await faces(page), ["ada.lovelace", "grace.hopper"]);
    assert.ok(await inBoard(page, (r) => !!r.querySelector('.hface[data-user="grace.hopper"][aria-pressed=true]')));
    await press(page, '.rail .rrow[data-project$="Catalog"]');
    await until(page, (r) => r.querySelectorAll(".tile").length === 2);
    assert.deepEqual(await faces(page), ["ada.lovelace", "grace.hopper"], "either project is enough");
    await press(page, '.rail .rrow[data-project$="Checkout"]');
    await until(page, (r) => r.querySelectorAll(".rail .rrow[data-project][aria-pressed=true]").length === 1 && [...r.querySelectorAll(".tile")].some((e) => e.dataset.key.includes("TSK-3")));
    assert.deepEqual(await faces(page), ["ada.lovelace"]);
    assert.equal(await inBoard(page, (r) => r.querySelector(".fchip")), null);
    assert.doesNotMatch(page.url(), /grace/);
  });
});
