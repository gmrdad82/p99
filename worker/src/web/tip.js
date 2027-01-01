const WAIT = 400;
const PRESS = 500;
const CSS = ":host{all:initial;position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none}.tip{box-sizing:border-box;display:flex;align-items:center;gap:calc(10*var(--u));max-width:min(320*var(--u),calc(100vw - 16*var(--u)));padding:calc(7*var(--u)) calc(12*var(--u));border-radius:var(--d-r-menu,12px);background:var(--paper);color:var(--ink);box-shadow:0 0 0 1px var(--rule),0 10px 30px -6px rgb(0 0 0/.28);font:500 calc(14*var(--u))/1.35 var(--font);overflow-wrap:anywhere;opacity:0;translate:0 calc(4*var(--u));transition:opacity 120ms cubic-bezier(.45,0,.55,1),translate 120ms cubic-bezier(.2,.8,.2,1)}.tip[data-on]{opacity:1;translate:0 0}.tip[data-below]{translate:0 calc(-4*var(--u))}.tip[data-below][data-on]{translate:0 0}.tip[data-left]{translate:calc(4*var(--u)) 0}.tip[data-left][data-on]{translate:0 0}.face{flex:none;display:grid;width:calc(36*var(--u));height:calc(36*var(--u));border-radius:50%;overflow:hidden;container-type:size}.face>*{width:100%!important;height:100%!important;margin:0!important}.who{display:grid;min-width:0}.who b{font-weight:650}.said{min-width:0}.p99-ai{display:inline-block;width:.9em;height:.9em;margin:0 .3em;vertical-align:-.1em}.p99-ai svg{display:block;width:100%;height:100%}.who small{color:var(--muted);font:500 calc(13*var(--u))/1.3 var(--font)}@media (prefers-reduced-motion:reduce){.tip{transition:none;translate:0 0!important}}";
const ROOTS = new WeakSet();
const DONE = new WeakSet();
const first = (ev) => !DONE.has(ev) && !!DONE.add(ev);
const T = { host: null, box: null, at: null, wait: 0, press: 0, swallow: false, from: null };

function strip(e) {
  const said = e.getAttribute("title");
  e.removeAttribute("title");
  if (said) e.setAttribute("data-tip", said);
}

function sweep(n) {
  if (!n || n.nodeType !== 1) return;
  if (n.hasAttribute("title") && n.namespaceURI !== "http://www.w3.org/2000/svg") strip(n);
  for (const e of n.querySelectorAll("[title]")) strip(e);
}

function made() {
  if (T.host && T.host.isConnected) return T.box;
  T.host = document.createElement("p99-tip");
  const shadow = T.host.attachShadow({ mode: "open" });
  T.box = document.createElement("div");
  T.box.className = "tip";
  T.box.setAttribute("role", "tooltip");
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
  } catch (e) {
    const style = document.createElement("style");
    style.textContent = CSS;
    shadow.append(style);
  }
  shadow.append(T.box);
  document.body.append(T.host);
  return T.box;
}

function tone(e) {
  const cs = getComputedStyle(e);
  const pick = (...names) => names.map((n) => cs.getPropertyValue(n).trim()).find(Boolean);
  const s = T.host.style;
  s.setProperty("--ink", pick("--w-ink", "--p99-ink") || "#16181d");
  s.setProperty("--paper", pick("--w-white", "--p99-base") || "#fff");
  s.setProperty("--muted", pick("--w-muted", "--p99-muted") || "#6b6f7a");
  s.setProperty("--rule", pick("--w-line", "--p99-rule") || "rgb(0 0 0/.12)");
  s.setProperty("--font", pick("--p99-font-text") || "system-ui, sans-serif");
}

function face(e) {
  const disc = e.matches(".p99-disc-i, .p99-disc") ? e : e.querySelector(".p99-disc-i, .p99-disc");
  if (!disc) return null;
  const copy = disc.cloneNode(true);
  copy.removeAttribute("style");
  copy.style.backgroundImage = disc.style.backgroundImage;
  copy.style.backgroundSize = "cover";
  const from = disc.querySelectorAll("canvas"), to = copy.querySelectorAll("canvas");
  to.forEach((c, i) => {
    c.width = from[i].width;
    c.height = from[i].height;
    try { c.getContext("2d").drawImage(from[i], 0, 0); } catch (x) {}
  });
  const box = document.createElement("span");
  box.className = "face";
  box.append(copy);
  return box;
}

