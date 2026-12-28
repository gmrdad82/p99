import { appLabel, appLink, html } from "./html.js?v=__P99_VERSION__";

const NO_ONE = () => {};
const MAX_DEPTH = 6;
const MAX_COLUMNS = 32;
const MAX_URL = 2048;
const MAX_APP_RUN = 512;
const MAX_OPEN = 8;
const SAFE = /^(?:(?:https?:\/\/|mailto:)[^\u0000- \u007f-\u009f<>"]+|p99:\d{1,12})$/i;
const APP_AT = /[A-Za-z][A-Za-z0-9+.-]{1,31}:\/\/[^\s\u0000-\u001f\u007f-\u009f<>"'`]{1,512}/y;
const FENCE = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(\S.*)$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])( +|\t)[ \t]*(\S.*)$/;
const BARE = /https?:\/\/[^\s<>"'`]+/y;
const OPENS_AFTER = /^$|[\s([{"'“‘—–:*_>-]/;
const CLOSES_BEFORE = /^$|[\s.,;:!?)\]}"'”’…—–\/*_<-]/;
const ESCAPABLE = "\\`*_[]|<";
const TAG = /<(?:[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?|\/[A-Za-z][A-Za-z0-9-]*\s*|!--[\s\S]*?--)>/y;
const KEYED = /(?:([a-z0-9][a-z0-9-]{0,62})\/)?((?:BUG|FTR|IMP|ASK|TSK|VID|FEAT|Q|TASK)-[1-9]\d{0,14})/g;
const CARD_URL = /^(?:p99:\/\/card\/(?:([^\/?#\s]+)\/)?|https?:\/\/[^\/?#\s]+\/(?:_p99\/)?(?:([^\/?#\s]+)\/)?)((?:BUG|FTR|IMP|ASK|TSK|VID|FEAT|Q|TASK)-[1-9]\d{0,14})\/?$/i;
const UNREAD = /[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+|<[a-z][a-z0-9-]*\s[^<>]*>/gi;
const FLOWS = /^(B|STRONG|I|EM|U|S)$/;
const CLOSED = /^(CODE|PRE|IMG|VIDEO|AUDIO|BDI)$/;
const AUTO = /<((?:https?:\/\/|mailto:|[A-Za-z][A-Za-z0-9+.-]{1,31}:\/\/)[^\s<>]*)>/iy;
const BLOCK = "(?:p|div|table|thead|tbody|tfoot|tr|th|td|ul|ol|li|blockquote|pre|h[1-6]|hr|details|summary|section|article|figure|dl|dt|dd)";
const OPENS_BLOCK = new RegExp("^\\s*</?" + BLOCK + "(?:[\\s/>]|$)", "i");
const SPACED = /^(P|DIV|BLOCKQUOTE|UL|OL|PRE|H[1-6]|HR)$/;
const PLAYER = /^(VIDEO|AUDIO)$/;
const ENDS_BLOCK = new RegExp("</?" + BLOCK + "(?:\\s[^>]*)?/?>\\s*$", "i");

function safe(url) {
  return SAFE.test(url) || !!appLink(url);
}

function shown(url) {
  return appLabel(url) || url;
}

export function parse(text, dropped = NO_ONE) {
  return blocks(String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n"), 0, dropped);
}

function blocks(lines, depth, dropped) {
  const out = [];
  let run = [];
  const flush = (more) => {
    let from = 0;
    let to = run.length;
    if (out.length) while (from < to && !run[from].trim()) from++;
    if (more) while (to > from && !run[to - 1].trim()) to--;
    if (to > from) out.push(["text", ...run.slice(from, to).map((l) => inline(l, dropped))]);
    run = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const interrupts = run.length > 0 && !!run[run.length - 1].trim();
    const found = fenced(lines, i, dropped) || heading(line, i, dropped) || table(lines, i, dropped) || (depth < MAX_DEPTH ? list(lines, i, depth, interrupts, dropped) : null);
    if (found) {
      flush(true);
      out.push(found[0]);
      i = found[1];
    } else {
      run.push(line);
      i++;
    }
  }
  flush(false);
  return out;
}

function fenced(lines, i, dropped) {
  const m = FENCE.exec(lines[i]);
  if (!m) return null;
  dropped("fence", lines[i].slice(m[0].length).trim());
  const mark = m[2][0];
  const body = [];
  let j = i + 1;
  for (; j < lines.length; j++) {
    const end = lines[j].trim();
    if (indentOf(lines[j]) < 4 && end.length >= m[2].length && end === mark.repeat(end.length)) break;
    body.push(lines[j].slice(Math.min(m[1].length, indentOf(lines[j]))));
  }
  return [["code", body.join("\n")], j + 1];
}

function heading(line, i, dropped) {
  const m = HEADING.exec(line);
  if (!m) return null;
  let words = m[2].trimEnd();
  let end = words.length;
  while (end && words[end - 1] === "#") end--;
  if (end < words.length && (words[end - 1] === " " || words[end - 1] === "\t")) words = words.slice(0, end).trimEnd();
  return [["h", m[1].length, inline(words, dropped)], i + 1];
}

function cells(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  const out = [];
  let cell = "";
  let closed = false;
  for (let i = 0; i < s.length; i++) {
    closed = false;
    if (s[i] === "\\" && s[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (s[i] === "|") {
      out.push(cell.trim());
      cell = "";
      closed = true;
    } else cell += s[i];
  }
  if (!closed) out.push(cell.trim());
  return out;
}

function table(lines, i, dropped) {
  const rule = lines[i + 1];
  if (rule === undefined || !lines[i].includes("|") || !rule.includes("|") || !/^[ \t|:-]+$/.test(rule)) return null;
  const marks = cells(rule);
  if (marks.length > MAX_COLUMNS || !marks.every((c) => /^:?-+:?$/.test(c))) return null;
  const head = cells(lines[i]);
  if (head.length !== marks.length) return null;
  const align = marks.map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "right") : ""));
  const rows = [];
  let j = i + 2;
  for (; j < lines.length && lines[j].includes("|"); j++) {
    const row = cells(lines[j]);
    rows.push(head.map((_, n) => inline(row[n] || "", dropped)));
    dropped("cells", row.slice(head.length).join(""));
  }
  return [["table", align, head.map((c) => inline(c, dropped)), ...rows], j];
}

function indentOf(line) {
  let n = 0;
  while (line[n] === " ") n++;
  return n;
}

function item(line) {
  const m = ITEM.exec(line);
  if (!m) return null;
  const ordered = m[2].length > 1 || /\d/.test(m[2]);
  return { indent: m[1].length, ordered, start: ordered ? parseInt(m[2], 10) : 0, text: m[4], content: m[1].length + m[2].length + 1 };
}

function list(lines, i, depth, interrupts, dropped) {
  const first = item(lines[i]);
  if (!first || first.indent > 3 || (interrupts && first.ordered && first.start !== 1)) return null;
  const sibling = (m) => !!m && m.ordered === first.ordered && m.indent >= first.indent && m.indent < first.indent + 2;
  const items = [];
  const typed = [first.start];
  let own = [first.text];
  let content = first.content;
  const close = () => items.push(blocks(own, depth + 1, dropped));
  let j = i + 1;
  while (j < lines.length) {
    let k = j;
    while (k < lines.length && !lines[k].trim()) k++;
    if (k === lines.length) break;
    const line = lines[k].replace(/^[ \t]+/, (s) => s.replace(/\t/g, "    "));
    const next = item(line);
    const indent = indentOf(line);
    if (sibling(next)) {
      close();
      typed.push(next.start);
      own = [next.text];
      content = next.content;
    } else if (indent >= first.indent + 2) {
      for (let b = j; b < k; b++) own.push("");
      own.push(line.slice(Math.min(indent, content)));
    } else break;
    j = k + 1;
  }
  close();
  return [first.ordered ? ["ol", numbers(typed), ...items] : ["ul", ...items], j];
}

function numbers(typed) {
  return typed.every((n) => n === typed[0]) ? typed.map((n, at) => n + at) : typed;
}

function brackets(line) {
  const pairs = new Map();
  const open = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\") i++;
    else if (line[i] === "[") open.push(i);
    else if (line[i] === "]" && open.length) pairs.set(open.pop(), i);
  }
  return pairs;
}

function ticks(line) {
  const runs = new Map();
  for (const m of line.matchAll(/`+/g)) {
    const n = m[0].length;
    if (!runs.has(n)) runs.set(n, { at: [], next: 0 });
    runs.get(n).at.push(m.index);
  }
  return runs;
}

function destination(line, from) {
  let i = from;
  while (line[i] === " ") i++;
  const start = i;
  let open = 0;
  for (; i < line.length && i - start <= MAX_URL; i++) {
    const c = line[i];
    if (c === " " || c === "\t") break;
    if (c === "(") open++;
    else if (c === ")") {
      if (!open) break;
      open--;
    }
  }
  const url = line.slice(start, i);
  let title = "";
  while (line[i] === " ") i++;
  if (line[i] === '"') {
    const quote = line.indexOf('"', i + 1);
    if (quote < 0 || quote - i > MAX_URL) return null;
    title = line.slice(i + 1, quote).trim();
    i = quote + 1;
    while (line[i] === " ") i++;
  }
  return line[i] === ")" && url.length <= MAX_URL && safe(url) ? { url, title, end: i + 1 } : null;
}

function bare(raw, underscored) {
  let end = raw.length;
  const count = (c) => raw.split(c).length - 1;
  let round = count(")") - count("(");
  let square = count("]") - count("[");
  while (end) {
    const c = raw[end - 1];
    if (".,;:!?*".includes(c) || (c === "_" && underscored)) end--;
    else if (c === ")" && round > 0) {
      round--;
      end--;
    } else if (c === "]" && square > 0) {
      square--;
      end--;
    } else break;
  }
  const url = raw.slice(0, end);
  return /^https?:\/\/./.test(url) || appLink(url) ? url : "";
}

function wordStart(line, i) {
  return !i || !/[A-Za-z0-9+.\-_\/:@]/.test(line[i - 1]);
}

function push(out, node) {
  if (typeof node === "string" && typeof out[out.length - 1] === "string") out[out.length - 1] += node;
  else if (node !== "") out.push(node);
}

function joined(parts) {
  const out = [];
  for (const p of parts) push(out, typeof p === "object" && p.mark ? p.mark : p);
  return out;
}

function inline(line, dropped, inLink) {
  const out = [];
  const open = new Map();
  const pairs = inLink ? null : brackets(line);
  const runs = ticks(line);
  let underscored = false;
  let text = "";
  const flush = () => {
    if (text) out.push(text);
    text = "";
  };
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === "\\" && i + 1 < line.length && ESCAPABLE.includes(line[i + 1])) {
      text += line[i + 1];
      i += 2;
      continue;
    }
    if (c === "`") {
      let n = 1;
      while (line[i + n] === "`") n++;
      const same = runs.get(n);
      let end = -1;
      if (same) {
        while (same.next < same.at.length && same.at[same.next] < i + n) same.next++;
        if (same.next < same.at.length) end = same.at[same.next];
      }
      if (end < 0) {
        text += line.slice(i, i + n);
        i += n;
        continue;
      }
      let code = line.slice(i + n, end);
      if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
      flush();
      out.push(["code", code]);
      i = end + n;
      continue;
    }
    if (c === "<") {
      AUTO.lastIndex = i;
      const auto = inLink ? null : AUTO.exec(line);
      if (auto && auto[1].length <= MAX_URL && safe(auto[1])) {
        flush();
        out.push(["a", auto[1], shown(auto[1])]);
        i += auto[0].length;
        continue;
      }
      TAG.lastIndex = i;
      const tag = TAG.exec(line);
      if (tag) {
        flush();
        out.push(["html", tag[0]]);
        i += tag[0].length;
        continue;
      }
    }
    if (!inLink && (c === "[" || (c === "!" && line[i + 1] === "["))) {
      const at = c === "!" ? i + 1 : i;
      const shut = pairs.get(at);
      const to = shut !== undefined && line[shut + 1] === "(" ? destination(line, shut + 2) : null;
      if (to) {
        const label = line.slice(at + 1, shut);
        flush();
        dropped("title", to.title);
        if (c === "!" && /^(https:\/\/|p99:\d)/i.test(to.url)) out.push(["img", to.url, label]);
        else out.push(["a", to.url, ...(label.trim() ? inline(label, dropped, true) : [shown(to.url)])]);
        i = to.end;
        continue;
      }
    }
    if (!inLink && /[A-Za-z]/.test(c)) {
      let url = "";
      if (c === "h") {
        BARE.lastIndex = i;
        const m = BARE.exec(line);
        url = m ? bare(m[0], underscored) : "";
      }
      if (!url && wordStart(line, i)) {
        APP_AT.lastIndex = i;
        const m = APP_AT.exec(line);
        url = m && m[0].length < MAX_APP_RUN ? bare(m[0], underscored) : "";
        if (url && !appLink(url)) url = "";
      }
      if (url) {
        flush();
        out.push(["a", url, shown(url)]);
        i += url.length;
        continue;
      }
    }
    if (c === "*" || c === "_") {
      let n = 1;
      while (line[i + n] === c) n++;
      const mark = line.slice(i, i + n);
      const before = i ? line[i - 1] : "";
      const after = line[i + n] || "";
      i += n;
      if (n > 3) {
        text += mark;
        continue;
      }
      flush();
      const stack = open.get(mark) || [];
      open.set(mark, stack);
      if (stack.length && before.trim() && CLOSES_BEFORE.test(after)) {
        const from = stack.pop();
        let inner = joined(out.splice(from + 1));
        if (n === 3) inner = [["i", ...inner]];
        out[from] = [n === 1 ? "i" : "b", ...inner];
        for (const other of open.values()) while (other.length && other[other.length - 1] >= from) other.pop();
      } else {
        if (stack.length < MAX_OPEN && after.trim() && OPENS_AFTER.test(before)) {
          stack.push(out.length);
          if (c === "_") underscored = true;
        }
        out.push({ mark });
      }
      continue;
    }
    text += c;
    i++;
  }
  flush();
  return joined(out);
}

export function render(text, doc = document, files = null, sites = false) {
  return draw(parse(text), doc, files, sites);
}

function make(doc, tag, kids, attrs) {
  const e = doc.createElement(tag);
  for (const k in attrs) if (attrs[k]) e.setAttribute(k, attrs[k]);
  for (const k of kids) e.append(k);
  return e;
}

const ENTITY = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function esc(text, all) {
  return text.replace(all ? /[&<>"]/g : /[<>]/g, (c) => ENTITY[c]);
}

function markup(nodes) {
  return nodes.map((n) => {
    if (typeof n === "string") return esc(n, false);
    if (n[0] === "html") return n[1];
    if (n[0] === "code") return "<code>" + esc(n[1], true) + "</code>";
    if (n[0] === "img") return '<img src="' + esc(n[1], true) + '" alt="' + esc(n[2], true) + '">';
    if (n[0] === "a") return '<a href="' + esc(n[1], true) + '">' + markup(n.slice(2)) + "</a>";
    const tag = n[0] === "b" ? "strong" : "em";
    return "<" + tag + ">" + markup(n.slice(1)) + "</" + tag + ">";
  }).join("");
}

function joinLines(rows) {
  let out = "";
  let last = "";
  rows.forEach((row, i) => {
    const line = markup(row);
    if (i) out += ENDS_BLOCK.test(last) || OPENS_BLOCK.test(line) ? "\n" : "<br>";
    out += line;
    last = line;
  });
  return out;
}

function mark(nodes) {
  const solid = nodes.filter((n) => n.nodeType !== 3 || n.data.trim());
  for (const [name, n] of [["data-top", solid[0]], ["data-end", solid[solid.length - 1]]]) {
    if (n && (SPACED.test(n.nodeName) || PLAYER.test(n.nodeName))) n.setAttribute(name, "");
  }
}

function draw(tree, doc, files, sites) {
  const out = [];
  for (const [kind, ...rest] of tree) {
    if (kind === "text") {
      let after = false;
      for (const n of html(joinLines(rest), doc, files, sites)) {
        if (!(after && n.nodeName === "BR")) out.push(n);
        if (n.nodeType !== 3 || n.data.trim()) after = n.nodeType === 1 && SPACED.test(n.nodeName);
      }
    } else if (kind === "h") {
      out.push(make(doc, "h" + Math.min(6, rest[0] + 2), html(markup(rest[1]), doc, files, sites), { "data-level": String(rest[0]) }));
    } else if (kind === "code") {
      out.push(make(doc, "pre", [make(doc, "code", [doc.createTextNode(rest[0])])], { tabindex: "0" }));
    } else if (kind === "table") {
      const [align, head, ...rows] = rest;
      const row = (tag, cols) => make(doc, "tr", cols.map((c, n) => make(doc, tag, html(markup(c), doc, files, sites), { "data-align": align[n] })));
      const grid = [make(doc, "thead", [row("th", head)])];
      if (rows.length) grid.push(make(doc, "tbody", rows.map((r) => row("td", r))));
      out.push(make(doc, "div", [make(doc, "table", grid)], { class: "p99-table", tabindex: "0" }));
    } else {
      const items = kind === "ol" ? rest.slice(1) : rest;
      const typed = kind === "ol" ? rest[0] : null;
      const value = (n) => (typed && n > 0 && typed[n] !== typed[n - 1] + 1 ? String(typed[n]) : "");
      out.push(make(doc, kind, items.map((x, n) => make(doc, "li", draw(x, doc, files, sites), { value: value(n) })), { start: typed && typed[0] !== 1 ? String(typed[0]) : "" }));
    }
  }
  mark(out);
  return out;
}

function worded(c) {
  return !!c && (/\d/.test(c) || c.toLowerCase() !== c.toUpperCase());
}

export function cardsIn(text) {
  const said = String(text).replace(UNREAD, (m) => "\u0000".repeat(m.length));
  const out = [];
  KEYED.lastIndex = 0;
  for (let m = KEYED.exec(said); m; m = KEYED.exec(said)) {
    const end = m.index + m[0].length;
    let a = m.index - 1, b = end;
    while (a >= 0 && (said[a] === "*" || said[a] === "_")) --a;
    while (said[b] === "*" || said[b] === "_") ++b;
    const before = said[a] || "", after = said[b] || "";
    if (worded(before) || (before && "/\\@.#=&%$-".includes(before))) continue;
    if (worded(after) || (after && "/\\@#=&%$".includes(after)) || ((after === "." || after === "-") && worded(said[b + 1]))) continue;
    out.push({ at: m.index, end, space: m[1] || "", key: m[2] });
  }
  return out;
}

export function cardOf(url) {
  const m = CARD_URL.exec(url);
  return m ? { space: m[1] || m[2] || "", key: m[3].toUpperCase() } : null;
}

function linkSpot(a) {
  const href = a.getAttribute("href");
  const to = a.p99Card ? null : cardOf(href);
  if (!to) return null;
  const said = a.textContent.replace(/ ?\([^()]*\)$/, "").trim();
  if (said === href || said === appLabel(href)) return { node: a, written: href, shown: "" };
  return !said.includes("://") && said.replace(/^.*\//, "").toUpperCase() === to.key ? { node: a, written: href, shown: said } : null;
}

export function cardSpots(root) {
  const out = [];
  let run = [];
  const flush = () => {
    const text = run.map((n) => n.data).join("");
    const found = cardsIn(text);
    let from = 0;
    for (const node of run) {
      const to = from + node.data.length;
      for (const f of found) if (f.at >= from && f.end <= to) out.push({ node, at: f.at - from, end: f.end - from, written: text.slice(f.at, f.end), shown: text.slice(f.at, f.end) });
      from = to;
    }
    run = [];
  };
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) run.push(n);
      else if (n.nodeType !== 1) continue;
      else if (FLOWS.test(n.nodeName)) walk(n);
      else {
        flush();
        const spot = n.nodeName === "A" ? linkSpot(n) : null;
        if (spot) out.push(spot);
        if (n.nodeName !== "A" && !CLOSED.test(n.nodeName) && !n.hasAttribute("data-user")) walk(n);
        flush();
      }
    }
  };
  walk(root);
  flush();
  return out;
}

export function putCard(spot, link) {
  const { node, at, end } = spot;
  if (at === undefined) return node.replaceWith(link);
  const rest = node.splitText(at);
  rest.data = rest.data.slice(end - at);
  rest.before(link);
  if (!rest.data) rest.remove();
}
