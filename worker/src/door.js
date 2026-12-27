import { STORE_PATH, handle, memberOf, scheduled } from "./profile-store.js";
import { LINK_PATH, RESERVED_HANDLES } from "./link-store.js";
import { connectionsApi, doorHost, isConnections, isSharedConnector, sharedConnector } from "./connector-door.js";
import { SHUT, SHUT_SAID, shutSince } from "./door-guard.js";
import { CARD_PATH, toHttps } from "./mount.js";
import { EARLY } from "./look.js";
import { CSS_TYPE as CSS, DARK_CSS, JS_TYPE as JS, SHARED_FILES, TOKENS, fileResponse, stampOf } from "./shell.js";
import { json } from "./kit.js";
import connectSource from "./web/connect.js";
import connectStyle from "./web/connect.css";
import frontSource from "./web/front.js";
import manySource from "./web/many.js";
import frontStyle from "./web/front.css";
import appStyle from "./web/app.css";
import firstStyle from "./web/app-first.css";

const HANDLE = /^\/([a-z0-9][a-z0-9-]{0,62})(?:\/([A-Za-z]{1,10}-\d{1,15}))?\/?$/;

const FILES = {
  "front.js": { source: frontSource, type: JS },
  "connect.js": { source: connectSource, type: JS },
  "connect.css": { source: connectStyle, type: CSS },
  "many.js": { source: manySource, type: JS },
  "early.js": { source: EARLY, type: JS },
  "first.css": { source: TOKENS + firstStyle + DARK_CSS, type: CSS },
  "front.css": { source: frontStyle, type: CSS },
  "app.css": { source: appStyle, type: CSS },
  ...SHARED_FILES,
};

const HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "permissions-policy": "accelerometer=(), bluetooth=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(self), midi=(), payment=(), serial=(), usb=()",
  "x-robots-tag": "noindex, nofollow",
};