function fill(e) {
  const box = made();
  const said = e.getAttribute("data-tip") || "";
  const user = e.getAttribute("data-user");
  box.replaceChildren();
  if (user) {
    const at = said.lastIndexOf(" · @");
    const name = e.getAttribute("data-name") || (at > 0 ? said.slice(0, at) : said) || user;
    const who = document.createElement("span");
    who.className = "who";
    const b = document.createElement("b");
    b.textContent = name;
    const small = document.createElement("small");
    small.textContent = "@" + user;
    who.append(b, small);
    const f = face(e);
    if (f) box.append(f);
    box.append(who);
  } else if (typeof e.p99Tip === "function") {
    const words = document.createElement("span");
    words.className = "said";
    words.append(...e.p99Tip());
    box.append(words);
  } else box.textContent = said;
  return box;
}

function place(e, box) {
  const r = e.getBoundingClientRect();
  const w = box.offsetWidth, hgt = box.offsetHeight;
  if (e.getAttribute("data-tip-side") === "left" && r.left - w - 10 >= 8) {
    T.host.style.translate = Math.round(r.left - w - 10) + "px " + Math.round(Math.max(8, Math.min(innerHeight - hgt - 8, r.top + r.height / 2 - hgt / 2))) + "px";
    box.removeAttribute("data-below");
    box.setAttribute("data-left", "");
    return;
  }
  box.removeAttribute("data-left");
  const below = r.top - hgt - 8 < 8;
  const top = below ? Math.min(innerHeight - hgt - 8, r.bottom + 8) : r.top - hgt - 8;
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  T.host.style.translate = Math.round(left) + "px " + Math.round(top) + "px";
  box.toggleAttribute("data-below", below);
}

function show(e) {
  clearTimeout(T.wait);
  if (!e.isConnected || !e.getAttribute("data-tip")) return;
  const box = fill(e);
  tone(e);
  box.removeAttribute("data-on");
  T.at = e;
  place(e, box);
  void box.offsetWidth;
  box.setAttribute("data-on", "");
}

export function hide() {
  clearTimeout(T.wait);
  clearTimeout(T.press);
  T.at = null;
  if (T.box) T.box.removeAttribute("data-on");
}

function tipOf(e) {
  const t = e && e.closest ? e.closest("[data-tip]") : null;
  return t && t.getAttribute("data-tip") ? t : null;
}

const BARS = ".p99-scroll,.p99-cards,.p99-stage,.p99-pickbox,.p99-keys,.p99-listbox";
const BAR_CSS = ":host{all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;pointer-events:none}.bar{position:fixed;width:calc(16*var(--u));pointer-events:auto;touch-action:none;cursor:default}.bar::before{content:\"\";position:absolute;top:0;bottom:0;right:calc(6*var(--u));width:calc(4*var(--u));border-radius:var(--d-r-pill,999px);background:var(--rule);opacity:0;transition:opacity .18s cubic-bezier(.2,.8,.2,1)}.bar>i{position:absolute;top:0;right:calc(6*var(--u));width:calc(4*var(--u));border-radius:var(--d-r-pill,999px);background:var(--thumb);transition:width .18s cubic-bezier(.2,.8,.2,1),right .18s cubic-bezier(.2,.8,.2,1),background-color .18s cubic-bezier(.2,.8,.2,1)}.bar:hover::before,.bar[data-held]::before{opacity:1}.bar:hover>i,.bar[data-held]>i{right:calc(4*var(--u));width:calc(8*var(--u));background:var(--lit)}@media (prefers-reduced-motion:reduce){.bar::before,.bar>i{transition:none}}";
const HIDE = "@media (hover:hover) and (pointer:fine){[data-p99-bar]{scrollbar-width:none!important}[data-p99-bar]::-webkit-scrollbar{display:none!important}}";
const LEAST = 28;
const PAGE = 0.85;
const FINE = typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)");
const R = { host: null, shadow: null, roots: new Set(), bars: new Map(), frame: 0, held: null, tones: "" };

function styled(css) {
  const s = new CSSStyleSheet();
  s.replaceSync(css);
  return s;
}

