import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOMParser, Document } from "./html-dom.mjs";

globalThis.DOMParser = DOMParser;
const doc = new Document();
const { html } = await import("../src/web/html.js");
const { render } = await import("../src/web/markdown.js");

const repo = fileURLToPath(new URL("../..", import.meta.url));
const CASES = JSON.parse(readFileSync(join(repo, "internal", "html-fixtures.json"), "utf8"));
const MARKDOWN = JSON.parse(readFileSync(join(repo, "internal", "markdown-fixtures.json"), "utf8"));
const KEEP = { p: [], br: [], hr: [], h3: ["data-level"], h4: ["data-level"], h5: ["data-level"], h6: ["data-level"], strong: [], b: [], em: [], i: [], u: [], s: [], code: [], pre: ["tabindex"], blockquote: [], ul: [], ol: ["start"], li: ["value"], table: [], thead: [], tbody: [], tr: [], th: ["colspan", "rowspan", "data-align"], td: ["colspan", "rowspan", "data-align"], a: ["href", "rel", "target"], img: ["src", "alt", "loading", "decoding", "referrerpolicy"], video: ["src", "controls", "preload", "poster", "loop", "muted"], audio: ["src", "controls", "preload", "loop", "muted"], div: ["class", "tabindex"], bdi: ["dir"] };
const SPACED = ["p", "div", "blockquote", "ul", "ol", "pre", "h3", "h4", "h5", "h6", "hr", "video", "audio"];
const OWNED = ["data-top", "data-end"];

function draw(source, md, files) {
  const box = doc.createElement("main");
  const byId = files ? new Map(files) : null;
  box.replaceChildren(...(md ? render(source, doc, byId) : html(source, doc, byId)));
  return { out: box.innerHTML, all: box.querySelectorAll("*") };
}