export function doorCsp(url) {
  const plain = url.protocol === "http:";
  const pictures = `'self' https: blob: data:${plain ? " http:" : ""}`;
  const reach = `'self' https: wss:${plain ? " http: ws:" : ""}`;
  const files = `https://*/_p99/view/${plain ? " http://*:*/_p99/view/" : ""}`;
  return `default-src 'none'; script-src 'self'; style-src 'self'; img-src ${pictures}; media-src ${pictures}; font-src 'self'; connect-src ${reach}; frame-src ${files}; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

function sealed(response, url) {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(HEADERS)) out.headers.set(name, value);
  if (!out.headers.has("content-security-policy")) out.headers.set("content-security-policy", doorCsp(url));
  return out;
}

function said(status, message) {
  return json(status, { error: message });
}

function page(env, method) {
  const v = stampOf(env);
  const html = `<!doctype html>
<html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="text-scale" content="scale">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<title>P99</title>
<link rel="icon" type="image/png" sizes="32x32" href="/_p99/art/p99-32.png?v=${v}">
<link rel="icon" type="image/png" sizes="64x64" href="/_p99/art/p99-64.png?v=${v}">
<script src="/id/web/early.js?v=${v}"></script>
<link rel="stylesheet" href="/id/web/first.css?v=${v}">
<link rel="stylesheet" href="/_p99/app.css?v=${v}">
<link rel="stylesheet" href="/id/web/front.css?v=${v}">
<script type="module" src="/id/web/front.js?v=${v}"></script>
<link rel="modulepreload" href="/_p99/board.js?v=${v}">
<link rel="modulepreload" href="/_p99/board-kit.js?v=${v}">
<link rel="modulepreload" href="/_p99/board-frame.js?v=${v}">
<link rel="modulepreload" href="/_p99/avatar.js?v=${v}">
<link rel="preload" href="/_p99/p99.css?v=${v}" as="fetch" crossorigin>
<link rel="preload" href="/_p99/art/sans.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/_p99/art/sans-medium.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/_p99/art/sans-semi.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/_p99/art/sans-bold.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/_p99/art/verb.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/_p99/art/mono.woff2?v=${v}" as="font" type="font/woff2" crossorigin>
</head>
<body>
<main id="app" class="app front" data-screen="wait"><div class="app-wait" role="status" aria-busy="true" aria-label="Loading…"></div></main>
</body>
</html>
`;
  return new Response(method === "HEAD" ? null : html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

const APP_ID = "com.pitomd.p99";
const APPLE_TEAM = "6PQBW8S2TW";
const ANDROID_CERTS = [
  "D3:93:B0:89:B4:F7:05:61:50:55:90:6D:C2:72:6C:6A:91:EC:C2:2B:A9:65:E6:06:44:86:67:82:16:37:B7:86",
  "AA:FD:F3:5D:BC:95:FB:CF:85:37:F2:9E:8E:74:71:73:26:40:1F:69:7E:BE:D8:33:27:70:0E:8B:4E:30:36:43",
];

function appLinks(path) {
  if (path === "/.well-known/assetlinks.json") {
    return json(200, [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: ANDROID_CERTS } }]);
  }
  if (path !== "/.well-known/apple-app-site-association") return said(404, "no such page");
  return json(200, { applinks: { details: [{ appIDs: [`${APPLE_TEAM}.${APP_ID}`], components: [{ "/": "/mcp", exclude: true }, { "/": "/connect/*", exclude: true }, { "/": "/id/*", exclude: true }, { "/": "/_p99/*", exclude: true }, { "/": "/.well-known/*", exclude: true }, { "/": "/?*" }] }] } });
}

function file(env, name, method, url) {
  const known = FILES[name];
  return known ? fileResponse(known, env, method, url) : said(404, "no such file");
}

export async function door(request, env, ctx, now) {
  const url = new URL(request.url);
  const upgraded = toHttps(env, request);
  if (upgraded) return sealed(upgraded, url);
  const path = url.pathname;
  const method = request.method;
  if (isSharedConnector(path)) return sharedConnector(request, env, ctx, url);
  if (isConnections(path)) return sealed(await connectionsApi(request, env, ctx, url, Date.parse(now), memberOf), url);
  if (path.startsWith("/id/api/") || path.startsWith(`${STORE_PATH}/`) || path.startsWith(`${LINK_PATH}/`)) return sealed(await handle(request, env, now, ctx), url);
  if (method !== "GET" && method !== "HEAD") return sealed(said(404, "no such route"), url);
  if (path.startsWith("/id/web/")) return sealed(file(env, path.slice("/id/web/".length), method, url), url);
  if (path.startsWith("/_p99/")) return sealed(file(env, path.slice("/_p99/".length), method, url), url);
  if (path.startsWith("/.well-known/")) return sealed(appLinks(path), url);
  if (CARD_PATH.test(path)) {
    return sealed(new Response(null, { status: 301, headers: { location: `/acme/${path.slice(1).toUpperCase()}`, "cache-control": "no-store" } }), url);
  }
  if (path === "/" || HANDLE.test(path)) return sealed(page(env, method), url);
  return sealed(said(404, "no such page"), url);
}

const STAYS_OPEN = ["/id/api/", `${STORE_PATH}/`, `${LINK_PATH}/`, "/id/web/"];
const LINK_FILES = ["/.well-known/assetlinks.json", "/.well-known/apple-app-site-association"];
const NOT_PAGES = new Set([...RESERVED_HANDLES, "mcp", "oauth", "connect", "authorize", "token", "register", "sse"]);

const ADDS_A_SPACE = /^\/id\/api\/connections\/[^/]+\/spaces$/;

function staysOpen(path) {
  if (ADDS_A_SPACE.test(path)) return false;
  if (path === "/" || CARD_PATH.test(path) || LINK_FILES.includes(path) || STAYS_OPEN.some((start) => path.startsWith(start))) return true;
  if (path.startsWith("/_p99/")) return Object.hasOwn(FILES, path.slice("/_p99/".length));
  const page = HANDLE.exec(path);
  return page !== null && !NOT_PAGES.has(page[1]);
}

export async function serve(request, env, now = new Date().toISOString(), ctx = null) {
  const host = doorHost(env);
  const url = new URL(request.url);
  if (host !== null && url.hostname === host) {
    if (!isSharedConnector(url.pathname) && !staysOpen(url.pathname) && (await shutSince(env.DB)) !== null) return sealed(json(503, { error: SHUT_SAID, code: SHUT }), url);
    return door(request, env, ctx, now);
  }
  return handle(request, env, now, ctx);
}

export default {
  fetch: (request, env, ctx) => serve(request, env, undefined, ctx),
  scheduled,
};
