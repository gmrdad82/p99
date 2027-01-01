import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launch } from "./sheet-stage.mjs";

const ORIGIN = "https://drop.example.com";
const SHEET = readFileSync(new URL("../src/web/sheet.js", import.meta.url), "utf8").split("__P99_VERSION__").join("1");
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--touch:max(44px,calc(44*var(--u)))}</style></head><body style="margin:40px;font:14px sans-serif">
<div id="host"></div>
<script type="module">
import { dropdown } from "/sheet.js";
const host = document.getElementById("host");
const shadow = host.attachShadow({ mode: "open" });
const sel = document.createElement("select");
sel.setAttribute("aria-label", "Kind");
for (const [v, l] of [["bug", "Bug"], ["feature", "Feature"], ["task", "Task"], ["video", "Video"]]) sel.append(new Option(l, v, false, v === "feature"));
sel.options[3].disabled = true;
window.changes = [];
sel.addEventListener("change", () => window.changes.push(sel.value));
shadow.append(sel);
dropdown(sel, { mark: (v) => ({ colour: "red", letter: v[0].toUpperCase() }) });
window.sel = sel;
window.ready = true;
</script></body></html>`;

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: o.w || 1024, height: 700 }, colorScheme: o.dark ? "dark" : "light", hasTouch: !!o.touch, isMobile: !!o.touch });
  await ctx.addInitScript(() => localStorage.setItem("p99:ribbon", "off"));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/sheet.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: SHEET });
    return route.fulfill({ status: 200, contentType: "text/html", body: PAGE });
  });
  await page.goto(ORIGIN + "/");
  await page.waitForFunction(() => window.ready);
  return { ctx, page, errors };
}

const inside = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.getElementById("host").shadowRoot, arg), [String(fn), arg]);
const opened = (page) => page.waitForFunction(() => document.getElementById("host").shadowRoot.querySelector(".p99-dd-list").matches(":popover-open"));
const settled = (page) => page.waitForFunction(() => {
  const l = document.getElementById("host").shadowRoot.querySelector(".p99-dd-list");
  return l.matches(":popover-open") && l.getAnimations().every((x) => x.playState !== "running");
});

test("a select becomes the one drop-down: a rounded panel with a shadow, a tick on the chosen row, marks at the left, and the native select kept for the form", async () => {
  const { ctx, page, errors } = await open();
  try {
    const shut = await inside(page, (r) => {
      const b = r.querySelector(".p99-dd-btn");
      return { label: b.querySelector(".p99-dd-lab").textContent, name: b.getAttribute("aria-label"), pop: b.getAttribute("aria-haspopup"), open: b.getAttribute("aria-expanded"), radius: getComputedStyle(b).borderTopLeftRadius, mark: !!b.querySelector(".p99-dd-mark"), hidden: r.querySelector("select").getAttribute("aria-hidden") };
    });
    assert.deepEqual(shut, { label: "Feature", name: "Kind", pop: "listbox", open: "false", radius: "999px", mark: true, hidden: "true" });
    await inside(page, (r) => r.querySelector(".p99-dd-btn").click());
    await settled(page);
    const look = await inside(page, (r) => {
      const l = r.querySelector(".p99-dd-list");
      const c = getComputedStyle(l);
      const rows = [...l.querySelectorAll("[role=option]")];
      const b = r.querySelector(".p99-dd-btn").getBoundingClientRect();
      const lb = l.getBoundingClientRect();
      return {
        open: l.matches(":popover-open"), expanded: r.querySelector(".p99-dd-btn").getAttribute("aria-expanded"), role: l.getAttribute("role"),
        radius: c.borderTopLeftRadius, padding: c.paddingTop, shadow: c.boxShadow !== "none",
        rowRadius: getComputedStyle(rows[0]).borderTopLeftRadius, rowHeight: Math.round(rows[0].getBoundingClientRect().height),
        selected: rows.map((x) => x.getAttribute("aria-selected")), tick: rows.map((x) => getComputedStyle(x.querySelector(".p99-dd-tick")).visibility),
        marks: rows.map((x) => !!x.firstElementChild.matches(".p99-dd-mark")), disabled: rows[3].getAttribute("aria-disabled"),
        below: lb.top >= b.bottom, wide: lb.width >= Math.max(b.width, 200) - 0.5, focus: r.activeElement && r.activeElement.id === rows[1].id,
      };
    });
    assert.deepEqual(look, { open: true, expanded: "true", role: "listbox", radius: "12px", padding: "6px", shadow: true, rowRadius: "999px", rowHeight: 34, selected: ["false", "true", "false", "false"], tick: ["hidden", "visible", "hidden", "hidden"], marks: [true, true, true, true], disabled: "true", below: true, wide: true, focus: true });
    await page.mouse.click(900, 650);
    assert.equal(await inside(page, (r) => r.querySelector(".p99-dd-list").matches(":popover-open")), false, "an outside click closes it");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the drop-down answers the keyboard: arrows move, disabled rows are skipped, typing jumps, Enter picks and fires change, Esc closes and gives the focus back", async () => {
  const { ctx, page, errors } = await open();
  try {
    await inside(page, (r) => r.querySelector(".p99-dd-btn").focus());
    await page.keyboard.press("ArrowDown");
    await opened(page);
    const at = () => inside(page, (r) => r.activeElement && r.activeElement.querySelector(".p99-dd-lab").textContent);
    assert.equal(await at(), "Feature", "opening starts on the chosen row");
    await page.keyboard.press("ArrowDown");
    assert.equal(await at(), "Task");
    await page.keyboard.press("ArrowDown");
    assert.equal(await at(), "Bug", "the disabled Video row is skipped and the list wraps");
    await page.keyboard.press("t");
    assert.equal(await at(), "Task", "typing a letter jumps to the row it starts");
    await page.keyboard.press("Enter");
    assert.deepEqual(await page.evaluate(() => [window.sel.value, window.changes]), ["task", ["task"]]);
    assert.deepEqual(await inside(page, (r) => [r.querySelector(".p99-dd-btn .p99-dd-lab").textContent, r.activeElement && r.activeElement.className, r.querySelector(".p99-dd-btn").getAttribute("aria-expanded")]), ["Task", "p99-dd-btn", "false"]);
    await page.keyboard.press("Enter");
    await opened(page);
    await page.keyboard.press("Escape");
    assert.deepEqual(await inside(page, (r) => [r.querySelector(".p99-dd-list").matches(":popover-open"), r.activeElement && r.activeElement.className]), [false, "p99-dd-btn"]);
    await page.evaluate(() => { window.sel.value = "bug"; });
    assert.equal(await inside(page, (r) => r.querySelector(".p99-dd-btn .p99-dd-lab").textContent), "Bug", "setting the select's value repaints the button");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("on touch every row of the drop-down is 44 pixels tall", async () => {
  const { ctx, page } = await open({ w: 390, touch: true });
  try {
    await inside(page, (r) => r.querySelector(".p99-dd-btn").click());
    await settled(page);
    const rows = await inside(page, (r) => [...r.querySelectorAll(".p99-dd-opt")].map((x) => Math.round(x.getBoundingClientRect().height)));
    assert.deepEqual(rows, [44, 44, 44, 44]);
  } finally {
    await ctx.close();
  }
});
