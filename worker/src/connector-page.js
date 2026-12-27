import { K } from "./kit.js";
import { base64 } from "./bytes.js";
import { agentSvg } from "./agents.js";
import { escapeHtml } from "./mail.js";
import { DARK_CSS, SHARED_FILES, TOKENS } from "./shell.js";
import firstStyle from "./web/app-first.css";

const WAY = `
.app.way { align-content: center; }
.way .way-card { gap: calc(20*var(--u)); width: min(520*var(--u), 100%); padding: calc(32*var(--u)); border-radius: var(--d-r-lane); background: var(--d-panel); box-shadow: 0 22px 70px -12px var(--d-shadow), 0 0 0 1px var(--d-hair); overflow-wrap: anywhere; animation: way-in var(--p99-motion-panel) var(--p99-ease-enter) backwards; }
.way-head { display: flex; align-items: center; gap: calc(16*var(--u)); min-height: calc(44*var(--u)); }
.way-head .app-logo { height: calc(42*var(--u)); }
.way-thread { display: flex; flex: none; gap: calc(6*var(--u)); color: var(--w-blue); }
.way-thread i { width: calc(6*var(--u)); height: calc(6*var(--u)); border-radius: 50%; background: currentColor; animation: way-pass 1.6s var(--p99-ease-in-out) infinite; }
.way-thread i:nth-child(2) { animation-delay: 160ms; }
.way-thread i:nth-child(3) { animation-delay: 320ms; }
.way-head[data-state="done"] .way-thread, .way-head[data-state="stopped"] .way-thread { gap: 0; }
.way-head[data-state="done"] .way-thread i, .way-head[data-state="stopped"] .way-thread i { width: calc(10*var(--u)); height: calc(3*var(--u)); border-radius: 0; animation: none; }
.way-head[data-state="done"] .way-thread { color: var(--w-green); }
.way-head[data-state="stopped"] .way-thread { color: var(--w-faint); }
.way-head[data-state="stopped"] .way-thread i:nth-child(2) { opacity: 0; }
.way-mark { display: grid; flex: none; place-items: center; width: calc(44*var(--u)); height: calc(44*var(--u)); border-radius: var(--d-r-control); background: var(--d-raised); color: var(--d-ink); }
.way-mark svg { display: block; width: calc(26*var(--u)); height: calc(26*var(--u)); }
.way h1 { font: 600 calc(26*var(--u))/1.25 var(--p99-font-text); letter-spacing: -0.006em; text-wrap: balance; }
.way h2 { margin: 0; color: var(--w-ink); font: 600 calc(16*var(--u))/1.3 var(--p99-font-text); }
.way p, .way ul, .way dl, .way dd { margin: 0; }
.way p, .way li, .way dd { font-size: calc(15*var(--u)); line-height: 1.5; }
.way ul { display: grid; gap: calc(6*var(--u)); padding-left: calc(20*var(--u)); }
.way li::marker { color: var(--w-muted); }
.way dl { display: grid; gap: calc(12*var(--u)); }
.way dt { margin-bottom: calc(2*var(--u)); color: var(--w-quiet); font: 600 calc(13*var(--u))/1.3 var(--p99-font-text); }
.way .soft { color: var(--w-soft); font-size: calc(15*var(--u)); }
.way .bad { padding: calc(10*var(--u)) calc(14*var(--u)); border-radius: var(--d-r-control); background: color-mix(in srgb, var(--d-bad) 7%, var(--d-panel)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--d-bad) 40%, transparent); color: var(--d-ink); font-size: calc(15*var(--u)); }
.way .box { display: grid; gap: calc(10*var(--u)); padding: calc(16*var(--u)); border-radius: var(--d-r-card); background: var(--d-lane); }
.way code { font: 400 calc(14*var(--u))/1.45 var(--p99-font-mono); }
.way form { display: grid; grid-template-columns: minmax(0, 1fr); gap: calc(18*var(--u)); margin: 0; }
.way label { display: grid; gap: calc(6*var(--u)); color: var(--d-soft); font: 500 calc(13.5*var(--u))/1.4 var(--p99-font-text); }
.way input:not([type="hidden"], [type="checkbox"], .app-digit, .app-digits-real) { min-height: max(44px, calc(46*var(--u))); padding: calc(8*var(--u)) calc(14*var(--u)); border-radius: var(--d-r-control); background: var(--d-panel); color: var(--d-ink); font: 400 calc(16*var(--u))/1.3 var(--p99-font-text); letter-spacing: 0; }
.way button:not(.app-eye, .way-link), .way .button { display: inline-flex; align-items: center; justify-content: center; min-height: max(44px, calc(46*var(--u))); padding: 0 calc(20*var(--u)); border: 1px solid var(--d-edge); border-radius: var(--d-r-control); background: var(--d-panel); color: var(--d-ink); font: 600 calc(15.5*var(--u))/1.15 var(--p99-font-text); text-align: center; text-decoration: none; cursor: pointer; transition: border-color var(--p99-motion-hover-out) var(--p99-ease-in-out), background-color var(--p99-motion-hover-out) var(--p99-ease-in-out), transform var(--p99-motion-fast) var(--p99-ease-enter); }
.way button.main:not(.app-eye, .way-link), .way .button.main { border-color: transparent; background-color: var(--d-accent); color: var(--d-on-accent); }
.way .button:active { transform: translateY(calc(1*var(--u))) scale(0.985); }
.way button:not(.app-eye, .way-link), .way .button { overflow-wrap: normal; }
.way button[disabled] { opacity: 0.5; cursor: default; }
.way button[data-busy] { opacity: 1; cursor: progress; }
.way .row { display: flex; flex-wrap: wrap; gap: calc(12*var(--u)); }
.way .row > * { flex: 1 1 6.5em; min-width: fit-content; }
.way-earlier { display: grid; grid-template-columns: minmax(0, 1fr); gap: calc(12*var(--u)); }
.way-six { position: relative; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--six-gap); height: calc(50*var(--u)); overflow: clip; container-type: inline-size; --six-gap: calc(8*var(--u)); }
.way-six > span { box-sizing: border-box; border: 1px solid var(--d-edge); border-radius: var(--d-r-control); background: var(--d-panel); transition: border-color var(--p99-motion-base) var(--p99-ease-enter), box-shadow var(--p99-motion-base) var(--p99-ease-enter); }
.way-six:focus-within > span { border-color: var(--d-focus); box-shadow: inset 0 0 0 1px var(--d-focus); }
.way .way-six input[name="totp"]:focus-visible { outline-color: transparent !important; background-image: none; }
.way .way-six input[name="totp"] { --six-step: calc((100cqw + var(--six-gap)) / 6); position: absolute; inset: 0 auto 0 0; width: calc(100% + 2*var(--six-step)); height: 100%; min-height: 0; padding: 0 0 0 calc((var(--six-step) - var(--six-gap) - 1ch) / 2); border: 0; border-radius: 0; outline: none; background: none; box-shadow: none; font: 700 calc(24*var(--u))/1 var(--p99-font-mono); letter-spacing: calc(var(--six-step) - 1ch); word-spacing: calc(-1*var(--six-step)); }
.way .way-note { margin-top: calc(-10*var(--u)); color: var(--w-soft); font: 400 calc(14*var(--u))/1.4 var(--p99-font-text); }
.way .way-list { display: grid; gap: calc(8*var(--u)); padding: 0; list-style: none; }
.way-name { display: grid; gap: calc(2*var(--u)); min-width: 0; }
.way-name b { color: var(--d-ink); font: 600 calc(16*var(--u))/1.25 var(--p99-font-text); overflow-wrap: anywhere; }
.way-name small { color: var(--w-quiet); font: 400 calc(14*var(--u))/1.3 var(--p99-font-text); overflow-wrap: anywhere; }
.way .way-have > li { display: flex; flex-wrap: wrap; align-items: center; gap: calc(8*var(--u)) calc(12*var(--u)); padding: calc(12*var(--u)) calc(16*var(--u)); border-radius: var(--d-r-card); background: var(--d-lane); }
.way .way-have > li > .way-name { flex: 1 1 7em; }
.way .way-have b { font-size: calc(16*var(--u)); }
.way .way-have > li > button { min-height: calc(44*var(--u)); padding: 0 calc(16*var(--u)); font-size: calc(15*var(--u)); }
@keyframes way-in { from { opacity: 0; transform: translateY(calc(12*var(--u))) scale(0.99); } }
@keyframes way-pass { 0%, 60%, 100% { opacity: 0.25; transform: scale(0.8); } 30% { opacity: 1; transform: scale(1); } }
@media (hover: hover) {
  .way button.main:not([disabled], .app-eye, .way-link):hover, .way .button.main:hover { border-color: transparent; background-color: var(--d-accent-hover); }
  .way button:not(.main, [disabled], .app-eye, .way-link):hover, .way .button:not(.main):hover { background: var(--d-panel-hover); }
}
@media (max-width: 37.4375em), (max-height: 31.1875em) {
  .app.way { padding-inline: calc(12*var(--u)); }
  .way .way-card { gap: calc(18*var(--u)); padding: calc(22*var(--u)) calc(20*var(--u)); }
  .way-head { gap: calc(12*var(--u)); }
  .way-head .app-logo { height: calc(36*var(--u)); }
  .way-mark { width: calc(40*var(--u)); height: calc(40*var(--u)); }
  .way h1 { font-size: calc(23*var(--u)); }
  .way .row > :is(button, .button):not(.app-eye, .way-link) { padding-inline: calc(14*var(--u)); }
  .way-six { --six-gap: calc(6*var(--u)); }
  .way .way-six input[name="totp"] { font-size: calc(21*var(--u)); }
}
`;

