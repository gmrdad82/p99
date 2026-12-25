const PAL = [[4, 85, 58], [214, 90, 56], [45, 95, 58], [140, 60, 45], [280, 65, 58], [330, 80, 62], [190, 85, 50], [20, 90, 60], [260, 80, 62], [160, 70, 48]];
const STONE = "johndoe";

export function seedOf(person) {
  const p = typeof person === "string" ? { username: person } : person || {};
  return String(p.username || p.name || "").trim().toLowerCase();
}

function marbleHash(seed) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(String(seed))) {
    h ^= b;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function rnd(seed) {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}

function hsl(c, dl) {
  return `hsl(${c[0]} ${c[1]}% ${Math.max(5, Math.min(95, c[2] + (dl || 0)))}%)`;
}

export function fullName(username) {
  if (username === STONE) return "John Doe";
  return String(username).split(/[._\- ]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export function initialsOf(person) {
  const p = typeof person === "string" ? { username: person } : person || {};
  if (seedOf(p) === STONE) return "?";
  const shown = String(p.name || "").trim() || fullName(p.username || "");
  const w = shown.split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length > 1 ? [...w[0]][0] + [...w[w.length - 1]][0] : [...w[0]][0]).toUpperCase();
}

export const CAPS = [1486, 1323, 1489, 1441, 1257, 1203, 1509, 1475, 541, 1163, 1425, 1149, 1846, 1492, 1530, 1301, 1530, 1339, 1352, 1311, 1443, 1467, 2061, 1449, 1433, 1308];
export const SIDES = [[7, 7], [104, 51], [57, 55], [104, 58], [104, 64], [104, 44], [57, 70], [104, 104], [104, 104], [55, 101], [104, 9], [104, 43], [104, 104], [104, 104], [57, 57], [104, 45], [57, 57], [104, 41], [69, 69], [43, 43], [101, 101], [7, 7], [7, 7], [9, 8], [7, 7], [53, 53]];
export const CAP = 1490 / 2048;
export const MARGIN = 0.06;
const CAP_MOST = 0.5;

export const DIGIT_SIDES = [[57, 57], [38, 104], [71, 76], [66, 57], [60, 61], [54, 58], [57, 58], [43, 44], [57, 57], [57, 58]];

function sideOf(c, i) {
  const k = c.charCodeAt(0);
  if (k >= 65 && k <= 90) return SIDES[k - 65][i];
  if (k >= 48 && k <= 57) return DIGIT_SIDES[k - 48][i];
  return 0;
}

export function inkShift(text) {
  const chars = [...String(text || "")];
  if (!chars.length) return 0;
  return (sideOf(chars[chars.length - 1], 1) - sideOf(chars[0], 0)) / 4096;
}

const SVG = "http://www.w3.org/2000/svg";

export function initialsOfName(name) {
  const w = String(name || "").split(/[\s\-_.'’]+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...w[0]].slice(0, 2).join("")).toUpperCase();
}

export function chipLetters(text) {
  const e = document.createElementNS(SVG, "svg");
  e.setAttribute("class", "ml");
  e.setAttribute("aria-hidden", "true");
  const t = document.createElementNS(SVG, "text");
  t.setAttribute("x", "50%");
  t.setAttribute("y", "50%");
  t.setAttribute("dx", inkShift(text).toFixed(4) + "em");
  t.setAttribute("dy", (CAP / 2).toFixed(5) + "em");
  t.setAttribute("text-anchor", "middle");
  t.textContent = text;
  e.append(t);
  return e;
}

export function inked(text) {
  const chars = [...String(text || "?")];
  const n = (c) => c.charCodeAt(0) - 65;
  const advance = (c) => CAPS[n(c)] || (c === "?" ? 1180 : 1215);
  const side = (c, i) => (SIDES[n(c)] || [0, 0])[i];
  const first = side(chars[0], 0), last = side(chars[chars.length - 1], 1);
  const ink = chars.reduce((sum, c) => sum + advance(c), 0) - first - last;
  const wide = ink / 2048;
  return { wide, fit: Math.min((0.5 - MARGIN) / Math.hypot(wide / 2, CAP / 2), CAP_MOST / CAP), shift: (last - first) / 4096 };
}

export function initialsNode(text) {
  const { fit, shift } = inked(text);
  const e = document.createElement("span");
  e.textContent = text;
  e.style.fontSize = (fit * 100).toFixed(2) + "cqh";
  e.style.translate = shift.toFixed(3) + "em 0";
  return e;
}

function marbleParts(seed) {
  const r = rnd(marbleHash(seed));
  const doe = seed === STONE;
  const pick = () => Math.floor(r() * PAL.length);
  const a = (marbleHash(seed) >>> 8) % PAL.length;
  let b = pick();
  while (b === a) b = pick();
  let c = pick();
  while (c === a || c === b) c = pick();
  const base = doe ? [220, 8, 88] : [PAL[a][0], 55, 80];
  const tones = doe ? [[220, 6, 62], [220, 8, 74], [220, 5, 52]] : [PAL[a], PAL[b], PAL[c]];
  const bands = tones.map((col) => {
    const t = r() * Math.PI * 2, k = 18 + r() * 16, w = 9 + r() * 10;
    return { col, t, k, w: doe ? w * 0.45 : w };
  });
  return { doe, base, bands };
}

let uid = 0;

export function marble(seed, label, size) {
  const id = "p99m" + (uid++).toString(36);
  const { doe, base, bands } = marbleParts(seed);
  let paths = "";
  for (const { col, t, k, w } of bands) {
    const n = (v) => Math.round(v * 100) / 100;
    const d = `M${n(50 + Math.cos(t) * 60)},${n(50 + Math.sin(t) * 60)} C${n(50 + Math.cos(t + 1.6) * k * 2)},${n(50 + Math.sin(t + 1.6) * k * 2)} ${n(50 - Math.cos(t + 1.6) * k)},${n(50 - Math.sin(t + 1.6) * k)} ${n(50 - Math.cos(t) * 60)},${n(50 - Math.sin(t) * 60)}`;
    paths += `<path d="${d}" stroke="${hsl(col)}" stroke-width="${n(w)}" fill="none" stroke-linecap="round" opacity="${doe ? 0.7 : 0.92}" filter="url(#${id}b)"/>`;
    paths += `<path d="${d}" stroke="${hsl(col, 18)}" stroke-width="${n(w * 0.28)}" fill="none" stroke-linecap="round" opacity=".8" transform="translate(1.5,-1.5)"/>`;
  }
  const { fit, shift } = inked(label);
  const text = label ? `<text x="${(50 + shift * fit * 100).toFixed(2)}" y="${(50 + fit * 50 * CAP).toFixed(2)}" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="${(fit * 100).toFixed(2)}" fill="#fff" paint-order="stroke" stroke="rgba(0,0,0,.55)" stroke-width="2" stroke-linejoin="round">${label.replace(/[<>&"]/g, "")}</text>` : "";
  const px = size ? ` width="${size}" height="${size}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${px}><defs>` +
    `<radialGradient id="${id}g" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="${hsl(base, 6)}"/><stop offset="1" stop-color="${hsl(base, -22)}"/></radialGradient>` +
    `<radialGradient id="${id}s" cx="50%" cy="50%" r="50%"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>` +
    `<radialGradient id="${id}h" cx="34%" cy="26%" r="26%"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<filter id="${id}b"><feGaussianBlur stdDeviation="1.6"/></filter><clipPath id="${id}c"><circle cx="50" cy="50" r="49"/></clipPath></defs>` +
    `<g clip-path="url(#${id}c)"><circle cx="50" cy="50" r="50" fill="url(#${id}g)"/>${paths}<circle cx="50" cy="50" r="50" fill="url(#${id}s)"/><ellipse cx="36" cy="28" rx="22" ry="14" fill="url(#${id}h)"/></g>` +
    `<circle cx="50" cy="50" r="49" fill="none" stroke="#000" stroke-opacity=".12"/>${text}</svg>`;
}

const balls = new Map();

export function marbleUrl(seed) {
  const key = String(seed);
  if (!balls.has(key)) balls.set(key, `url("data:image/svg+xml,${encodeURIComponent(marble(key, "", 0))}")`);
  return balls.get(key);
}

const nodes = new Map();

export function marbleNode(seed) {
  const key = String(seed);
  if (!nodes.has(key)) {
    const base = "p99m" + uid.toString(36);
    nodes.set(key, { base, svg: new DOMParser().parseFromString(marble(key, "", 0), "image/svg+xml").documentElement });
  }
  const { base, svg: kept } = nodes.get(key);
  const svg = document.importNode(kept, true);
  const id = "p99m" + (uid++).toString(36);
  for (const e of svg.querySelectorAll("[id]")) e.id = e.id.replace(base, id);
  for (const e of svg.querySelectorAll("[fill^='url'],[filter],[clip-path]")) {
    for (const name of ["fill", "filter", "clip-path"]) {
      const v = e.getAttribute(name);
      if (v && v.startsWith("url(#")) e.setAttribute(name, v.replace(base, id));
    }
  }
  svg.setAttribute("class", "p99-ball");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

export function freshIds(root) {
  for (const svg of root.querySelectorAll("svg")) {
    const named = svg.querySelectorAll("[id]");
    if (!named.length) continue;
    const id = "p99m" + (uid++).toString(36);
    const map = new Map(Array.from(named, (e, n) => [e.id, id + n]));
    for (const e of named) e.id = map.get(e.id);
    for (const e of svg.querySelectorAll("[fill^='url'],[filter],[clip-path]")) {
      for (const name of ["fill", "filter", "clip-path"]) {
        const ref = /^url\(#(.+)\)$/.exec(e.getAttribute(name) || "");
        if (ref && map.has(ref[1])) e.setAttribute(name, `url(#${map.get(ref[1])})`);
      }
    }
  }
}

function markup(person, size) {
  return marble(seedOf(person), initialsOf(person), size);
}

export function avatarNode(person, size = 24) {
  const svg = document.importNode(new DOMParser().parseFromString(markup(person, size), "image/svg+xml").documentElement, true);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

export function avatarSrc(person, size = 24) {
  return "data:image/svg+xml," + encodeURIComponent(markup(person, size));
}

const got = new Map();
const urls = new WeakMap();

function pathOf(person) {
  const said = person ? person.avatar : undefined;
  if (said === null || said === false) return "";
  if (typeof said === "string") return said.replace(/^\/_p99\/api(?=\/)/, "");
  const name = person && typeof person.username === "string" ? person.username : "";
  return name ? "/avatars/" + encodeURIComponent(name) : "";
}

function fetched(person, get) {
  const path = pathOf(person);
  if (!path || !/^\/(?![\/\\])/.test(path) || typeof get !== "function") return Promise.resolve(null);
  if (!got.has(path)) got.set(path, Promise.resolve().then(() => get(path)).then((b) => (b && /^image\//.test(b.type || "") ? b : null), () => null));
  return got.get(path);
}

export function picture(person, get) {
  return fetched(person, get).then((b) => {
    if (!b) return null;
    if (!urls.has(b)) urls.set(b, URL.createObjectURL(b));
    return urls.get(b);
  });
}

const shown = new Map();

export function iconed(el, path, get) {
  if (!path || typeof get !== "function") return el;
  const show = (url) => {
    el.style.setProperty("--pic", `url("${url}")`);
    el.dataset.pic = "";
  };
  const had = shown.get(path);
  if (had) show(had);
  else picture({ avatar: path }, get).then((url) => {
    if (!url) return;
    shown.set(path, url);
    show(url);
  });
  return el;
}

export function face(person, get, size) {
  return fetched(person, get).then((b) => (b ? createImageBitmap(b) : null)).then((bmp) => {
    if (!bmp) return null;
    const c = document.createElement("canvas");
    c.width = c.height = Math.max(1, Math.round((size || bmp.width) * (devicePixelRatio || 1)));
    c.setAttribute("aria-hidden", "true");
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c;
  }).catch(() => null);
}

export function forget(person) {
  const name = person && typeof person.username === "string" ? person.username : "";
  const mark = name ? "/avatars/" + encodeURIComponent(name) : "";
  const own = pathOf(person);
  for (const [path, blob] of got) {
    if (path !== own && (!mark || (path !== mark && !path.startsWith(mark + "?")))) continue;
    got.delete(path);
    blob.then((b) => { if (b && urls.has(b)) URL.revokeObjectURL(urls.get(b)); });
  }
}

export function saver(form, o) {
  let run = null;
  let again = false;
  let timer = 0;
  form.classList.add(o.cls);
  const box = () => (form.isConnected ? form : (o.box && o.box()) || form);
  const show = (state, text) => {
    const b = box();
    if (state) b.dataset.save = state;
    else delete b.dataset.save;
    if (o.field) {
      if (state === "bad") o.field.setAttribute("aria-invalid", "true");
      else o.field.removeAttribute("aria-invalid");
    }
    if (state === "busy") o.untell();
    if (state === "ok" && text) o.tell(text, false, b);
    if (state === "bad") o.tell(text, true, b);
  };
  const go = (was) => {
    clearTimeout(timer);
    timer = 0;
    if (run) {
      again = true;
      return run;
    }
    const wrong = o.ready ? o.ready() : null;
    if (wrong === false) return Promise.resolve(was && show(...was));
    if (wrong) return Promise.resolve(show("bad", wrong));
    show("busy");
    run = Promise.resolve().then(o.send).then(
      (said) => ["ok", typeof said === "string" && said ? said : typeof o.done === "function" ? o.done() : o.done],
      (e) => (e && e.quiet ? [""] : ["bad", o.wrong(e)]),
    ).then((end) => {
      run = null;
      if (!again) return show(...end);
      again = false;
      go(end);
    });
    return run;
  };
  return {
    now: () => go(),
    left: () => { if (box().dataset.save !== "bad") go(); },
    soon: () => {
      clearTimeout(timer);
      if (box().dataset.save === "bad") {
        show("");
        o.untell();
      }
      timer = setTimeout(() => go(), o.pause || 700);
    },
  };
}

const TOAST_CSS = `.p99-toast{position:absolute;left:50%;top:50%;z-index:40;display:flex;align-items:center;gap:calc(8*var(--u));box-sizing:border-box;width:max-content;max-width:var(--p99-toast-w,calc(480*var(--u)));min-height:calc(36*var(--u));margin:0;padding:calc(6*var(--u)) calc(16*var(--u)) calc(6*var(--u)) calc(7*var(--u));border:1px solid var(--d-good);border-radius:var(--d-r-control);background:var(--d-toast);color:var(--d-on-toast);font:500 calc(14*var(--u))/1.3 var(--p99-font-text,var(--font-sans,"P99 Sans",system-ui,sans-serif));letter-spacing:normal;text-transform:none;text-align:left;white-space:nowrap;box-shadow:0 6px 18px var(--d-shadow);opacity:0;transform:translate(-50%,var(--p99-toast-y,-50%)) translateY(calc(-6*var(--u))) scale(.96);transition:opacity .22s cubic-bezier(.2,.8,.2,1),transform .32s cubic-bezier(.2,.8,.2,1);pointer-events:auto;cursor:default}
.p99-toast.is-in{opacity:1;transform:translate(-50%,var(--p99-toast-y,-50%))}
.p99-toast.is-out{opacity:0;transform:translate(-50%,var(--p99-toast-y,-50%)) translateY(calc(-4*var(--u))) scale(.98);transition:opacity .2s cubic-bezier(.4,0,1,1),transform .2s cubic-bezier(.4,0,1,1)}
.p99-toast[data-tone=bad]{border-color:var(--d-bad);border-radius:var(--d-r-card);padding-right:calc(4*var(--u));white-space:normal}
.p99-toast[data-wrap]{white-space:normal;border-radius:var(--d-r-card)}
.p99-toast[data-wide]{left:calc(50% + (env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)) / 2);width:calc(100% - 16*var(--u) - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));max-width:none;min-height:calc(40*var(--u));border-radius:var(--d-r-card);padding-left:calc(10*var(--u))}
.p99-toast .p99-toast-i{flex:none;display:grid;place-items:center;width:calc(22*var(--u));height:calc(22*var(--u));border-radius:50%;background:var(--d-good);color:var(--d-panel);font:700 calc(13*var(--u))/1 system-ui,sans-serif;font-style:normal}
.p99-toast[data-tone=bad] .p99-toast-i{background:var(--d-bad)}
.p99-toast .p99-toast-t{min-width:0;overflow:hidden;text-overflow:ellipsis}
.p99-toast[data-tone=bad] .p99-toast-t,.p99-toast[data-wrap] .p99-toast-t{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3}
.p99-toast:not([data-wrap])[data-tone=bad] .p99-toast-t{-webkit-line-clamp:2}
.p99-toast button.p99-toast-x{all:unset;box-sizing:border-box;flex:none;display:grid;place-items:center;width:calc(28*var(--u));height:calc(28*var(--u));min-height:0;margin:0;padding:0;border-radius:50%;background:none;color:inherit;font:400 calc(20*var(--u))/1 system-ui,sans-serif;cursor:pointer;transition:background-color .12s cubic-bezier(.2,.8,.2,1),color .12s cubic-bezier(.2,.8,.2,1)}
.p99-toast button.p99-toast-x:hover{background:color-mix(in srgb,currentColor 14%,transparent)}
.p99-toast button.p99-toast-x:focus-visible{background:color-mix(in srgb,currentColor 14%,transparent)}`;
const TOAST_ROOM = 150;
const TOAST_NARROW = 640;
let toastSheet = null;

function toastStyled(where) {
  if (!where || !("adoptedStyleSheets" in where)) return;
  if (!toastSheet) {
    toastSheet = new CSSStyleSheet();
    toastSheet.replaceSync(TOAST_CSS);
  }
  if (!where.adoptedStyleSheets.includes(toastSheet)) where.adoptedStyleSheets = where.adoptedStyleSheets.concat([toastSheet]);
}

function edges(list, side) {
  const out = [];
  for (const e of list || []) {
    if (!e || !e.isConnected) continue;
    const r = e.getBoundingClientRect();
    if (r.width && r.height) out.push(r[side]);
  }
  return out;
}

function guarded(box) {
  if (!box || !box.isConnected) return null;
  const r = box.getBoundingClientRect();
  if (r.height <= innerHeight / 2) return r;
  let at = document.activeElement;
  while (at && at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement;
  const field = at && box.contains(at) ? at.closest("label, fieldset") || at : null;
  return field ? field.getBoundingClientRect() : null;
}

function placeToast(el, bar, opts) {
  const b = bar.getBoundingClientRect();
  const L = Math.max(b.left + 12, ...edges(opts.left, "right").map((x) => x + 12));
  const R = Math.min(b.right - 12, ...edges(opts.right, "left").map((x) => x - 12));
  const mid = b.left + b.width / 2;
  const half = Math.min(mid - L, R - mid);
  let x = mid;
  let w = 0;
  const u = parseFloat(getComputedStyle(bar).getPropertyValue("--u")) || 1;
  const narrow = innerWidth < TOAST_NARROW * u;
  if (narrow) w = 0;
  else if (half * 2 >= TOAST_ROOM * u) w = Math.min(600 * u, half * 2);
  else if (R - L >= TOAST_ROOM * u) {
    x = (L + R) / 2;
    w = Math.min(600 * u, R - L);
  }
  el.style.left = x - b.left + "px";
  if (w) {
    el.style.top = "50%";
    el.style.setProperty("--p99-toast-w", w + "px");
    el.style.setProperty("--p99-toast-y", "-50%");
    return;
  }
  el.dataset.wrap = "";
  if (narrow) {
    el.dataset.wide = "";
    el.style.left = "";
  }
  el.style.setProperty("--p99-toast-w", Math.min(440 * u, b.width - 24) + "px");
  el.style.setProperty("--p99-toast-y", "0px");
  el.style.top = b.height + 8 + "px";
  const box = guarded(opts.box);
  if (!box) return;
  const t = el.getBoundingClientRect();
  const top = b.bottom + 8;
  if (box.bottom > top && box.top < top + t.height) el.style.top = "calc(" + Math.max(b.height + 8, innerHeight - b.top - t.height - 16) + "px - env(safe-area-inset-bottom, 0px))";
}

export function capital(text) {
  const s = String(text);
  const first = s.split(" ")[0];
  return /[._/@0-9]/.test(first) ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

export function toast(bar, text, opts) {
  const o = opts || {};
  const was = bar && bar.p99Toast;
  if (was) was.hide(true);
  if (!bar || !text) return null;
  text = capital(text);
  toastStyled(bar.getRootNode());
  const bad = !!o.bad;
  const el = document.createElement("div");
  el.className = "p99-toast";
  el.dataset.tone = bad ? "bad" : "ok";
  el.setAttribute("role", bad ? "alert" : "status");
  const icon = document.createElement("i");
  icon.className = "p99-toast-i";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = bad ? "!" : "✓";
  const words = document.createElement("span");
  words.className = "p99-toast-t";
  words.textContent = text;
  el.title = text;
  el.append(icon, words);
  let timer = 0;
  let gone = false;
  const hide = (now) => {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    if (bar.p99Toast === handle) bar.p99Toast = null;
    if (now) return el.remove();
    el.classList.remove("is-in");
    el.classList.add("is-out");
    el.addEventListener("transitionend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400);
  };
  if (bad) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "p99-toast-x";
    x.textContent = "×";
    x.setAttribute("aria-label", o.close || "Dismiss");
    x.title = o.close || "Dismiss";
    x.addEventListener("click", () => hide());
    el.append(x);
  }
  if (getComputedStyle(bar).position === "static") bar.style.position = "relative";
  bar.append(el);
  placeToast(el, bar, o);
  void el.offsetWidth;
  el.classList.add("is-in");
  if (!bad) timer = setTimeout(() => hide(), o.hold || 3000);
  const handle = { el, bad, hide };
  bar.p99Toast = handle;
  return handle;
}
