import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLAUDE_PATH, CLAUDE_SVG, CLAUDE_VIEW, claudeMark } from "../src/web/claude.js";
import { composeDigest, mergeCards } from "../src/digest.js";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(repo, path), "utf8");
const ADA = { name: "Ada Lovelace", username: "ada", agent: true, via: "acme" };
const GRACE = { name: "Grace Hopper", username: "grace", agent: false, via: null };
const LOGO = /<svg [^>]*viewBox="200 213 1597 1598"[^>]*role="img"[^>]*aria-label="via Claude Code"[^>]*><path fill="#D97757"[^>]* d="M631 1783 l/;

test("the logo is the vendored Claude Code mark: its one path, view box and colour", () => {
  const master = read("assets/marks/claude-code.svg");
  assert.equal(/ d="([^"]+)"/.exec(master)[1], CLAUDE_PATH);
  assert.equal(/viewBox="([^"]+)"/.exec(master)[1], CLAUDE_VIEW);
  assert.match(master, /fill="#D97757"/);
  assert.match(CLAUDE_SVG, LOGO);
  assert.equal((CLAUDE_PATH.match(/[Mm]/g) || []).length, 1, "one outline");
});

test("an agent's comment, change and filing carry the logo with its label; a person's carry none", () => {
  assert.match(claudeMark(ADA), LOGO, "a comment's author through Claude");
  assert.match(claudeMark("Ada Lovelace", true), LOGO, "an event's actor through Claude");
  assert.equal(claudeMark(GRACE), "");
  assert.equal(claudeMark("Grace Hopper", false), "");
  assert.equal(claudeMark(null), "");
});

test("the board and the card page draw every name through the logo, never the old glyph", () => {
  const panel = read("worker/src/web/panel.js");
  assert.match(panel, /import \{ claudeMark \} from "\/_p99\/claude\.js\?v=__P99_VERSION__";/);
  assert.match(panel, /const mark = claudeMark\(p, agent\);\n\s+if \(!mark\) return \[nameOf\(p\)\];/);
  assert.match(panel, /return \[nameOf\(p\), ai, label \?/, "the gap is the logo's own margin, no space glyph");
  assert.match(panel, /ai\.innerHTML = mark;/);
  assert.equal(panel.includes("✻"), false);
  assert.match(read("worker/src/shell.js"), /"claude\.js": \{ source: claudeSource, type: JS_TYPE \}/);
  assert.match(read("worker/src/web/p99.css"), /\.p99-ai \{[^}]*width: 0\.9em; height: 0\.9em; margin: 0 0\.3em; vertical-align: -0\.1em;/, "the logo stands a touch above the cap height with a clear gap each side");
});

test("the web board names Claude only in the spark's own label, so the word never stands without the spark", () => {
  const web = "worker/src/web";
  const said = [];
  for (const name of readdirSync(join(repo, web)).filter((n) => /\.(js|css|json)$/.test(n)).sort())
    read(join(web, name)).split("\n").forEach((line) => { if (/Claude/.test(line)) said.push(name + ": " + line.trim().slice(0, 60)); });
  assert.deepEqual(said, [
    "board.js: agent: \"Claude acted for this person\",",
    "claude.js: const CLAUDE_LABEL = \"via Claude Code\";",
    "panel.js: through: \"{who}, through Claude\",",
  ]);
  const board = read(join(web, "board.js"));
  assert.match(board, /function spark\(\) \{\n\s+const e = h\("span", \{ class: "spark", title: t\("agent"\), html: CLAUDE_SVG \}\);/);
  assert.match(read(join(web, "panel.js")), /const ai = h\("span", \{ class: "p99-ai", title: say\("through", \{ who: nameOf\(p\) \}\)/);
});

test("the app's inline spark is the same mark, with room under it for the text's descent", () => {
  const master = read("assets/marks/claude-code.svg");
  const inline = read("ui/qml/P99/marks/claude-code-inline.svg");
  assert.equal(/ d="([^"]+)"/.exec(inline)[1], CLAUDE_PATH);
  assert.match(inline, /fill="#D97757"/);
  assert.equal(inline.replace(/viewBox="[^"]+"/, ""), read("ui/qml/P99/marks/claude-code.svg").replace(/viewBox="[^"]+"/, ""));
  assert.equal(/viewBox="([^"]+)"/.exec(inline)[1], "0 213 1797 2127");
  assert.equal(/viewBox="([^"]+)"/.exec(master)[1], "200 213 1597 1598");
});

function digestOf(actor, base) {
  const cards = new Map([[7, { id: 7, key: "BUG-7", title: "Cart is empty", host: "shop.example.com", project: "Shop", lane: "In progress", link: "https://shop.example.com/BUG-7" }]]);
  const entries = mergeCards([{ id: 1, item_id: 7, detail: { what: "comment", actor, body: "Checked the cart service." } }], cards);
  return composeDigest({ to: "grace@example.com", entries, space: "Shop", offLink: null, theme: null, base });
}

test("an agent's mail shows the logo as a picture from the space, with the glyph as its words", () => {
  const mail = digestOf({ name: "Ada Lovelace", agent: true }, "https://p99.example.com");
  assert.match(mail.html, /<img src="https:\/\/p99\.example\.com\/_p99\/art\/claude-code-64\.png" width="14" height="14" alt="✻"[^>]* aria-label="via Claude Code" style="[^"]*width:0\.9em;height:0\.9em;margin:0 0\.3em 0 0\.05em;/);
  assert.equal(mail.html.includes("<span style=\"color:#d97757\""), false);
  assert.match(mail.text, /Ada ✻/);
  assert.match(mail.subject, /^Ada ✻ commented on BUG-7/);
  const person = digestOf({ name: "Grace Hopper", agent: false }, "https://p99.example.com");
  assert.equal(person.html.includes("claude-code"), false);
  const away = digestOf({ name: "Ada Lovelace", agent: true }, null);
  assert.match(away.html, /<span style="color:#d97757" title="via Claude Code" aria-label="via Claude Code">✻<\/span>/);
});
