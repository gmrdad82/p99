import { GONE, KEEP, appLabel, safeUrl } from "./html.js";
import { parse } from "./markdown.js";

const NEVER_SHOWN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffb\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;
const JOINERS = /[\u200c\u200d\ufe0e\ufe0f]+/g;
const ONE_JOINER = /^[\ufe0e\ufe0f]?[\u200c\u200d]?/;
const CODED = /&#(?:[xX]0*([0-9a-fA-F]{1,6})(?![0-9a-fA-F])|0*(\d{1,7})(?!\d));?/g;
const UNSEEN = /&(?:shy;?|(?:zwj|zwnj|lrm|rlm|NoBreak|ZeroWidthSpace|NegativeVeryThinSpace|NegativeThinSpace|NegativeMediumSpace|NegativeThickSpace|InvisibleTimes|it|InvisibleComma|ic|ApplyFunction|af);)/g;
const SPACE = /&(?:nbsp;?|(?:NonBreakingSpace|ensp|emsp|emsp13|emsp14|numsp|puncsp|thinsp|ThinSpace|hairsp|VeryThinSpace|MediumSpace|ThickSpace|Tab|NewLine);)/g;
const CONTROL = /[\u0001-\u0008\u000b\u000e-\u001f\u007f\u0081\u008d\u008f\u0090\u009d]/;
const BLANK = /^[\s\u2800]*$/;
const RICH = /[<|]|`{3}|~{3}|\]\(/;
const LANGUAGE = /^([ \t*+\-\d.)]*(?:`{3,}|~{3,}))[ \t]*([\w+#.-]+)[ \t]*$/gm;
const LANGUAGES = new Set("apache asm asp.net astro awk bash bat batch c c# c++ cc clojure cmake cmd cobol coffeescript conf console cpp cs csharp css csv cxx dart diff docker dockerfile dotenv elixir elm env erlang erb fish fortran fsharp gitignore go golang gql gradle graphql groovy h haml haskell hcl hpp html http ini java javascript jinja js json json5 jsonc jsonl jsx julia kotlin kt latex less liquid lisp log lua makefile markdown matlab md mdx mermaid mysql nginx nix objc objective-c ocaml patch perl php plaintext plsql postgresql powershell prisma prolog properties proto protobuf ps1 pseudocode py python qml r rb regex rs rst ruby rust sass scala scheme scss sh shell shellscript solidity sql sqlite svelte svg swift tcl terraform tex text toml ts tsv tsx twig txt typescript vb vim vue wasm wgsl xml yaml yml zig zsh".split(" "));
const NUMBERED = /^[ \t]*(?:[-*+][ \t]+)*\d{1,9}[.)](?=\s)/gm;
const WORD = /[\p{L}\p{N}]+/gu;
const TAG = /^<(\/?)([a-z][a-z0-9-]*)([\s\S]*?)(\/?)>$/i;
const ATTRIBUTE = /([a-z_:][\w.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
const OWN_FILE = /^p99:\d{1,12}$/i;
const PLAIN = new Set([...KEEP, "abbr", "address", "article", "aside", "big", "button", "caption", "center", "cite", "col", "colgroup", "dd", "del", "details", "div", "dl", "dt", "figcaption", "figure", "font", "footer", "header", "ins", "kbd", "label", "main", "mark", "nav", "q", "samp", "section", "small", "span", "strike", "sub", "summary", "sup", "tfoot", "time", "tt", "var", "wbr"]);
const KEPT = { a: ["href"], img: ["src", "alt"], video: ["src"], audio: ["src"] };
const EMPTY = new Set(["area", "base", "basefont", "bgsound", "br", "col", "embed", "frame", "hr", "image", "img", "input", "keygen", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "iframe", "noembed", "noframes", "title", "textarea", "xmp"]);
const FOREIGN = new Set(["svg", "math"]);
const DRAWN = new Set(["svg", "g", "defs", "symbol", "lineargradient", "radialgradient", "clippath", "mask", "pattern", "marker", "filter"]);
const NO_END = new Set(["plaintext", "frameset"]);
const MAX_READ_CHARS = 60000;

function invisible(code) {
  if (code > 0x10ffff) return false;
  const ch = String.fromCodePoint(code);
  return CONTROL.test(ch) || ch.replace(NEVER_SHOWN, "").replace(JOINERS, "") === "";
}

export function visible(value) {
  if (typeof value !== "string") return value;
  return value.replace(NEVER_SHOWN, "").replace(JOINERS, (run, at, all) => (at === 0 || /\s/.test(all[at - 1]) ? "" : ONE_JOINER.exec(run)[0]));
}

function decoded(text) {
  return text.replace(UNSEEN, "").replace(CODED, (all, hex, whole) => (invisible(codeOf(hex, whole)) ? "" : all));
}

function codeOf(hex, whole) {
  return hex ? parseInt(hex, 16) : Number(whole);
}

function blank(text) {
  const read = text.replace(SPACE, " ").replace(CODED, (all, hex, whole) => (codeOf(hex, whole) <= 0x10ffff ? String.fromCodePoint(codeOf(hex, whole)) : all));
  return BLANK.test(read);
}

function tagShown(name, rest) {
  const kept = KEPT[name] ?? [];
  const met = new Map();
  const seen = new Map();
  let dropped = false;
  for (const [, raw, double, single, bare] of rest.matchAll(ATTRIBUTE)) {
    const key = raw.toLowerCase();
    const value = visible(double ?? single ?? bare ?? "").trim();
    const fine = kept.includes(key) && !met.has(key) && (key === "alt" || OWN_FILE.test(value) || safeUrl(value, false, null) !== "");
    if (!met.has(key)) met.set(key, value);
    if (fine) seen.set(key, value.replace(/"/g, "&quot;"));
    else dropped = true;
  }
  const drawn = name === "img" && (OWN_FILE.test(seen.get("src")) || (!seen.has("src") && /&/.test(met.get("src"))));
  if (drawn && seen.get("alt")) dropped = true;
  if (drawn) seen.delete("alt");
  const worded = Boolean(seen.get("alt")) || (seen.has("src") && !OWN_FILE.test(seen.get("src")));
  return { worded, linked: seen.has("href"), text: `<${name}${[...seen].map(([key, value]) => ` ${key}="${value}"`).join("")}>`, dropped };
}

function nesting() {
  const open = [];
  const top = () => open.at(-1);
  return {
    any: () => open.length > 0,
    name: () => top()?.name,
    foreign: () => top()?.foreign ?? false,
    drawn: () => top()?.drawn ?? true,
    pop: () => open.pop(),
    push(name) {
      const starts = FOREIGN.has(name);
      open.push({ name, foreign: starts || this.foreign(), drawn: (starts || this.drawn()) && DRAWN.has(name) });
    },
  };
}

function unit(found, empty) {
  const open = nesting();
  let shut = false;
  let anchor = null;
  let skipped = false;
  const leave = () => {
    if (anchor && !anchor.worded) empty.add(anchor.node);
    anchor = null;
  };
  const enter = (node) => {
    leave();
    anchor = { node, worded: false };
  };
  const say = () => {
    if (anchor) anchor.worded = true;
  };
  const hidden = () => shut || open.any();
  const start = (name, closed) => {
    if (NO_END.has(name)) shut = true;
    if (shut) return;
    if (open.foreign() ? closed && open.drawn() : RAW.has(open.name()) || EMPTY.has(name) || (closed && FOREIGN.has(name))) return;
    open.push(name);
  };
  const end = (name) => {
    if (open.name() === name) open.pop();
    else if (open.foreign() || !RAW.has(open.name())) shut = true;
  };
  const token = (node) => {
    const raw = node[1];
    const m = TAG.exec(raw);
    if (!m) {
      found.hidden = true;
      return "";
    }
    const [, closing, written, rest, closed] = m;
    const name = written.toLowerCase() === "image" ? "img" : written.toLowerCase();
    if (hidden()) {
      if (closing) end(name);
      else start(name, closed);
      return "";
    }
    if (name === "a") {
      leave();
      const without = skipped;
      skipped = !closing && empty.has(node);
      if (skipped) found.hidden = true;
      if (skipped || (closing && without)) return "";
    }
    if (closing) return PLAIN.has(name) && !KEPT[name]?.includes("src") ? `</${name}>` : "";
    if (!PLAIN.has(name)) {
      found.hidden = true;
      if (GONE.has(name)) start(name, closed);
      return "";
    }
    const { text, dropped, worded, linked } = tagShown(name, rest);
    if (linked) enter(node);
    if (worded) say();
    if (dropped) found.hidden = true;
    if (name === "video" || name === "audio") start(name, "");
    return text;
  };
  const wrapped = (name, before, nodes, after) => {
    const outside = !hidden();
    if (!outside) start(name, "");
    const inner = walk(nodes);
    if (hidden()) end(name);
    return outside ? before + inner + after : inner;
  };
  const walk = (nodes) => nodes.map((n) => {
    if (typeof n !== "string" && n[0] === "html") return token(n);
    if (typeof n !== "string" && n[0] === "b") return wrapped("strong", "**", n.slice(1), "**");
    if (typeof n !== "string" && n[0] === "i") return wrapped("em", "*", n.slice(1), "*");
    if (typeof n !== "string" && n[0] === "a") return link(n);
    if (hidden()) {
      if (typeof n !== "string" || n.trim()) found.hidden = true;
      return "";
    }
    if (typeof n === "string") {
      if (!blank(n)) say();
      return n;
    }
    if (n[0] === "img" && OWN_FILE.test(n[1])) {
      if (n[2].trim()) found.hidden = true;
      return `![](${n[1]})`;
    }
    say();
    return n[0] === "code" ? ticked(n[1]) : `![${n[2]}](${n[1]})`;
  }).join("");
  const link = (node) => {
    const [, url, ...label] = node;
    if (empty.has(node)) {
      found.hidden = true;
      return wrapped("a", "", label, "");
    }
    const bare = label.length === 1 && [url, appLabel(url)].includes(label[0]);
    const outside = !hidden();
    if (outside) enter(node);
    const shown = bare ? wrapped("a", "", [url], "") : wrapped("a", "[", label, `](${url})`);
    if (outside) leave();
    return shown;
  };
  return (lines) => {
    const shown = lines.map(walk);
    leave();
    return shown;
  };
}

function drawn(lines, found) {
  const empty = new Set();
  const shown = unit(found, empty)(lines);
  return empty.size > 0 ? unit(found, empty)(lines) : shown;
}

function longest(text, mark) {
  return Math.max(0, ...[...text.matchAll(new RegExp(`${mark}+`, "g"))].map((m) => m[0].length));
}

function ticked(code) {
  const mark = "`".repeat(longest(code, "`") + 1);
  const pad = /^`|`$/.test(code) ? " " : "";
  return mark + pad + code + pad + mark;
}

function written(tree, found) {
  return tree.map(([kind, ...rest]) => {
    if (kind === "text") return drawn(rest, found).join("\n");
    if (kind === "h") return `${"#".repeat(rest[0])} ${drawn([rest[1]], found)[0]}`;
    if (kind === "code") {
      const fence = "`".repeat(Math.max(3, longest(rest[0], "`") + 1));
      return `${fence}\n${rest[0]}\n${fence}`;
    }
    if (kind === "table") {
      const [align, ...rows] = rest;
      const line = (cells) => `| ${cells.join(" | ")} |`;
      const [head, ...others] = rows.map((row) => line(row.map((cell) => drawn([cell], found)[0].replaceAll("|", "\\|"))));
      return [head, line(align.map(() => "---")), ...others].join("\n");
    }
    const items = kind === "ol" ? rest.slice(1) : rest;
    return items.map((one, at) => {
      const mark = kind === "ol" ? `${rest[0][at]}. ` : "- ";
      return mark + written(one, found).replaceAll("\n", `\n${" ".repeat(mark.length)}`);
    }).join("\n");
  }).join("\n\n");
}

function counted(text) {
  const all = new Map();
  for (const [word] of text.matchAll(WORD)) all.set(word, (all.get(word) ?? 0) + 1);
  return all;
}

function lost(source, shown) {
  const kept = counted(shown.replace(NUMBERED, ""));
  const typed = source.replace(LANGUAGE, (all, lead, word) => (LANGUAGES.has(word.toLowerCase()) ? lead : all)).replace(NUMBERED, "");
  for (const [word, n] of counted(typed)) if ((kept.get(word) ?? 0) < n) return true;
  return false;
}

function readable(whole) {
  if (whole.length <= MAX_READ_CHARS) return whole;
  const part = whole.slice(0, MAX_READ_CHARS);
  const at = Math.max(part.lastIndexOf("\n"), part.lastIndexOf("<"));
  return at > 0 ? part.slice(0, at) : part.replace(/[\ud800-\udbff]$/, "");
}

export function bodyShown(value) {
  const whole = String(value ?? "");
  const part = readable(whole);
  const source = decoded(visible(part));
  const stripped = source !== part;
  const cut = part.length < whole.length;
  if (!RICH.test(source)) return { text: source, hidden: stripped, cut };
  const found = { hidden: false };
  const shown = written(parse(source), found);
  const left = found.hidden || lost(source, shown);
  return { text: left ? shown : source, hidden: stripped || left, cut };
}
