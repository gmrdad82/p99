import { GONE, KEEP, appLabel, safeUrl } from "./html.js";
import { parse } from "./markdown.js";

const NEVER_SHOWN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffb\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;
const JOINERS = /[\u200c\u200d\ufe0e\ufe0f]+/g;
const ONE_JOINER = /^[\ufe0e\ufe0f]?[\u200c\u200d]?/;
const CODED = /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(shy|zwj|zwnj|lrm|rlm|NoBreak|ZeroWidthSpace|InvisibleTimes|InvisibleComma|ApplyFunction));?/gi;
const RICH = /[<|]|`{3}|~{3}|\]\(/;
const LANGUAGE = /^([ \t*+\-\d.)]*(?:`{3,}|~{3,}))[ \t]*[\w+#.-]{1,12}[ \t]*$/gm;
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
  return code <= 0x10ffff && String.fromCodePoint(code).replace(NEVER_SHOWN, "").replace(JOINERS, "") === "";
}

export function visible(value) {
  if (typeof value !== "string") return value;
  return value.replace(NEVER_SHOWN, "").replace(JOINERS, (run, at, all) => (at === 0 || /\s/.test(all[at - 1]) ? "" : ONE_JOINER.exec(run)[0]));
}

function decoded(text) {
  return text.replace(CODED, (all, hex, whole, name) => (name || invisible(hex ? parseInt(hex, 16) : Number(whole)) ? "" : all));
}

function tagShown(name, rest) {
  const kept = KEPT[name] ?? [];
  const seen = new Map();
  let dropped = false;
  for (const [, raw, double, single, bare] of rest.matchAll(ATTRIBUTE)) {
    const key = raw.toLowerCase();
    const value = visible(double ?? single ?? bare ?? "");
    const fine = kept.includes(key) && !seen.has(key) && (key === "alt" || OWN_FILE.test(value) || safeUrl(value, false, null) !== "");
    if (fine) seen.set(key, value.replace(/"/g, "&quot;"));
    else dropped = true;
  }
  return { text: `<${name}${[...seen].map(([key, value]) => ` ${key}="${value}"`).join("")}>`, dropped };
}

function unit(found) {
  const open = [];
  let shut = false;
  const hidden = () => shut || open.length > 0;
  const foreign = () => open.findLastIndex((name) => FOREIGN.has(name));
  const start = (name, closed) => {
    if (NO_END.has(name)) shut = true;
    if (shut) return;
    const at = foreign();
    if (at < 0 ? RAW.has(open.at(-1)) || EMPTY.has(name) || (closed && FOREIGN.has(name)) : closed && open.slice(at).every((one) => DRAWN.has(one))) return;
    open.push(name);
  };
  const end = (name) => {
    if (open.at(-1) === name) open.pop();
    else if (foreign() >= 0 || !RAW.has(open.at(-1))) shut = true;
  };
  const token = (raw) => {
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
    if (closing) return PLAIN.has(name) && !KEPT[name]?.includes("src") ? `</${name}>` : "";
    if (!PLAIN.has(name)) {
      found.hidden = true;
      if (GONE.has(name)) start(name, closed);
      return "";
    }
    const { text, dropped } = tagShown(name, rest);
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
    if (typeof n !== "string" && n[0] === "html") return token(n[1]);
    if (typeof n !== "string" && n[0] === "b") return wrapped("strong", "**", n.slice(1), "**");
    if (typeof n !== "string" && n[0] === "i") return wrapped("em", "*", n.slice(1), "*");
    if (typeof n !== "string" && n[0] === "a") return link(n);
    if (hidden()) {
      if (typeof n !== "string" || n.trim()) found.hidden = true;
      return "";
    }
    if (typeof n === "string") return n;
    if (n[0] === "code") return ticked(n[1]);
    return `![${n[2]}](${n[1]})`;
  }).join("");
  const link = ([, url, ...label]) => {
    const bare = label.length === 1 && [url, appLabel(url)].includes(label[0]);
    return bare ? wrapped("a", "", [url], "") : wrapped("a", "[", label, `](${url})`);
  };
  return walk;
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
    if (kind === "text") {
      const read = unit(found);
      return rest.map((line) => read(line)).join("\n");
    }
    if (kind === "h") return `${"#".repeat(rest[0])} ${unit(found)(rest[1])}`;
    if (kind === "code") {
      const fence = "`".repeat(Math.max(3, longest(rest[0], "`") + 1));
      return `${fence}\n${rest[0]}\n${fence}`;
    }
    if (kind === "table") {
      const [align, ...rows] = rest;
      const line = (cells) => `| ${cells.join(" | ")} |`;
      const [head, ...others] = rows.map((row) => line(row.map((cell) => unit(found)(cell).replaceAll("|", "\\|"))));
      return [head, line(align.map(() => "---")), ...others].join("\n");
    }
    const items = kind === "ol" ? rest.slice(1) : rest;
    return items.map((one, at) => {
      const mark = kind === "ol" ? `${rest[0] + at}. ` : "- ";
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
  const kept = counted(shown);
  for (const [word, n] of counted(source.replace(LANGUAGE, "$1").replace(NUMBERED, ""))) if ((kept.get(word) ?? 0) < n) return true;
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
