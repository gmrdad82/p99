import { SLOTS, lowestFree, repaired, sameColours, settled } from "./space-colours.js";

export const APP_DOWNLOAD = false;
export const LOOK_KEY = "p99:look";
export const FONT_KEY = "p99:font";
export const CODE_FONT_KEY = "p99:code-font";
export const EARLY = `(function(d){function g(k,a,o){try{var v=localStorage.getItem(k);return a.indexOf(v)<0?o:v}catch(e){return o}}function s(){d.look=g("${LOOK_KEY}",["light","dark"],"auto");d.font=g("${FONT_KEY}",["system"],"default");d.codeFont=g("${CODE_FONT_KEY}",["system"],"jetbrains-mono")}s();addEventListener("storage",s);addEventListener("pageshow",s)})(document.documentElement.dataset);`;

export function parsed(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

export const hex = (colour) => "#" + colour.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
export const rgbOf = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
export const toward = (colour, other, by) => colour.map((c, at) => c + (other[at] - c) * by);
export const lifted = (colour, by) => toward(colour, [1, 1, 1], by);

const dashed = (name) => name.replace(/_/g, "-");
const percent = (share) => Math.round(share * 1000) / 10 + "%";

export function rolesOf(raw, dark) {
  return Object.fromEntries(Object.entries(parsed(raw).roles).map(([name, pair]) => [name, pair[dark ? 1 : 0]]));
}

function chevron(colour) {
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23${colour.slice(1)}' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
}

const KIND_NAMES = ["bug", "feature", "improvement", "question", "task", "video"];

function shades(raw, dark) {
  const { tints } = parsed(raw);
  const at = dark ? 1 : 0;
  const kinds = tinted(raw, tints.kinds, "kind")[at].map((colour, n) => `--d-kind-${KIND_NAMES[n]}:${colour};`);
  return kinds.concat(tinted(raw, tints.lanes, "lane")[at].map((colour, n) => `--d-lane-${n}:${colour};`)).join("");
}

function vars(raw, dark) {
  const roles = rolesOf(raw, dark);
  const old = Object.entries(parsed(raw).names).map(([name, role]) => `--w-${dashed(name)}:${roles[role]};`);
  return old.concat(Object.entries(roles).map(([name, colour]) => `--d-${dashed(name)}:${colour};`)).join("") + `--d-k-text:${roles.on_kind};${shades(raw, dark)}--d-chev:${chevron(roles.soft)};`;
}

export function focusCss(at = "") {
  const inside = ":is(input,select,textarea,[role=option],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox])";
  return `${at}:focus-visible:not([tabindex="-1"]:not(button,a,input,select,textarea,[role=tab],[role=radio],[role=option],[role^=menuitem])){outline:2px solid var(--d-focus)!important;outline-offset:2px}${at}:where(${inside}):focus-visible{outline-offset:-2px!important}`;
}

export function lookCss(raw) {
  const shapes = Object.entries(parsed(raw).shapes).map(([name, size]) => `--d-r-${name}:calc(${size}*var(--u));`).join("");
  return `:host{${vars(raw, false)}${shapes}}\n${focusCss(":host ")}\n`;
}

export function darkCss(raw) {
  const dark = lookDark(raw) + `--p99-mark:url("/_p99/art/p99-dark.svg?v=__P99_VERSION__");color-scheme:dark`;
  const auto = ":root:not([data-look=light],[data-look=dark])";
  return `:root[data-look=dark],:root[data-look=dark] p99-root{${dark}}\n@media (prefers-color-scheme:dark){${auto},${auto} p99-root{${dark}}}\n`;
}

export function lookDark(raw) {
  return vars(raw, true);
}

export function projectCss(raw) {
  const { project_ink, project_ground, project_lift, project_ground_dark } = parsed(raw).mixes;
  const mix = (share, base) => `color-mix(in srgb,var(--pi) ${percent(share)},${base})`;
  return `.p99-field-project{--pi:var(--tint)}.chip-p,.dot,.pdot,.spot .pi,.tinted,.p99-field-project{--pt:light-dark(${mix(1 - project_ink, "var(--d-ink)")},${mix(1 - project_lift, "#ffffff")});--pg:light-dark(${mix(project_ground, "var(--d-panel)")},${mix(project_ground_dark, "var(--d-panel)")})}`;
}

export function tinted(raw, list, which) {
  const { roles, mixes } = parsed(raw);
  const ink = rgbOf(roles.ink[0]);
  return [list.map((c) => hex(toward(c, ink, mixes[which + "_ink"]))), list.map((c) => hex(lifted(c, mixes[which + "_lift"])))];
}

const TYPING = `const held = globalThis.p99Fields || (globalThis.p99Fields = new Set());
const NOT_TEXT = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i;
export function isField(e) {
  if (!e || e.nodeType !== 1) return false;
  if (e.isContentEditable || e.tagName === "TEXTAREA" || e.tagName === "SELECT") return true;
  return e.tagName === "INPUT" && !NOT_TEXT.test(e.type || "text");
}
export function watchFields(root) { if (root) held.add(root); }
export function dueTinted(e, tint) {
  if (tint) e.style.setProperty("--tint", tint);
  e.toggleAttribute("data-left", !!tint);
  return e;
}
export function deepFocus(root) {
  let at = root && root.activeElement;
  while (at && at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement;
  return at;
}
export function typing(e) {
  if (isField(e && e.composedPath ? e.composedPath()[0] : null) || isField(deepFocus(document))) return true;
  for (const root of held) {
    if (!root.host || !root.host.isConnected) { held.delete(root); continue; }
    if (isField(deepFocus(root))) return true;
  }
  return false;
}
const LONG = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }), WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" }), MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const AND = new Intl.ListFormat("en", { type: "conjunction" });
export const joinNames = (names) => AND.format(names);
const dayOf = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const DUE_DAY = /^\\d{4}-\\d{2}-\\d{2}$/;
const daysOf = (day) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export function dueLeft(day, from, today) {
  if (![day, today].every((v) => typeof v === "string" && DUE_DAY.test(v))) return 0;
  const whole = typeof from === "string" && DUE_DAY.test(from) ? daysOf(day) - daysOf(from) : 0;
  return whole > 0 ? Math.min(1, Math.max(0, (daysOf(day) - daysOf(today)) / whole)) : 0;
}
export function dueTint(left) {
  const at = DUE_STOPS.findIndex((s, i) => i === DUE_STOPS.length - 1 || DUE_STOPS[i + 1][0] < left);
  const a = DUE_STOPS[at], b = DUE_STOPS[Math.min(DUE_STOPS.length - 1, at + 1)];
  const t = a[0] === b[0] ? 0 : (a[0] - left) / (a[0] - b[0]);
  return "rgb(" + [1, 2, 3].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)).join(" ") + ")";
}
export function dueShown(day, overdue, open = true, on = null, from = null) {
  if (typeof day !== "string" || !DUE_DAY.test(day)) return null;
  const now = new Date(), [ty, tm, td] = typeof on === "string" && DUE_DAY.test(on) ? on.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const start = new Date(ty, tm - 1, td);
  const [y, m, d] = day.split("-").map(Number), date = new Date(y, m - 1, d);
  const today = dayOf(start), next = dayOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1));
  const long = LONG.format(date);
  if (!open) return { word: long, tone: "", long, tint: null };
  const tint = dueTint(overdue ? 0 : dueLeft(day, from, today));
  if (overdue || day < today) return { word: "overdue", tone: "late", long, tint };
  if (day === today) return { word: "today", tone: "soon", long, tint };
  if (day === next) return { word: "tomorrow", tone: "soon", long, tint };
  const days = Math.round((date - start) / 864e5);
  return { word: (days < 7 ? WEEKDAY : MONTH_DAY).format(date), tone: "", long, tint };
}
`;

const COLOURING = `const SPACE_TINTS = look.tints.map((day, at) => "light-dark(" + day + "," + look.tintsDark[at] + ")");
const SPACE_WORDS = look.spaceWords.map((day, at) => "light-dark(" + day + "," + look.spaceWordsDark[at] + ")");
export function spaceColours(stored, slugs, first) {
  return settled(SLOTS, stored, slugs, first);
}
const coloured = globalThis.p99Colours || (globalThis.p99Colours = new Map());
export function keepColours(colours, also) {
  coloured.clear();
  for (const [slug, n] of Object.entries(colours)) coloured.set(slug, n);
  for (const [name, slug] of also || []) if (coloured.has(slug)) coloured.set(name, coloured.get(slug));
}
let coloursSent = null, coloursShown = "";
export function syncColours(stored, slugs, first, also, save) {
  const all = spaceColours(stored, slugs, first);
  keepColours(all, also);
  const said = JSON.stringify(all), changed = said !== coloursShown;
  coloursShown = said;
  if (save && !sameColours(all, stored) && coloursSent !== said) {
    coloursSent = said;
    save(all).catch(() => { coloursSent = null; });
  }
  return changed;
}
export function forgetColours() {
  coloursSent = null;
}
function colourAt(key) {
  if (!coloured.has(key)) coloured.set(key, lowestFree(SLOTS, [...coloured.values()]));
  return coloured.get(key);
}
export function colourOf(key) {
  return SPACE_TINTS[colourAt(key) % SPACE_TINTS.length];
}
export function wordsOf(key) {
  return SPACE_WORDS[colourAt(key) % SPACE_WORDS.length];
}
`;

const SHARED = `export const SLOTS = ${SLOTS};\n` + [lowestFree, repaired, settled, sameColours].map((f) => "export " + f.toString() + "\n").join("");

export function lookModule(raw) {
  const { lanes, words, sizes, keys, tints, due } = parsed(raw);
  const [kinds, kindsDark] = tinted(raw, tints.kinds, "kind");
  const [laneTints, laneTintsDark] = tinted(raw, tints.lanes, "lane");
  return `const look = ${JSON.stringify({ lanes, words, sizes, keys, tints: tints.spaces.map(hex), tintsDark: tints.spaces_dark.map(hex), spaceWords: tints.spaces_text.map(hex), spaceWordsDark: tints.spaces_text_dark.map(hex), projects: tints.projects.map(hex), kinds, kindsDark, laneTints, laneTintsDark, icons: parsed(raw).icons })};\nexport default look;\nexport const APP_DOWNLOAD = ${APP_DOWNLOAD};\nexport const FOCUS_CSS = ${JSON.stringify(focusCss())};\nexport const PROJECT_CSS = ${JSON.stringify(projectCss(raw))};\nconst DUE_STOPS = ${JSON.stringify(due.stops)};\n` + TYPING + SHARED + COLOURING;
}
