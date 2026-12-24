export const KEEP = new Set(["p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s", "code", "pre", "blockquote", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "a", "img", "video", "audio"]);
export const GONE = new Set(["script", "style", "template", "iframe", "frame", "frameset", "object", "embed", "applet", "input", "svg", "math", "base", "meta", "link", "title", "head", "noscript", "noembed", "noframes", "source", "track", "canvas", "portal"]);
const SHIFT = { h1: "h3", h2: "h4", h3: "h5", h4: "h6", h5: "h6", h6: "h6" };
const MAX_DEPTH = 32;
const MAX_SPAN = 64;
const OWN = /^\/_p99\/(media|view)\/\d{1,12}\/\d{1,12}\/\d{10,12}\/[0-9a-f]{32}$/;
const REF = /^p99:(\d{1,12})$/i;
const APP = /^([A-Za-z][A-Za-z0-9+.-]{1,31}):\/\/([^\s\u0000-\u001f\u007f-\u009f<>"'`]+)$/;
const NEVER_APP = new Set(["http", "https", "mailto", "javascript", "data", "vbscript", "file", "blob"]);
const CLIP = /\.(mp4|webm|mov|m4v)$/i;
const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const MOST_NAMED = 3;
const SOUND = /\.(mp3|wav|ogg|oga|opus|flac|m4a)$/i;

export function appLink(url) {
  const m = typeof url === "string" && [...url].length <= 200 ? APP.exec(url) : null;
  const scheme = m ? m[1].toLowerCase() : "";
  return m && !NEVER_APP.has(scheme) ? [scheme, m[2]] : null;
}

export function appLabel(url) {
  const app = appLink(url);
  return app ? app[0] + " · " + app[1] : "";
}

export function cited(value, files) {
  const m = REF.exec(String(value == null ? "" : value).trim());
  const f = m && files ? files.get(Number(m[1])) : null;
  return f || null;
}

function own(path) {
  return typeof path === "string" && OWN.test(path) ? path : "";
}

function written(value) {
  const raw = String(value == null ? "" : value).trim();
  return raw.length > 2048 || /[\u0000-\u001f\u007f-\u009f\s]/.test(raw) ? "" : raw;
}

export function safeUrl(value, img, files) {
  const raw = written(value);
  if (!raw) return "";
  const f = cited(raw, files);
  if (f) return own(img ? f.src : f.view || f.src);
  if (img) return "";
  if (appLink(raw)) return raw;
  return webUrl(raw, ["http:", "https:", "mailto:"]);
}

function webUrl(raw, protocols) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "";
  }
  return protocols.includes(url.protocol) ? url.href : "";
}

function outside(node) {
  return webUrl(written(node.getAttribute("src")), ["https:"]);
}

function anchor(doc, href) {
  const e = doc.createElement("a");
  e.setAttribute("href", href);
  e.setAttribute("rel", "noopener noreferrer");
  if (!appLink(href)) e.setAttribute("target", "_blank");
  return e;
}

function pointer(node, url, as, doc, linked) {
  const said = (node.getAttribute("alt") || "").trim() || { video: "Video", audio: "Sound" }[as] || "Picture";
  const words = [plain(doc, `${said} `), place(doc, new URL(url).host)];
  if (linked) return words;
  const e = anchor(doc, url);
  e.append(...words);
  return [e];
}

function plain(doc, text) {
  return doc.createTextNode(text.replace(TURNS, ""));
}

function place(doc, name) {
  const e = doc.createElement("bdi");
  e.setAttribute("dir", "ltr");
  e.append(doc.createTextNode(`(${name.replace(TURNS, encodeURIComponent)})`));
  return e;
}

function hostOf(url) {
  const web = webUrl(url, ["http:", "https:"]);
  return web && new URL(web).host;
}

