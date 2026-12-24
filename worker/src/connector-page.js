import { K } from "./kit.js";
import { base64 } from "./bytes.js";
import { escapeHtml } from "./mail.js";
import { SHARED_FILES } from "./shell.js";

const STYLE = `
:root { color-scheme: light dark; --ground: #f6f6f4; --panel: #ffffff; --ink: #1b1c1f; --soft: #4f545c; --hair: #c9cac5; --accent: #4b44d6; --on: #ffffff; --bad: #c8323c; }
@media (prefers-color-scheme: dark) { :root { --ground: #131417; --panel: #1a1c20; --ink: #edece8; --soft: #b4b8c0; --hair: #454a54; --accent: #8f8aff; --on: #14131f; --bad: #f0717a; } }
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { display: grid; align-content: center; justify-items: center; min-height: 100vh; min-height: 100dvh; margin: 0; padding: 1.5rem 1rem; background: var(--ground); color: var(--ink); font: 400 1rem/1.5 Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; width: min(30rem, 100%); padding: 1.75rem; border-radius: 0.75rem; background: var(--panel); overflow-wrap: anywhere; }
svg { display: block; width: auto; height: 3rem; }
h1 { margin: 0; font-size: 1.375rem; line-height: 1.25; }
h2 { margin: 0; font-size: 1rem; }
p, ul, dl, dd { margin: 0; }
ul { display: grid; gap: 0.25rem; padding-left: 1.25rem; }
dl { display: grid; gap: 0.5rem; }
dt, .soft { color: var(--soft); font-size: 0.875rem; }
form { display: grid; gap: 1rem; }
label { display: grid; gap: 0.25rem; font-weight: 600; }
input { width: 100%; min-height: 2.75rem; padding: 0.5rem 0.75rem; border: 1px solid var(--hair); border-radius: 0.5rem; background: var(--ground); color: var(--ink); font: inherit; }
button, .button { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0.5rem 1.25rem; border: 1px solid var(--hair); border-radius: 999px; background: transparent; color: var(--ink); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.main { border-color: var(--accent); background: var(--accent); color: var(--on); }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.bad { color: var(--bad); }
.box { display: grid; gap: 0.5rem; padding: 0.75rem 1rem; border: 1px solid var(--hair); border-radius: 0.5rem; }
code { font-family: ui-monospace, "JetBrains Mono", monospace; font-size: 0.9375rem; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

let styled = null;

async function pageHeaders(live) {
  styled ??= `'sha256-${base64(await crypto.subtle.digest("SHA-256", K.encoder.encode(STYLE)))}'`;
  const policy = live
    ? `default-src 'none'; script-src 'self'; style-src 'self' ${styled}; img-src 'self' data:; font-src 'self'; connect-src 'self' https:${live.plain ? " http:" : ""}; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`
    : `default-src 'none'; style-src ${styled}; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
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

function markup() {
  return SHARED_FILES["art/p99.svg"].source.replace(/<!--[\s\S]*?-->\s*/g, "").replace(/ width="[^"]*" height="[^"]*"/, ' role="img" aria-label="P99"').replace('fill="#0B0C10"', 'fill="currentColor"').trim();
}

export async function page(status, title, body, { refresh = null, headers = {}, live = null } = {}) {
  const sheet = live?.style ? `<link rel="stylesheet" href="${e(live.style)}">\n` : "";
  const script = live?.script ? `<script type="module" src="${e(live.script)}"></script>\n` : "";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="text-scale" content="scale">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
${refresh ? `<meta http-equiv="refresh" content="0;url=${e(refresh)}">\n` : ""}<title>${e(title)}</title>
<style>${STYLE}</style>
${sheet}${script}</head>
<body>
<main>
${markup()}
${body}
</main>
</body>
</html>
`;
  return new Response(html, { status, headers: { ...(await pageHeaders(live)), ...headers } });
}

export function plainPage(status, title, text) {
  return page(status, title, `<h1>${e(title)}</h1>\n<p>${e(text)}</p>`);
}

const STOPPED = "This sign-in can't go on";
const AGAIN = "Go back to the assistant you came from and connect again.";
export const UNKNOWN_CLIENT = "P99 doesn't know the program that asked, or the address it wants the answer at.";

export function stopped(text, status = 400) {
  return plainPage(status, STOPPED, `${text} ${AGAIN}`);
}
