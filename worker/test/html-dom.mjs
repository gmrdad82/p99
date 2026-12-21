const HTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
const MATH = "http://www.w3.org/1998/Math/MathML";
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param", "keygen"]);
const RAW = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes"]);
const DEEPEST = 512;
const RCDATA = new Set(["textarea", "title"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", Tab: "\t", NewLine: "\n", colon: ":", lpar: "(", rpar: ")", sol: "/", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", hellip: "\u2026", mdash: "\u2014", ndash: "\u2013", laquo: "\u00ab", raquo: "\u00bb", euro: "\u20ac", middot: "\u00b7", times: "\u00d7", deg: "\u00b0" };
const LEGACY = new Set(["amp", "lt", "gt", "quot", "nbsp", "copy", "reg", "laquo", "raquo", "middot", "times", "deg"]);
const C1 = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178 };

function decode(text, attribute) {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);?/g, (whole, body, at, all) => {
    if (body[0] === "#") {
      let n = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (C1[n]) n = C1[n];
      if (!n || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) n = 0xfffd;
      return String.fromCodePoint(n);
    }
    const semi = whole.endsWith(";");
    if (!(body in NAMED)) return whole;
    if (!semi) {
      if (!LEGACY.has(body)) return whole;
      const next = all[at + whole.length] || "";
      if (attribute && /[=A-Za-z0-9]/.test(next)) return whole;
    }
    return NAMED[body];
  });
}

class Node {
  constructor(type) {
    this.nodeType = type;
    this.childNodes = [];
    this.parentNode = null;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n.nodeType === 11) {
        for (const c of [...n.childNodes]) this.append(c);
        n.childNodes = [];
        continue;
      }
      if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((c) => c !== n);
      n.parentNode = this;
      this.childNodes.push(n);
    }
  }
  appendChild(n) {
    this.append(n);
    return n;
  }
  replaceChildren(...nodes) {
    this.childNodes = [];
    this.append(...nodes);
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get textContent() {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    this.childNodes = [];
    if (v) this.append(new Text(String(v)));
  }
}

class Text extends Node {
  constructor(data) {
    super(3);
    this.data = data;
  }
  get textContent() {
    return this.data;
  }
  get nodeName() {
    return "#text";
  }
  get nodeValue() {
    return this.data;
  }
}

class Element extends Node {
  constructor(name, ns = HTML) {
    super(1);
    this.localName = name;
    this.namespaceURI = ns;
    this.attrs = new Map();
  }
  get tagName() {
    return this.namespaceURI === HTML ? this.localName.toUpperCase() : this.localName;
  }
  get nodeName() {
    return this.tagName;
  }
  getAttribute(k) {
    const v = this.attrs.get(String(k).toLowerCase());
    return v === undefined ? null : v;
  }
  hasAttribute(k) {
    return this.attrs.has(String(k).toLowerCase());
  }
  setAttribute(k, v) {
    this.attrs.set(String(k).toLowerCase(), String(v));
  }
  removeAttribute(k) {
    this.attrs.delete(String(k).toLowerCase());
  }
  get attributes() {
    return [...this.attrs].map(([name, value]) => ({ name, value }));
  }
  get className() {
    return this.getAttribute("class") || "";
  }
  set className(v) {
    this.setAttribute("class", v);
  }
  get innerHTML() {
    return this.childNodes.map(serialize).join("");
  }
  querySelectorAll(tag) {
    const out = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        if (tag === "*" || c.localName === tag) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
}

class Fragment extends Node {
  constructor() {
    super(11);
  }
  get innerHTML() {
    return this.childNodes.map(serialize).join("");
  }
}

const escText = (s) => s.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;").replace(/"/g, "&quot;");

export function serialize(n) {
  if (n.nodeType === 3) return escText(n.data);
  if (n.nodeType !== 1) return "";
  const attrs = [...n.attrs].map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
  if (VOID.has(n.localName)) return `<${n.localName}${attrs}>`;
  return `<${n.localName}${attrs}>${n.childNodes.map(serialize).join("")}</${n.localName}>`;
}

