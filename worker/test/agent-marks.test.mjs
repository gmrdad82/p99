import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENTS, agentFor, agentOf, agentSaid, agentSvg } from "../src/web/agents.js";
import { composeDigest, mergeCards } from "../src/digest.js";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(repo, path), "utf8");
const ADA = { name: "Ada Lovelace", username: "ada", agent: true, via: "acme" };
const GRACE = { name: "Grace Hopper", username: "grace", agent: false, via: null };

const table = JSON.parse(read("core/agents.json"));
const [CLAUDE, OPENAI] = table;

test("the web and the app carry the one table of agents, and every mark file draws its path", () => {
  assert.deepEqual(AGENTS, table, "run bin/agents");
  assert.equal(read("worker/src/agents.js"), read("worker/src/web/agents.js"), "run bin/agents");
  const app = /^var AGENTS = (.*);$/m.exec(read("ui/qml/P99/Agents.js"))[1];
  assert.deepEqual(JSON.parse(app), table, "run bin/agents");
  for (const agent of table) {
    const svg = agent.picture.replace("-64.png", ".svg");
    for (const file of [`assets/marks/${svg}`, `ui/qml/P99/marks/${svg}`]) {
      assert.equal(/ d="([^"]+)"/.exec(read(file))[1], agent.path, file);
      assert.equal(/viewBox="([^"]+)"/.exec(read(file))[1], agent.view, file);
    }
    assert.match(read("worker/src/shell.js"), new RegExp(`"art/${agent.picture.replace(".", "\\.")}": \\{ bytes`));
  }
});

test("every label names its agent as the shared cases say", () => {
  for (const [via, id, name, rest] of JSON.parse(read("core/tests/fixtures/agents-cases.json"))) {
    const got = agentOf(via);
    assert.deepEqual([got.id, got.name, got.rest], [id, name, rest], String(via));
  }
});

test("Claude's mark keeps its colour, OpenAI's takes the text's, and neither carries a name in its markup", () => {
  assert.ok(agentSvg("acme").includes(`fill="#D97757"`) && agentSvg("acme").includes(CLAUDE.path));
  assert.equal(agentSvg(null), agentSvg("claude"));
  assert.ok(agentSvg("astra·cards").includes(`fill="currentColor"`) && agentSvg("astra·cards").includes(OPENAI.path));
  assert.equal(agentFor("astra·cards", "ada"), "Codex for ada");
  assert.equal(agentFor(null, "ada"), "Claude for ada");
  assert.equal(agentSaid("Ada", ADA), "Ada ✻");
  assert.equal(agentSaid("Ada", { ...ADA, via: "astra" }), "Ada ⬡ Codex");
  assert.equal(agentSaid("Grace", GRACE), "Grace");
});

test("the board and the card page draw every agent through the one mark, never a text sign", () => {
  const web = "worker/src/web";
  for (const name of readdirSync(join(repo, web)).filter((n) => /\.(js|css|json)$/.test(n) && n !== "agents.js"))
    assert.doesNotMatch(read(join(web, name)), /Claude|Astra|✻|⬡/, name);
  for (const name of ["board.js", "panel.js"]) assert.match(read(join(web, name)), /import \{ agentFor, agentOf, agentSvg \} from "\/_p99\/agents\.js\?v=__P99_VERSION__";/);
  assert.match(read("worker/src/shell.js"), /"agents\.js": \{ source: agentsSource, type: JS_TYPE \}/);
  assert.match(read("worker/src/web/p99.css"), /\.p99-ai \{[^}]*width: 0\.9em; height: 0\.9em; margin: 0 0\.3em; vertical-align: -0\.1em;/);
});

test("the app's inline spark is the same mark, with room under it for the text's descent", () => {
  const master = read("assets/marks/claude-code.svg");
  const inline = read("ui/qml/P99/marks/claude-code-inline.svg");
  assert.equal(/ d="([^"]+)"/.exec(inline)[1], CLAUDE.path);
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
  assert.match(mail.html, /<img src="https:\/\/p99\.example\.com\/_p99\/art\/claude-code-64\.png" width="14" height="14" alt="✻"[^>]* aria-label="Claude for Ada" style="[^"]*width:0\.9em;height:0\.9em;margin:0 0\.3em 0 0\.05em;/);
  assert.equal(mail.html.includes("<span style=\"color:#d97757\""), false);
  assert.match(mail.text, /Ada ✻/);
  assert.match(mail.subject, /^Ada ✻ commented on BUG-7/);
  const person = digestOf({ name: "Grace Hopper", agent: false }, "https://p99.example.com");
  assert.equal(person.html.includes("claude-code"), false);
  const away = digestOf({ name: "Ada Lovelace", agent: true }, null);
  assert.match(away.html, /<span style="color:#d97757" title="Claude for Ada" aria-label="Claude for Ada">✻<\/span>/);
});

test("a mail about work under an astra label carries the OpenAI mark and says Codex in words", () => {
  const astra = { name: "Ada Lovelace", agent: true, via: "astra·cards" };
  const mail = digestOf(astra, "https://p99.example.com");
  assert.match(mail.html, /Ada <img src="https:\/\/p99\.example\.com\/_p99\/art\/openai-64\.png" width="14" height="14" alt="⬡ Codex" title="Codex for Ada" aria-label="Codex for Ada"/);
  assert.equal(mail.html.includes("claude-code"), false);
  assert.match(mail.text, /Ada ⬡ Codex/);
  assert.match(mail.subject, /^Ada ⬡ Codex commented on BUG-7/);
  assert.match(digestOf(astra, null).html, /<span title="Codex for Ada" aria-label="Codex for Ada">⬡ Codex<\/span>/);
});
