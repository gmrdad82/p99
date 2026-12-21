import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lookCss, lookDark, lookModule } from "../src/look.js";

const web = fileURLToPath(new URL("../src/web", import.meta.url));
export const DOOR = "https://p99.example.com";
export const LOOK = readFileSync(join(web, "look.json"), "utf8");
const P99_CSS = lookCss(LOOK) + readFileSync(join(web, "p99.css"), "utf8");
const TOKENS = P99_CSS.slice(0, P99_CSS.indexOf("[hidden]")).split(":host").join(":root");
const DARK = lookDark(LOOK);
const FIRST = TOKENS + readFileSync(join(web, "app-first.css"), "utf8") + `:root[data-look=dark]{${DARK}color-scheme:dark}\n@media (prefers-color-scheme:dark){:root[data-look=auto]{${DARK}color-scheme:dark}}\n`;
const PAGE = `<!doctype html><html lang="en" data-look="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>P99</title>
<script src="/id/web/early.js"></script><link rel="stylesheet" href="/id/web/first.css"><link rel="stylesheet" href="/_p99/app.css"><link rel="stylesheet" href="/id/web/front.css">
<script type="module" src="/id/web/front.js"></script></head><body><main id="app" class="app front" data-screen="wait"></main></body></html>`;
const TYPES = { js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2", json: "application/json" };

function file(path) {
  const name = path.replace(/^\/(id\/web|_p99)\//, "");
  if (name === "early.js") return ["js", 'document.documentElement.dataset.look="light";'];
  if (name === "first.css") return ["css", FIRST];
  if (name === "look.js") return ["js", lookModule(LOOK)];
  if (name === "p99.css") return ["css", P99_CSS];
  const full = join(web, name);
  if (!full.startsWith(web) || !existsSync(full)) return null;
  const ext = name.split(".").pop();
  const body = readFileSync(full);
  return [ext, /^(js|css|svg)$/.test(ext) ? body.toString("utf8").split("__P99_VERSION__").join("draft") : body];
}

export function serveFront(route, url) {
  if (url.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE });
  if (url.pathname.startsWith("/id/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  const got = file(url.pathname);
  if (!got) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, contentType: TYPES[got[0]] || "application/octet-stream", body: got[1] });
}
