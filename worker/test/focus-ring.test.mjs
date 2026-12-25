import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { focusCss, lookCss } from "../src/look.js";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../src/web");
const files = readdirSync(WEB).filter((f) => /\.(css|js)$/.test(f)).sort();
const ROOTS = ["app-first.css", "front.css", "p99.css", "board-kit.js", "sheet.js", "avatar.js"];

const STATE = /:focus|:checked|\[aria-selected|\[aria-pressed=("?)true\1\]|\[aria-current|\[data-cursor\]|\[data-picked\]|\[data-selected\]|\.is-(?:selected|picked|cursor|over|lifted|drag|target)(?![\w-])|\.at(?![\w-])/;

function dropNot(sel) {
  let out = "";
  for (let i = 0; i < sel.length; i++) {
    if (sel.startsWith(":not(", i)) {
      let depth = 0, j = i + 4;
      for (; j < sel.length; j++) {
        if (sel[j] === "(") depth++;
        else if (sel[j] === ")" && --depth === 0) break;
      }
      i = j;
    } else out += sel[i];
  }
  return out;
}

function rules(file) {
  const text = readFileSync(join(WEB, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\$\{[^{}]*\}/g, "_");
  const found = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].split(/[`;]/).pop().replace(/\s+/g, " ").trim();
    if (selector) found.push({ file, selector, body: m[2] });
  }
  return found;
}

function layers(value) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function rings(body) {
  const found = [];
  for (const m of body.matchAll(/(?:^|[;\s])outline\s*:\s*([^;]+)/g)) {
    const v = m[1].trim();
    if (!/^(none|0)(\s*!important)?$/.test(v)) found.push(`outline: ${v}`);
  }
  for (const m of body.matchAll(/(?:^|[;\s])box-shadow\s*:\s*([^;]+)/g)) {
    for (const layer of layers(m[1])) {
      const r = /^(?:inset\s+)?0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+(\d*\.?\d+)px\b/.exec(layer);
      if (r && Number(r[1]) > 0) found.push(`box-shadow: ${layer}`);
    }
  }
  return found;
}

const all = files.flatMap(rules);
const stated = all.filter((r) => STATE.test(dropNot(r.selector)));

test("the ring finder sees an outline and a ring shadow, and nothing else", () => {
  assert.deepEqual(rings("outline:2px solid red"), ["outline: 2px solid red"]);
  assert.deepEqual(rings("box-shadow:inset 0 0 0 2.5px var(--w-blue),0 10px 24px rgba(0,0,0,.2)"), ["box-shadow: inset 0 0 0 2.5px var(--w-blue)"]);
  assert.deepEqual(rings("outline: none; outline-offset: 2px; box-shadow: 0 6px 20px #0003"), []);
  assert.ok(STATE.test(".app-digits > i.at") && STATE.test(".p99-chip[aria-pressed=true]") && !STATE.test(dropNot(".p99-chip:not([aria-pressed=true])")));
});

test("the stylesheets are read and their focus and selected rules found", () => {
  for (const f of [...ROOTS, "app.css"]) assert.ok(files.includes(f), `${f} is read`);
  assert.ok(stated.length >= 60, `only ${stated.length} focus or selected rules found`);
  for (const f of ["board.js", "p99.css", "app.css", "front.css", "app-first.css"]) {
    assert.ok(stated.some((r) => r.file === f), `${f} has focus or selected rules`);
  }
});

test("the one focus ring is 2 px of the focus colour, and every page, the board, the open card and the panel carry it", () => {
  const ring = focusCss();
  assert.match(ring, /:focus-visible[^{]*\{outline:2px solid var\(--d-focus\)!important;outline-offset:2px\}/);
  assert.ok(lookCss(readFileSync(join(WEB, "look.json"), "utf8")).includes(focusCss(":host ")), "the panel and, through its tokens, every page");
  const text = (f) => readFileSync(join(WEB, f), "utf8");
  assert.ok(text("board-kit.js").includes("${FOCUS_CSS}"), "the board");
  assert.ok(text("sheet.js").includes('(o.shared || "")') && text("front.js").includes("shared: FOCUS_CSS + PROJECT_CSS") && text("app.js").includes("shared: FOCUS_CSS + PROJECT_CSS"), "the open card");
});

test("no rule hides the focus ring, and a ring on a focused or selected thing is drawn in the shared colours", () => {
  const hides = all.filter((r) => /:focus-visible/.test(dropNot(r.selector)) && /(?:^|[;\s])outline\s*:\s*(none|0)\b/.test(r.body)).map((r) => `${r.file}: ${r.selector}`);
  assert.deepEqual(hides, []);
  const bad = stated.flatMap((r) => rings(r.body).filter((ring) => !/var\(--(?:d|w|p99)-/.test(ring)).map((ring) => `${r.file}: ${r.selector} { ${ring} }`));
  assert.deepEqual(bad, []);
});
