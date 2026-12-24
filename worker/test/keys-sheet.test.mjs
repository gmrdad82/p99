import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./sheet-stage.mjs";
import { openSpaces, inBoard } from "./spaces-stage.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const board = ["board-kit.js", "board-frame.js", "board.js"].map((name) => readFileSync(join(root, "src/web", name), "utf8")).join("\n");
const look = JSON.parse(readFileSync(join(root, "src/web/look.json"), "utf8"));
const NAMES = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", enter: "Enter", home: "Home", end: "End", pgdn: "PageDown", pgup: "PageUp", esc: "Escape", space: " " };

function listed() {
  const at = board.indexOf("export const KEY_GROUPS = ");
  const text = board.slice(at + "export const KEY_GROUPS = ".length, board.indexOf("];\n", at) + 1);
  return new Function("return " + text)();
}

function tokens(keys) {
  return String(keys).replace("shift+a", "A").replace(/shift ([A-Z])/, "$1").split(/\s+/).filter(Boolean).flatMap((x) => (x === "1–9" ? [..."123456789"] : [NAMES[x] || x])).filter((x) => x !== "–");
}

test("the web's ? overlay lists every key the board handles, in the app's groups, and handles every key it lists", () => {
  const start = board.indexOf("function hotkeys(e) {");
  const hot = board.slice(start, board.indexOf("\n}\n", start));
  const handled = new Set([...hot.matchAll(/e\.key === "([^"]+)"/g)].map((m) => m[1]));
  const ids = new Set([...hot.matchAll(/look\.keys\.(\w+)/g)].map((m) => m[1]));
  const tools = new Function("return " + /const TOOLS = (\[[^\]]*\])/.exec(board)[1])();
  for (const id of [...ids, ...tools]) for (const k of tokens(look.keys[id][0])) handled.add(k);
  for (const k of Object.keys(new Function("return " + /const steps = (\{[^}]*\})/.exec(hot)[1])())) handled.add(k);
  for (const d of "123456789") handled.add(d);
  const groups = listed();
  assert.deepEqual(groups.map((g) => g[0]), ["Board and moving around", "Cards", "Selection", "Search and filters", "Spaces", "Window and settings", "This overlay"]);
  const rows = groups.flatMap((g) => g[1]);
  const shown = new Set();
  for (const r of rows) {
    const keys = Array.isArray(r) ? r[0] : look.keys[r][0];
    for (const k of tokens(keys)) {
      if (k === "ctrl" || k === "click") continue;
      assert.ok(handled.has(k), `${JSON.stringify(r)} lists ${k}, which the board does not handle`);
      shown.add(k);
    }
  }
  for (const id of [...ids, ...tools]) assert.ok(rows.includes(id), `${id} is handled but not listed`);
  for (const k of handled) assert.ok(shown.has(k) || /^[7-9]$/.test(k), `${k} is handled but not listed`);
  const said = rows.map((r) => (Array.isArray(r) ? r[1] : look.keys[r][1])).join(" ");
  assert.doesNotMatch(said, /\b(check|cross)/i);
});

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

for (const scheme of ["light", "dark"]) {
  test(`${scheme}: ? opens the keyboard shortcuts in groups with drawn marks, and ? or Esc closes them`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width: 1400, height: 900, look: scheme });
    try {
      await page.keyboard.press("Shift+Slash");
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".keysheet"));
      const seen = await inBoard(page, (r) => {
        const s = r.querySelector(".keysheet");
        const d = s.closest(".dialog");
        return {
          groups: [...s.querySelectorAll(".keygroup")].map((g) => g.dataset.group),
          ids: [...s.querySelectorAll("[data-key-id]")].map((x) => x.dataset.keyId),
          marks: s.querySelectorAll(".says .p99-tick.check, .says .p99-tick.cross").length,
          text: s.textContent,
          bg: getComputedStyle(d).backgroundColor,
          panel: getComputedStyle(d).getPropertyValue("--d-panel"),
        };
      });
      assert.equal(seen.groups.length, 7, JSON.stringify(seen.groups));
      for (const id of ["step", "mark_card", "pick", "sheet", "space_all"]) assert.ok(seen.ids.includes(id), id);
      assert.equal(seen.marks, 2, "✓ and ✗ are the board's own marks");
      assert.doesNotMatch(seen.text, /\b(check|cross)/i);
      await page.keyboard.press("Shift+Slash");
      await page.waitForFunction(() => !document.querySelector("p99-root.app-board").shadowRoot.querySelector(".keysheet"));
      await page.keyboard.press("Shift+Slash");
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".keysheet"));
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("p99-root.app-board").shadowRoot.querySelector(".keysheet"));
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}
