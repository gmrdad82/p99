import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch, repo } from "./sheet-stage.mjs";

const web = join(repo, "worker", "src", "web");
const sheet = readFileSync(join(web, "sheet.js"), "utf8");
const sources = readdirSync(web).filter((f) => f.endsWith(".js") && f !== "sheet.js").map((f) => ({ file: f, text: readFileSync(join(web, f), "utf8") }));

const NET = /(?<![\w.])(call|api|door|ask|boardCall|fetch)\(|\b(?:M|ctx|B\.ctx)\.(?:call|join|signOut|addProject|team)\(|new XMLHttpRequest/;
const BY_HAND = [
  ["front.js", "full.disabled = user.disabled = ctl.button.disabled = false;", "the profile's fields open once the profile has loaded"],
  ["front.js", "ctl.button.disabled = true;", "the picture button waits for the profile to load"],
];
const QUIET = [
  ["keep.now();", "an autosave form without a button shows its own saving dot"],
  ["apply();", "the list's search shows its own spinner while it reads"],
  ["carry(e, x.url, x.name)", "a space switch fades to the next space under the page's own glow"],
  ["pinCard(c, !c.pinned)", "a pin paints at once and undoes itself on failure"],
  ["seenCard(c)", "seen paints at once with its undo"],
  ["toggleReact(", "a reaction paints at once and undoes itself on failure"],
  ["send(null)", "clearing a due day paints at once and undoes itself on failure"],
  ['dropCard(c, said) : setMark(c, "cross", said)', "a mark paints at once and the sheet closes"],
  ['box.hasAttribute("data-failed")', "a small picture tried again goes back to its empty place until it arrives"],
  ["item(r.key)", "opening a card shows its skeleton while it reads"],
  ["item(c.key)", "opening a card shows its skeleton while it reads"],
  ["item(i.duplicate_of)", "opening a card shows its skeleton while it reads"],
  ["list(Object.assign({}, S.list || f, { scope: t }))", "opening a list shows its skeleton while it reads"],
  ["list(S.list || defaultList())", "opening a list shows its skeleton while it reads"],
];

function skipString(s, i) {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === q) return j;
  }
  return s.length;
}

function chunk(s, from) {
  let depth = 0, opened = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "`") { i = skipString(s, i); continue; }
    if (c === "(" || c === "{" || c === "[") { depth++; opened = true; continue; }
    if (c === ")" || c === "}" || c === "]") {
      depth--;
      if (depth < 0) return s.slice(from, i);
      if (depth === 0 && opened && /^\s*(?:[;,\n)]|$)/.test(s.slice(i + 1, i + 3))) return s.slice(from, i + 1);
      continue;
    }
    if (depth === 0 && (c === ";" || c === "\n" || c === ",") && opened) return s.slice(from, i);
  }
  return s.slice(from);
}

function defined(text, name) {
  const re = new RegExp(`(?:function\\s+${name}\\s*\\(|(?:const|let)\\s+${name}\\s*=\\s*|\\b${name}\\s*:\\s*(?=\\(|\\w+\\s*=>))`, "g");
  const out = [];
  for (const m of text.matchAll(re)) out.push(chunk(text, m.index + m[0].length - (m[0].endsWith("(") ? 1 : 0)));
  return out;
}