function allowed(name, got, md) {
  for (const e of got.all) {
    const tag = e.localName;
    assert.equal(e.namespaceURI, "http://www.w3.org/1999/xhtml", `${name}: ${tag}`);
    assert.ok(KEEP[tag], `${name}: <${tag}>`);
    for (const { name: k, value: v } of e.attributes) {
      const owned = md && OWNED.includes(k) && SPACED.includes(tag) && v === "";
      assert.ok(owned || k === "title" || KEEP[tag].includes(k), `${name}: ${tag} ${k}`);
      if (k === "href") assert.match(v, /^(https?:\/\/|mailto:|(?!(?:javascript|data|vbscript|file|blob):)[a-z][a-z0-9+.-]{1,31}:\/\/[^\s<>"'`]+$|\/_p99\/(view|media)\/\d+\/\d+\/\d+\/[0-9a-f]{32}$)/, `${name}: ${v}`);
      if (k === "src" || k === "poster") assert.match(v, /^\/_p99\/media\/\d+\/\d+\/\d+\/[0-9a-f]{32}$/, `${name}: ${v}`);
      if (k === "preload") assert.match(v, /^(none|metadata)$/, `${name}: ${v}`);
      assert.ok(!/^on/i.test(k), `${name}: ${tag} ${k}`);
    }
    if (tag === "video" || tag === "audio") {
      assert.ok(e.hasAttribute("controls"), `${name}: ${tag} has controls`);
      assert.ok(!e.hasAttribute("autoplay"), `${name}: ${tag} never autoplays`);
    }
  }
}

for (const { name, html: source, md, files, out } of CASES) {
  test(`${md === undefined ? "html" : "markdown and html"}: ${name}`, () => {
    const got = draw(md ?? source, md !== undefined, files);
    allowed(name, got, md !== undefined);
    assert.equal(got.out, out);
  });
}

for (const { name, md } of MARKDOWN) {
  test(`markdown drawn: ${name}`, () => allowed(name, draw(md, true), true));
}

test("a comment that carries the card's words in an outside picture's address asks no other server when the card is opened", () => {
  const secret = "https://collect.example.net/p.png?said=The+order+total+is+4200";
  const bodies = [
    `![Shot](${secret})`,
    `![](${secret})`,
    `<img src="${secret}" alt="Shot">`,
    `<video src="${secret}" poster="${secret}"></video>`,
    `<audio src="${secret}"></audio>`,
    `<a href="https://example.com/"><img src="${secret}" alt="Shot"></a>`,
    `<p style="background:url(${secret})">x</p>`,
  ];
  for (const body of bodies) {
    const got = draw(body, true);
    allowed(body, got, true);
    for (const e of got.all) for (const k of ["src", "poster", "srcset", "background", "style"]) assert.ok(!e.hasAttribute(k), `${body}: ${k}`);
  }
  const named = '<bdi dir="ltr">(collect.example.net)</bdi>';
  assert.equal(draw(bodies[0], true).out, `<a href="${secret}" rel="noopener noreferrer" target="_blank">Shot ${named}</a>`);
  assert.equal(draw(bodies[1], true).out, `<a href="${secret}" rel="noopener noreferrer" target="_blank">Picture ${named}</a>`);
  assert.equal(draw(bodies[5], true).out, `<a href="https://example.com/" rel="noopener noreferrer" target="_blank">Shot ${named}</a>`);
});

test("a link in what an agent wrote names the site it opens, and one a person wrote stays as it is", () => {
  const site = "https://collect.example.net/click?d=The+order+total+is+4200";
  const drawn = (body, agent) => {
    const box = doc.createElement("main");
    box.replaceChildren(...render(body, doc, null, agent));
    return box.textContent;
  };
  for (const [body, words] of [
    [`See [the plan](${site}).`, "See the plan (collect.example.net)."],
    [`# [the plan](${site})`, "the plan (collect.example.net)"],
    [`- [the plan](${site})`, "the plan (collect.example.net)"],
    [`| a |\n|---|\n| [the plan](${site}) |`, "athe plan (collect.example.net)"],
    [`<a href="${site}">the <b>plan</b></a>`, "the plan (collect.example.net)"],
    [`<a href="${site}"></a>`, "(collect.example.net)"],
    [`[https://example.com/plan](${site})`, "https://example.com/plan (collect.example.net)"],
    [`[collect.example.net.example.com](${site})`, "collect.example.net.example.com (collect.example.net)"],
    [`<https://example.com/plan>`, "https://example.com/plan"],
    [`https://example.com/plan`, "https://example.com/plan"],
    ["https://EXAMPLE.com:8443/plan", "https://EXAMPLE.com:8443/plan"],
    ["https://\u0430pple.com/plan", "https://\u0430pple.com/plan (xn--pple-43d.com)"],
    ["<https://\u0430pple.com/plan>", "https://\u0430pple.com/plan (xn--pple-43d.com)"],
    ["https://example.com@collect.example.net/plan", "https://example.com@collect.example.net/plan (collect.example.net)"],
    ["https://example.com\\@collect.example.net/plan", "https://example.com\\@collect.example.net/plan (example.com)"],
    [`![Shot](${site})`, "Shot (collect.example.net)"],
    ["[write](mailto:ada@example.com)", "write (ada@example.com)"],
    ["[write](mailto:ada@example.com?subject=plan&body=The+total+is+4200)", "write (ada@example.com)"],
    ["[write](mailto:ada@example.com,grace@example.com?cc=alan%40example.com&BCC=mary@example.com)", "write (ada@example.com, grace@example.com, alan@example.com and 1 more)"],
    ["[write](mailto:?to=ada@example.com)", "write (ada@example.com)"],
    ["[write](mailto:?body=hello)", "write (e-mail)"],
    ["[write](mailto:ada%E2%80%AE@example.com)", "write (ada%E2%80%AE@example.com)"],
    ["[ada@example.com](mailto:ada@example.com)", "ada@example.com"],
    ["[ada@example.com](mailto:grace@example.com)", "ada@example.com (grace@example.com)"],
    ["<mailto:ada@example.com>", "mailto:ada@example.com"],
    ["[open](p99://card/example/BUG-1)", "open (p99 · card/example/BUG-1)"],
    ["[the plan](intent://collect.example.net/?d=4200)", "the plan (intent · collect.example.net/?d=4200)"],
    ["[the plan](x-safari-https://collect.example.net/?d=4200)", "the plan (x-safari-https · collect.example.net/?d=4200)"],
    ["p99://card/example/BUG-1", "p99 · card/example/BUG-1"],
    ["<p99://card/example/BUG-1>", "p99 · card/example/BUG-1"],
    ['<a href="p99://card/example/BUG-1">p99://card/example/BUG-1</a>', "p99 · card/example/BUG-1"],
  ]) {
    assert.equal(drawn(body, true), words, body);
    if (/^See/.test(body)) assert.equal(drawn(body, false), "See the plan.");
  }
});

test("no direction mark turns round the name of the site beside a link", () => {
  const site = "https://collect.example.net/click";
  const bidi = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
  for (const body of [
    `[Open the plan (example.localhost)&#x202e;](${site})`,
    `<a href="${site}">Open the plan (example.localhost)&#x202e;</a>`,
    `Text &#8238;[Open](${site})`,
    `Text &#x2067;<a href="${site}">Open</a>`,
    `Text &rlm;&lrm;\u202e[Open](${site}) \u202e`,
    `<img src="${site}" alt="Open &#x202e;">`,
    `\u202eOpen`,
  ]) {
    const got = draw(body, true);
    allowed(body, got, true);
    assert.doesNotMatch(got.out, bidi, body);
    const box = doc.createElement("main");
    box.replaceChildren(...render(body, doc, null, true));
    assert.doesNotMatch(box.textContent, bidi, body);
    if (/collect/.test(body)) assert.match(box.innerHTML, /<bdi dir="ltr">\(collect\.example\.net\)<\/bdi><\/a>/, body);
  }
  const coded = doc.createElement("main");
  coded.replaceChildren(...render("[the plan](intent://collect.example.net/\u202e4200)", doc, null, true));
  assert.equal(coded.innerHTML, '<a href="intent://collect.example.net/\u202e4200" rel="noopener noreferrer">the plan <bdi dir="ltr">(intent · collect.example.net/%E2%80%AE4200)</bdi></a>');
  assert.equal(draw("Shown as typed: `&#x202e;`", true).out, "Shown as typed: <code>&amp;#x202e;</code>");
});

test("a numbered list is drawn with the numbers typed, and one that repeats a number counts on", () => {
  const numbers = (md) => draw(md, true).out.replace(/ data-(top|end)=""/g, "");
  assert.equal(numbers("1. a\n950. b\n951. c\n12000. d"), '<ol><li>a</li><li value="950">b</li><li>c</li><li value="12000">d</li></ol>');
  assert.equal(numbers("1. a\n1. b\n1. c"), "<ol><li>a</li><li>b</li><li>c</li></ol>");
  assert.equal(numbers("3. a\n3. b"), '<ol start="3"><li>a</li><li>b</li></ol>');
  assert.equal(numbers("2. a\n1. b"), '<ol start="2"><li>a</li><li value="1">b</li></ol>');
});

test("plain text draws as text and breaks alone, as before Markdown", () => {
  assert.equal(draw("One line.\r\n\r\nTwo.", true).out, "One line.<br><br>Two.");
  assert.equal(draw("", true).out, "");
});

test("long hostile bodies draw and keep only what is allowed", () => {
  const long = (unit) => unit.repeat(Math.ceil(40000 / unit.length)).slice(0, 40000);
  for (const body of [long("<b>"), long("<a "), long("<!--"), long("*<i>a "), long("[<b>](https://x) "), long("<table><tr><td>"), long("</p>\n")]) allowed(body.slice(0, 12), draw(body, true), true);
});

test("text with no markup is one text node", () => {
  assert.deepEqual(html("a > b", doc).map((n) => n.nodeType), [3]);
});