export class Document {
  createElement(name) {
    return new Element(String(name).toLowerCase());
  }
  createElementNS(ns, name) {
    return new Element(name, ns);
  }
  createTextNode(data) {
    return new Text(String(data));
  }
  createDocumentFragment() {
    return new Fragment();
  }
}

const SPACE = /[\t\n\f\r ]/;

function scanTag(source, at) {
  let i = at + 1;
  const closing = source[i] === "/";
  if (closing) i += 1;
  let name = "";
  while (i < source.length && !SPACE.test(source[i]) && source[i] !== "/" && source[i] !== ">") name += source[i++];
  const attrs = [];
  let selfClose = false;
  for (;;) {
    while (i < source.length && (SPACE.test(source[i]) || source[i] === "/")) {
      selfClose = source[i] === "/";
      i += 1;
    }
    if (i >= source.length) return null;
    if (source[i] === ">") return { end: i + 1, name, attrs, closing, selfClose };
    selfClose = false;
    let key = source[i++];
    while (i < source.length && !SPACE.test(source[i]) && source[i] !== "/" && source[i] !== ">" && source[i] !== "=") key += source[i++];
    while (i < source.length && SPACE.test(source[i])) i += 1;
    let value = "";
    if (source[i] === "=") {
      i += 1;
      while (i < source.length && SPACE.test(source[i])) i += 1;
      const quote = source[i];
      if (quote === '"' || quote === "'") {
        const close = source.indexOf(quote, i + 1);
        if (close < 0) return null;
        value = source.slice(i + 1, close);
        i = close + 1;
      } else {
        while (i < source.length && !SPACE.test(source[i]) && source[i] !== ">") value += source[i++];
      }
    }
    attrs.push([key.toLowerCase(), decode(value, true)]);
  }
}

export function parse(source) {
  const body = new Element("body");
  const stack = [body];
  const top = () => stack[stack.length - 1];
  let i = 0;
  const text = (t) => {
    if (!t) return;
    const last = top().lastChild;
    if (last && last.nodeType === 3) last.data += t;
    else top().append(new Text(t));
  };
  while (i < source.length) {
    const lt = source.indexOf("<", i);
    if (lt < 0) {
      text(decode(source.slice(i), false));
      break;
    }
    text(decode(source.slice(i, lt), false));
    i = lt;
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source[i + 1] === "!" || source[i + 1] === "?") {
      const end = source.indexOf(">", i);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    if (!/[A-Za-z]/.test(source[i + 1] || "") && !(source[i + 1] === "/" && /[A-Za-z]/.test(source[i + 2] || ""))) {
      text("<");
      i += 1;
      continue;
    }
    const tag = scanTag(source, i);
    if (!tag) break;
    i = tag.end;
    const name = tag.name.toLowerCase();
    if (tag.closing) {
      const at = stack.map((e) => e.localName).lastIndexOf(name);
      if (at > 0) stack.length = at;
      continue;
    }
    if (name === "html" || name === "head" || name === "body") continue;
    if (name === "tr" && top().localName === "table") {
      const tbody = new Element("tbody");
      top().append(tbody);
      stack.push(tbody);
    }
    const parent = top();
    const ns = name === "svg" ? SVG : name === "math" ? MATH : parent.namespaceURI;
    const e = new Element(ns === HTML ? name : tag.name, ns);
    for (const [k, v] of tag.attrs) if (!e.attrs.has(k)) e.attrs.set(k, v);
    parent.append(e);
    if (ns === HTML && (RAW.has(name) || RCDATA.has(name))) {
      const close = new RegExp(`</${name}[\\s/>]`, "i").exec(source.slice(i));
      const end = close ? i + close.index : source.length;
      const inner = source.slice(i, end);
      if (inner) e.append(new Text(RCDATA.has(name) ? decode(inner, false) : inner));
      i = close ? source.indexOf(">", end) + 1 : source.length;
      continue;
    }
    if ((ns === HTML && VOID.has(name)) || (ns !== HTML && tag.selfClose) || stack.length >= DEEPEST) continue;
    stack.push(e);
  }
  return body;
}

export class DOMParser {
  parseFromString(source) {
    const body = parse(String(source).replace(/^<!doctype html><body>/i, ""));
    return { body };
  }
}
