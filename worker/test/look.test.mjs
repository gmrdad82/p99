import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { EARLY, darkCss, hex, lookCss, lookDark, lookModule } from "../src/look.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(repo, path), "utf8");
const raw = read("worker/src/web/look.json");
const look = JSON.parse(raw);
const sheet = lookCss(raw);
const valueIn = (block, name) => new RegExp(`--w-${name.replace(/_/g, "-")}:(#[0-9a-f]{6});`).exec(block)?.[1];

const app = [];
const BOARD = ["worker/src/web/board-kit.js", "worker/src/web/board-frame.js", "worker/src/web/board.js"];
const boardText = () => BOARD.map(read).join("\n");
const web = [...BOARD, "worker/src/web/app.js", "worker/src/web/sheet.js", "worker/src/web/app.css", "worker/src/web/app-first.css", "worker/src/web/panel.js"];

test("the board, the card sheet and the panel follow the Look setting: Light, Dark, or Auto by the system", () => {
  for (const [name, colour] of Object.entries(look.colors)) assert.equal(valueIn(sheet, name), hex(colour), name);
  assert.equal(valueIn(sheet, "blue"), "#114aff");
  assert.equal(valueIn(sheet, "ink"), "#0b0c10");
  assert.equal(valueIn(sheet, "white"), "#ffffff");
  assert.doesNotMatch(sheet, /prefers-color-scheme/, "light is the default until the Look says otherwise");

  const darkVars = lookDark(raw);
  for (const [name, colour] of Object.entries(look.dark)) assert.equal(valueIn(darkVars, name), hex(colour), `dark ${name}`);

  const door = read("worker/src/door.js").replace(/\s+/g, "");
  const kept = (stored) => {
    const data = {};
    new Function("document", "localStorage", "addEventListener", EARLY)({ documentElement: { dataset: data } }, { getItem: (k) => stored[k] ?? null }, () => {});
    return [data.look, data.font, data.codeFont];
  };
  assert.deepEqual(kept({}), ["auto", "default", "jetbrains-mono"], "nothing saved is the system's look and the app's own fonts");
  assert.deepEqual(kept({ "p99:look": "dark", "p99:font": "system" }), ["dark", "system", "jetbrains-mono"]);
  assert.deepEqual(kept({ "p99:code-font": "system" }), ["auto", "default", "system"], "the two fonts are independent");
  assert.deepEqual(kept({ "p99:look": "blue", "p99:font": "Papyrus", "p99:code-font": "Courier" }), ["auto", "default", "jetbrains-mono"], "a word it does not know is nothing");
  const rules = darkCss(raw);
  assert.ok(rules.startsWith(":root[data-look=dark],:root[data-look=dark] p99-root{" + darkVars), "Dark sets the dark colours on the page, the board and the card sheet");
  assert.ok(rules.includes("@media (prefers-color-scheme:dark){:root[data-look=auto],:root[data-look=auto] p99-root{" + darkVars), "Match system follows the system");
  assert.equal(rules.split("color-scheme:dark}").length, 3, "with the dark scheme");
  assert.match(door, /"first.css":\{source:TOKENS\+firstStyle\+DARK_CSS/);

  const front = read("worker/src/web/front.js");
  assert.match(front, /showBoard\("app-board front-host"/, "the board host takes the Look");
  assert.match(front, /K\.card\("app-sheet front-host"/, "the card sheet and its panel take the Look");

  const [board, sheetCode] = [boardText(), read("worker/src/web/sheet.js")].map((text) => text.replace(/\s+/g, ""));
  for (const code of [board, sheetCode]) assert.ok(!code.includes("@media(prefers-color-scheme:dark)"), "the board and the sheet follow the Look, not the system alone");
  assert.ok(board.includes("color:var(--d-ink)") && board.includes("background:var(--d-ground)"), "the board draws from the board tokens");
  const first = read("worker/src/web/app-first.css").replace(/\s+/g, "");
  const tokens = (sel) => [...first.matchAll(/(?<=^|\})([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1] === sel && m[2].includes("--d-ground"))?.[2] || "";
  const light = tokens(":root"), darkT = tokens(":root[data-look=dark]");
  for (const name of ["ground", "panel", "ink", "soft", "faint", "accent", "hair", "lane", "rail"]) {
    assert.match(light, new RegExp(`--d-${name}:#`), `light ${name}`);
    assert.match(darkT, new RegExp(`--d-${name}:#`), `dark ${name}`);
  }
  assert.ok(first.includes("@media(prefers-color-scheme:dark){:root:not([data-look=light]):not([data-look=dark]),:root[data-look=auto]{"), "Auto follows the system for the board tokens");
  assert.ok(sheetCode.includes("color:light-dark(color-mix(insrgb,var(--k)80%,#000),color-mix(insrgb,var(--k)50%,#fff))"));
});

test("the web gets the window's lane names, words, sizes and keys from the same file", async () => {
  const served = (await import("data:text/javascript," + encodeURIComponent(lookModule(raw)))).default;
  for (const part of ["lanes", "words", "sizes", "keys"]) assert.deepEqual(served[part], look[part], part);
  assert.deepEqual(served.lanes.verbs, ["TRIAGE", "PLAN", "BUILD", "TEST", "SHIP", "DONE"]);
});

test("neither the window nor the web keeps a second copy of a shared word, lane or colour", () => {
  const words = ["TRIAGE", look.words.search, look.words.unassigned, look.words.no_match, look.keys.projects[1], look.keys.lane[1], look.words.filter_project];
  for (const path of [...app, ...web]) {
    const code = read(path).split("#[cfg(test)]")[0];
    for (const word of words) assert.ok(!code.includes(`"${word}"`), `${path} spells out ${word}`);
  }
  for (const name of ["ink", "blue", "red", "green", "muted"]) {
    const literal = look.colors[name].map((c) => c.toFixed(3)).join(", ");
    for (const path of app) assert.ok(!read(path).includes(`pub const ${name.toUpperCase()}: Rgb = [`), `${path} defines ${name} again (${literal})`);
  }
  for (const path of [...BOARD, "worker/src/web/app.css", "worker/src/web/p99.css"]) {
    const css = read(path).toLowerCase();
    for (const name of ["muted", "soft", "faint", "hover"]) assert.ok(!css.includes(hex(look.colors[name])), `${path} repeats ${name} as a literal`);
  }
});

test("the board page, the card panel and sign-in all take their colours from the shared variables", () => {
  const panel = read("worker/src/web/p99.css");
  for (const name of ["base", "ink", "rule", "control", "blue", "red"]) assert.match(panel, new RegExp(`--p99-${name}: var\\(--w-[a-z]+\\);`), name);
  const standalone = read("worker/src/standalone.js");
  assert.match(standalone, /TOKENS \+ firstStyle \+ DARK_CSS/, "sign-in is styled from the panel's tokens, which carry the shared variables");
  assert.match(read("worker/src/shell.js"), /lookCss\(lookSource\) \+ cssSource/);
});

test("the bundle uploads the shared file and its reader", () => {
  const bundle = read("src/bundle.rs");
  for (const name of ['worker!("look.js", ES)', 'worker!("web/look.json", TEXT)']) assert.ok(bundle.includes(name), name);
});

test("the card stripe and the kind marks draw the window's kind colours from look.json, light and dark", async () => {
  const { KIND_LIFT, lifted } = await import("../src/look.js");
  const theme = read("ui/qml/P99/Theme.qml");
  const listed = JSON.parse(/kindRgb: (\[\[.*?\]\])/.exec(theme)[1]);
  assert.deepEqual(listed, look.tints.kinds, "Theme.qml kindRgb is look.json tints.kinds");
  assert.match(theme, new RegExp(`rgb\\(kindRgb\\[at\\], dark \\? ${KIND_LIFT} : 0\\)`), "the window lifts dark kinds by the same amount");
  assert.match(theme, /kinds: \["bug", "feature", "improvement", "question", "task", "video"\]/);
  const served = (await import("data:text/javascript," + encodeURIComponent(lookModule(raw)))).default;
  assert.deepEqual(served.kinds, look.tints.kinds.map(hex));
  assert.deepEqual(served.kindsDark, look.tints.kinds.map((c) => hex(lifted(c, KIND_LIFT))));
  const board = boardText();
  assert.match(board, /const KINDS = \["bug", "feature", "improvement", "question", "task", "video"\];/);
  assert.match(board, /"light-dark\(" \+ look\.kinds\[i\] \+ "," \+ look\.kindsDark\[i\] \+ "\)"/);
  for (const path of [...BOARD, "worker/src/web/app-first.css"]) assert.doesNotMatch(read(path), /--d-k-(bug|feature|improvement|ask|task|video)/, `${path} keeps a second copy of a kind colour`);
});

test("the card outline mixes a space's colour toward the edge colour by one share, in the window and on the web", () => {
  const theme = read("ui/qml/P99/Theme.qml");
  const share = Number(/spaceEdgeShare: ([0-9.]+)/.exec(theme)[1]);
  assert.equal(share, look.sizes.space_edge, "Theme.qml spaceEdgeShare is look.json sizes.space_edge");
  assert.ok(share >= 0.3 && share <= 0.45);
  const board = boardText();
  assert.match(board, /Math\.round\(look\.sizes\.space_edge \* 100\) \+ "%,var\(--d-hair\)\)"/);
  assert.match(theme, /spaceAccent\(tint\)/);
});