function layer() {
  if (R.host && R.host.isConnected) return R.shadow;
  R.host = document.createElement("p99-bars");
  R.shadow = R.host.attachShadow({ mode: "open" });
  R.shadow.adoptedStyleSheets = [styled(BAR_CSS)];
  document.body.append(R.host);
  R.bars.clear();
  R.tones = "";
  return R.shadow;
}

function scrolls(el) {
  if (el.scrollHeight <= el.clientHeight + 1 || el.clientHeight < 40) return false;
  return /auto|scroll/.test(getComputedStyle(el).overflowY);
}

function seen(root, el, r) {
  const x = r.right - 8, y = r.top + Math.min(r.height / 2, 40);
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
  const at = (root.elementsFromPoint ? root : document).elementsFromPoint(x, y).find((e) => e !== R.host);
  return !!at && (el === at || el.contains(at));
}

function tones(el) {
  const cs = getComputedStyle(el);
  const pick = (...names) => names.map((n) => cs.getPropertyValue(n).trim()).find(Boolean);
  const said = [pick("--p99-scroll-thumb") || "rgb(128 128 128/.35)", pick("--p99-scroll-hover") || "rgb(128 128 128/.6)", pick("--w-line", "--p99-rule") || "rgb(128 128 128/.15)"];
  if (said.join() === R.tones) return;
  R.tones = said.join();
  ["--thumb", "--lit", "--rule"].forEach((name, n) => R.host.style.setProperty(name, said[n]));
}

function unitOf(el) {
  return parseFloat(getComputedStyle(el).getPropertyValue("--u")) || 1;
}

function measure(el, r) {
  const ch = el.clientHeight, sh = el.scrollHeight;
  const high = Math.max(LEAST, (ch * ch) / sh);
  return { left: r.left + el.clientLeft + el.clientWidth - 16 * unitOf(el), top: r.top + el.clientTop, ch, high, reach: sh - ch, travel: ch - high };
}

function slide(bar) {
  const at = bar.reach > 0 ? bar.el.scrollTop / bar.reach : 0;
  bar.thumb.style.transform = "translateY(" + bar.travel * at + "px)";
}

function lay(bar, m) {
  Object.assign(bar, m);
  bar.node.style.cssText = "left:" + m.left + "px;top:" + m.top + "px;height:" + m.ch + "px";
  bar.thumb.style.height = m.high + "px";
  slide(bar);
}

function grab(bar, ev) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();
  const el = bar.el;
  if (ev.target === bar.thumb) {
    R.held = { bar, y: ev.clientY, from: el.scrollTop, snap: el.style.scrollSnapType, glide: el.style.scrollBehavior };
    el.style.scrollSnapType = "none";
    el.style.scrollBehavior = "auto";
    bar.node.setAttribute("data-held", "");
    bar.node.setPointerCapture(ev.pointerId);
    return;
  }
  const way = ev.clientY < bar.thumb.getBoundingClientRect().top ? -1 : 1;
  el.scrollBy({ top: way * el.clientHeight * PAGE, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function haul(ev) {
  const held = R.held;
  if (held) held.bar.el.scrollTop = held.from + ((ev.clientY - held.y) * held.bar.reach) / Math.max(1, held.bar.travel);
}

function drop() {
  const held = R.held;
  if (!held) return;
  R.held = null;
  held.bar.el.style.scrollSnapType = held.snap;
  held.bar.el.style.scrollBehavior = held.glide;
  held.bar.node.removeAttribute("data-held");
}

function barOf(el) {
  const node = document.createElement("div");
  node.className = "bar";
  node.setAttribute("aria-hidden", "true");
  const thumb = document.createElement("i");
  node.append(thumb);
  const bar = { el, node, thumb, reach: 0, travel: 0 };
  node.addEventListener("pointerdown", (ev) => grab(bar, ev));
  node.addEventListener("pointermove", haul);
  node.addEventListener("lostpointercapture", drop);
  node.addEventListener("click", (ev) => ev.stopPropagation());
  node.addEventListener("wheel", (ev) => { ev.preventDefault(); el.scrollBy({ top: ev.deltaY, left: 0 }); }, { passive: false });
  el.setAttribute("data-p99-bar", "");
  return bar;
}

function sweepBars() {
  R.frame = 0;
  const shadow = layer();
  const found = [];
  for (const root of R.roots) {
    for (const el of root.querySelectorAll(BARS)) {
      if (!scrolls(el)) continue;
      const r = el.getBoundingClientRect();
      if ((R.held && R.held.bar.el === el) || seen(root, el, r)) found.push([el, measure(el, r)]);
    }
  }
  if (found.length) tones(found[0][0]);
  const keep = new Set();
  for (const [el, m] of found) {
    keep.add(el);
    let bar = R.bars.get(el);
    if (!bar) { bar = barOf(el); R.bars.set(el, bar); shadow.append(bar.node); }
    lay(bar, m);
  }
  for (const [el, bar] of R.bars) {
    if (keep.has(el)) continue;
    if (R.held && R.held.bar === bar) drop();
    bar.node.remove();
    R.bars.delete(el);
    if (el.isConnected) el.removeAttribute("data-p99-bar");
  }
}

function soon() {
  if (!R.frame) R.frame = requestAnimationFrame(() => { R.frame = setTimeout(sweepBars, 0); });
}

function follow(ev) {
  const bar = R.bars.get(ev.target);
  if (bar) slide(bar);
  else if (ev.target.matches && ev.target.matches(BARS)) soon();
}

function ours(list) {
  return list.every((m) => R.host && m.target === R.host);
}

export function bars(root) {
  if (!FINE || !FINE.matches || !root || R.roots.has(root)) return;
  R.roots.add(root);
  try { root.adoptedStyleSheets = [...root.adoptedStyleSheets, styled(HIDE)]; } catch (e) {}
  new MutationObserver((list) => { if (!ours(list)) soon(); }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "hidden", "open"] });
  root.addEventListener("scroll", follow, { capture: true, passive: true });
  root.addEventListener("transitionend", soon, true);
  root.addEventListener("animationend", soon, true);
  if (R.roots.size === 1) addEventListener("resize", soon);
  soon();
}