function hostTyped(text) {
  const m = /^https?:\/\/([^/?#\\@]+)(?=[/?#]|$)/i.exec(text);
  return m ? m[1].toLowerCase() : "";
}

function mailed(raw) {
  let to = raw;
  try {
    to = decodeURIComponent(raw);
  } catch {}
  return (/^[!-~]+$/.test(to) ? to : raw).trim();
}

export function mailTo(url) {
  const m = /^mailto:([^?#]*)\??([^#]*)/i.exec(url);
  if (!m) return "";
  const more = m[2].split("&").map((field) => /^(?:to|cc|bcc)=(.*)$/i.exec(field)?.[1] ?? "");
  const all = [m[1], ...more].flatMap((list) => list.split(/,|%2c/i)).map(mailed).filter(Boolean);
  const named = all.slice(0, MOST_NAMED).join(", ");
  return all.length > MOST_NAMED ? `${named} and ${all.length - MOST_NAMED} more` : named || "e-mail";
}

function site(e, doc) {
  const href = e.getAttribute("href");
  const host = hostOf(href);
  const name = host || mailTo(href) || appLabel(href);
  const said = e.textContent.trim();
  if (!name || (host && doc.location && host === doc.location.host) || said.endsWith(`(${name})`)) return;
  if (host ? hostTyped(said) === host : [name, href].includes(said)) return;
  e.append(doc.createTextNode(said ? " " : ""), place(doc, name));
}

function span(value) {
  const n = /^\s*\d{1,3}\s*$/.test(value || "") ? parseInt(value, 10) : 0;
  return n > 1 ? String(Math.min(n, MAX_SPAN)) : "";
}

function play(node, tag, doc, files) {
  const src = safeUrl(node.getAttribute("src"), true, files);
  if (!src) return null;
  const e = doc.createElement(tag);
  e.setAttribute("src", src);
  e.setAttribute("controls", "");
  const preload = node.getAttribute("preload");
  e.setAttribute("preload", preload === "none" || preload === "metadata" ? preload : tag === "video" ? "metadata" : "none");
  if (node.hasAttribute("loop")) e.setAttribute("loop", "");
  if (node.hasAttribute("muted")) e.setAttribute("muted", "");
  const poster = tag === "video" ? safeUrl(node.getAttribute("poster"), true, files) : "";
  if (poster) e.setAttribute("poster", poster);
  if (node.hasAttribute("title")) e.setAttribute("title", node.getAttribute("title"));
  return e;
}

function kindOf(node, src, files) {
  const f = cited(node.getAttribute("src"), files);
  if (f) return /^video\//.test(f.type || "") ? "video" : /^audio\//.test(f.type || "") ? "audio" : "";
  const path = src.split(/[?#]/)[0];
  return CLIP.test(path) ? "video" : SOUND.test(path) ? "audio" : "";
}

function copy(src, doc, out, depth, files, sites, linked = false) {
  for (const node of Array.from(src.childNodes)) {
    if (node.nodeType === 3) {
      out.append(plain(doc, node.data));
      continue;
    }
    if (node.nodeType !== 1) continue;
    const tag = node.localName;
    if (GONE.has(tag) || node.namespaceURI !== "http://www.w3.org/1999/xhtml") continue;
    if (!KEEP.has(tag) || depth >= MAX_DEPTH) {
      copy(node, doc, out, depth, files, sites, linked);
      continue;
    }
    const away = tag === "img" || tag === "video" || tag === "audio" ? outside(node) : "";
    if (away) {
      out.append(...pointer(node, away, tag === "img" ? kindOf(node, away, files) : tag, doc, linked));
      continue;
    }
    if (tag === "video" || tag === "audio") {
      const player = play(node, tag, doc, files);
      if (player) out.append(player);
      continue;
    }
    if (tag === "img") {
      const src = safeUrl(node.getAttribute("src"), true, files);
      if (!src) {
        const alt = node.getAttribute("alt");
        if (alt) out.append(plain(doc, alt));
        continue;
      }
      const as = kindOf(node, src, files);
      if (as) {
        out.append(play(node, as, doc, files));
        continue;
      }
      const img = doc.createElement("img");
      img.setAttribute("src", src);
      img.setAttribute("alt", node.getAttribute("alt") || "");
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      img.setAttribute("referrerpolicy", "no-referrer");
      if (node.hasAttribute("title")) img.setAttribute("title", node.getAttribute("title"));
      out.append(img);
      continue;
    }
    if (tag === "a") {
      const href = safeUrl(node.getAttribute("href"), false, files);
      if (!href) {
        copy(node, doc, out, depth + 1, files, sites, linked);
        continue;
      }
    }
    const level = SHIFT[tag];
    const e = tag === "a" ? anchor(doc, safeUrl(node.getAttribute("href"), false, files)) : doc.createElement(level || tag);
    if (level) e.setAttribute("data-level", tag[1]);
    if (node.hasAttribute("title")) e.setAttribute("title", node.getAttribute("title"));
    if (tag === "td" || tag === "th") {
      for (const k of ["colspan", "rowspan"]) {
        const n = span(node.getAttribute(k));
        if (n) e.setAttribute(k, n);
      }
    }
    if (tag === "pre") e.setAttribute("tabindex", "0");
    copy(node, doc, e, depth + 1, files, sites, linked || tag === "a");
    if (sites && tag === "a") site(e, doc);
    if (tag === "table") {
      const wrap = doc.createElement("div");
      wrap.setAttribute("class", "p99-table");
      wrap.setAttribute("tabindex", "0");
      wrap.append(e);
      out.append(wrap);
    } else out.append(e);
  }
}

export function html(source, doc = document, files = null, sites = false) {
  const text = String(source == null ? "" : source);
  if (!/[<&]/.test(text)) return [plain(doc, text)];
  const parsed = new DOMParser().parseFromString("<!doctype html><body>" + text, "text/html");
  const out = doc.createDocumentFragment();
  copy(parsed.body, doc, out, 0, files, sites);
  return Array.from(out.childNodes);
}