const pictures = new Map();

function picture(name) {
  if (!pictures.has(name)) {
    const { source, bytes, type } = SHARED_FILES[name];
    pictures.set(name, `data:${type.split(";")[0]};base64,${base64(bytes ?? K.encoder.encode(source.replace(/<!--[\s\S]*?-->\s*/g, "")))}`);
  }
  return pictures.get(name);
}

const STYLE = (TOKENS + firstStyle + DARK_CSS + WAY).split("?v=__P99_VERSION__").join("").replace(/\/_p99\/(art\/p99(?:-dark)?\.svg)/g, (_, name) => picture(name)).replace(/\r\n?/g, "\n");

const FONTS = new Set(Array.from(STYLE.matchAll(/\/_p99\/(art\/[a-z-]+\.woff2)/g), ([, name]) => name));

export function pageFont(path) {
  const name = path.slice("/_p99/".length);
  return path.startsWith("/_p99/") && FONTS.has(name) ? SHARED_FILES[name] : null;
}

let styled = null;

async function pageHeaders(live) {
  styled ??= `'sha256-${base64(await crypto.subtle.digest("SHA-256", K.encoder.encode(STYLE)))}'`;
  const policy = live
    ? `default-src 'none'; script-src 'self'; style-src 'self' ${styled}; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https:${live.plain ? " http:" : ""}; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`
    : `default-src 'none'; style-src ${styled}; img-src 'self' data:; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": policy,
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "strict-transport-security": "max-age=31536000",
  };
}

export const e = (text) => escapeHtml(K.clean(String(text ?? "")));
export const addressShown = (address) => e(address).replace(/([^:/])\/(?!\/)/g, "$1/<wbr>");

function heading(client, state) {
  const other = client
    ? `<span class="way-thread" aria-hidden="true"><i></i><i></i><i></i></span><span class="way-mark" role="img" aria-label="${e(client.name)}">${agentSvg(client.via)}</span>`
    : "";
  return `<header class="way-head" data-state="${e(state)}"><picture><img class="app-logo" src="${picture("art/p99.svg")}" alt="P99" width="269.5" height="124"></picture>${other}</header>`;
}

export async function page(status, title, body, { refresh = null, headers = {}, live = null, client = null, state = status >= 400 ? "stopped" : "asks" } = {}) {
  const sheet = live?.style ? `<link rel="stylesheet" href="${e(live.style)}">\n` : "";
  const script = live?.script ? `<script type="module" src="${e(live.script)}"></script>\n` : "";
  const html = `<!doctype html>
<html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="text-scale" content="scale">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
${refresh ? `<meta http-equiv="refresh" content="0;url=${e(refresh)}">\n` : ""}<title>${e(title)}</title>
<link rel="icon" type="image/png" sizes="32x32" href="${picture("art/p99-32.png")}">
<link rel="icon" type="image/png" sizes="64x64" href="${picture("art/p99-64.png")}">
<style>${STYLE}</style>
${sheet}${script}</head>
<body>
<main class="app way">
<section class="app-card way-card">
${heading(client, state)}
${body}
</section>
</main>
</body>
</html>
`;
  return new Response(html, { status, headers: { ...(await pageHeaders(live)), ...headers } });
}

export function plainPage(status, title, text, client = null) {
  return page(status, title, `<h1>${e(title)}</h1>\n<p>${e(text)}</p>`, { client, state: "stopped" });
}

const STOPPED = "This sign-in can't go on";
const AGAIN = "Go back to the assistant you came from and connect again.";
export const UNKNOWN_CLIENT = "P99 doesn't know the program that asked, or the address it wants the answer at.";

export function stopped(text, status = 400, client = null) {
  return plainPage(status, STOPPED, `${text} ${AGAIN}`, client);
}