function reach(text, body, depth, seen = new Set()) {
  const out = { net: NET.test(body), pressed: /\bpressing\(/.test(body) };
  if (depth === 0 || out.pressed) return out;
  for (const m of body.matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(/g)) {
    const name = m[1];
    if (seen.has(name) || /^(if|for|while|switch|return|function|catch|h|say|t|then|Promise|setTimeout|requestAnimationFrame|String|Number|Array|Object|JSON|Math|encodeURIComponent|enc)$/.test(name)) continue;
    seen.add(name);
    for (const def of defined(text, name)) {
      const got = reach(text, def, depth - 1, seen);
      out.net = out.net || got.net;
      out.pressed = out.pressed || got.pressed;
    }
  }
  return out;
}

function handlers(text) {
  const out = [];
  const starts = /addEventListener\("(submit|click)",\s*|\bonsubmit\s*[:=]\s*|\bonclick\s*:\s*/g;
  for (const m of text.matchAll(starts)) out.push({ at: m.index, kind: m[1] || (m[0].includes("submit") ? "submit" : "click"), body: chunk(text, m.index + m[0].length) });
  return out;
}

export function unwired(files = sources) {
  const wrong = [];
  for (const { file, text } of files) {
    for (const m of text.matchAll(/^.*\.disabled\s*=\s*(?:true|false)\b.*$/gm)) {
      const line = m[0].trim();
      if (!BY_HAND.some(([f, l]) => f === file && line === l)) wrong.push(`${file}: a button turned off by hand around a request, use pressing(): ${line}`);
    }
    for (const h of handlers(text)) {
      if (QUIET.some(([snippet]) => h.body.includes(snippet) && !NET.test(h.body))) continue;
      const r = reach(text, h.body, 1);
      if (r.net && !r.pressed) wrong.push(`${file}: a ${h.kind} that reaches the network without pressing(): ${h.body.slice(0, 120).replace(/\s+/g, " ")}`);
    }
  }
  return wrong;
}

test("every web button or form that reaches the network goes through pressing()", () => {
  assert.deepEqual(unwired(), []);
});

test("the scan fails a new button that posts without pressing()", () => {
  const fresh = [
    { file: "new.js", text: 'function send() {\n  return call("POST", "/x", "{}");\n}\nconst b = h("button", { type: "button", onclick: () => send() });\n' },
    { file: "new2.js", text: 'form.addEventListener("submit", (e) => {\n  e.preventDefault();\n  go.disabled = true;\n  api("PATCH", "/me", {}).then(() => { go.disabled = false; });\n});\n' },
    { file: "ok.js", text: 'function send(b) {\n  return pressing(b, () => call("POST", "/x", "{}"));\n}\nconst b = h("button", { type: "button", onclick: (e) => send(e.currentTarget) });\n' },
  ];
  const wrong = unwired(fresh);
  assert.ok(wrong.some((w) => w.startsWith("new.js: a click")), wrong.join("\n"));
  assert.ok(wrong.some((w) => w.startsWith("new2.js: a button turned off by hand")), wrong.join("\n"));
  assert.ok(wrong.some((w) => w.startsWith("new2.js: a submit")), wrong.join("\n"));
  assert.ok(!wrong.some((w) => w.startsWith("ok.js")), wrong.join("\n"));
});

test("the busy look is eased, never stepped, and stands still when the device asks for less motion", () => {
  const css = /export const PRESS_CSS = `([^`]*)`/.exec(sheet)[1];
  assert.match(css, /animation:p99-press 1\.2s cubic-bezier/);
  assert.match(css, /animation:p99-breathe \.6s cubic-bezier[^;]*alternate/);
  assert.match(css, /\.p99-press-t::after\{[^}]*width:max\(10\*var\(--u\),30%\);height:calc\(2\*var\(--u\)\);border-radius:var\(--d-r-pill\);[^}]*opacity:\.85;[^}]*animation:p99-press-bar \.6s ease-in-out infinite alternate/);
  assert.match(css, /@keyframes p99-press-bar\{from\{left:0\}to\{left:calc\(100% - max\(10\*var\(--u\),30%\)\)\}\}/);
  assert.doesNotMatch(css, /steps\(/);
  const calm = /@media \(prefers-reduced-motion:reduce\)\{(.*)\}/.exec(css)[1];
  assert.equal((calm.match(/animation:none/g) || []).length, 3, "the shimmer, the bar and the breathing stop");
  assert.doesNotMatch(calm, /transform|translate|scale/);
});

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function bench() {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 400 } });
  const page = await ctx.newPage();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: '<!doctype html><html><body><form id="f"><input name="q"><button id="b" type="submit" style="padding:8px 20px;background:#4b44d6;color:#fff;border:0;border-radius:99px">Send invite</button></form><script type="module">import * as s from "/_p99/sheet.js"; window.S = s; window.ready = true;</script></body></html>' });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/");
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => {
    window.runs = 0;
    window.settle = null;
    window.press = (limit) => window.S.pressing(document.getElementById("b"), () => { window.runs++; return new Promise((ok, no) => { window.settle = { ok, no }; }); }, limit);
    document.getElementById("f").addEventListener("submit", (e) => { e.preventDefault(); window.press(); });
  });
  return { ctx, page };
}

const look = () => {
  const b = document.getElementById("b");
  return { disabled: b.disabled, busy: b.getAttribute("data-busy"), aria: b.getAttribute("aria-busy"), width: b.getBoundingClientRect().width, text: b.textContent, runs: window.runs, shimmer: !!b.querySelector(".p99-press-t") && getComputedStyle(b.querySelector(".p99-press-t")).animationName, bar: !!b.querySelector(".p99-press-t") && getComputedStyle(b.querySelector(".p99-press-t"), "::after").animationName, height: b.getBoundingClientRect().height };
};
const state = (page) => page.evaluate(look);
const watch = (page) => page.evaluate(() => {
  const b = document.getElementById("b");
  window.seen = { t0: null, on: null, off: null };
  new MutationObserver(() => {
    const at = performance.now();
    if (b.getAttribute("data-busy") === "on" && window.seen.on === null) {
      window.seen.on = at;
      if (window.whenOn) window.whenOn();
    } else if (!b.hasAttribute("data-busy") && window.seen.off === null) window.seen.off = at;
  }).observe(b, { attributes: true, attributeFilter: ["data-busy"] });
});
const seenOf = (page) => page.evaluate(() => window.seen);

test("a pressed button turns busy at once, shows its shimmer after 150 ms, holds it 300 ms and comes back on success", async () => {
  const { ctx, page } = await bench();
  const before = await state(page);
  await watch(page);
  const now = await page.evaluate((read) => {
    window.whenOn = () => { window.shown = (0, eval)(read)(); window.settle.ok(); };
    window.seen.t0 = performance.now();
    window.press();
    return (0, eval)(read)();
  }, "(" + String(look) + ")");
  assert.equal(now.disabled, true);
  assert.equal(now.aria, "true");
  assert.equal(now.busy, "");
  assert.equal(now.width, before.width, "the width stays");
  await page.waitForFunction(() => window.seen.off !== null, null, { timeout: 5000 });
  const seen = await seenOf(page);
  assert.ok(seen.on - seen.t0 >= 149, `no shimmer before 150 ms: it showed after ${seen.on - seen.t0} ms`);
  const on = await page.evaluate(() => window.shown);
  assert.equal(on.busy, "on");
  assert.equal(on.shimmer, "p99-press");
  assert.equal(on.bar, "p99-press-bar", "the bar slides under the label");
  assert.equal(on.height, before.height, "the height stays");
  assert.equal(on.text, before.text);
  assert.ok(Math.abs(on.width - before.width) < 0.5, "the width stays while it shimmers");
  assert.ok(seen.off - seen.on >= 299, `held at least 300 ms once shown: it held ${seen.off - seen.on} ms after an answer that came at once`);
  const back = await state(page);
  assert.deepEqual([back.disabled, back.aria, back.text, back.shimmer], [false, null, before.text, false]);
  await ctx.close();
});

test("a quick answer never shows the shimmer", async () => {
  const { ctx, page } = await bench();
  await watch(page);
  await page.evaluate(() => { window.press(); setTimeout(() => window.settle.ok(), 40); });
  await page.waitForFunction(() => window.seen.off !== null, null, { timeout: 5000 });
  const s = await state(page);
  assert.deepEqual([s.disabled, s.busy], [false, null]);
  assert.equal((await seenOf(page)).on, null, "the shimmer never showed");
  await ctx.close();
});

test("a second press, Enter in the form and a click all wait for the first", async () => {
  const { ctx, page } = await bench();
  await page.evaluate(() => { window.press(); });
  assert.equal(await page.evaluate(() => window.press()), null);
  await page.evaluate(() => document.getElementById("f").requestSubmit());
  await page.locator("input[name=q]").press("Enter");
  await page.locator("#b").click({ force: true });
  assert.equal((await state(page)).runs, 1);
  await page.evaluate(() => window.settle.ok());
  await page.waitForFunction(() => !document.getElementById("b").disabled);
  await page.locator("input[name=q]").press("Enter");
  assert.equal((await state(page)).runs, 2);
  await ctx.close();
});

test("a failure brings the button back", async () => {
  const { ctx, page } = await bench();
  await page.evaluate(() => { window.got = null; window.press().catch((e) => { window.got = e.message; }); });
  await page.waitForFunction(() => document.getElementById("b").getAttribute("data-busy") === "on");
  await page.evaluate(() => window.settle.no(new Error("refused")));
  await page.waitForFunction(() => !document.getElementById("b").hasAttribute("data-busy"), null, { timeout: 2000 });
  const s = await state(page);
  assert.deepEqual([s.disabled, s.aria, await page.evaluate(() => window.got)], [false, null, "refused"]);
  await ctx.close();
});

test("a request that never answers gives the button back at the limit", async () => {
  const { ctx, page } = await bench();
  await watch(page);
  await page.evaluate(() => { window.seen.t0 = performance.now(); window.press(500); });
  await page.waitForFunction(() => window.seen.off !== null, null, { timeout: 5000 });
  const seen = await seenOf(page);
  assert.ok(seen.on !== null && seen.on < seen.off, "it shimmers while it waits");
  assert.ok(seen.off - seen.t0 >= 499, `it comes back at the limit, not before: ${seen.off - seen.t0} ms`);
  const s = await state(page);
  assert.deepEqual([s.disabled, s.busy], [false, null]);
  assert.ok(/PRESS_LIMIT = 30000/.test(sheet), "the default limit is 30 s");
  await ctx.close();
});

test("with less motion a busy button shows its bar under the label without moving, and moves again when the setting goes", async () => {
  const { ctx, page } = await bench();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => { window.press(); });
  await page.waitForFunction(() => document.getElementById("b").getAttribute("data-busy") === "on");
  const still = await state(page);
  assert.deepEqual([still.shimmer, still.bar, still.disabled], ["none", "none", true]);
  const seen = await page.evaluate(() => {
    const t = document.querySelector("#b .p99-press-t"), bar = getComputedStyle(t, "::after");
    return [parseFloat(bar.width) / t.getBoundingClientRect().width, getComputedStyle(t).webkitTextFillColor];
  });
  assert.ok(seen[0] > 0.98, "the bar runs the whole label");
  assert.notEqual(seen[1], "rgba(0, 0, 0, 0)", "the label is drawn");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal((await state(page)).shimmer, "p99-press");
  await page.evaluate(() => window.settle.ok());
  await ctx.close();
});