export function tips(root) {
  if (!root || ROOTS.has(root)) return;
  ROOTS.add(root);
  bars(root);
  for (const e of root.querySelectorAll("[title]")) if (e.namespaceURI !== "http://www.w3.org/2000/svg") strip(e);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "attributes") { if (m.target.hasAttribute("title") && m.target.namespaceURI !== "http://www.w3.org/2000/svg") strip(m.target); }
      else m.addedNodes.forEach(sweep);
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });
  root.addEventListener("pointerover", (ev) => {
    if (!first(ev)) return;
    if (ev.pointerType === "touch") return;
    const t = tipOf(ev.target);
    if (!t || t === T.at) return;
    hide();
    T.wait = setTimeout(() => show(t), WAIT);
  });
  root.addEventListener("pointerout", (ev) => {
    if (!first(ev)) return;
    const t = tipOf(ev.target);
    if (t && !(ev.relatedTarget && t.contains(ev.relatedTarget))) hide();
  });
  root.addEventListener("focusin", (ev) => {
    if (!first(ev)) return;
    const t = tipOf(ev.target);
    if (t && t.matches(":focus-visible")) show(t);
  });
  root.addEventListener("focusout", (ev) => { if (first(ev)) hide(); });
  root.addEventListener("pointerdown", (ev) => {
    if (!first(ev)) return;
    hide();
    T.swallow = false;
    if (ev.pointerType !== "touch") return;
    const t = tipOf(ev.target);
    if (!t) return;
    T.from = [ev.clientX, ev.clientY];
    T.press = setTimeout(() => { T.swallow = true; show(t); }, PRESS);
  });
  root.addEventListener("pointermove", (ev) => {
    if (!first(ev)) return;
    if (T.from && Math.hypot(ev.clientX - T.from[0], ev.clientY - T.from[1]) > 10) { clearTimeout(T.press); T.from = null; T.swallow = false; }
  });
  const up = () => {
    clearTimeout(T.press);
    T.from = null;
    if (T.swallow && T.at) T.wait = setTimeout(hide, 1500);
  };
  root.addEventListener("pointerup", (ev) => { if (first(ev)) up(); });
  root.addEventListener("pointercancel", (ev) => { if (first(ev)) up(); });
  root.addEventListener("click", (ev) => {
    if (!T.swallow) return;
    T.swallow = false;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
  root.addEventListener("contextmenu", (ev) => { if (T.swallow) ev.preventDefault(); });
  if (!T.wired) {
    T.wired = true;
    addEventListener("scroll", hide, { capture: true, passive: true });
    addEventListener("keydown", (ev) => { if (ev.key === "Escape") hide(); }, true);
    addEventListener("blur", hide);
  }
}
